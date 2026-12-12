'use client';

/**
 * morning-view.tsx —「温暖连接 · 早安晚安」管理端 (console/pages/morning.js:566-942).
 *
 * The shell owns what the native `morningAdminPage` closure owned: three lazy
 * regions, the review status filter, the member subview, and `selectedReviewIds`
 * (page-level, so a selection survives a view switch — native :567).
 *
 * Native semantics kept verbatim:
 *  - `?status=` must be one of the five card statuses, `?view=` one of
 *    review/invitations/members; anything else falls back to 待审核 / review (:568-573);
 *  - the review queue merges two sources: 已退出 asks for NO revisions at all,
 *    已发布 maps to revision 已通过, and the other three statuses pass through
 *    (:616-621). Stats add revision counts into pending/published/returned/rejected;
 *    已退出 comes from cards only (:626-632);
 *  - batch approval only under 待审核, sequential writes, then a FULL reload plus
 *    refreshTodos (:648-658) — morning has no incremental override map;
 *  - the members subview control sits in the grid toolbar (`actions:[memberViewControl]`,
 *    :843/:889). Native also appends the same node to a row above the region, which
 *    DOM-moves it into the toolbar and leaves that row empty; this port renders it once.
 *
 * Ordering constraint: `useAsyncRegion` refreshes its loadRef inside an effect
 * (async-region.tsx:61), so a status/subview switch reloads from an effect declared
 * AFTER the hooks — never synchronously in the change handler.
 *
 * Deliberate divergences (reported in the handoff): `?status=` / `?view=` are written
 * back through patchQuery and grid search/sort persists through tableStateOptions;
 * native morning.js did neither. Defaults are never written to the URL.
 *
 * Mail: review writes return a `notification` envelope that native ignores. Only
 * `payload.message` is toasted — a delivery outcome is never inferred.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useSearchParams } from 'next/navigation';
import { relative } from '@njuredcross/shared/format';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { MetricRow } from '@/components/ui/metric';
import { Notice } from '@/components/ui/notice';
import { PageHead } from '@/components/ui/panel';
import { Segmented } from '@/components/ui/segmented';
import { SkeletonMetrics, SkeletonRows } from '@/components/ui/skeleton';
import { StatusFor } from '@/components/ui/status-indicator';
import { ReloadAction, SummaryMetric, useAsyncRegion, type AsyncRegionController } from '@/components/ui/async-region';
import { confirmAction } from '@/components/ui/overlay';
import { useConsoleChrome } from '@/components/console/chrome';
import { useFlash } from '@/components/console/flash';
import { ConsoleLink } from '@/components/console/console-link';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { cn } from '@/lib/cn';
import { observePageResources } from '@/lib/telemetry';
import { tableStateOptions } from '@/lib/table-state';
import {
  BLACKLIST_STATUS,
  CARD_STATUS,
  REVISION_STATUS,
  fetchMorningBlacklist,
  fetchMorningCards,
  fetchMorningInvitations,
  fetchMorningMembers,
  fetchMorningRevisions,
  releaseMorningBlacklist,
  reviewMorningCard,
  reviewMorningRevision,
  type CardStatus,
  type MorningBlacklistPayload,
  type MorningBlacklistRow,
  type MorningInvitationRow,
  type MorningInvitationsPayload,
  type MorningMemberRow,
  type MorningMembersPayload,
  type MorningRevisionsPayload,
} from './morning-api';
import { CommunityRegion, bindCommunityFlash, communityFailure, patchQuery, useCommunityPaint } from './community-bits';
import { CommunityNav } from './community-nav';
import {
  CARD_STATUS_ITEMS,
  MEMBER_VIEW_ITEMS,
  MORNING_STATUS_SLUG,
  MORNING_VIEW_ITEMS,
  TagBadges,
  normalizeMorningStatus,
  normalizeMorningView,
  type MemberView,
  type MorningViewKey,
} from './morning-bits';
import {
  MorningBlacklistDrawer,
  MorningCardReviewDrawer,
  MorningMemberDrawer,
  MorningRevisionDrawer,
  type MorningBlacklistTarget,
} from './morning-drawer';
import { BATCH_PENDING_STATUS, BatchToolbar } from './birthday/batch-toolbar';

const ExternalIcon = CONSOLE_ICONS.external ?? FALLBACK_ICON;
const ShieldIcon = CONSOLE_ICONS.shield ?? FALLBACK_ICON;
const CheckIcon = CONSOLE_ICONS.check ?? FALLBACK_ICON;
const SearchIcon = CONSOLE_ICONS.search ?? FALLBACK_ICON;
const InboxIcon = CONSOLE_ICONS.inbox ?? FALLBACK_ICON;
const HandshakeIcon = CONSOLE_ICONS.handshake ?? FALLBACK_ICON;
const SendIcon = CONSOLE_ICONS.send ?? FALLBACK_ICON;
const UsersIcon = CONSOLE_ICONS.users ?? FALLBACK_ICON;
const EyeIcon = CONSOLE_ICONS.eye ?? FALLBACK_ICON;
const RefreshIcon = CONSOLE_ICONS.refresh ?? FALLBACK_ICON;

/* --------------------------------------------------------------------------
   Review queue — cards + revisions merged into one grid (native :615-639)
   -------------------------------------------------------------------------- */

