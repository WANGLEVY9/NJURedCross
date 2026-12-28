'use client';

/**
 * 出入库流水区域（S3 独占）—— materials-preview.js:1106-1209 `renderFlows`
 *
 * 冻结签名见 spec §1.5：`(props: MaterialsRegionProps) => ReactElement`。
 * 壳层常驻挂载本区域并用 hidden 切换（D5），所以这里绝不条件卸载自己。
 *
 * 保留的语义：
 * - §2.2 服务端过滤：八个筛选字段提交后才进 URL 并触发读取，不是前端过滤。
 * - MP:1138-1140 from > to → 只给「结束日期」setError + focus，不发请求。
 * - MP:1146 所有字段 Enter 都触发查询（这里用 form onSubmit 表达）。
 * - MP:1159-1163 页码越界自动回退最后一页（§4.2：不是缺陷）。
 * - MP:1181 countLabel、MP:1188 分页 caption、MP:1204 底部说明逐字照抄。
 * - D6 首次加载才出骨架；翻页/改筛选保留旧行 + aria-busy。
 * - D7 区域级失败 → ErrorState；刷新失败保留数据并在下方追加可重试错误。
 * - D10 CSV 只导出当前页，文件名 `物资流水-当前页${page}.csv`。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import * as fmt from '@njuredcross/shared/format';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import type { MenuItem } from '@/components/ui/overlay';
import { SkeletonRows } from '@/components/ui/skeleton';
import { useAsyncRegion } from '@/components/ui/async-region';
import { flows, type FlowsPayload } from '../api';
import { useMaterialsQuery } from '../bits';
import type { MaterialFlow, MaterialsRegionProps } from '../model';
import { downloadFlowsCsv } from './csv';
import { FlowReviewDrawer } from './flow-review-drawer';
import {
  DEFAULT_FLOW_QUERY,
  FLOW_OPERATION_OPTIONS,
  FLOW_PAGE_SIZES,
  FLOW_SCOPE_OPTIONS,
  readFlowQuery,
  writeFlowQuery,
  type FlowQuery,
} from './query';

const SearchIcon = CONSOLE_ICONS.search ?? FALLBACK_ICON;
const DownloadIcon = CONSOLE_ICONS.download ?? FALLBACK_ICON;
const EyeIcon = CONSOLE_ICONS.eye ?? FALLBACK_ICON;

interface FlowDraft {
  q: string;
  assetCode: string;
  operation: string;
  operator: string;
  from: string;
  to: string;
  errorOnly: string;
  pageSize: string;
}

function draftOf(query: FlowQuery): FlowDraft {
  return {
    q: query.q,
    assetCode: query.assetCode,
    operation: query.operation,
    operator: query.operator,
    from: query.from,
    to: query.to,
    errorOnly: query.errorOnly,
    pageSize: String(query.pageSize),
  };
}

/** MP:1170 —— 入库 / 归还 / 盘点增加 → success，报损 → error，其余 accent。 */
function operationTone(operation: string): 'success' | 'error' | 'accent' {
  if (['入库', '归还', '盘点增加'].includes(operation)) return 'success';
  return operation === '报损' ? 'error' : 'accent';
}

/** MP:1178 —— 四态优先级不可调换。 */
function reviewBadge(row: MaterialFlow): ReactElement {
  if (row.syncPending) return <Badge tone="warning">状态待同步</Badge>;
  if (row.resolution) return <Badge tone="neutral">已有核查说明</Badge>;
  if (row.loss > 0 || row.operation === '报损') {
    return <Badge tone="error">{row.operation === '报损' ? '报损待核查' : '损耗待核查'}</Badge>;
  }
  return <Badge tone="success">已记录</Badge>;
}

