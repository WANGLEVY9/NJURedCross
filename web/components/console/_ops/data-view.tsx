'use client';

/**
 * 数据中心 — port of `public/app/console/pages/data.js` (372 lines).
 *
 * Browsing is open to anyone with the `data` scope; raw writes stay locked until
 * an explicit, phrase-confirmed unlock that only lives in this page's memory
 * (data.js:36, 266-293). The unlock never persists to the URL or storage, and a
 * table whose `dataAccess.write` is false can only be changed through its own
 * business module.
 *
 * Native quirks kept on purpose:
 *  - the master list shows 「没有匹配的表」 even when the server returned zero
 *    tables (data.js:78-81);
 *  - selection falls back to `configuredTable` even if that name is not in the
 *    dictionary, which lands on the detail empty state (data.js:52);
 *  - sensitive columns are masked in the preview *and* stay masked after an
 *    unlock; the drawer still offers them, with a minimisation hint;
 *  - copying a row ID from the row menu gives no feedback at all (data.js:230);
 *  - an empty drawer submit warns instead of disabling the button (data.js:155).
 *
 * Deliberate deviations (see /tmp/handoff-console-data.md): the row preview is
 * not re-read when the write lock is toggled, the drawer has no draft guard
 * because native never installs one, and the drawer footer follows the frozen
 * cancel-left / submit-right order.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { PageHead, Panel } from '@/components/ui/panel';
import { SkeletonMetrics, SkeletonRows } from '@/components/ui/skeleton';
import { StatusIndicator } from '@/components/ui/status-indicator';
import { MetricRow } from '@/components/ui/metric';
import { ReloadAction, SummaryMetric, useAsyncRegion } from '@/components/ui/async-region';
import { confirmAction, Drawer, Sheet, type MenuItem } from '@/components/ui/overlay';
import { truncate } from '@njuredcross/shared/format';
import { ApiError } from '@/lib/api';
import { useFlash } from '../flash';
import { CONSOLE_ICONS, FALLBACK_ICON } from '../icons';
import { useMediaQuery } from '../use-media';
import { OpsRegion, useOpsPaint } from './ops-bits';
import {
  appendTableRow,
  deleteTableRow,
  readDataHealth,
  readTableRows,
  updateTableRow,
  type DataHealthPayload,
  type DataRow,
  type DataRowInput,
  type DataRowsPayload,
  type DataSchemaTable,
} from './data-api';
import {
  copyRowId,
  DataCopyCode,
  DataFieldGrid,
  DataListRow,
  DataRegion,
  DataUnlockBar,
  dataFailure,
  displayValue,
  editableColumns,
  isSensitive,
  UNLOCK_PHRASE,
} from './data-bits';

const SearchIcon = CONSOLE_ICONS.search ?? FALLBACK_ICON;
const TableIcon = CONSOLE_ICONS.table ?? FALLBACK_ICON;
const InboxIcon = CONSOLE_ICONS.inbox ?? FALLBACK_ICON;
const PlusIcon = CONSOLE_ICONS.plus ?? FALLBACK_ICON;
const CheckIcon = CONSOLE_ICONS.check ?? FALLBACK_ICON;
const EditIcon = CONSOLE_ICONS.edit ?? FALLBACK_ICON;
const CopyIcon = CONSOLE_ICONS.copy ?? FALLBACK_ICON;
const TrashIcon = CONSOLE_ICONS.trash ?? FALLBACK_ICON;
const LockIcon = CONSOLE_ICONS.lock ?? FALLBACK_ICON;
const EyeIcon = CONSOLE_ICONS.eye ?? FALLBACK_ICON;

const NARROW_QUERY = '(max-width: 720px)';

/** data.js:222 — SeaTable rows are keyed by `_id`, never by index. */
function rowKey(row: DataRow): string {
  return row._id;
}