interface MorningReviewRow {
  id: string;
  reviewType: 'card' | 'revision';
  /** Revisions only; the server requires it on every revision write. */
  version?: number;
  cardId?: string;
  nickname?: string;
  realName?: string;
  campus?: string;
  interestTags?: string[];
  status: string;
  submittedAt?: string | null;
  reviewedBy?: string;
}

interface MorningReviewStats {
  pending: number;
  published: number;
  returned: number;
  rejected: number;
  exited: number;
}

interface MorningReviewData {
  stats: MorningReviewStats;
  cards: MorningReviewRow[];
}

interface MorningMembersData {
  members: MorningMembersPayload;
  blacklist: MorningBlacklistPayload;
}

/** 已退出 is absent on purpose: that status issues zero revision requests. */
const REVISION_MIRROR: Partial<Record<CardStatus, string>> = {
  [CARD_STATUS.PUBLISHED]: REVISION_STATUS.APPROVED,
  [CARD_STATUS.PENDING]: REVISION_STATUS.PENDING,
  [CARD_STATUS.RETURNED]: REVISION_STATUS.RETURNED,
  [CARD_STATUS.REJECTED]: REVISION_STATUS.REJECTED,
};

const EMPTY_REVIEW_ROWS: MorningReviewRow[] = [];
const EMPTY_INVITATION_ROWS: MorningInvitationRow[] = [];
const EMPTY_MEMBER_ROWS: MorningMemberRow[] = [];
const EMPTY_BLACKLIST_ROWS: MorningBlacklistRow[] = [];
const EMPTY_STATS: MorningReviewStats = { pending: 0, published: 0, returned: 0, rejected: 0, exited: 0 };
const NO_REVISIONS: MorningRevisionsPayload = { ok: true, revisions: [], stats: {} };

const REVIEW_COLUMNS: DataTableColumn<MorningReviewRow>[] = [
  { key: 'id', label: '记录编号', mono: true, render: (row) => <code className="t-data">{row.id}</code> },
  {
    key: 'reviewType',
    label: '申请类型',
    render: (row) => (
      <Badge tone={row.reviewType === 'revision' ? 'accent' : 'neutral'}>
        {row.reviewType === 'revision' ? '资料更新' : '首次报名'}
      </Badge>
    ),
  },
  { key: 'nickname', label: '昵称', strong: true, render: (row) => <span>{row.nickname || row.realName || row.id}</span> },
  { key: 'campus', label: '校区', render: (row) => <Badge tone="accent">{row.campus || '—'}</Badge> },
  {
    key: 'interestTags',
    label: '兴趣标签',
    value: (row) => (row.interestTags ?? []).join('、'),
    render: (row) => <TagBadges tags={row.interestTags} />,
  },
  { key: 'status', label: '审核状态', sortable: false, render: (row) => <StatusFor value={row.status} /> },
  { key: 'submittedAt', label: '提交时间', render: (row) => <span className="t-caption">{relative(row.submittedAt)}</span> },
  { key: 'reviewedBy', label: '审核人', render: (row) => <span className="t-caption">{row.reviewedBy || '—'}</span> },
];

const REVIEW_SEARCH_KEYS = ['id', 'cardId', 'nickname', 'realName', 'campus', 'interestTags', 'reviewType'];
const REVIEW_SORT_KEYS = ['id', 'reviewType', 'nickname', 'campus', 'interestTags', 'submittedAt', 'reviewedBy'];

const INVITATION_COLUMNS: DataTableColumn<MorningInvitationRow>[] = [
  { key: 'id', label: '邀约编号', mono: true, render: (row) => <code className="t-data">{row.id}</code> },
  { key: 'inviterNickname', label: '发起人', strong: true },
  { key: 'recipientNickname', label: '收件人', strong: true },
  { key: 'inviterCampus', label: '校区', render: (row) => <Badge tone="accent">{row.inviterCampus || '—'}</Badge> },
  { key: 'status', label: '状态', sortable: false, render: (row) => <StatusFor value={row.status} /> },
  { key: 'message', label: '邀约附言', render: (row) => <span className="t-secondary line-clamp-2">{row.message || '未填写'}</span> },
  { key: 'createdAt', label: '发出时间', render: (row) => <span className="t-caption">{row.createdAt ? relative(row.createdAt) : '—'}</span> },
  { key: 'feedbackAt', label: '反馈时间', render: (row) => <span className="t-caption">{row.feedbackAt ? relative(row.feedbackAt) : '—'}</span> },
];

