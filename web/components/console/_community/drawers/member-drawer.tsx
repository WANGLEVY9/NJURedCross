'use client';

/**
 * member-drawer.tsx — birthday「成员资料」(community-birthday.js:41-109).
 *
 * Read + blacklist form. R1/D6 landed here: a failed profile read renders an
 * `ErrorState` with retry inside the profile slot (classified cause, real retry
 * button) instead of the native warning notice — the section is never hidden.
 *
 * Guarded draft (reason + isBusy). Write success only `markSaved()` (R3/D5), and
 * busy is dropped BEFORE `close()` (overlay/draft.ts:70 refuses close while busy).
 * Drawer bodies render outside FlashProvider → `notifyCommunity` relay.
 */
import { useCallback, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { birthdayLabel } from '@njuredcross/shared/warmth-options';
import { fullDateTime } from '@njuredcross/shared/format';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { StatusFor } from '@/components/ui/status-indicator';
import { Drawer, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import type { ErrorLike } from '@/lib/api';
import { shake } from '@/lib/motion';
import { blacklistParticipant, fetchWarmthMember, type MemberRecord } from '../community-api';
import { DefinitionList, communityFailure, notifyCommunity } from '../community-bits';

const ShieldIcon = CONSOLE_ICONS.shield ?? FALLBACK_ICON;

export interface MemberDrawerProps {
  /** 学号 / 账号 / 投稿人 — whatever the caller resolved (native `ref`). */
  participantRef: string;
  onDone: () => void;
  onOpenChange: (open: boolean) => void;
}

function shakeField(handle: FieldHandle | null): void {
  const node = handle?.control?.closest('[data-slot="field"]');
  shake(node instanceof HTMLElement ? node : (handle?.control ?? null));
}

export function MemberDrawer({ participantRef, onDone, onOpenChange }: MemberDrawerProps): ReactElement {
  const [member, setMember] = useState<MemberRecord | null>(null);
  const [failure, setFailure] = useState<ErrorLike | null>(null);
  const [loading, setLoading] = useState(true);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [controller, setController] = useState<OverlayController | null>(null);
  const reasonRef = useRef<FieldHandle | null>(null);
  const sequence = useRef(0);

  const guard = useDrawerDraft(controller, {
    readExtraState: () => ({ reason }),
    isBusy: () => busyRef.current,
  });

  const close = useCallback(() => {
    if (controller) void controller.close();
    else onOpenChange(false);
  }, [controller, onOpenChange]);

  // R1: the profile read owns loading / error / retry; a retry re-runs the load.
  const load = useCallback(async () => {
    const current = ++sequence.current;
    setLoading(true);
    setFailure(null);
    try {
      const payload = await fetchWarmthMember(participantRef);
      if (current !== sequence.current) return;
      setMember(payload.member);
    } catch (caught) {
      if (current !== sequence.current) return;
      setFailure(caught as ErrorLike);
    } finally {
      if (current === sequence.current) setLoading(false);
    }
  }, [participantRef]);

  useEffect(() => {
    void load();
  }, [load]);

  const warmth = member?.warmth ?? {};
  const blacklisted = Boolean(warmth.blacklisted);
  const reported = Number(warmth.reported ?? 0);

  const blacklist = useCallback(async () => {
    if (busyRef.current || !member || blacklisted) return;
    setError(null);
    const value = reason.trim();
    if (!value) {
      setError('请填写拉黑原因');
      shakeField(reasonRef.current);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      await blacklistParticipant({ participantRef: member.accountId ?? '', reason: value });
      guard?.markSaved();
      notifyCommunity({ tone: 'success', title: '已拉黑并踢出', message: member.realName || member.username });
      busyRef.current = false;
      setBusy(false);
      close();
      onDone();
    } catch (caught) {
      notifyCommunity(communityFailure(caught, '操作未完成'));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [member, blacklisted, reason, guard, close, onDone]);

  let profile: ReactNode;
  if (loading && !member) {
    profile = <p className="t-caption">正在加载成员资料…</p>;
  } else if (failure && !member) {
    profile = <ErrorState title="成员资料无法加载" error={failure} onRetry={() => void load()} />;
  } else if (member) {
    profile = (
      <>
        <div className="flex flex-wrap items-center gap-3">
          <StatusFor value={warmth.enrollmentStatus} />
          <Badge tone={reported >= 2 ? 'warning' : 'neutral'}>{`举报 ${reported} 次`}</Badge>
          {blacklisted ? <Badge tone="error" icon={ShieldIcon}>已拉黑</Badge> : null}
        </div>
        <DefinitionList
          rows={[
            ['真实姓名', member.realName || '—'],
            ['学号', member.studentId || '—'],
            ['联系邮箱', member.email || '—'],
            ['院系', member.department || '—'],
            ['年级', member.grade || '—'],
            ['性别', member.gender || '—'],
            ['身份码', member.memberCode || '—'],
            ['生日（月-日）', birthdayLabel(warmth, false)],
            ['加入状态', warmth.enrollmentStatus],
            ['加入时间', warmth.joinedAt ? fullDateTime(warmth.joinedAt) : '—'],
            ['已通过投稿', `${Number(warmth.written ?? 0)} 条`],
            ['已收到祝福', `${Number(warmth.received ?? 0)} 条`],
            ['被举报次数', `${reported} 次`],
          ] as ([string, ReactNode] | null | false)[]}
        />
        {blacklisted ? (
          <Notice tone="warning" title="黑名单">{`该成员已被拉黑：${warmth.blacklistReason || '—'}`}</Notice>
        ) : null}
        {failure ? <ErrorState title="成员资料无法加载" error={failure} onRetry={() => void load()} /> : null}
      </>
    );
  } else {
    profile = <p className="t-caption">正在加载成员资料…</p>;
  }

  return (
    <Drawer
      open
      eyebrow="温暖连接 · 成员资料"
      title="成员资料"
      description="来自平台账号与温暖连接记录；不含身份证、银行卡等敏感字段。"
      width={520}
      onController={setController}
      onOpenChange={onOpenChange}
      footer={
        <>
          <span className="flex-1" />
          <Button variant="ghost" onClick={close} disabled={busy}>关闭</Button>
          <Button variant="danger" icon={ShieldIcon} loading={busy} disabled={blacklisted} onClick={() => void blacklist()}>
            拉黑并踢出
          </Button>
        </>
      }
    >
      <div className="stack-4">
        <div className="stack-4" aria-busy={loading || undefined} data-slot="member-profile">
          {profile}
        </div>
        <Field
          ref={reasonRef}
          label="拉黑原因（需要拉黑时填写）"
          name="memberBlacklistReason"
          multiline
          rows={2}
          maxLength={500}
          placeholder="例如：多次发布不当内容或骚扰他人。"
          value={reason}
          error={error}
          onInput={(event) => setReason(event.target.value)}
        />
      </div>
    </Drawer>
  );
}