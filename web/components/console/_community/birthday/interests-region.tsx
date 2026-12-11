'use client';

/**
 * interests-region.tsx — birthday「参与人员」(community-birthday.js:646-799).
 *
 * The shell owns the region controller (`Promise.all([interests, warmthBlacklist])`,
 * native :650) and the todo debounce; this region owns the client-side bucketing.
 *
 * Frozen semantics kept here:
 *  - bucket key = `String(displayStatus || status || '')` ∈ {正常, 已退出, 已拉黑};
 *    blacklist rows join `entry.id ↔ row.blacklistId`, fall back to
 *    「已踢出计划；暂无拉黑原因记录」 and mark `kickedOnly = !row.blacklistId`;
 *  - `interestsView` switch = patchQuery + `redraw()` (NO refetch, §2.4);
 *  - forged `?interestsView=` falls back to normal;
 *  - grid search/sort persist through `tableStateOptions`
 *    (`communityMembers_${view}`, clearTargets interest/submission, §4.4);
 *  - one-shot `?interest=` deep link consumed when rows arrive (§2.4);
 *  - write success → `reload()` + `scheduleTodos()` (native reloadAll, :652).
 *
 * birthday Segmented controls are radiogroups (§6.2 a11y divergence from legacy).
 */
import { useCallback, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { PROGRAM_LABEL } from '@njuredcross/shared/warmth-console';
import { relative, text } from '@njuredcross/shared/format';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { MetricRow } from '@/components/ui/metric';
import { Notice } from '@/components/ui/notice';
import { Segmented } from '@/components/ui/segmented';
import { SkeletonMetrics, SkeletonRows } from '@/components/ui/skeleton';
import { StatusFor } from '@/components/ui/status-indicator';
import { SummaryMetric } from '@/components/ui/async-region';
import { confirmAction } from '@/components/ui/overlay';
import { ConsoleLink } from '@/components/console/console-link';
import { useFlash } from '@/components/console/flash';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { cn } from '@/lib/cn';
import { tableStateOptions } from '@/lib/table-state';
import { releaseBlacklist, releaseBlacklistByRef, type InterestRow } from '../community-api';
import { CommunityRegion, communityFailure, patchQuery } from '../community-bits';
import { BlacklistDrawer } from '../drawers/blacklist-drawer';
import { InterestDrawer } from '../drawers/interest-drawer';
import { MemberDrawer } from '../drawers/member-drawer';
import type { InterestsData, InterestsRegionProps } from './region-contract';

const ShieldIcon = CONSOLE_ICONS.shield ?? FALLBACK_ICON;
const LockIcon = CONSOLE_ICONS.lock ?? FALLBACK_ICON;
const RefreshIcon = CONSOLE_ICONS.refresh ?? FALLBACK_ICON;
const HandshakeIcon = CONSOLE_ICONS.handshake ?? FALLBACK_ICON;
const ArrowRightIcon = CONSOLE_ICONS.arrowRight ?? FALLBACK_ICON;
const ExternalIcon = CONSOLE_ICONS.external ?? FALLBACK_ICON;

type InterestsView = 'normal' | 'withdrawn' | 'blacklist';

/** Native :641-644 — anything else (including a forged value) lands on normal. */
function normalizeInterestsView(value: string | null): InterestsView {
  return value === 'withdrawn' || value === 'blacklist' ? value : 'normal';
}

/** One row shape for all three buckets, so a single grid renders every view. */
interface MemberRow extends InterestRow {
  reason?: string;
  blacklistRecordId?: string;
  kickedOnly?: boolean;
  createdAt?: string;
}

function displayStatusOf(row: InterestRow): string {
  return String(row.displayStatus || row.status || '');
}

/** Native :653-673 — client-side buckets over the already loaded payload. */
function splitInterests(data: InterestsData): {
  all: InterestRow[];
  normalRows: MemberRow[];
  withdrawnRows: MemberRow[];
  blacklistRows: MemberRow[];
} {
  const all = data.interests.interests || [];
  const entries = data.blacklist?.entries || [];
  const entryByRecordId = new Map(entries.map((entry) => [String(entry.id || ''), entry]));
  const blacklistRows: MemberRow[] = all
    .filter((row) => displayStatusOf(row) === '已拉黑')
    .map((row) => {
      const entry = entryByRecordId.get(String(row.blacklistId || '')) || null;
      return {
        ...row,
        reason: entry?.reason || '已踢出计划；暂无拉黑原因记录',
        handledBy: entry?.handledBy || row.handledBy || '',
        createdAt: entry?.createdAt || row.handledAt || row.submittedAt,
        blacklistRecordId: String(row.blacklistId || ''),
        kickedOnly: !row.blacklistId,
      };
    });
  return {
    all,
    normalRows: all.filter((row) => displayStatusOf(row) === '正常'),
    withdrawnRows: all.filter((row) => displayStatusOf(row) === '已退出'),
    blacklistRows,
  };
}

const MEMBER_COLUMNS: DataTableColumn<MemberRow>[] = [
  { key: 'realName', label: '姓名 / 昵称', strong: true, render: (row) => <span>{row.realName || row.nickname || '—'}</span> },
  { key: 'studentId', label: '学号', render: (row) => <span className="t-data">{row.studentId || '—'}</span> },
  { key: 'program', label: '项目', render: (row) => <Badge tone="accent">{PROGRAM_LABEL[row.program] || row.program}</Badge> },
  {
    key: 'department',
    label: '院系 / 年级',
    render: (row) => <span className="t-caption">{[row.department, row.grade].filter(Boolean).join(' · ') || '—'}</span>,
  },
  { key: 'campus', label: '校区', render: (row) => <span className="t-caption">{text(row.campus)}</span> },
  { key: 'contactEmail', label: '联系邮箱', render: (row) => <span className="t-caption">{row.contactEmail || '—'}</span> },
  { key: 'status', label: '状态', sortable: false, render: (row) => <StatusFor value={displayStatusOf(row)} /> },
  { key: 'submittedAt', label: '登记时间', render: (row) => <span className="t-caption">{relative(row.submittedAt)}</span> },
];

const BLACKLIST_COLUMNS: DataTableColumn<MemberRow>[] = [
  { key: 'realName', label: '姓名', strong: true, render: (row) => <span>{row.realName || row.nickname || '—'}</span> },
  { key: 'studentId', label: '学号', render: (row) => <span className="t-data">{row.studentId || '—'}</span> },
  { key: 'reason', label: '拉黑原因', strong: true, render: (row) => <span className="t-secondary line-clamp-2">{row.reason || '—'}</span> },
  { key: 'handledBy', label: '操作人', render: (row) => <span className="t-caption">{row.handledBy || '—'}</span> },
  { key: 'createdAt', label: '拉黑时间', render: (row) => <span className="t-caption">{relative(row.createdAt)}</span> },
];

const MEMBER_SORT_KEYS = MEMBER_COLUMNS.filter((column) => column.sortable !== false).map((column) => column.key);
const BLACKLIST_SORT_KEYS = BLACKLIST_COLUMNS.filter((column) => column.sortable !== false).map((column) => column.key);

export function InterestsRegion({ region, scheduleTodos }: InterestsRegionProps): ReactElement {
  const { data: payload, reload, redraw } = region;
  const { notify } = useFlash();
  const searchParams = useSearchParams();
  const [view, setView] = useState<InterestsView>(() => normalizeInterestsView(searchParams.get('interestsView')));
  const [interestTarget, setInterestTarget] = useState<MemberRow | null>(null);
  const [blacklistTarget, setBlacklistTarget] = useState<MemberRow | null>(null);
  const [memberTarget, setMemberTarget] = useState<string | null>(null);
  const targetHandled = useRef(false);

  /** Native reloadAll (:652): reload the pair, then debounce the todo badge. */
  const reloadAll = useCallback(() => {
    void reload();
    scheduleTodos();
  }, [reload, scheduleTodos]);

  // One-shot deep link (?interest=), consumed once the rows arrive (legacy:494-513).
  useEffect(() => {
    if (targetHandled.current) return;
    if (!searchParams.has('interest')) return;
    const rows = payload?.interests.interests;
    if (!rows) return;
    targetHandled.current = true;
    const id = searchParams.get('interest')?.trim();
    const program = searchParams.get('program');
    const target = id ? rows.find((row) => row.id === id && (!program || row.program === program)) : null;
    if (!target) {
      notify({ tone: 'warning', title: '当前列表未找到对应记录', message: '记录可能已变化，或你暂时没有查看权限。' });
      return;
    }
    setInterestTarget(target);
  }, [payload, searchParams, notify]);

  const switchView = useCallback(
    (value: string) => {
      const next = normalizeInterestsView(value);
      setView(next);
      targetHandled.current = true;
      patchQuery({ interestsView: next, interest: null, submission: null });
      redraw();
    },
    [redraw],
  );

  const openMember = useCallback((participantRef: string) => setMemberTarget(participantRef), []);
  const openBlacklist = useCallback((row: MemberRow) => setBlacklistTarget(row), []);

  /** 解除拉黑（黑名单视图行内动作，native :751-778）。 */
  const releaseRow = useCallback(
    async (row: MemberRow) => {
      const label = row.studentId || '该成员';
      const confirmed = await confirmAction({
        title: '解除拉黑？',
        description: row.kickedOnly
          ? `${label} 当前为已踢出状态；解除后将恢复为已确认并重新加入生日祝福计划。`
          : `${label} 将可以重新加入生日祝福计划。`,
        confirmLabel: '解除拉黑',
      });
      if (!confirmed) return;
      try {
        if (row.blacklistRecordId) await releaseBlacklist(row.blacklistRecordId);
        else await releaseBlacklistByRef(row.studentId ?? '');
        notify({ tone: 'success', title: '已解除拉黑', message: row.studentId || '' });
        reloadAll();
      } catch (caught) {
        notify(communityFailure(caught, '操作未完成'));
      }
    },
    [notify, reloadAll],
  );

  return (
    <>
      <CommunityRegion
        region={region}
        errorTitle="参与人员无法加载"
        skeleton={
          <div className="stack-6">
            <SkeletonMetrics count={4} />
            <SkeletonRows count={6} />
          </div>
        }
      >
        {(data) => {
          const { all, normalRows, withdrawnRows, blacklistRows } = splitInterests(data);
          const isBlacklistView = view === 'blacklist';
          const isWithdrawnView = view === 'withdrawn';
          const rows = isBlacklistView ? blacklistRows : isWithdrawnView ? withdrawnRows : normalRows;
          const tableState = tableStateOptions({
            prefix: `communityMembers_${view}`,
            sortKeys: isBlacklistView ? BLACKLIST_SORT_KEYS : MEMBER_SORT_KEYS,
            clearTargets: ['interest', 'submission'],
          });
          const empty: ReactNode = isBlacklistView ? (
            <EmptyState icon={ShieldIcon} title="黑名单为空" description="在上方「正常成员」里拉黑成员后，记录会出现在这里；可随时解除。" />
          ) : isWithdrawnView ? (
            <EmptyState icon={ArrowRightIcon} title="没有已退出成员" description="成员在公众端退出后，会保留登记记录并出现在这里。" />
          ) : (
            <EmptyState
              icon={HandshakeIcon}
              title="还没有正常成员"
              description="同学在公众端「温暖连接」页面自愿加入后即登记在这里，加入当天生效；平台不会代替任何人加入。"
              actions={
                <ConsoleLink href="/warmth" data-slot="button" className={cn(buttonVariants({ variant: 'secondary' }))}>
                  <span>查看公众端页面</span>
                  <ExternalIcon aria-hidden className="size-4" />
                </ConsoleLink>
              }
            />
          );
          return (
            <div className="stack-4">
              <MetricRow columns={4}>
                <SummaryMetric label="登记总数" value={all.length} unit="人" />
                <SummaryMetric label="正常" value={normalRows.length} unit="人" />
                <SummaryMetric label="已退出" value={withdrawnRows.length} unit="人" />
                <SummaryMetric label="黑名单人数" value={blacklistRows.length} unit="人" tone={blacklistRows.length ? 'warning' : ''} />
              </MetricRow>
              <DataTable
                key={view}
                columns={isBlacklistView ? BLACKLIST_COLUMNS : MEMBER_COLUMNS}
                rows={rows}
                getKey={(row) => row.id}
                searchPlaceholder={isBlacklistView ? '搜索姓名、学号或原因' : '搜索姓名、学号、项目或邮箱'}
                countLabel={(count) => `${count} ${isBlacklistView ? '条黑名单记录' : isWithdrawnView ? '位已退出成员' : '位正常成员'}`}
                empty={empty}
                actions={
                  <Segmented
                    items={[
                      { value: 'normal', label: `正常成员（${normalRows.length}）` },
                      { value: 'withdrawn', label: `已退出（${withdrawnRows.length}）` },
                      { value: 'blacklist', label: `黑名单（${blacklistRows.length}）` },
                    ]}
                    value={view}
                    ariaLabel="参与人员视图"
                    role="radiogroup"
                    onChange={switchView}
                  />
                }
                onRowClick={(row) => (isBlacklistView ? openMember(row.studentId ?? '') : setInterestTarget(row))}
                buildRowAction={(row) =>
                  isBlacklistView ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={RefreshIcon}
                      disabled={!row.blacklistRecordId && !row.studentId}
                      onClick={() => releaseRow(row)}
                    >
                      解除拉黑
                    </Button>
                  ) : (
                    <Button variant="danger" size="sm" icon={ShieldIcon} onClick={() => openBlacklist(row)}>
                      拉黑
                    </Button>
                  )
                }
                {...tableState}
              />
              <Notice tone="neutral" icon={isBlacklistView ? ShieldIcon : LockIcon}>
                {isBlacklistView
                  ? '黑名单包含已拉黑和直接踢出的成员；解除后会恢复为已确认。'
                  : isWithdrawnView
                    ? '已退出成员仍保留登记记录，可重新加入或由管理员拉黑。'
                    : '加入计划、投稿审核和祝福送达是不同状态；实际送达情况请查看投递记录。'}
              </Notice>
            </div>
          );
        }}
      </CommunityRegion>

      {interestTarget ? (
        <InterestDrawer
          interest={interestTarget}
          onDone={reloadAll}
          onOpenMember={openMember}
          onOpenBlacklist={openBlacklist}
          onOpenChange={(open) => {
            if (!open) setInterestTarget(null);
          }}
        />
      ) : null}
      {blacklistTarget ? (
        <BlacklistDrawer
          interest={blacklistTarget}
          onDone={reloadAll}
          onOpenChange={(open) => {
            if (!open) setBlacklistTarget(null);
          }}
        />
      ) : null}
      {memberTarget !== null ? (
        <MemberDrawer
          participantRef={memberTarget}
          onDone={reloadAll}
          onOpenChange={(open) => {
            if (!open) setMemberTarget(null);
          }}
        />
      ) : null}
    </>
  );
}