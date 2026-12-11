'use client';

/**
 * protectDrawerDraft — the dirty-guard contract from ui/drawer-draft.js.
 *
 * A drawer may only close when nothing changed, or when the user explicitly
 * discards. Two details are load-bearing and preserved here:
 *   1. while a submit is in flight (`isBusy()`) closing is refused outright;
 *   2. after the discard confirmation resolves, busy is re-checked, because a
 *      submission may have started while the confirmation was open.
 *
 * `markSaved()` rebaselines the snapshot after a successful write; `release()`
 * removes the guard (e.g. after the drawer navigated away on purpose).
 */
import { useEffect, useMemo } from 'react';
import { confirmAction } from './actions';
import type { CloseGuard, OverlayController } from './store';

export interface DraftGuardOptions {
  readExtraState?: () => unknown;
  readFields?: () => unknown;
  isBusy?: () => boolean;
}

/** Serialisable snapshot of every control inside a drawer body. */
export function fieldSnapshot(body: ParentNode | null): unknown[] {
  if (!body) return [];
  return [...body.querySelectorAll('input, textarea, select')].map((node) => {
    const control = node as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
    if (control instanceof HTMLInputElement && control.type === 'file') {
      return {
        type: 'file',
        files: [...(control.files ?? [])].map((file) => ({ name: file.name, size: file.size, lastModified: file.lastModified })),
      };
    }
    if (control instanceof HTMLSelectElement && control.multiple) {
      return { type: 'multiple', values: [...control.selectedOptions].map((option) => option.value) };
    }
    const type = control instanceof HTMLInputElement ? control.type : control.tagName;
    return {
      type: type || control.tagName,
      value: control.value,
      checked: control instanceof HTMLInputElement && ['checkbox', 'radio'].includes(control.type) ? control.checked : null,
    };
  });
}

export interface DraftGuard {
  canLeave: CloseGuard;
  markSaved: () => void;
  release: () => void;
}

export function protectDrawerDraft(drawer: OverlayController, { readExtraState = () => null, readFields, isBusy = () => false }: DraftGuardOptions = {}): DraftGuard {
  const read = readFields ?? (() => fieldSnapshot(document.getElementById(drawer.id)));
  const capture = () => JSON.stringify({ fields: read(), extra: readExtraState() });

  // The body is React content: it is committed after mountOverlay returns, so
  // the baseline is taken on the next frame rather than against an empty DOM
  // (which would make every pristine drawer look dirty).
  let saved: string | null = null;
  const baselined = new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      saved = capture();
      resolve();
    });
  });

  const canLeave = async () => {
    if (isBusy()) return false;
    await baselined;
    if (capture() === saved) return true;
    const discard = await confirmAction({
      title: '放弃未保存的修改？',
      description: '关闭后，本次填写的内容不会保留。',
      confirmLabel: '放弃修改',
    });
    // Submission may have started while confirmation was open.
    return discard === true && !isBusy();
  };

  drawer.setCloseGuard(canLeave);

  return {
    canLeave,
    markSaved() {
      saved = capture();
    },
    release() {
      drawer.setCloseGuard(null);
    },
  };
}

/**
 * Hook form for drawers opened imperatively from an effect. The guard is
 * installed once per controller and released on unmount.
 */
export function useDrawerDraft(drawer: OverlayController | null, options: DraftGuardOptions = {}): DraftGuard | null {
  const { readExtraState, readFields, isBusy } = options;
  const guard = useMemo(() => {
    if (!drawer) return null;
    return protectDrawerDraft(drawer, { readExtraState, readFields, isBusy });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawer]);

  useEffect(() => () => guard?.release(), [guard]);
  return guard;
}