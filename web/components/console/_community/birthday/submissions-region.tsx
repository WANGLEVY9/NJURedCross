'use client';

/**
 * submissions-region.tsx — birthday「投稿池审核」(community-birthday.js:808-964).
 *
 * Frozen semantics kept here:
 *  - `submissionsView` is a SERVER filter, so the view state belongs to the shell:
 *    this region only calls `onViewChange` (patchQuery + reload happen there);
 *  - rows are filtered by `submissionViewOf` and ordered by `submissionReviewRank`;
 *  - review writes are INCREMENTAL (native applyReview :826-836): an override map
 *    is layered over `region.data`, stats move through `adjustSubmissionStats`,
 *    then `redraw()` + `scheduleTodos()`. No whole-table refetch, so focus,
 *    selection and scroll survive (§4.6);
 *  - batch approval only in the active view, sequential per-row writes, failed
 *    ids keep their selection (batch-toolbar.tsx);
 *  - one-shot `?submission=` deep link whose onDone is the incremental applyReview;
 *  - grid search/sort persist through `communitySubmissions_${view}` (§4.4).
 *
 * Selection is region-owned (a controlled checkbox column) because the frozen
 * DataTable exposes no controlled-selection API: `selectable` alone cannot express
 * 全选待审核 / 取消已选 / keeping failed ids selected. The checkbox markup matches the
 * grid's own selection cell; no native `.community-review-*` class is re-declared.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useSearchParams } from 'next/navigation';
import { adjustSubmissionStats, submissionReviewRank, submissionViewOf } from '@njuredcross/shared/warmth-console';
import { relative } from '@njuredcross/shared/format';
import { Button } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { MetricRow } from '@/components/ui/metric';
import { Segmented } from '@/components/ui/segmented';
import { SkeletonRows } from '@/components/ui/skeleton';
import { StatusFor } from '@/components/ui/status-indicator';
import { SummaryMetric } from '@/components/ui/async-region';
import { useFlash } from '@/components/console/flash';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { tableStateOptions } from '@/lib/table-state';
import { reviewSubmission, type SubmissionReview, type SubmissionRow, type SubmissionStats } from '../community-api';
import { CommunityRegion, communityFailure } from '../community-bits';
import { MemberDrawer } from '../drawers/member-drawer';
import {
  SubmissionReviewDrawer,
  type SubmissionReviewDetails,
  type SubmissionReviewOutcome,
} from '../drawers/submission-review-drawer';
import { BATCH_PENDING_STATUS, BatchToolbar, type BatchApprovalResult } from './batch-toolbar';
import { SUBMISSIONS_VIEWS, type SubmissionsRegionProps, type SubmissionsView } from './region-contract';

const CheckIcon = CONSOLE_ICONS.check ?? FALLBACK_ICON;
const SearchIcon = CONSOLE_ICONS.search ?? FALLBACK_ICON;
const InboxIcon = CONSOLE_ICONS.inbox ?? FALLBACK_ICON;

const APPROVED_STATUS = '已通过';
const EMPTY_ROWS: SubmissionRow[] = [];

interface ReviewOverride {
  status: string;
  review: SubmissionReview | null;
}

type OverrideMap = Record<string, ReviewOverride>;

const SUBMISSION_COLUMNS: DataTableColumn<SubmissionRow>[] = [
  { key: 'id', label: '投稿编号', mono: true, render: (row) => <code className="t-data">{row.id}</code> },
  { key: 'content', label: '内容摘要', strong: true, render: (row) => <span className="t-secondary line-clamp-2">{row.content}</span> },
  { key: 'nickname', label: '署名昵称', render: (row) => <span className="t-caption">{row.nickname || '—'}</span> },
  { key: 'delivery', label: '投递方式', render: (row) => <span className="t-caption">{row.delivery || '—'}</span> },
  { key: 'actor', label: '投稿人' },
  { key: 'status', label: '状态', sortable: false, render: (row) => <StatusFor value={row.status} /> },
  { key: 'submittedAt', label: '提交时间', render: (row) => <span className="t-caption">{relative(row.submittedAt)}</span> },
];

const SUBMISSION_SORT_KEYS = ['id', 'content', 'nickname', 'delivery', 'actor', 'submittedAt'];

const VIEW_LABEL: Record<SubmissionsView, string> = {
  active: '待处理',
  revision: '待修改',
  approved: '已通过',
  rejected: '已拒绝',
};

const EMPTY_TITLE: Record<SubmissionsView, string> = {
  active: '没有待处理的投稿',
  revision: '没有待修改的投稿',
  approved: '还没有已通过的投稿',
  rejected: '还没有已拒绝的投稿',
};

/** Layer the incremental review overrides over the payload (native Object.assign). */
function withOverrides(rows: SubmissionRow[], overrides: OverrideMap): SubmissionRow[] {
  return rows.map((row) => {
    const override = overrides[row.id];
    return override ? { ...row, status: override.status, review: override.review } : row;
  });
}

