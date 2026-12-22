'use client';

/**
 * 操作日志 — port of `public/app/console/pages/audit.js`.
 *
 * The server pages backwards by timestamp and never returns the whole audit
 * table: the client only ever sends `limit` plus `after`/`before`/`actor`/
 * `board`/`result`. Filters are drafts until 查询 (or Enter) applies them, and a
 * failed refresh keeps the current page on screen.
 *
 * Deviation from native: the row detail opens in the shell inspector instead of
 * an inline panel below the grid (SPEC §3 — detail belongs to the inspector).
 */
import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { PageHead, Panel } from '@/components/ui/panel';
import { Segmented } from '@/components/ui/segmented';
import { SkeletonRows } from '@/components/ui/skeleton';
import { useAsyncRegion } from '@/components/ui/async-region';
import { hasPermission } from '@/lib/console-access';
import { fullDateTime } from '@njuredcross/shared/format';
import { useConsoleChrome } from '../chrome';
import { CONSOLE_ICONS, FALLBACK_ICON } from '../icons';
import { readAuditLogs, type AuditBoard, type AuditEntry, type AuditLogsPayload } from './ops-api';
import { OpsFacts, OpsLinkButton, OpsRegion, OpsResultBadge, rangeStart, useOpsPaint } from './ops-bits';
import { actionLabel, targetLabel } from './audit-labels';

const ROLE_LABELS: Record<string, string> = {
  super_admin: '超级管理员',
  platform_admin: '平台管理员',
  member: '成员',
};

const RefreshIcon = CONSOLE_ICONS.refresh ?? FALLBACK_ICON;
const ActivityIcon = CONSOLE_ICONS.activity ?? FALLBACK_ICON;
const SearchIcon = CONSOLE_ICONS.search ?? FALLBACK_ICON;

const PAGE_SIZE = 50;

const RANGE_OPTIONS = [
  { value: '7', label: '近 7 天' },
  { value: '30', label: '近 30 天' },
  { value: 'all', label: '全部' },
];

const RESULT_OPTIONS = [
  { value: '', label: '全部结果' },
  { value: 'success', label: '成功' },
  { value: 'rejected', label: '被拒绝' },
  { value: 'failed', label: '失败' },
];

interface AuditFilters {
  range: string;
  actor: string;
  board: string;
  result: string;
  before: string;
  page: number;
}

const INITIAL_FILTERS: AuditFilters = { range: '7', actor: '', board: '', result: '', before: '', page: 1 };

/** audit.js:96-98 — unknown boards fall back to their key, `other` reads 其他. */
function boardLabel(boards: AuditBoard[], key?: string): string {
  if (!key) return '—';
  return boards.find((board) => board.key === key)?.label ?? (key === 'other' ? '其他' : key);
}