export function DataView() {
  useOpsPaint();
  const { notify } = useFlash();
  const structure = useAsyncRegion<DataHealthPayload>({ load: () => readDataHealth() });
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  /** data.js:36 — page memory only: leaving or reloading re-locks writes. */
  const [writeUnlocked, setWriteUnlocked] = useState(false);

  const payload = structure.data;
  const tables = useMemo(() => payload?.tables ?? [], [payload]);

  /** data.js:52 — keep the selection across a refresh while the table exists. */
  useEffect(() => {
    if (!payload) return;
    const names = (payload.tables ?? []).map((table) => table.name);
    setSelected((current) => (current && names.includes(current) ? current : payload.configuredTable || names[0] || null));
  }, [payload]);

  const table = tables.find((item) => item.name === selected) ?? null;

  const totals = useMemo(
    () =>
      tables.reduce(
        (sum, item) => ({ columns: sum.columns + item.columns.length, views: sum.views + item.views.length }),
        { columns: 0, views: 0 },
      ),
    [tables],
  );

  /** data.js:75-76 — the needle is trimmed and lowercased, names only. */
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return tables.filter((item) => !needle || item.name.toLowerCase().includes(needle));
  }, [query, tables]);

  /** data.js:266-293 — the unlock is a phrase-confirmed, per-page decision. */
  const toggleWrite = useCallback(
    async (next: boolean) => {
      if (!next) {
        setWriteUnlocked(false);
        notify({ tone: 'info', title: '写入已重新锁定' });
        return;
      }
      if (table?.dataAccess?.write !== true) {
        notify({
          tone: 'warning',
          title: '这张表不能从数据中心写入',
          message: table?.dataAccess?.reason || '请使用对应业务模块完成操作。',
        });
        return;
      }
      const confirmed = await confirmAction({
        title: '解锁原始数据写入？',
        description: '解锁后可以直接新增、编辑与删除 SeaTable 行。这个入口不经过业务状态机校验，容易造成数据不一致。',
        details: ['日常审批、出入库与签到请使用对应业务模块', '离开或刷新页面后会自动重新锁定'],
        confirmLabel: '我理解风险，解锁写入',
        tone: 'danger',
        requirePhrase: UNLOCK_PHRASE,
      });
      setWriteUnlocked(confirmed);
      if (confirmed) notify({ tone: 'warning', title: '原始写入已解锁', message: '请谨慎操作，完成后请立即重新锁定。' });
    },
    [notify, table],
  );

  return (
    <div className="ops-module">
      <PageHead
        label="数据中心"
        title="SeaTable 表结构与数据"
        description="用于结构核对与数据修正。浏览开放，写入默认锁定：业务操作请回到对应的物资、活动或内容模块。"
        meta={<StatusIndicator label="写入默认锁定" tone="success" />}
        actions={<ReloadAction reload={structure.reload} label="刷新结构" />}
      />

      <OpsRegion
        region={structure}
        errorTitle="表结构无法加载"
        skeleton={
          <div className="stack-6">
            <SkeletonMetrics count={3} />
            <SkeletonRows count={8} />
          </div>
        }
      >
        {(data) => (
          <>
            <MetricRow columns={3}>
              <SummaryMetric label="已接入数据表" value={tables.length} unit="张" />
              <SummaryMetric label="字段总数" value={totals.columns} unit="个" />
              <SummaryMetric label="视图总数" value={totals.views} unit="个" />
            </MetricRow>

            <Notice tone="neutral" icon={LockIcon}>
              数据服务：{data.server}。第二数据源{data.volunteerSourceConfigured ? '已配置（只读）' : '未配置'}。
            </Notice>

            <Panel flush className="dc-split-wrap">
              <div className="dc-split">
                <div className="dc-split__master">
                  <div className="dc-master-head">
                    <div className="dc-search">
                      <SearchIcon aria-hidden className="pointer-events-none absolute left-3 size-4 text-faint" />
                      <input
                        type="search"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder="搜索表名"
                        aria-label="搜索表名"
                        className="h-9 w-full rounded-control border border-line bg-surface-raised pl-9 pr-3 font-ui text-secondary text-ink placeholder:text-faint focus:border-line-accent focus:outline-none focus-visible:ring-3 focus-visible:ring-accent-ring"
                      />
                    </div>
                  </div>
                  <div className="dc-split__list" role={visible.length ? 'listbox' : 'region'} aria-label="已接入的数据表">
                    {visible.length ? (
                      visible.map((item) => (
                        <DataListRow key={item.name} table={item} selected={item.name === selected} onSelect={() => setSelected(item.name)} />
                      ))
                    ) : (
                      <EmptyState icon={SearchIcon} title="没有匹配的表" description="清空关键词后可以看到全部已接入的数据表。" />
                    )}
                  </div>
                </div>
                <div className="dc-split__detail">
                  {table ? (
                    <DataDetail key={table.name} table={table} writeUnlocked={writeUnlocked} onToggleWrite={toggleWrite} />
                  ) : (
                    <EmptyState
                      icon={TableIcon}
                      title="选择左侧的表查看结构与数据"
                      description="这里会展示字段类型、敏感字段标记与前 100 行预览。"
                    />
                  )}
                </div>
              </div>
            </Panel>
          </>
        )}
      </OpsRegion>
    </div>
  );
}