export function SubmissionsRegion({ region, scheduleTodos, view, onViewChange }: SubmissionsRegionProps): ReactElement {
  const { notify } = useFlash();
  const searchParams = useSearchParams();
  const [overrides, setOverrides] = useState<OverrideMap>({});
  const overridesRef = useRef<OverrideMap>({});
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [batchBusy, setBatchBusy] = useState(false);
  const [reviewTarget, setReviewTarget] = useState<SubmissionRow | null>(null);
  const [memberTarget, setMemberTarget] = useState<string | null>(null);
  const targetHandled = useRef(false);

  const { data, redraw, reload } = region;
  const baseRows = data?.submissions ?? EMPTY_ROWS;

  // A reload (view switch / 刷新) replaces the payload, so the overrides reset.
  useEffect(() => {
    overridesRef.current = {};
    setOverrides({});
  }, [data]);

  const all = useMemo(() => withOverrides(baseRows, overrides), [baseRows, overrides]);

  const stats = useMemo(() => {
    let next: SubmissionStats = { total: 0, pending: 0, returned: 0, approved: 0, rejected: 0, ...(data?.stats ?? {}) };
    for (const row of baseRows) {
      const override = overrides[row.id];
      if (override && override.status !== row.status) {
        next = { ...next, ...adjustSubmissionStats(next, row.status, override.status) };
      }
    }
    return next;
  }, [baseRows, data, overrides]);

  const rows = useMemo(
    () => all.filter((row) => submissionViewOf(row) === view).sort((a, b) => submissionReviewRank(a.status) - submissionReviewRank(b.status)),
    [all, view],
  );

  // Native prunes the selection to eligible rows on every redraw (:17).
  useEffect(() => {
    const eligible = new Set(rows.filter((row) => row.status === BATCH_PENDING_STATUS).map((row) => row.id));
    setSelectedIds((previous) => {
      const kept = new Set([...previous].filter((id) => eligible.has(id)));
      return kept.size === previous.size ? previous : kept;
    });
  }, [rows]);

  /** Native applyReview (:826-836): in-place status + stats, redraw, debounced todos. */
  const applyReview = useCallback(
    (details: SubmissionReviewDetails): SubmissionReviewOutcome => {
      const current = withOverrides(data?.submissions ?? EMPTY_ROWS, overridesRef.current);
      const row = current.find((item) => item.id === details.id);
      if (!row || !details.status) return { nextSubmissionKnown: false, nextSubmission: null };
      const nextOverrides: OverrideMap = {
        ...overridesRef.current,
        [details.id]: { status: details.status, review: details.review },
      };
      overridesRef.current = nextOverrides;
      setOverrides(nextOverrides);
      setSelectedIds((previous) => {
        if (!previous.has(details.id)) return previous;
        const next = new Set(previous);
        next.delete(details.id);
        return next;
      });
      redraw();
      scheduleTodos();
      const nextSubmission =
        current
          .map((item) => (item.id === details.id ? { ...item, status: details.status } : item))
          .filter((item) => item.id !== details.id && item.status === BATCH_PENDING_STATUS)
          .sort((a, b) => submissionReviewRank(a.status) - submissionReviewRank(b.status))[0] ?? null;
      return { nextSubmissionKnown: true, nextSubmission };
    },
    [data, redraw, scheduleTodos],
  );

  /** Batch onDone (:852-863): only rows still 待审核 move, and only then redraw. */
  const applyBatch = useCallback(
    ({ succeeded }: BatchApprovalResult) => {
      const base = data?.submissions ?? EMPTY_ROWS;
      const nextOverrides: OverrideMap = { ...overridesRef.current };
      let changed = false;
      for (const id of succeeded) {
        const row = base.find((item) => item.id === id);
        if (!row) continue;
        const status = nextOverrides[id]?.status ?? row.status;
        if (status !== BATCH_PENDING_STATUS) continue;
        nextOverrides[id] = { status: APPROVED_STATUS, review: nextOverrides[id]?.review ?? row.review ?? null };
        changed = true;
      }
      if (changed) {
        overridesRef.current = nextOverrides;
        setOverrides(nextOverrides);
        setSelectedIds((previous) => {
          const next = new Set(previous);
          for (const id of succeeded) next.delete(id);
          return next;
        });
        redraw();
      }
      scheduleTodos();
    },
    [data, redraw, scheduleTodos],
  );

  // One-shot deep link (?submission=), consumed once the rows arrive.
  useEffect(() => {
    if (targetHandled.current) return;
    if (!searchParams.has('submission')) return;
    const list = data?.submissions;
    if (!list) return;
    targetHandled.current = true;
    const id = searchParams.get('submission')?.trim();
    const program = searchParams.get('program');
    const target = id ? list.find((row) => row.id === id && (!program || row.program === program)) : null;
    if (!target) {
      notify({ tone: 'warning', title: '当前列表未找到对应记录', message: '记录可能已变化，或你暂时没有查看权限。' });
      return;
    }
    setReviewTarget(target);
  }, [data, searchParams, notify]);

  const switchView = useCallback(
    (value: string) => {
      targetHandled.current = true;
      onViewChange(SUBMISSIONS_VIEWS.find((item) => item === value) ?? 'active');
    },
    [onViewChange],
  );

  const toggleRow = useCallback((id: string) => {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleAll = useCallback(() => {
    setSelectedIds((previous) =>
      previous.size ? new Set<string>() : new Set(rows.filter((row) => row.status === BATCH_PENDING_STATUS).map((row) => row.id)),
    );
  }, [rows]);

  const approveRow = useCallback(
    async (row: SubmissionRow) => {
      try {
        const result = await reviewSubmission(row.id, { decision: 'approve', note: '' });
        notify({ tone: 'success', title: '已通过审核', message: result.message });
        applyReview({
          decision: 'approve',
          id: row.id,
          status: result.submission?.status || APPROVED_STATUS,
          review: result.submission?.review || null,
        });
      } catch (caught) {
        notify(communityFailure(caught, '审核未完成'));
      }
    },
    [notify, applyReview],
  );

  const approveBatchRow = useCallback((row: SubmissionRow) => reviewSubmission(row.id, { decision: 'approve', note: '' }), []);

  const openMember = useCallback((participantRef: string) => setMemberTarget(participantRef), []);

  // Native hands applyReview to the member drawer, which calls onDone() with no
  // details (a TypeError there). A participant write is not a review, so refresh.
  const memberDone = useCallback(() => {
    void reload();
    scheduleTodos();
  }, [reload, scheduleTodos]);

  const columns = useMemo<DataTableColumn<SubmissionRow>[]>(() => {
    if (view !== 'active') return SUBMISSION_COLUMNS;
    const selection: DataTableColumn<SubmissionRow> = {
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
            aria-label={`选择投稿 ${row.nickname || row.id}`}
            onChange={() => toggleRow(row.id)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.stopPropagation();
            }}
            className="size-4 accent-[var(--action-primary)]"
          />
        </span>
      ),
    };
    return [selection, ...SUBMISSION_COLUMNS];
  }, [view, selectedIds, batchBusy, toggleRow]);

  const tableState = tableStateOptions({
    prefix: `communitySubmissions_${view}`,
    sortKeys: SUBMISSION_SORT_KEYS,
    clearTargets: ['interest', 'submission'],
  });

  return (
    <>
      <CommunityRegion region={region} errorTitle="投稿池无法加载" skeleton={<SkeletonRows count={6} />}>
        {() => (
          <div className="stack-4">
            <MetricRow columns={5}>
              <SummaryMetric label="投稿总数" value={stats.total} unit="条" />
              <SummaryMetric label="待审核" value={stats.pending} unit="条" tone={stats.pending ? 'warning' : ''} />
              <SummaryMetric label="需修改" value={stats.returned} unit="条" tone={stats.returned ? 'warning' : ''} />
              <SummaryMetric label="已通过" value={stats.approved} unit="条" />
              <SummaryMetric label="已拒绝" value={stats.rejected} unit="条" />
            </MetricRow>
            {view === 'active' ? (
              <BatchToolbar
                rows={rows}
                selectedIds={selectedIds}
                label="投稿"
                unit="条"
                confirmationDescription="通过后内容进入已审核祝福池；实际转达仍需管理员确认批次。"
                onApprove={approveBatchRow}
                onToggleAll={toggleAll}
                onBusyChange={setBatchBusy}
                onDone={applyBatch}
              />
            ) : null}
            <DataTable
              key={view}
              columns={columns}
              rows={rows}
              getKey={(row) => row.id}
              searchPlaceholder="搜索内容、署名昵称或投稿人"
              countLabel={(count) => `${count} 条${VIEW_LABEL[view]}`}
              empty={
                <EmptyState
                  icon={InboxIcon}
                  title={EMPTY_TITLE[view]}
                  description={
                    view === 'active'
                      ? `待修改 ${stats.returned} 条、已通过 ${stats.approved} 条、已拒绝 ${stats.rejected} 条，可用上方按钮切换查看。`
                      : '可用上方按钮切换查看其它分组。'
                  }
                />
              }
              actions={
                <Segmented
                  items={[
                    { value: 'active', label: `待处理（${stats.pending}）` },
                    { value: 'revision', label: `待修改（${stats.returned}）` },
                    { value: 'approved', label: `已通过（${stats.approved}）` },
                    { value: 'rejected', label: `已拒绝（${stats.rejected}）` },
                  ]}
                  value={view}
                  ariaLabel="投稿视图"
                  role="radiogroup"
                  onChange={switchView}
                />
              }
              onRowClick={(row) => setReviewTarget(row)}
              buildRowAction={(row) => (
                <Button
                  variant={row.status === BATCH_PENDING_STATUS ? 'primary' : 'secondary'}
                  size="sm"
                  icon={row.status === BATCH_PENDING_STATUS ? CheckIcon : SearchIcon}
                  aria-label={`${row.status === BATCH_PENDING_STATUS ? '通过' : '查看'}投稿 ${row.id}`}
                  onClick={() => (row.status === BATCH_PENDING_STATUS ? approveRow(row) : setReviewTarget(row))}
                >
                  {row.status === BATCH_PENDING_STATUS ? '通过' : '查看'}
                </Button>
              )}
              rowActionLabel="审核"
              {...tableState}
            />
          </div>
        )}
      </CommunityRegion>

      {reviewTarget ? (
        <SubmissionReviewDrawer
          key={reviewTarget.id}
          submission={reviewTarget}
          onDone={applyReview}
          onOpenMember={openMember}
          onOpenNext={(next) => setReviewTarget(next)}
          onOpenChange={(open) => {
            if (!open) setReviewTarget(null);
          }}
        />
      ) : null}
      {memberTarget !== null ? (
        <MemberDrawer
          participantRef={memberTarget}
          onDone={memberDone}
          onOpenChange={(open) => {
            if (!open) setMemberTarget(null);
          }}
        />
      ) : null}
    </>
  );
}