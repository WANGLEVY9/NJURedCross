'use client';

/**
 * pilot-region.tsx — birthday「我的参与」（C 切片独占）。
 *
 * 逐字移植 `public/app/console/pages/community-birthday.js:1225-1294`：
 * 管理员自己的参与记录。退出走**公众端** P2 `withdrawWarmthInterest(entry.id)`
 * （不是 legacy 的 W10 consent 模型，§3.3 双模型不合并）；只有
 * ACTIVE_ENROLLMENT_STATUSES（待人工确认 / 已确认）才显示退出按钮。
 *
 * 加入走本切片的 join-drawer（P1，与公众端同一套登记逻辑）。
 * 写成功后 region.reload() + scheduleTodos()（壳的 1500ms 防抖；原生此处只 reload，
 * 多一次防抖待办刷新是本轮统一的写后契约，不改业务数据）。
 */
import { useCallback, useState } from 'react';
import { relative } from '@njuredcross/shared/format';
import { birthdayLabel } from '@njuredcross/shared/warmth-options';
import { ACTIVE_ENROLLMENT_STATUSES, FREQUENCY_LABEL, PROGRAM_LABEL } from '@njuredcross/shared/warmth-console';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { MetricRow } from '@/components/ui/metric';
import { StatusIndicator } from '@/components/ui/status-indicator';
import { SummaryMetric } from '@/components/ui/async-region';
import { SkeletonRows } from '@/components/ui/skeleton';
import { confirmAction } from '@/components/ui/overlay';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { withdrawWarmthInterest, type EnrollmentEntry } from '../community-api';
import { CommunityRegion, communityFailure, notifyCommunity } from '../community-bits';
import { JoinDrawer } from '../drawers/join-drawer';
import type { PilotRegionProps } from './region-contract';

const CloseIcon = CONSOLE_ICONS.close ?? FALLBACK_ICON;
const HeartIcon = CONSOLE_ICONS.heart ?? FALLBACK_ICON;
const SparkleIcon = CONSOLE_ICONS.sparkle ?? FALLBACK_ICON;
const HandshakeIcon = CONSOLE_ICONS.handshake ?? FALLBACK_ICON;
const PlusIcon = CONSOLE_ICONS.plus ?? FALLBACK_ICON;

/** 原生 :1258 的 tone 映射。 */
function enrollmentTone(status?: string): 'success' | 'neutral' | 'warning' {
  if (status === '已确认') return 'success';
  if (status === '已退出' || status === '已踢出') return 'neutral';
  return 'warning';
}

/** 原生 :1251-1256 的说明行（生日 / 频率 / 校区 / 更新时间）。 */
function entryCaption(entry: EnrollmentEntry): string {
  return [
    entry.program === 'birthday' && entry.birthdayMonthDay ? `生日 ${birthdayLabel(entry, false)}` : '',
    entry.program !== 'birthday' && entry.frequency ? FREQUENCY_LABEL[entry.frequency] || entry.frequency : '',
    entry.campus,
    entry.submittedAt ? `更新于 ${relative(entry.submittedAt)}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

export function PilotRegion({ region, scheduleTodos }: PilotRegionProps) {
  const { reload } = region;
  const [joinOpen, setJoinOpen] = useState(false);

  const onDone = useCallback(() => {
    void reload();
    scheduleTodos();
  }, [reload, scheduleTodos]);

  const withdraw = useCallback(
    async (entry: EnrollmentEntry) => {
      const confirmed = await confirmAction({
        title: `退出${PROGRAM_LABEL[entry.program] || entry.program}？`,
        description: '退出后不会再进入匹配与发送队列。你随时可以重新加入。',
        confirmLabel: '退出项目',
        tone: 'danger',
      });
      if (!confirmed) return;
      try {
        await withdrawWarmthInterest(entry.id);
        notifyCommunity({ tone: 'success', title: '已退出项目' });
        onDone();
      } catch (error) {
        notifyCommunity(communityFailure(error, '退出未完成'));
      }
    },
    [onDone],
  );

  return (
    <>
      <CommunityRegion region={region} errorTitle="试点状态无法加载" skeleton={<SkeletonRows count={3} />}>
        {(payload) => (
          <div className="stack-4">
            <MetricRow columns={2}>
              <SummaryMetric label="当前有效同意" value={payload.stats.active} unit="条" />
              <SummaryMetric label="我参与的项目" value={payload.stats.currentUserActive} unit="个" />
            </MetricRow>
            {payload.current.length ? (
              <div className="stack-3">
                {payload.current.map((entry) => (
                  <div key={entry.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-surface p-4">
                    <span className="flex-none text-muted">
                      {entry.program === 'birthday' ? <SparkleIcon aria-hidden className="size-6" /> : <HandshakeIcon aria-hidden className="size-6" />}
                    </span>
                    <div className="stack-1 min-w-0 flex-1">
                      <b className="t-secondary t-strong">{PROGRAM_LABEL[entry.program] || entry.program}</b>
                      <p className="t-caption">{entryCaption(entry)}</p>
                    </div>
                    <StatusIndicator label={entry.status || '未知'} tone={enrollmentTone(entry.status)} />
                    {ACTIVE_ENROLLMENT_STATUSES.includes(entry.status ?? '') ? (
                      <Button variant="danger" size="sm" icon={CloseIcon} onClick={() => void withdraw(entry)}>退出项目</Button>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                icon={HeartIcon}
                title="你还没有参加任何温暖连接项目"
                description="管理员也可以作为普通参与者加入，用来验证登记、审核与退出流程是否顺畅。"
                actions={<Button variant="primary" icon={PlusIcon} onClick={() => setJoinOpen(true)}>加入项目</Button>}
              />
            )}
            {payload.current.length ? (
              <Button variant="secondary" icon={PlusIcon} onClick={() => setJoinOpen(true)}>加入另一个项目</Button>
            ) : null}
          </div>
        )}
      </CommunityRegion>

      {joinOpen ? (
        <JoinDrawer
          onDone={onDone}
          onOpenChange={(open) => {
            if (!open) setJoinOpen(false);
          }}
        />
      ) : null}
    </>
  );
}