export function FlowsRegion({ snapshot, reload }: MaterialsRegionProps): ReactElement {
  const { searchParams, write } = useMaterialsQuery();
  const query = useMemo(() => readFlowQuery(searchParams), [searchParams]);
  const [draft, setDraft] = useState<FlowDraft>(() => draftOf(query));
  const [dateError, setDateError] = useState<string | null>(null);
  const [review, setReview] = useState<MaterialFlow | null>(null);

  const toRef = useRef<FieldHandle | null>(null);
  const previousRef = useRef<HTMLButtonElement | null>(null);
  const nextRef = useRef<HTMLButtonElement | null>(null);
  const pagerFocusRef = useRef(false);
  // load 在事件里被调用，必须读到最新一次已提交的查询，而不是闭包里的旧值。
  const queryRef = useRef(query);

  const load = useCallback(() => flows(queryRef.current), []);
  const region = useAsyncRegion<FlowsPayload>({ load, lazy: true });
  const { reload: reloadFlows, data, loading, loaded, error, refreshError } = region;

  useEffect(() => {
    queryRef.current = query;
    void reloadFlows();
  }, [query, reloadFlows]);

  // MP:1159-1163 —— 请求页越过最后一页时回退，改 URL 触发下一次读取。
  useEffect(() => {
    if (!data) return;
    const last = Math.max(1, data.totalPages);
    if (data.page > last) write((params) => params.set('page', String(last)));
  }, [data, write]);

  // MP:1191 —— 翻页后焦点落到可用的那个翻页按钮。
  useEffect(() => {
    if (!pagerFocusRef.current || !data) return;
    pagerFocusRef.current = false;
    const target = data.page >= data.totalPages ? previousRef : nextRef;
    target.current?.focus();
  }, [data]);

  const rows = data?.flows ?? [];
  const page = data?.page ?? query.page;
  const totalPages = Math.max(1, data?.totalPages ?? 1);
  const truncated = Object.values(data?.reads ?? {}).some((read) => read?.truncated);

  const runQuery = useCallback(() => {
    const from = draft.from.trim();
    const to = draft.to.trim();
    // MP:1138-1140 —— 日期倒置只报错，不发请求。
    if (from && to && from > to) {
      setDateError('结束日期不能早于起始日期');
      toRef.current?.focus();
      return;
    }
    setDateError(null);
    write((params) =>
      writeFlowQuery(params, {
        page: 1,
        pageSize: Number(draft.pageSize) || DEFAULT_FLOW_QUERY.pageSize,
        q: draft.q,
        assetCode: draft.assetCode,
        operation: draft.operation,
        operator: draft.operator,
        from,
        to,
        errorOnly: draft.errorOnly,
      }),
    );
  }, [draft, write]);

  const clearQuery = useCallback(() => {
    setDraft(draftOf(DEFAULT_FLOW_QUERY));
    setDateError(null);
    write((params) => writeFlowQuery(params, DEFAULT_FLOW_QUERY));
  }, [write]);

  const goPage = useCallback(
    (next: number) => {
      pagerFocusRef.current = true;
      write((params) => params.set('page', String(next)));
    },
    [write],
  );

  const exportCsv = useCallback(() => {
    if (!data || !data.flows.length) return;
    downloadFlowsCsv(data.flows, data.page);
  }, [data]);

  const afterWrite = useCallback(() => {
    void reload();
    void reloadFlows();
  }, [reload, reloadFlows]);

  const setField = useCallback((key: keyof FlowDraft, value: string) => {
    setDraft((previous) => ({ ...previous, [key]: value }));
  }, []);

  const assetOptions = useMemo(
    () => [
      { value: '', label: '全部物资' },
      ...snapshot.inventory.map((item) => ({ value: item.code, label: `${item.name} · ${item.code}` })),
    ],
    [snapshot.inventory],
  );

  const columns: DataTableColumn<MaterialFlow>[] = [
    { key: 'operation', label: '操作', render: (row) => <Badge tone={operationTone(row.operation)}>{row.operation}</Badge> },
    { key: 'material', label: '物资', strong: true },
    {
      key: 'assetCode',
      label: '资产编码',
      mono: true,
      render: (row) => <code className="t-data t-faint">{fmt.shortCode(row.assetCode, 8)}</code>,
    },
    { key: 'quantity', label: '数量', align: 'right' },
    { key: 'loss', label: '损耗', align: 'right', render: (row) => <span>{row.loss || 0}</span> },
    {
      key: 'change',
      label: '库存变化',
      sortable: false,
      render: (row) => <span className="t-data">{`${row.before} → ${row.after}`}</span>,
    },
    { key: 'operator', label: '操作人' },
    { key: 'date', label: '时间', render: (row) => <span className="t-caption">{fmt.dateTime(row.date)}</span> },
    { key: 'syncPending', label: '核查', sortable: false, render: reviewBadge },
  ];

  const buildRowMenu = useCallback(
    (row: MaterialFlow): MenuItem[] => [{ label: '查看 / 核查流水', icon: EyeIcon, onSelect: () => setReview(row) }],
    [],
  );

  return (
    <div className="mt-flow stack-3" aria-busy={loading || undefined} data-slot="flows">
      <div className="mt-flow__head">
        <h2 className="t-h3">出入库流水</h2>
        <p className="t-caption t-muted">
          {`服务端已记账 ${snapshot.stats.flowCount} 条流水 · 概览最近 ${snapshot.recentFlows.length} 条 · 筛选与排序都在服务端完成`}
        </p>
      </div>
      {/* MP:1201-1205 —— 筛选区在表格之外，查询失败时仍然可见可改。 */}
      <form
        className="mt-flow-filters"
        onSubmit={(event) => {
          event.preventDefault();
          runQuery();
        }}
      >
        <div className="mt-flow-filters__grid">
          <Field
            label="关键词"
            name="q"
            value={draft.q}
            placeholder="物资、编码、去向或备注"
            onInput={(event) => setField('q', event.target.value)}
          />
          <Field
            label="资产编码"
            name="assetCode"
            value={draft.assetCode}
            options={assetOptions}
            onInput={(event) => setField('assetCode', event.target.value)}
          />
          <Field
            label="操作类型"
            name="operation"
            value={draft.operation}
            options={FLOW_OPERATION_OPTIONS}
            onInput={(event) => setField('operation', event.target.value)}
          />
          <Field
            label="操作人"
            name="operator"
            value={draft.operator}
            placeholder="按操作人搜索"
            onInput={(event) => setField('operator', event.target.value)}
          />
          <Field
            label="起始日期"
            name="from"
            type="date"
            value={draft.from}
            onInput={(event) => setField('from', event.target.value)}
          />
          <Field
            ref={toRef}
            label="结束日期"
            name="to"
            type="date"
            value={draft.to}
            error={dateError}
            onInput={(event) => {
              setField('to', event.target.value);
              setDateError(null);
            }}
          />
          <Field
            label="核查范围"
            name="errorOnly"
            value={draft.errorOnly}
            options={FLOW_SCOPE_OPTIONS}
            onInput={(event) => setField('errorOnly', event.target.value)}
          />
          <Field
            label="每页条数"
            name="pageSize"
            value={draft.pageSize}
            options={[...FLOW_PAGE_SIZES]}
            onInput={(event) => setField('pageSize', event.target.value)}
          />
        </div>
        <div className="row-3 row-wrap">
          <Button type="submit" variant="primary" size="sm" icon={SearchIcon} loading={loading}>
            查询流水
          </Button>
          <Button variant="ghost" size="sm" onClick={clearQuery} disabled={loading}>
            清空条件
          </Button>
          <span className="flex-1" />
          <Button
            variant="secondary"
            size="sm"
            icon={DownloadIcon}
            onClick={exportCsv}
            disabled={!rows.length || loading}
          >
            导出当前页 CSV
          </Button>
        </div>
        <p className="t-caption t-muted">
          导出包含当前页的已查询记录，不会导出其他页。点击流水可填写或更新核查说明，也可恢复待同步申请。
        </p>
      </form>
      {loading && !loaded ? <SkeletonRows count={6} /> : null}
      {data ? (
        <>
          <DataTable<MaterialFlow>
            columns={columns}
            rows={rows}
            getKey={(row) => row.id}
            searchable={false}
            mobileCards
            countLabel={(count) => `本页 ${count} 条 · 筛选结果共 ${data?.total ?? 0} 条`}
            empty={
              <EmptyState
                icon={SearchIcon}
                title="没有符合条件的流水"
                description="可以清空条件或扩大日期范围。"
              />
            }
            onRowClick={(row) => setReview(row)}
            buildRowMenu={buildRowMenu}
          />
          <div className="row-3 row-wrap">
            <span className="t-caption t-muted">{`第 ${page} / ${totalPages} 页 · 按时间从新到旧`}</span>
            <span className="flex-1" />
            <Button
              ref={previousRef}
              variant="secondary"
              size="sm"
              disabled={page <= 1 || loading}
              onClick={() => goPage(page - 1)}
            >
              上一页
            </Button>
            <Button
              ref={nextRef}
              variant="secondary"
              size="sm"
              disabled={page >= totalPages || loading}
              onClick={() => goPage(page + 1)}
            >
              下一页
            </Button>
          </div>
          {truncated ? (
            <Notice tone="warning" title="流水读取不完整">
              数据读取达到上限，当前筛选结果不完整，导出仅包含本页已读取的数据。
            </Notice>
          ) : null}
        </>
      ) : null}
      {error ? <ErrorState title="流水查询失败" error={error} onRetry={reloadFlows} /> : null}
      {refreshError ? (
        <div data-slot="region-refresh-error">
          <ErrorState title="流水查询失败" error={refreshError} onRetry={reloadFlows} />
        </div>
      ) : null}
      {review ? (
        <FlowReviewDrawer
          key={review.id}
          open
          flow={review}
          onDone={afterWrite}
          onOpenChange={(next) => {
            if (!next) setReview(null);
          }}
        />
      ) : null}
    </div>
  );
}