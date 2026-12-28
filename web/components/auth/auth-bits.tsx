'use client';

/**
 * Shared furniture for the six authentication routes: the native toast
 * equivalent, the paint probe, the resend countdown and the back link.
 *
 * web has no toast primitive; the house pattern (tasks-view.tsx:63-79) is a
 * fixed, self-dismissing role="status" region, reused here so all six screens
 * announce success and failure the same way.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Notice, type NoticeTone } from '@/components/ui/notice';
import { IconButton } from '@/components/ui/button';
import type { FieldHandle } from '@/components/ui/field';
import { ShellLink } from '@/components/shell/shell-link';
import { shellIcon } from '@/components/shell/icons';
import { shake } from '@/lib/motion';
import { timeBrowserPhase } from '@/lib/telemetry';

const ChevronLeftIcon = shellIcon('chevronLeft');
const CloseIcon = shellIcon('close');

export interface AuthFlash {
  tone: NoticeTone;
  title: string;
  message: string;
}

export function AuthFeedback({ feedback, onDismiss }: { feedback: AuthFlash | null; onDismiss: () => void }) {
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(onDismiss, feedback.tone === 'warning' || feedback.tone === 'error' ? 7000 : 5000);
    return () => clearTimeout(timer);
  }, [feedback, onDismiss]);
  if (!feedback) return null;
  return (
    <div className="auth-feedback" role="status" aria-live="polite" aria-atomic="true">
      <Notice tone={feedback.tone} title={feedback.title}>
        {feedback.message}
      </Notice>
      <IconButton label="关闭提示" icon={CloseIcon} variant="ghost" size="sm" onClick={onDismiss} />
    </div>
  );
}

export function useAuthFlash(): { flash: AuthFlash | null; push: (next: AuthFlash) => void; dismiss: () => void } {
  const [flash, setFlash] = useState<AuthFlash | null>(null);
  const push = useCallback((next: AuthFlash) => setFlash(next), []);
  const dismiss = useCallback(() => setFlash(null), []);
  return { flash, push, dismiss };
}

/**
 * core/toast.js:109-123 — a notice that must survive a full document load. The
 * native shell replays this exact key on boot (main.js:377), so writing the same
 * payload keeps the handoff audible while the destination is still native.
 */
export function handoffFlash(tone: NoticeTone, title: string, message: string): void {
  try {
    sessionStorage.setItem('njurc:toast-handoff', JSON.stringify({ tone, title, description: message }));
  } catch {
    /* Private mode: the in-page notice still explains the redirect. */
  }
}

/** First paint of the form, measured the same way the other portal pages do. */
export function useAuthPaint(route: string): void {
  useEffect(() => {
    void timeBrowserPhase(
      route,
      'paint',
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
  }, [route]);
}

/**
 * The 60-second resend cooldown (verify-email.js:83-98). Each page normalises
 * the seconds itself — change-password.js:34 ceil/max's them, the other two do
 * not — and this only owns the tick and the cleanup native does in `dispose`.
 */
export function useCountdown(): { remaining: number; start: (seconds: number) => void; stop: () => void } {
  const [remaining, setRemaining] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const stop = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  }, []);

  const start = useCallback(
    (seconds: number) => {
      stop();
      setRemaining(Math.max(0, seconds));
      timer.current = setInterval(() => setRemaining((value) => Math.max(0, value - 1)), 1000);
    },
    [stop],
  );

  useEffect(() => {
    if (remaining > 0) return;
    stop();
  }, [remaining, stop]);

  useEffect(() => stop, [stop]);

  return { remaining, start, stop };
}

/** core/dom.js:144-147 — never steal focus on a narrow or touch screen. */
export function focusOnDesktop(control: { focus: (options?: FocusOptions) => void } | null | undefined): void {
  if (!window.matchMedia('(min-width: 861px) and (pointer: fine)').matches) return;
  requestAnimationFrame(() => control?.focus({ preventScroll: true }));
}

/** Native shakes the whole field wrapper, not the bare control. */
export function shakeField(handle: FieldHandle | null): void {
  shake((handle?.control?.closest('[data-slot="field"]') as HTMLElement | null) ?? null);
}

export function AuthBackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <ShellLink href={href} className="auth-back t-caption t-muted">
      <ChevronLeftIcon aria-hidden className="ico ico--sm" />
      <span>{children}</span>
    </ShellLink>
  );
}