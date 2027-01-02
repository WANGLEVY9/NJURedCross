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
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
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

  const owner = new AbortController();
  const canLeave = async () => {
    if (isBusy()) return false;
    await baselined;
    if (isBusy()) return false;
    if (capture() === saved) return true;
    const discard = await confirmAction({
      signal: owner.signal,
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
      owner.abort();
      drawer.setCloseGuard(null);
    },
  };
}

/**
 * Hook form for drawers opened imperatively from an effect.
 *
 * Installation belongs in an effect, not in useMemo: StrictMode's simulated
 * unmount runs the cleanup, and only an effect re-runs its setup afterwards.
 * Installing as a render side effect left the drawer with no guard at all once
 * that cycle finished, so a dirty draft closed silently.
 */
export function useDrawerDraft(drawer: OverlayController | null, options: DraftGuardOptions = {}): DraftGuard | null {
  const latest = useRef(options);
  const [guard, setGuard] = useState<DraftGuard | null>(null);

  // Callers pass inline closures. Refreshing them after each commit keeps the
  // reads current without re-baselining: a new guard per render would reset the
  // snapshot and make every dirty drawer look pristine.
  // A child overlay can request close in its passive effect in this commit.
  // Publish the new busy state before that effect, including on a successful save.
  useLayoutEffect(() => {
    latest.current = options;
  });

  useEffect(() => {
    if (!drawer) return;
    const installed = protectDrawerDraft(drawer, {
      readExtraState: () => latest.current.readExtraState?.() ?? null,
      readFields: latest.current.readFields ? () => latest.current.readFields?.() : undefined,
      isBusy: () => latest.current.isBusy?.() ?? false,
    });
    setGuard(installed);
    return () => {
      installed.release();
      setGuard(null);
    };
  }, [drawer]);

  return guard;
}