const INVITATION_SEARCH_KEYS = ['id', 'inviterNickname', 'recipientNickname', 'inviterCampus', 'status', 'message'];
const INVITATION_SORT_KEYS = ['id', 'inviterNickname', 'recipientNickname', 'inviterCampus', 'message', 'createdAt', 'feedbackAt'];

const MEMBER_COLUMNS: DataTableColumn<MorningMemberRow>[] = [
  { key: 'nickname', label: '昵称', strong: true },
  { key: 'realName', label: '真实姓名', render: (row) => <span>{row.realName || '—'}</span> },
  { key: 'studentId', label: '学号', render: (row) => <span className="t-data">{row.studentId || '—'}</span> },
  { key: 'campus', label: '校区', render: (row) => <Badge tone="accent">{row.campus || '—'}</Badge> },
  {
    key: 'interestTags',
    label: '兴趣标签',
    value: (row) => (row.interestTags ?? []).join('、'),
    render: (row) => <TagBadges tags={row.interestTags} />,
  },
  { key: 'status', label: '名片状态', sortable: false, render: (row) => <StatusFor value={row.status} /> },
  {
    key: 'blacklisted',
    label: '黑名单',
    sortable: false,
    render: (row) => (row.blacklisted ? <Badge tone="error" icon={ShieldIcon}>已拉黑</Badge> : <Badge tone="success">正常</Badge>),
  },
  { key: 'publishedAt', label: '发布时间', render: (row) => <span className="t-caption">{row.publishedAt ? relative(row.publishedAt) : '—'}</span> },
];

const MEMBER_SEARCH_KEYS = ['nickname', 'realName', 'studentId', 'campus', 'interestTags'];
const MEMBER_SORT_KEYS = ['nickname', 'realName', 'studentId', 'campus', 'interestTags', 'publishedAt'];

const BLACKLIST_COLUMNS: DataTableColumn<MorningBlacklistRow>[] = [
  { key: 'realName', label: '姓名', strong: true, render: (row) => <span>{row.realName || row.nickname || '—'}</span> },
  { key: 'studentId', label: '学号', render: (row) => <span className="t-data">{row.studentId || '—'}</span> },
  { key: 'accountId', label: '账号', mono: true },
  { key: 'reason', label: '拉黑原因', render: (row) => <span className="t-secondary line-clamp-2">{row.reason}</span> },
  { key: 'source', label: '来源', render: (row) => <Badge tone="neutral">{row.source || '控制台'}</Badge> },
  { key: 'operator', label: '操作人' },
  { key: 'createdAt', label: '拉黑时间', render: (row) => <span className="t-caption">{relative(row.createdAt)}</span> },
  { key: 'status', label: '状态', sortable: false, render: (row) => <StatusFor value={row.status} /> },
];

const BLACKLIST_SEARCH_KEYS = ['realName', 'nickname', 'studentId', 'accountId', 'reason'];
const BLACKLIST_SORT_KEYS = ['realName', 'studentId', 'accountId', 'reason', 'source', 'operator', 'createdAt'];

/* --------------------------------------------------------------------------
   名片审核 — native region (:611-736)
   -------------------------------------------------------------------------- */

interface MorningReviewRegionProps {
  region: AsyncRegionController<MorningReviewData>;
  status: CardStatus;
  rows: MorningReviewRow[];
  selectedIds: ReadonlySet<string>;
  onSelectedChange: (next: ReadonlySet<string>) => void;
  onStatusChange: (next: CardStatus) => void;
  onOpenRow: (row: MorningReviewRow) => void;
  onApproveRow: (row: MorningReviewRow) => Promise<void>;
  onBatchApprove: (row: MorningReviewRow) => Promise<unknown>;
  onBatchDone: () => Promise<void>;
}