/* ---- Detail pane (data.js:184-356) --------------------------------------- */

function DataDetail({
  table,
  writeUnlocked,
  onToggleWrite,
}: {
  table: DataSchemaTable;
  writeUnlocked: boolean;
  onToggleWrite: (next: boolean) => void | Promise<void>;
}) {
  const { notify } = useFlash();
  const canWrite = table.dataAccess?.write === true;
  const effectiveWrite = writeUnlocked && canWrite;
  const rowsRegion = useAsyncRegion<DataRowsPayload>({ load: () => readTableRows(table.name) });
  const { reload } = rowsRegion;

  /** The drawer keeps its row after `open` goes false so the exit animation
   *  still shows the record that was being edited. */
  const [drawer, setDrawer] = useState<{ open: boolean; row: DataRow | null }>({ open: false, row: null });
  const closeDrawer = useCallback((open: boolean) => setDrawer((current) => ({ ...current, open })), []);
  const openDrawer = useCallback((row: DataRow | null) => setDrawer({ open: true, row }), []);

  /** data.js:236-252 — deletion is irreversible and needs the DELETE phrase. */
  const removeRow = useCallback(
    async (row: DataRow) => {
      const confirmed = await confirmAction({
        title: '删除这一行数据？',
        description: `目标表：${table.name}，行 ID：${row._id}。删除无法通过平台撤销。`,
        confirmLabel: '永久删除',
        tone: 'danger',
        requirePhrase: 'DELETE',
      });
      if (!confirmed) return;
      try {
        await deleteTableRow(table.name, row._id);
        notify({ tone: 'success', title: '已删除该行', message: table.name });
        await reload();
      } catch (error) {
        const flash = dataFailure(error, '删除未完成');
        if (flash) notify(flash);
      }
    },
    [notify, reload, table.name],
  );

  return (
    <div className="dc-detailpad stack-6">
      <header className="stack-3">
        <div className="row-3 row-wrap">
          <Badge tone="neutral">{table.columns.length} 字段</Badge>
          <Badge tone="neutral">{table.views.length} 视图</Badge>
          <StatusIndicator
            label={effectiveWrite ? '写入已解锁' : '只读模式'}
            tone={effectiveWrite ? 'error' : 'success'}
            live={effectiveWrite}
          />
        </div>
        <h2 className="t-h1 text-ink">{table.name}</h2>
        <div className="row-2 row-wrap">
          <DataCopyCode value={table._id} label="复制表 ID" />
        </div>
      </header>

      {canWrite ? (
        <DataUnlockBar unlocked={writeUnlocked} onToggle={(next) => void onToggleWrite(next)} />
      ) : (
        <Notice tone="info" icon={LockIcon} title="专用流程保护">
          {table.dataAccess?.reason || '该表只能通过对应业务模块修改。'}
        </Notice>
      )}

      <DataRegion
        label="字段字典"
        title="结构与敏感字段"
        description="标记为敏感的字段在预览中始终隐藏，即使解锁写入也不会明文展示。"
        dense
      >
        <DataFieldGrid columns={table.columns} />
      </DataRegion>

      <DataRegion
        label="数据预览"
        title="前 100 行"
        description="只展示前 8 个字段，敏感字段以「已隐藏」代替。"
        actions={<ReloadAction reload={reload} />}
        dense
      >
        <div className="stack-4">
          <OpsRegion region={rowsRegion} errorTitle={`无法读取「${table.name}」的数据`} skeleton={<SkeletonRows count={6} />}>
            {(rowsPayload) => (
              <DataRows
                table={table}
                payload={rowsPayload}
                effectiveWrite={effectiveWrite}
                onAppend={() => openDrawer(null)}
                onEdit={(row) => openDrawer(row)}
                onRemove={removeRow}
              />
            )}
          </OpsRegion>
        </div>
      </DataRegion>

      {table.views.length ? (
        <DataRegion label="视图" title="SeaTable 视图" dense>
          <div className="row-2 row-wrap">
            {table.views.map((view) => (
              <Badge key={view._id || view.name} tone="neutral" icon={EyeIcon}>
                {view.name}
              </Badge>
            ))}
          </div>
        </DataRegion>
      ) : null}

      <DataRowDrawer table={table} row={drawer.row} open={drawer.open} onOpenChange={closeDrawer} onDone={() => void reload()} />
    </div>
  );
}