export function AuditLogView() {
  useOpsPaint();
  const { openInspector, closeInspector } = useConsoleChrome();
  const canSettings = hasPermission('settings');
  const [filters, setFilters] = useState<AuditFilters>(INITIAL_FILTERS);
  const [actorDraft, setActorDraft] = useState('');

  const region = useAsyncRegion<AuditLogsPayload>({
    lazy: true,
    load: () =>
      readAuditLogs({
        limit: PAGE_SIZE,
        after: rangeStart(filters.range),
        before: filters.before || undefined,
        actor: filters.actor,
        board: filters.board,
        result: filters.result,
      }),
  });

  /**
   * Filters drive the read: the region is lazy and reloads whenever the applied
   * filter set changes, so the query never lags a render behind the state.
   */
  const { reload } = region;
  useEffect(() => {
    void reload();
  }, [filters, reload]);

  const boards = region.data?.boards ?? [];
  const entries = region.data?.entries ?? [];

  const applyFilters = () => {
    setFilters((previous) => ({ ...previous, actor: actorDraft.trim(), before: '', page: 1 }));
  };

  const resetFilters = () => {
    setActorDraft('');
    setFilters(INITIAL_FILTERS);
  };

  const showDetail = (entry: AuditEntry) => {
    const metadata = entry.metadata ?? {};
    openInspector({
      eyebrow: '操作详情',
      title: actionLabel(entry.action, boardLabel(boards, entry.board)),
      subtitle: `${entry.actorName || entry.actorEmail || '匿名'} · ${fullDateTime(entry.at)}`,
      body: (
        <div className="flex flex-col gap-4">
          <OpsFacts
            items={[
              { label: '时间', value: entry.at ? fullDateTime(entry.at) : '—' },
              { label: '操作人', value: entry.actorName || entry.actorEmail || '匿名' },
              { label: '角色', value: ROLE_LABELS[entry.role ?? ''] || entry.role || '—' },
              { label: '板块', value: boardLabel(boards, entry.board) },
              { label: '对象', value: targetLabel(entry.action, entry.target, boardLabel(boards, entry.board)) },
              { label: '结果', value: <OpsResultBadge result={entry.result} /> },
            ]}
          />
          {Object.keys(metadata).length ? (
            <OpsFacts
              items={Object.entries(metadata)
                .filter(([, value]) => value !== null && value !== undefined && value !== '')
                .slice(0, 8)
                .map(([key, value]) => ({ label: key.replace(/[_.]/g, ' '), value: String(value) }))}
            />
          ) : null}
        </div>
      ),
      footer: (
        <Button variant="ghost" size="sm" onClick={closeInspector}>
          关闭
        </Button>
      ),
    });
  };

  const columns: DataTableColumn<AuditEntry>[] = [
    {
      key: 'at',
      label: '时间',
      render: (row) => <span className="t-caption">{row.at ? fullDateTime(row.at) : '—'}</span>,
    },
    {
      key: 'actor',
      label: '操作人',
      render: (row) => (
        <span className="ops-actor">
          <strong className="t-strong">{row.actorName || row.actorEmail || '匿名'}</strong>
          {row.actorName && row.actorEmail ? <span className="t-caption t-muted">{row.actorEmail}</span> : null}
        </span>
      ),
    },
    { key: 'role', label: '角色', render: (row) => <span className="t-caption whitespace-nowrap">{ROLE_LABELS[row.role ?? ''] || row.role || '—'}</span> },
    { key: 'board', label: '板块', render: (row) => <Badge tone="neutral">{boardLabel(boards, row.board)}</Badge> },
    { key: 'action', label: '动作', render: (row) => <span className="t-secondary">{actionLabel(row.action, boardLabel(boards, row.board))}</span> },
    { key: 'target', label: '对象', render: (row) => <span className="t-caption t-clamp-1">{targetLabel(row.action, row.target, boardLabel(boards, row.board))}</span> },
    { key: 'result', label: '结果', sortable: false, render: (row) => <OpsResultBadge result={row.result} /> },
  ];

  const boardOptions = [{ value: '', label: '全部板块' }, ...boards.map((board) => ({ value: board.key, label: board.label }))];

  return (
    <div className="ops-module ops-audit">
      <PageHead
        title="操作日志"
        description="记录平台内的账号、活动、时长、物资与财务操作，可按角色、板块与结果检索。"
        actions={canSettings ? <OpsLinkButton href="/console/admin?view=status" variant="secondary" size="md" icon={ActivityIcon}>数据与连接</OpsLinkButton> : null}
      />
      <Panel
        title="全部操作记录"
        actions={
          <Button variant="ghost" size="sm" icon={RefreshIcon} onClick={() => void reload()}>
            刷新
          </Button>
        }
      >
        <div className="flex flex-col gap-4">
          <form
            className="ops-audit__toolbar"
            onSubmit={(event) => {
              event.preventDefault();
              applyFilters();
            }}
          >
            <div className="ops-audit__time">
              <span className="t-label text-ink-secondary">时间</span>
              <Segmented
                items={RANGE_OPTIONS}
                value={filters.range}
                ariaLabel="时间范围"
                role="radiogroup"
                onChange={(value) => setFilters((previous) => ({ ...previous, range: value, before: '', page: 1 }))}
              />
            </div>
            <Field
              className="ops-audit__search"
              name="actor"
              type="search"
              label="操作人"
              labelHidden
              icon={SearchIcon}
              placeholder="姓名、账号或邮箱"
              maxLength={120}
              value={actorDraft}
              onInput={(event) => setActorDraft(event.target.value)}
            />
            <Field
              className="ops-audit__select"
              name="board"
              label="板块"
              labelHidden
              options={boardOptions}
              searchable={false}
              value={filters.board}
              onInput={(event) => setFilters((previous) => ({ ...previous, board: event.target.value, before: '', page: 1 }))}
            />
            <Field
              className="ops-audit__select"
              name="result"
              label="结果"
              labelHidden
              options={RESULT_OPTIONS}
              searchable={false}
              value={filters.result}
              onInput={(event) => setFilters((previous) => ({ ...previous, result: event.target.value, before: '', page: 1 }))}
            />
            <div className="ops-audit__actions">
              <Button type="submit" variant="primary" size="sm">
                查询
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={resetFilters}>
                重置
              </Button>
            </div>
          </form>

          <p className="t-caption t-muted" role="status">
            {entries.length
              ? `本页 ${entries.length} 条 · 扫描 ${region.data?.scanned || entries.length} 条${region.data?.hasMore ? ' · 还有更早的记录' : ''}`
              : ''}
          </p>

          <OpsRegion region={region} errorTitle="操作日志无法加载" skeleton={<SkeletonRows count={8} />}>
            {(payload) => {
              const rows = payload.entries ?? [];
              if (!rows.length) {
                return (
                  <EmptyState
                    icon={ActivityIcon}
                    title="没有匹配的操作记录"
                    description="换一个时间范围、板块或操作人再试。"
                  />
                );
              }
              return (
                <DataTable<AuditEntry>
                  columns={columns}
                  rows={rows.map((entry, index) => ({ ...entry, id: entry.id || `${entry.at ?? ''}-${index}` }))}
                  getKey={(row) => row.id || `${row.at ?? ''}`}
                  searchable={false}
                  onRowClick={showDetail}
                />
              );
            }}
          </OpsRegion>

          <div className="ops-audit__pager">
            <Button
              variant="ghost"
              size="sm"
              disabled={filters.page <= 1}
              onClick={() => setFilters((previous) => ({ ...previous, before: '', page: 1 }))}
            >
              较新
            </Button>
            <span className="t-caption t-muted">{`第 ${filters.page} 页`}</span>
            <Button
              variant="ghost"
              size="sm"
              disabled={!region.data?.hasMore}
              onClick={() =>
                setFilters((previous) => ({ ...previous, before: entries.at(-1)?.at || '', page: previous.page + 1 }))
              }
            >
              更早
            </Button>
          </div>
        </div>
      </Panel>
    </div>
  );
}