function MorningReviewRegion({
  region,
  status,
  rows,
  selectedIds,
  onSelectedChange,
  onStatusChange,
  onOpenRow,
  onApproveRow,
  onBatchApprove,
  onBatchDone,
}: MorningReviewRegionProps): ReactElement {
  const [batchBusy, setBatchBusy] = useState(false);
  const { data } = region;
  const stats = data?.stats ?? EMPTY_STATS;
  const pending = status === CARD_STATUS.PENDING;

  const toggleRow = useCallback(
    (id: string) => {
      const next = new Set(selectedIds);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      onSelectedChange(next);
    },
    [selectedIds, onSelectedChange],
  );

  const toggleAll = useCallback(() => {
    onSelectedChange(
      selectedIds.size
        ? new Set<string>()
        : new Set(rows.filter((row) => row.status === BATCH_PENDING_STATUS).map((row) => row.id)),
    );
  }, [rows, selectedIds, onSelectedChange]);

  // The frozen grid has no controlled-selection API, so the checkbox column is
  // rendered here (same markup as the birthday queue); only 待审核 rows are eligible.
  const columns = useMemo<DataTableColumn<MorningReviewRow>[]>(() => {
    if (!pending) return REVIEW_COLUMNS;
    const selection: DataTableColumn<MorningReviewRow> = {
      key: 'selected',
      label: '选择',
      sortable: false,
      className: 'w-10',
      render: (row) => (
        <span className="flex items-center" onClick={(event) => event.stopPropagation()}>
          <input
            type="checkbox"
            checked={selectedIds.has(row.id)}
            disabled={row.status !== BATCH_PENDING_STATUS || batchBusy}
            aria-label={`选择审核记录 ${row.nickname || row.realName || row.id}`}
            onChange={() => toggleRow(row.id)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.stopPropagation();
            }}
            className="size-4 accent-[var(--action-primary)]"
          />
        </span>
      ),
    };
    return [selection, ...REVIEW_COLUMNS];
  }, [pending, selectedIds, batchBusy, toggleRow]);

  const tableState = tableStateOptions({
    prefix: `communityMorningCards_${MORNING_STATUS_SLUG[status]}`,
    sortKeys: REVIEW_SORT_KEYS,
  });

  return (
    <CommunityRegion
      region={region}
      errorTitle="早安晚安审核队列无法加载"
      skeleton={
        <div className="stack-6">
          <SkeletonMetrics count={5} />
          <SkeletonRows count={6} />
        </div>
      }
    >
      {() => (
        <div className="stack-4">
          <MetricRow columns={5}>
            <SummaryMetric label="待审核" value={stats.pending} unit="条" tone={stats.pending ? 'warning' : ''} onClick={() => onStatusChange(CARD_STATUS.PENDING)} />
            <SummaryMetric label="已发布" value={stats.published} unit="张" onClick={() => onStatusChange(CARD_STATUS.PUBLISHED)} />
            <SummaryMetric label="需修改" value={stats.returned} unit="条" tone={stats.returned ? 'warning' : ''} onClick={() => onStatusChange(CARD_STATUS.RETURNED)} />
            <SummaryMetric label="已拒绝" value={stats.rejected} unit="条" onClick={() => onStatusChange(CARD_STATUS.REJECTED)} />
            <SummaryMetric label="已退出" value={stats.exited} unit="张" onClick={() => onStatusChange(CARD_STATUS.WITHDRAWN)} />
          </MetricRow>
          {pending ? (
            <BatchToolbar
              rows={rows}
              selectedIds={selectedIds}
              label="审核记录"
              unit="条"
              onApprove={onBatchApprove}
              onToggleAll={toggleAll}
              onBusyChange={setBatchBusy}
              onDone={onBatchDone}
            />
          ) : null}
          <DataTable
            key={status}
            columns={columns}
            rows={rows}
            getKey={(row) => row.id}
            pageSize={25}
            mobileCards
            searchPlaceholder="搜索成员、记录编号、校区或兴趣标签"
            searchKeys={REVIEW_SEARCH_KEYS}
            countLabel={(count) => `${count} 条${status}审核记录`}
            empty={
              <EmptyState
                icon={pending ? InboxIcon : HandshakeIcon}
                title={pending ? '没有待审核的报名名片' : `没有${status}名片`}
                description={
                  pending
                    ? '成员报名和已发布名片的资料更新都会进入这里；通过后才会公开展示。'
                    : '可以切换上方状态查看其他审核记录。'
                }
              />
            }
            onRowClick={onOpenRow}
            buildRowAction={(row) => {
              const actionable = row.status === CARD_STATUS.PENDING;
              return (
                <Button
                  variant={actionable ? 'primary' : 'secondary'}
                  size="sm"
                  icon={actionable ? CheckIcon : SearchIcon}
                  aria-label={`${actionable ? '通过' : '查看'}审核记录 ${row.nickname || row.realName || row.id}`}
                  onClick={() => (actionable ? onApproveRow(row) : onOpenRow(row))}
                >
                  {actionable ? '通过' : '查看'}
                </Button>
              );
            }}
            {...tableState}
          />
          <Notice tone="info" icon={ShieldIcon}>
            实名信息只用于管理员核验，不会进入公开广场。只有审核通过的公开昵称、校区、兴趣标签和留言会对外展示。
          </Notice>
        </div>
      )}
    </CommunityRegion>
  );
}

/* --------------------------------------------------------------------------
   好友邀约 — native invitationsRegion (:738-781), read-only
   -------------------------------------------------------------------------- */

