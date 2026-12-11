'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { missingProfileFields } from '../../../public/app/shared/profile-completeness.js';
import { Button, buttonVariants } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { getSessionState, onSessionChange, request } from '@/lib/api';
import { cn } from '@/lib/cn';
import { ShellLink } from './shell-link';

interface AccountPayload {
  account?: Record<string, unknown>;
  profileMapping?: { readonly?: Record<string, unknown> };
}

type Reminder = { kind: 'missing'; missing: string[] } | { kind: 'failed' } | null;

/** focus and visibilitychange usually fire together; one refetch per 800ms. */
const MERGE_WINDOW_MS = 800;

export function ProfileReminder() {
  const [reminder, setReminder] = useState<Reminder>(null);
  const sequence = useRef(0);

  const refresh = useCallback(async () => {
    const ticket = ++sequence.current;
    if (!getSessionState().authenticated) {
      setReminder(null);
      return;
    }
    setReminder(null);
    try {
      const payload = await request<AccountPayload>('/api/auth/account');
      // A newer refresh or a signed-out session makes this response stale.
      if (ticket !== sequence.current || !getSessionState().authenticated) return;
      const readonly = payload.profileMapping?.readonly;
      const source = payload.account ?? {};
      const account = readonly && Object.hasOwn(readonly, 'firstAid') ? { ...source, certificate: readonly.firstAid } : source;
      const missing = missingProfileFields(account) as string[];
      setReminder(missing.length ? { kind: 'missing', missing } : null);
    } catch {
      if (ticket === sequence.current && getSessionState().authenticated) setReminder({ kind: 'failed' });
    }
  }, []);

  useEffect(() => {
    const offSession = onSessionChange(() => void refresh());
    void refresh();

    const onUpdated = () => void refresh();
    let refreshedAt = 0;
    const refreshNow = () => {
      if (document.hidden) return;
      const stamp = Date.now();
      if (stamp - refreshedAt < MERGE_WINDOW_MS) return;
      refreshedAt = stamp;
      void refresh();
    };
    window.addEventListener('account-profile-updated', onUpdated);
    window.addEventListener('focus', refreshNow);
    document.addEventListener('visibilitychange', refreshNow);
    return () => {
      offSession();
      window.removeEventListener('account-profile-updated', onUpdated);
      window.removeEventListener('focus', refreshNow);
      document.removeEventListener('visibilitychange', refreshNow);
    };
  }, [refresh]);

  return (
    <div className="portal-profile-reminder shell-container" role="status">
      {reminder?.kind === 'missing' ? (
        <>
          <Notice tone="error">报名资料尚未完整：{reminder.missing.join('、')}</Notice>
          <ShellLink href="/me?view=profile" className={cn(buttonVariants({ size: 'sm' }))}>
            去补全资料
          </ShellLink>
          <Button size="sm" onClick={() => refresh()}>
            重新核对资料
          </Button>
        </>
      ) : reminder?.kind === 'failed' ? (
        <>
          <Notice tone="neutral">个人资料暂时无法读取。</Notice>
          <Button size="sm" onClick={() => refresh()}>
            重新读取资料
          </Button>
        </>
      ) : null}
    </div>
  );
}