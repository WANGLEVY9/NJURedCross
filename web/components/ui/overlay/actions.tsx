'use client';

/**
 * The two shared async prompts that replace window.confirm / window.prompt.
 * Both resolve a value (never throw on cancel) and both route dismissal through
 * the same guarded close pipeline as every other overlay.
 */
import { forwardRef, useImperativeHandle, useLayoutEffect, useRef, type ReactNode } from 'react';
import { shake } from '@/lib/motion';
import { Button } from '../button';
import { Field, type FieldHandle } from '../field';
import { openDrawer, openModal, type OverlayTone } from './store';

export interface ConfirmActionConfig {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: OverlayTone;
  /** Destructive operations may require typing an exact phrase. */
  requirePhrase?: string | null;
  details?: (ReactNode | string)[];
  /** Dismiss an outstanding prompt when its owning surface is removed. */
  signal?: AbortSignal;
}

interface ConfirmHandle {
  confirm: () => void;
}

const ConfirmPanel = forwardRef<
  ConfirmHandle,
  { description: string; details: (ReactNode | string)[]; requirePhrase: string | null; onConfirm: () => void }
>(function ConfirmPanel({ description, details, requirePhrase, onConfirm }, ref) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      confirm() {
        if (requirePhrase && inputRef.current?.value.trim() !== requirePhrase) {
          shake(inputRef.current);
          inputRef.current?.focus();
          return;
        }
        onConfirm();
      },
    }),
    [requirePhrase, onConfirm],
  );

  return (
    <div className="flex flex-col gap-3">
      {description ? <p className="t-secondary text-ink-secondary">{description}</p> : null}
      {details.length ? (
        <div className="flex flex-col gap-1.5">
          {details.map((item, index) =>
            typeof item === 'string' ? (
              <p key={index} className="t-caption t-muted">
                {item}
              </p>
            ) : (
              <div key={index}>{item}</div>
            ),
          )}
        </div>
      ) : null}
      {requirePhrase ? (
        <div className="flex flex-col gap-1.5">
          <span className="t-label text-ink-secondary">二次确认</span>
          <input
            ref={inputRef}
            className="h-10 w-full rounded-control border border-line bg-surface-raised px-3 font-ui text-secondary text-ink placeholder:text-faint focus:border-line-accent focus:outline-none focus-visible:ring-3 focus-visible:ring-accent-ring"
            placeholder={`输入 ${requirePhrase} 以确认`}
            autoComplete="off"
            aria-label={`输入 ${requirePhrase} 以确认`}
          />
        </div>
      ) : null}
    </div>
  );
});

/** Resolves true only on an explicit, phrase-satisfied confirmation. */
export function confirmAction({
  title,
  description = '',
  confirmLabel = '确认',
  cancelLabel = '取消',
  tone = 'neutral',
  requirePhrase = null,
  details = [],
  signal,
}: ConfirmActionConfig): Promise<boolean> {
  if (signal?.aborted) return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const cancel = () => finish(false);
    const panelRef = { current: null as ConfirmHandle | null };
    const finish = (value: boolean) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', cancel);
      resolve(value);
      void controller.close();
    };

    const controller = openModal({
      title,
      tone,
      body: <ConfirmPanel ref={panelRef} description={description} details={details} requirePhrase={requirePhrase} onConfirm={() => finish(true)} />,
      footer: (
        <>
          <Button variant="ghost" onClick={() => finish(false)}>
            {cancelLabel}
          </Button>
          <span className="flex-1" />
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={() => panelRef.current?.confirm()}>
            {confirmLabel}
          </Button>
        </>
      ),
      onClose: cancel,
    });
    signal?.addEventListener('abort', cancel, { once: true });
  });
}

/** Only the prompt is cancelled. A confirmed write keeps its own lifetime. */
export function useDrawerConfirmation(active: boolean) {
  const lifetime = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    if (!active) return;
    const owner = new AbortController();
    lifetime.current = owner;
    return () => {
      lifetime.current = null;
      owner.abort();
    };
  }, [active]);

  return async (config: Omit<ConfirmActionConfig, 'signal'>) => {
    const signal = lifetime.current?.signal;
    if (!signal) return false;
    const confirmed = await confirmAction({ ...config, signal });
    return confirmed && !signal.aborted;
  };
}

export interface RequestTextConfig {
  title: string;
  description?: string;
  label?: string;
  required?: boolean;
  maxLength?: number;
}

/** Cancellation resolves null; an empty note is a distinct, valid answer. */
export function requestText({ title, description = '', label = '说明', required = false, maxLength = 500 }: RequestTextConfig): Promise<string | null> {
  return new Promise<string | null>((resolve) => {
    let settled = false;
    const fieldRef = { current: null as FieldHandle | null };
    const finish = (value: string | null) => {
      if (settled) return;
      settled = true;
      resolve(value);
      void controller.close();
    };

    const submit = () => {
      const handle = fieldRef.current;
      const value = (handle?.value ?? '').trim();
      if ((required && !value) || value.length > maxLength) {
        handle?.setError(!value ? '请填写说明' : `说明不能超过 ${maxLength} 字`);
        handle?.focus();
        return;
      }
      finish(value);
    };

    const controller = openDrawer({
      title,
      body: (
        <div className="flex flex-col gap-3">
          {description ? <p className="t-secondary text-ink-secondary">{description}</p> : null}
          <Field ref={fieldRef} name="note" label={label} required={required} multiline maxLength={maxLength} />
        </div>
      ),
      footer: (
        <>
          <Button variant="ghost" onClick={() => finish(null)}>
            取消
          </Button>
          <span className="flex-1" />
          <Button onClick={submit}>提交</Button>
        </>
      ),
      onClose: () => finish(null),
    });
  });
}