function MorningInvitationsRegion({ region }: { region: AsyncRegionController<MorningInvitationsPayload> }): ReactElement {
  const { data } = region;
  const rows = useMemo(() => data?.invitations ?? EMPTY_INVITATION_ROWS, [data]);
  const stats = data?.stats ?? {};
  const tableState = tableStateOptions({ prefix: 'communityMorningInvitations', sortKeys: INVITATION_SORT_KEYS });

  return (
    <CommunityRegion
      region={region}
      errorTitle="好友邀约数据无法加载"
      skeleton={
        <div className="stack-6">
          <SkeletonMetrics count={4} />
          <SkeletonRows count={6} />
        </div>
      }
    >
      {() => (
        <div className="stack-4">
          <MetricRow columns={4}>
            <SummaryMetric label="邀约总数" value={stats.total ?? 0} unit="条" />
            <SummaryMetric label="等待反馈" value={stats.sent ?? 0} unit="条" tone={stats.sent ? 'warning' : ''} />
            <SummaryMetric label="成功结识" value={stats.success ?? 0} unit="条" />
            <SummaryMetric label="成功率" value={stats.successRate ?? 0} unit="%" />
          </MetricRow>
          <DataTable
            columns={INVITATION_COLUMNS}
            rows={rows}
            getKey={(row) => row.id}
            pageSize={25}
            mobileCards
            searchPlaceholder="搜索邀约编号、昵称、校区或状态"
            searchKeys={INVITATION_SEARCH_KEYS}
            countLabel={(count) => `${count} 条邀约记录`}
            empty={
              <EmptyState
                icon={SendIcon}
                title="还没有好友邀约"
                description="成员在同行广场发起邀约后，记录会显示在这里。"
              />
            }
            {...tableState}
          />
          <Notice tone="info" icon={ShieldIcon}>
            成功结识数来自收件人通过三天反馈链接完成的反馈；邮箱地址不会在管理列表中完整公开。
          </Notice>
        </div>
      )}
    </CommunityRegion>
  );
}

/* --------------------------------------------------------------------------
   成员管理 — native membersRegion (:798-908), two subviews over one payload
   -------------------------------------------------------------------------- */

interface MorningMembersRegionProps {
  region: AsyncRegionController<MorningMembersData>;
  memberView: MemberView;
  onMemberViewChange: (next: MemberView) => void;
  onOpenMember: (row: MorningMemberRow) => void;
  onRelease: (row: MorningBlacklistRow) => Promise<void>;
}

