'use client';

/**
 * interest-drawer.tsx — birthday「参与人员」detail (community-birthday.js:147-200).
 *
 * Read-only detail + object actions, so NO draft guard (spec §4.1). The two
 * drawer→drawer paths (成员资料 / 加入黑名单) close this drawer first and let the
 * region mount the next one — the native `drawer.close(); openXDrawer(...)` order.
 * 解除黑名单 is irreversible, so it goes through `confirmAction` (Modal).
 *
 * Drawer bodies render outside FlashProvider → `notifyCommunity` relay.
 */
import { useCallback, useState, type ReactElement, type ReactNode } from 'react';
import { PROGRAM_LABEL, FREQUENCY_LABEL } from '@njuredcross/shared/warmth-console';
import { birthdayLabel } from '@njuredcross/shared/warmth-options';
import { fullDateTime, relative, text } from '@njuredcross/shared/format';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { StatusFor } from '@/components/ui/status-indicator';
import { Drawer, confirmAction, type OverlayController } from '@/components/ui/overlay';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { releaseBlacklist, releaseBlacklistByRef, type InterestRow } from '../community-api';
import { CopyableCode, DefinitionList, communityFailure, notifyCommunity } from '../community-bits';

const ShieldIcon = CONSOLE_ICONS.shield ?? FALLBACK_ICON;
const UserIcon = CONSOLE_ICONS.user ?? FALLBACK_ICON;
const RefreshIcon = CONSOLE_ICONS.refresh ?? FALLBACK_ICON;

export interface InterestDrawerProps {
  interest: InterestRow;
  onDone: () => void;
  /** Native closes this drawer, then opens the member profile for `studentId`. */
  onOpenMember: (participantRef: string) => void;
  /** Native closes this drawer, then opens the blacklist form for the same row. */
  onOpenBlacklist: (interest: InterestRow) => void;
  onOpenChange: (open: boolean) => void;
}

export function InterestDrawer({ interest, onDone, onOpenMember, onOpenBlacklist, onOpenChange }: InterestDrawerProps): ReactElement {
  const [controller, setController] = useState<OverlayController | null>(null);
  const [releasing, setReleasing] = useState(false);

  const close = useCallback(() => {
    if (controller) void controller.close();
    else onOpenChange(false);
  }, [controller, onOpenChange]);

  /** Close first, then let the region open the next drawer (no nested overlays). */
  const navigate = useCallback(
    async (next: () => void) => {
      if (controller) {
        const closed = await controller.close();
        if (!closed) return;
      } else {
        onOpenChange(false);
      }
      next();
    },
    [controller, onOpenChange],
  );

  const programLabel = PROGRAM_LABEL[interest.program] || interest.program;
  const frequencyLabel = FREQUENCY_LABEL[interest.frequency] || interest.frequency;
  const who = interest.nickname || interest.studentId || '';

  /** 解除黑名单：把成员移出黑名单，可重新加入计划。 */
  const release = useCallback(async () => {
    const confirmed = await confirmAction({
      title: '解除黑名单？',
      description: `${interest.nickname || interest.studentId} 将被移出黑名单，可以重新加入生日祝福计划。`,
      confirmLabel: '解除黑名单',
    });
    if (!confirmed) return;
    setReleasing(true);
    try {
      // A kick can leave no blacklist record; the blacklist grid releases those by
      // student id (native :770-771), so the same fallback applies here.
      if (interest.blacklistId) await releaseBlacklist(interest.blacklistId);
      else await releaseBlacklistByRef(interest.studentId ?? '');
      notifyCommunity({ tone: 'success', title: '已解除黑名单', message: who });
      setReleasing(false);
      close();
      onDone();
    } catch (caught) {
      notifyCommunity(communityFailure(caught, '操作未完成'));
    } finally {
      setReleasing(false);
    }
  }, [interest.blacklistId, interest.nickname, interest.studentId, who, close, onDone]);

  return (
    <Drawer
      open
      eyebrow={`${programLabel} · 参与人员`}
      title={interest.nickname || interest.studentId || '参与人员'}
      description={`${frequencyLabel} · ${relative(interest.submittedAt)}`}
      width={480}
      onController={setController}
      onOpenChange={onOpenChange}
      footer={
        <>
          <Button
            variant="secondary"
            size="sm"
            icon={UserIcon}
            onClick={() => void navigate(() => onOpenMember(interest.studentId ?? ''))}
          >
            成员资料
          </Button>
          <span className="flex-1" />
          <Button
            variant="secondary"
            size="sm"
            icon={RefreshIcon}
            disabled={!interest.blacklisted || releasing}
            loading={releasing}
            onClick={() => void release()}
          >
            解除黑名单
          </Button>
          <Button
            variant="danger"
            size="sm"
            icon={ShieldIcon}
            disabled={Boolean(interest.blacklisted)}
            onClick={() => void navigate(() => onOpenBlacklist(interest))}
          >
            加入黑名单
          </Button>
        </>
      }
    >
      <div className="stack-4">
        <div className="flex flex-wrap items-center gap-3">
          <StatusFor value={interest.displayStatus || interest.status} />
          <Badge tone="neutral" icon={ShieldIcon}>同意版本 v1</Badge>
        </div>
        <DefinitionList
          rows={[
            ['登记编号', <CopyableCode key="id" value={interest.id} />],
            ['项目', programLabel],
            ['真实姓名', interest.realName || '—'],
            ['显示昵称', interest.nickname || '—'],
            ['学号', interest.studentId || '—'],
            ['联系邮箱', interest.contactEmail || '—'],
            ['院系', interest.department || '—'],
            ['年级', interest.grade || '—'],
            ['性别', interest.gender || '—'],
            ['校区', text(interest.campus)],
            interest.birthdayMonthDay ? ['生日（月-日）', birthdayLabel(interest, false)] : null,
            interest.memberCode ? ['身份码', interest.memberCode] : null,
            interest.frequency ? ['接收频率', frequencyLabel] : null,
            ['登记时间', fullDateTime(interest.submittedAt)],
            interest.handledBy ? ['处理人', `${interest.handledBy} · ${fullDateTime(interest.handledAt)}`] : null,
          ] as ([string, ReactNode] | null | false)[]}
        />
        {interest.note ? (
          <div className="stack-2">
            <p className="t-label">参与者备注</p>
            <div className="content-preview t-secondary">{interest.note}</div>
          </div>
        ) : null}
        <Notice tone="info" title="加入的含义">加入即进入候选池，加入当天生效。成员撰写的内容仍需经过人工审核，并由管理员确认批次后才会由平台转达。</Notice>
        <Notice tone="warning" title="退出的含义">登记退出会立即把这个人移出候选池与发送队列，且不可被匹配预览统计。</Notice>
      </div>
    </Drawer>
  );
}