/* ---- Row preview (data.js:196-262) --------------------------------------- */

function DataRows({
  table,
  payload,
  effectiveWrite,
  onAppend,
  onEdit,
  onRemove,
}: {
  table: DataSchemaTable;
  payload: DataRowsPayload;
  effectiveWrite: boolean;
  onAppend: () => void;
  onEdit: (row: DataRow) => void;
  onRemove: (row: DataRow) => void | Promise<void>;
}) {
  /** DataTable adopts a new rows array by identity, so it must be memoised. */
  const rows = useMemo(() => payload.rows ?? [], [payload]);

  /** data.js:209-217 — only the first eight columns, sensitive ones masked. */
  const columns = useMemo<DataTableColumn<DataRow>[]>(
    () =>
      table.columns.slice(0, 8).map((column) => ({
        key: column.name,
        label: column.name,
        value: (row) => (typeof row[column.name] === 'object' ? JSON.stringify(row[column.name] ?? '') : row[column.name]),
        render: (row) =>
          isSensitive(column.name) ? (
            <span className="t-caption t-faint">{row[column.name] ? '已隐藏' : '—'}</span>
          ) : (
            <span className="t-caption t-clamp-1">{displayValue(row[column.name])}</span>
          ),
      })),
    [table],
  );

  const buildRowMenu = useCallback(
    (row: DataRow): MenuItem[] =>
      effectiveWrite
        ? [
            { label: '编辑这一行', icon: EditIcon, onSelect: () => onEdit(row) },
            { label: '复制行 ID', icon: CopyIcon, onSelect: () => copyRowId(row._id) },
            { separator: true },
            { label: '删除这一行', icon: TrashIcon, variant: 'danger', onSelect: () => void onRemove(row) },
          ]
        : [
            { label: '复制行 ID', icon: CopyIcon, onSelect: () => copyRowId(row._id) },
            { label: '写入已锁定', icon: LockIcon, disabled: true, onSelect: () => {} },
          ],
    [effectiveWrite, onEdit, onRemove],
  );

  if (!rows.length) {
    return (
      <EmptyState
        icon={InboxIcon}
        title="这张表还没有数据"
        description="表结构已经就绪。业务流程产生真实记录后会出现在这里。"
        actions={
          effectiveWrite ? (
            <Button variant="primary" icon={PlusIcon} onClick={onAppend}>
              新增记录
            </Button>
          ) : undefined
        }
      />
    );
  }

  return (
    <DataTable<DataRow>
      className="dc-rows"
      columns={columns}
      rows={rows}
      getKey={rowKey}
      searchPlaceholder={`搜索「${table.name}」`}
      countLabel={(count) => `${count} / ${rows.length} 行（最多读取 100 行）`}
      actions={
        effectiveWrite ? (
          <Button size="sm" icon={PlusIcon} onClick={onAppend}>
            新增记录
          </Button>
        ) : undefined
      }
      buildRowMenu={buildRowMenu}
    />
  );
}