function MorningMembersRegion({ region, memberView, onMemberViewChange, onOpenMember, onRelease }: MorningMembersRegionProps): ReactElement {
  const { data } = region;
  const memberPayload = data?.members;
  const blacklistPayload = data?.blacklist;
  const memberRows = useMemo(() => memberPayload?.members ?? EMPTY_MEMBER_ROWS, [memberPayload]);
  const blacklistRows = useMemo(() => blacklistPayload?.entries ?? EMPTY_BLACKLIST_ROWS, [blacklistPayload]);
  const memberStats = memberPayload?.stats ?? {};
  const blacklistStats = blacklistPayload?.stats ?? {};
  const blacklistView = memberView === 'blacklist';

  const memberTableState = tableStateOptions({ prefix: 'communityMorningMembers', sortKeys: MEMBER_SORT_KEYS });
  const blacklistTableState = tableStateOptions({ prefix: 'communityMorningBlacklist', sortKeys: BLACKLIST_SORT_KEYS });

  const viewControl = (
    <Segmented
      items={[...MEMBER_VIEW_ITEMS]}
      value={memberView}
      ariaLabel="成员管理视图"
      role="radiogroup"
      onChange={(value) => onMemberViewChange(value === 'blacklist' ? 'blacklist' : 'members')}
    />
  );

  return (
    <CommunityRegion
      region={region}
      errorTitle="成员管理数据无法加载"
      skeleton={
        <div className="stack-6">
          <SkeletonMetrics count={4} />
          <SkeletonRows count={6} />
        </div>
      }
    >
      {() => (
        <div className="stack-4">
          {blacklistView ? (
            <MetricRow columns={3}>
              <SummaryMetric label="黑名单总数" value={blacklistStats.total ?? 0} unit="人" />
              <SummaryMetric label="生效中" value={blacklistStats.active ?? 0} unit="人" tone={blacklistStats.active ? 'warning' : ''} />
              <SummaryMetric label="已解除" value={blacklistStats.released ?? 0} unit="人" />
            </MetricRow>
          ) : (
            <MetricRow columns={4}>
              <SummaryMetric label="成员总数" value={memberStats.total ?? 0} unit="人" />
              <SummaryMetric label="已发布" value={memberStats.published ?? 0} unit="人" />
              <SummaryMetric label="待审核" value={memberStats.pending ?? 0} unit="人" tone={memberStats.pending ? 'warning' : ''} />
              <SummaryMetric label="黑名单" value={memberStats.blacklisted ?? 0} unit="人" tone={memberStats.blacklisted ? 'warning' : ''} />
            </MetricRow>
          )}
          {blacklistView ? (
            <DataTable
              key="blacklist"
              columns={BLACKLIST_COLUMNS}
              rows={blacklistRows}
              getKey={(row) => row.id}
              pageSize={25}
              mobileCards
              searchPlaceholder="搜索姓名、学号、账号或原因"
              searchKeys={BLACKLIST_SEARCH_KEYS}
              actions={viewControl}
              countLabel={(count) => `${count} 条黑名单记录`}
              empty={
                <EmptyState
                  icon={ShieldIcon}
                  title="没有黑名单记录"
                  description="在名片审核或成员预览中拉黑账号后，记录会显示在这里。"
                />
              }
              buildRowAction={(row) => (
                <Button
                  variant="secondary"
                  size="sm"
                  icon={RefreshIcon}
                  disabled={row.status !== BLACKLIST_STATUS.ACTIVE}
                  aria-label={`解除拉黑 ${row.realName || row.nickname || row.accountId || ''}`}
                  onClick={() => onRelease(row)}
                >
                  解除拉黑
                </Button>
              )}
              {...blacklistTableState}
            />
          ) : (
            <DataTable
              key="members"
              columns={MEMBER_COLUMNS}
              rows={memberRows}
              getKey={(row) => row.cardId || row.accountId || ''}
              pageSize={25}
              mobileCards
              searchPlaceholder="搜索昵称、姓名、学号或标签"
              searchKeys={MEMBER_SEARCH_KEYS}
              actions={viewControl}
              countLabel={(count) => `${count} 位成员`}
              empty={
                <EmptyState
                  icon={UsersIcon}
                  title="还没有成员名片"
                  description="成员提交报名名片后会显示在这里。"
                />
              }
              onRowClick={onOpenMember}
              buildRowAction={(row) => (
                <Button
                  variant="secondary"
                  size="sm"
                  icon={EyeIcon}
                  aria-label={`${row.blacklisted ? '查看' : '预览'}成员 ${row.nickname || row.realName || row.accountId || ''}`}
                  onClick={() => onOpenMember(row)}
                >
                  {row.blacklisted ? '查看' : '成员预览'}
                </Button>
              )}
              {...memberTableState}
            />
          )}
          <Notice tone="info" icon={ShieldIcon}>
            成员预览包含审核所需的实名信息；黑名单会立即撤下现有名片，并阻止重新报名和发起邀约。
          </Notice>
        </div>
      )}
    </CommunityRegion>
  );
}

/* --------------------------------------------------------------------------
   Page shell — native morningAdminPage (:566-942)
   -------------------------------------------------------------------------- */

interface BlacklistRequest {
  target: MorningBlacklistTarget;
  source: string;
  /** Which queue refreshes afterwards: the review drawer or the member preview. */
  from: 'review' | 'members';
}