/* ---- Raw row drawer (data.js:117-182) ------------------------------------ */

function DataRowDrawer({
  table,
  row,
  open,
  onOpenChange,
  onDone,
}: {
  table: DataSchemaTable;
  row: DataRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const narrow = useMediaQuery(NARROW_QUERY);
  const { notify } = useFlash();
  const [subject, setSubject] = useState<DataRow | null>(row);
  /** Remounts the fields on every open so a previous draft never leaks in. */
  const [session, setSession] = useState(0);
  const controls = useRef(new Map<string, FieldHandle | null>());

  useEffect(() => {
    if (!open) return;
    setSubject(row);
    setSession((value) => value + 1);
  }, [open, row]);

  const editing = Boolean(subject);
  const columns = useMemo(() => editableColumns(table), [table]);

  /** data.js:149-181 — trimmed, non-empty values keyed by column *name*. */
  const submit = async () => {
    const payloadRow: DataRowInput = {};
    for (const column of columns) {
      const value = String(controls.current.get(column.name)?.value ?? '').trim();
      if (value) payloadRow[column.name] = value;
    }
    if (!Object.keys(payloadRow).length) {
      notify({ tone: 'warning', title: '没有可提交的内容', message: '请至少填写一个字段。' });
      return;
    }
    const confirmed = await confirmAction({
      title: editing ? '确认写入这些修改？' : '确认新增这条记录？',
      description: `目标表：${table.name}。请确认填写内容。`,
      details: Object.entries(payloadRow).map(([key, value]) => `${key} = ${truncate(value, 40)}`),
      confirmLabel: editing ? '写入修改' : '新增记录',
      tone: 'danger',
    });
    if (!confirmed) return;
    try {
      if (subject) await updateTableRow(table.name, subject._id, payloadRow);
      else await appendTableRow(table.name, payloadRow);
      notify({ tone: 'success', title: editing ? '修改已写入' : '记录已新增', message: table.name });
      onOpenChange(false);
      onDone();
    } catch (error) {
      if (error instanceof ApiError && (error.status === 400 || error.isConflict)) {
        notify({ tone: 'warning', title: '写入被拒绝', message: error.message });
        return;
      }
      const flash = dataFailure(error, '写入未完成');
      if (flash) notify(flash);
    }
  };

  const Surface = narrow ? Sheet : Drawer;

  return (
    <Surface
      open={open}
      onOpenChange={onOpenChange}
      eyebrow={table.name}
      title={editing ? '编辑记录' : '新增记录'}
      description="按字段填写，避免手写原始 JSON。留空的字段不会被提交。"
      width={560}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <span className="flex-1" />
          <Button variant="primary" icon={CheckIcon} onClick={submit}>
            {editing ? '保存修改' : '新增记录'}
          </Button>
        </>
      }
    >
      <div className="stack-4" key={session}>
        <Notice tone="warning" title="谨慎使用">
          这个入口绕过业务状态机与字段校验，只用于数据修正。日常业务请使用物资、活动等专用流程。
        </Notice>
        {columns.map((column) => (
          <Field
            key={column.key || column.name}
            ref={(node) => {
              controls.current.set(column.name, node);
            }}
            label={column.name}
            name={column.key}
            defaultValue={subject && typeof subject[column.name] !== 'object' ? String(subject[column.name] ?? '') : ''}
            placeholder={`类型：${column.type}`}
            hint={isSensitive(column.name) ? '敏感字段：请确认确有必要写入，并遵循最小化原则。' : undefined}
            multiline={column.type === 'long-text'}
          />
        ))}
      </div>
    </Surface>
  );
}