export function MorningView(): ReactElement {
  const { refreshTodos } = useConsoleChrome();
  const { notify } = useFlash();
  const searchParams = useSearchParams();
  const [view, setView] = useState<MorningViewKey>(() => normalizeMorningView(searchParams.get('view')));
  const [status, setStatus] = useState<CardStatus>(() => normalizeMorningStatus(searchParams.get('status')));
  const [memberView, setMemberView] = useState<MemberView>('members');
  // Native keeps the selection in the page closure, so it survives a view switch.
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [reviewCardId, setReviewCardId] = useState<string | null>(null);
  const [revisionId, setRevisionId] = useState<string | null>(null);
  const [memberTarget, setMemberTarget] = useState<MorningMemberRow | null>(null);
  const [blacklistRequest, setBlacklistRequest] = useState<BlacklistRequest | null>(null);

  useCommunityPaint();
  useEffect(() => observePageResources(), []);

  // Drawer bodies render outside FlashProvider; bind the relay for CopyableCode.
  useEffect(() => {
    bindCommunityFlash(notify);
    return () => bindCommunityFlash(null);
  }, [notify]);

  const loadReview = useCallback(async (): Promise<MorningReviewData> => {
    const revisionStatus = REVISION_MIRROR[status] ?? '';
    const [cardPayload, revisionPayload] = await Promise.all([
      fetchMorningCards(status),
      // 已退出 has no revision counterpart: native issues no request at all.
      revisionStatus ? fetchMorningRevisions(revisionStatus) : Promise.resolve(NO_REVISIONS),
    ]);
    const cardStats = cardPayload.stats ?? {};
    const revisionStats = revisionPayload.stats ?? {};
    return {
      stats: {
        pending: (cardStats.pending ?? 0) + (revisionStats.pending ?? 0),
        published: (cardStats.published ?? 0) + (revisionStats.approved ?? 0),
        returned: (cardStats.returned ?? 0) + (revisionStats.returned ?? 0),
        rejected: (cardStats.rejected ?? 0) + (revisionStats.rejected ?? 0),
        exited: cardStats.exited ?? 0,
      },
      cards: [
        ...(cardPayload.cards ?? []).map((row) => ({ ...row, reviewType: 'card' as const })),
        ...(revisionPayload.revisions ?? []).map((row) => ({ ...row, reviewType: 'revision' as const })),
      ],
    };
  }, [status]);

  const loadMembers = useCallback(
    () =>
      Promise.all([fetchMorningMembers(), fetchMorningBlacklist(BLACKLIST_STATUS.ACTIVE)]).then(([members, blacklist]) => ({
        members,
        blacklist,
      })),
    [],
  );

  const reviewRegion = useAsyncRegion<MorningReviewData>({ load: loadReview, lazy: true });
  const invitationsRegion = useAsyncRegion<MorningInvitationsPayload>({ load: fetchMorningInvitations, lazy: true });
  const membersRegion = useAsyncRegion<MorningMembersData>({ load: loadMembers, lazy: true });

  const { data: reviewData, reload: reloadReviewRegion } = reviewRegion;
  const { reload: reloadMembersRegion } = membersRegion;
  const reviewRows = useMemo(() => reviewData?.cards ?? EMPTY_REVIEW_ROWS, [reviewData]);

  const active = view === 'invitations' ? invitationsRegion : view === 'members' ? membersRegion : reviewRegion;
  const { ensureLoaded: ensureActive, reload: reloadActive } = active;

  // Lazy panels: only the active region loads (native renderPage → ensureLoaded).
  useEffect(() => {
    ensureActive();
  }, [ensureActive]);

  // Native morning calls refreshTodos right after a write — no debounce here.
  const reloadReview = useCallback(async () => {
    await reloadReviewRegion();
    void refreshTodos();
  }, [reloadReviewRegion, refreshTodos]);

  const reloadMembers = useCallback(async () => {
    await reloadMembersRegion();
    void refreshTodos();
  }, [reloadMembersRegion, refreshTodos]);

  // Status is a server filter; the hooks above already refreshed their loadRef in
  // this commit, so reloading from an effect sees the new status.
  const statusRef = useRef(status);
  useEffect(() => {
    if (statusRef.current === status) return;
    statusRef.current = status;
    void reloadReviewRegion();
  }, [status, reloadReviewRegion]);

  // Native reloads the whole members region on a subview switch (:794).
  const memberViewRef = useRef(memberView);
  useEffect(() => {
    if (memberViewRef.current === memberView) return;
    memberViewRef.current = memberView;
    void reloadMembersRegion();
  }, [memberView, reloadMembersRegion]);

  // Native prunes the selection to eligible rows on every redraw (:17 of the controls).
  useEffect(() => {
    const eligible = new Set(reviewRows.filter((row) => row.status === BATCH_PENDING_STATUS).map((row) => row.id));
    setSelectedIds((previous) => {
      const kept = new Set([...previous].filter((id) => eligible.has(id)));
      return kept.size === previous.size ? previous : kept;
    });
  }, [reviewRows]);

  const switchView = useCallback((value: string) => {
    const next = normalizeMorningView(value);
    setView(next);
    patchQuery({ view: next === 'review' ? null : next });
  }, []);

  const switchStatus = useCallback((value: string) => {
    const next = normalizeMorningStatus(value);
    setStatus(next);
    patchQuery({ status: next === CARD_STATUS.PENDING ? null : next });
  }, []);

  const switchMemberView = useCallback((next: MemberView) => setMemberView(next), []);

  const openReviewRow = useCallback((row: MorningReviewRow) => {
    if (row.reviewType === 'revision') setRevisionId(row.id);
    else setReviewCardId(row.id);
  }, []);

  const openMember = useCallback((row: MorningMemberRow) => setMemberTarget(row), []);

  const openBlacklist = useCallback((target: MorningBlacklistTarget, source: string) => {
    setBlacklistRequest({ target, source, from: source === '成员预览' ? 'members' : 'review' });
  }, []);

  const approveRow = useCallback(
    async (row: MorningReviewRow) => {
      try {
        const result =
          row.reviewType === 'revision'
            ? await reviewMorningRevision(row.id, { decision: 'approve', note: '', expectedVersion: row.version ?? 0 })
            : await reviewMorningCard(row.id, { decision: 'approve', note: '' });
        notify({
          tone: 'success',
          title: row.reviewType === 'revision' ? '资料更新已通过' : '名片已通过并发布',
          message: result.message,
        });
        await reloadReview();
      } catch (caught) {
        notify(communityFailure(caught, '审核未完成'));
      }
    },
    [notify, reloadReview],
  );

  const approveBatchRow = useCallback(
    (row: MorningReviewRow) =>
      row.reviewType === 'revision'
        ? reviewMorningRevision(row.id, { decision: 'approve', note: '', expectedVersion: row.version ?? 0 })
        : reviewMorningCard(row.id, { decision: 'approve', note: '' }),
    [],
  );

  const releaseEntry = useCallback(
    async (row: MorningBlacklistRow) => {
      const confirmed = await confirmAction({
        title: '解除拉黑？',
        description: '解除后该成员可以重新报名；原名片不会自动恢复。',
        confirmLabel: '解除拉黑',
      });
      if (!confirmed) return;
      try {
        const payload = await releaseMorningBlacklist(row.id);
        notify({ tone: 'success', title: '已解除拉黑', message: payload.message });
        await reloadMembers();
      } catch (caught) {
        notify(communityFailure(caught, '解除拉黑未完成'));
      }
    },
    [notify, reloadMembers],
  );

  const blacklistDone = useCallback(async () => {
    if (blacklistRequest?.from === 'members') await reloadMembers();
    else await reloadReview();
  }, [blacklistRequest, reloadMembers, reloadReview]);

  return (
    <div className="wspad wspad--wide community-module">
      <PageHead
        label="温暖连接 · 早安晚安"
        title="早安晚安管理"
        description="统一审核成员报名与名片资料更新，并管理好友邀约和成员状态。"
        meta={<Badge tone="warning" icon={ShieldIcon}>人工审核闸门</Badge>}
        actions={
          <ConsoleLink href="/morning/plaza" data-slot="button" className={cn(buttonVariants({ variant: 'secondary' }))}>
            <span>查看公众广场</span>
            <ExternalIcon aria-hidden className="size-4" />
          </ConsoleLink>
        }
      />
      <CommunityNav active="morning" />

      <div className="stack-6 morning-desk">
        <div className="row-3 row-wrap">
          <Segmented
            items={[...MORNING_VIEW_ITEMS]}
            value={view}
            ariaLabel="早安晚安管理视图"
            role="radiogroup"
            onChange={switchView}
          />
          <span className="flex-1" />
          <ReloadAction reload={reloadActive} />
        </div>

        {view === 'review' ? (
          <div className="row-3 row-wrap">
            <Segmented
              items={[...CARD_STATUS_ITEMS]}
              value={status}
              ariaLabel="早安晚安审核视图"
              role="radiogroup"
              onChange={switchStatus}
            />
          </div>
        ) : null}

        {view === 'review' ? (
          <MorningReviewRegion
            region={reviewRegion}
            status={status}
            rows={reviewRows}
            selectedIds={selectedIds}
            onSelectedChange={setSelectedIds}
            onStatusChange={switchStatus}
            onOpenRow={openReviewRow}
            onApproveRow={approveRow}
            onBatchApprove={approveBatchRow}
            onBatchDone={reloadReview}
          />
        ) : null}
        {view === 'invitations' ? <MorningInvitationsRegion region={invitationsRegion} /> : null}
        {view === 'members' ? (
          <MorningMembersRegion
            region={membersRegion}
            memberView={memberView}
            onMemberViewChange={switchMemberView}
            onOpenMember={openMember}
            onRelease={releaseEntry}
          />
        ) : null}
      </div>

      {reviewCardId !== null ? (
        <MorningCardReviewDrawer
          key={reviewCardId}
          cardId={reviewCardId}
          onDone={reloadReview}
          onOpenBlacklist={openBlacklist}
          onOpenNext={setReviewCardId}
          onOpenChange={(open) => {
            if (!open) setReviewCardId(null);
          }}
        />
      ) : null}
      {revisionId !== null ? (
        <MorningRevisionDrawer
          key={revisionId}
          revisionId={revisionId}
          onDone={reloadReview}
          onOpenChange={(open) => {
            if (!open) setRevisionId(null);
          }}
        />
      ) : null}
      {memberTarget ? (
        <MorningMemberDrawer
          member={memberTarget}
          onDone={reloadMembers}
          onOpenBlacklist={openBlacklist}
          onOpenChange={(open) => {
            if (!open) setMemberTarget(null);
          }}
        />
      ) : null}
      {blacklistRequest ? (
        <MorningBlacklistDrawer
          target={blacklistRequest.target}
          source={blacklistRequest.source}
          onDone={blacklistDone}
          onOpenChange={(open) => {
            if (!open) setBlacklistRequest(null);
          }}
        />
      ) : null}
    </div>
  );
}