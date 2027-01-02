'use client';

/**
 * DataTable — the console data grid, browsing and filtering only.
 *
 * Frozen contract:
 *  - business writes never happen in the grid; row actions open a drawer flow;
 *  - zh-CN collation for text, numeric comparison for numbers;
 *  - `aria-sort` headers, keyboard row navigation, Enter opens the row;
 *  - selection survives refreshes and is pruned only for rows that disappeared;
 *  - updates are **incremental**: rows are keyed, so React reuses the existing
 *    DOM nodes. Polling never rebuilds the table, so focus, text selection and
 *    scroll position survive (the native full-rebuild gap is fixed here);
 *  - reorder animation is FLIP over the keyed rows, skipped for reduced motion.
 */
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { ArrowUp, ChevronDown, Inbox, Search, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { captureRects, playFlip } from '@/lib/motion';
import { Button, IconButton } from './button';
import { EmptyState } from './empty-state';
import { attachContextMenu, menuFromTrigger, type MenuItem } from './overlay/store';

export interface Sort {
  key: string;
  direction: 'asc' | 'desc';
}

export interface DataTableColumn<Row> {
  key: string;
  label: string;
  align?: 'left' | 'right';
  sortable?: boolean;
  width?: string;
  mono?: boolean;
  strong?: boolean;
  tight?: boolean;
  className?: string;
  value?: (row: Row) => unknown;
  render?: (row: Row) => ReactNode;
}

export interface DataTableHandle {
  setRows: (next: unknown[]) => void;
  getSelection: () => string[];
  clearSelection: () => void;
  refresh: () => void;
}

export interface DataTableProps<Row> {
  columns: DataTableColumn<Row>[];
  rows?: Row[];
  getKey?: (row: Row) => string | number;
  onRowClick?: (row: Row) => void;
  buildRowMenu?: (row: Row) => MenuItem[];
  buildRowAction?: (row: Row) => ReactNode;
  rowActionLabel?: string;
  selectable?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  searchKeys?: string[] | null;
  filters?: ReactNode;
  actions?: ReactNode;
  empty?: ReactNode;
  countLabel?: (count: number) => string;
  initialSort?: Sort | null;
  pageSize?: number;
  mobileCards?: boolean;
  initialQuery?: string;
  onStateChange?: (state: { query: string; sort: Sort | null }) => void;
  /** All matches before pagination, including the initial URL-backed filter. */
  onFilteredRowsChange?: (rows: Row[]) => void;
  onSelectionChange?: (keys: string[]) => void;
  className?: string;
}

function valueOf<Row>(row: Row, column: DataTableColumn<Row>): unknown {
  if (column.value) return column.value(row);
  return (row as Record<string, unknown>)[column.key];
}

const EMPTY_ROWS: unknown[] = [];

function defaultGetKey(row: unknown): string | number {
  const id = (row as { id?: string | number }).id;
  return id ?? JSON.stringify(row);
}

/** React 19 passes `ref` as a normal prop, so the grid stays generic. */
export function DataTable<Row>({
  columns,
  rows = EMPTY_ROWS as Row[],
  getKey = defaultGetKey as (row: Row) => string | number,
  onRowClick,
  buildRowMenu,
  buildRowAction,
  rowActionLabel = '操作',
  selectable = false,
  searchable = true,
  searchPlaceholder = '搜索当前列表',
  searchKeys = null,
  filters,
  actions,
  empty,
  countLabel = (count: number) => `${count} 条记录`,
  initialSort = null,
  pageSize = 0,
  mobileCards = true,
  initialQuery = '',
  onStateChange,
  onFilteredRowsChange,
  onSelectionChange,
  className,
  ref,
}: DataTableProps<Row> & { ref?: Ref<DataTableHandle> }) {
  const [data, setData] = useState<Row[]>(rows);
  const [query, setQuery] = useState(initialQuery);
  const [sort, setSort] = useState<Sort | null>(initialSort);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [revision, setRevision] = useState(0);
  const bodyRef = useRef<HTMLTableSectionElement | null>(null);
  const rowRefs = useRef(new Map<string, HTMLTableRowElement>());
  const previousRects = useRef(new Map<string, DOMRect>());

  // Controlled rows: a new array from the parent (e.g. a poll) is adopted
  // without touching focus or selection beyond pruning vanished keys.
  useEffect(() => {
    setData(rows);
  }, [rows]);

  const prune = useCallback(
    (next: Row[]) => {
      const keys = new Set(next.map((row) => String(getKey(row))));
      setSelected((current) => {
        const kept = new Set([...current].filter((key) => keys.has(key)));
        return kept.size === current.size ? current : kept;
      });
    },
    [getKey],
  );

  useEffect(() => {
    prune(data);
  }, [data, prune]);

  useEffect(() => {
    onSelectionChange?.([...selected]);
  }, [selected, onSelectionChange]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    let result = data;
    if (needle) {
      const keys = searchKeys ?? columns.map((column) => column.key);
      result = result.filter((row) =>
        keys.some((key) => {
          const column = columns.find((candidate) => candidate.key === key);
          const raw = column ? valueOf(row, column) : (row as Record<string, unknown>)[key];
          return String(raw ?? '').toLowerCase().includes(needle);
        }),
      );
    }
    if (sort) {
      const column = columns.find((candidate) => candidate.key === sort.key);
      if (column) {
        const direction = sort.direction === 'asc' ? 1 : -1;
        result = [...result].sort((a, b) => {
          const va = valueOf(a, column);
          const vb = valueOf(b, column);
          if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * direction;
          return String(va ?? '').localeCompare(String(vb ?? ''), 'zh-CN') * direction;
        });
      }
    }
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, query, sort, columns, searchKeys, revision]);

  useLayoutEffect(() => {
    onFilteredRowsChange?.(visible);
  }, [visible, onFilteredRowsChange]);

  const pages = pageSize ? Math.max(1, Math.ceil(visible.length / pageSize)) : 1;
  const currentPage = Math.max(0, Math.min(page, pages - 1));
  const pageRows = pageSize ? visible.slice(currentPage * pageSize, (currentPage + 1) * pageSize) : visible;
  const orderKey = pageRows.map((row) => String(getKey(row))).join('|');

  // FLIP: compare against the rects captured after the previous commit.
  useLayoutEffect(() => {
    const nodes = [...rowRefs.current.values()].filter((node) => node.isConnected);
    playFlip(nodes, previousRects.current);
    previousRects.current = captureRects(nodes);
  }, [orderKey]);

  // Initial values came from the URL. Reporting them as an edit would clear
  // a pending notification target before the enclosing panel can open it.
  const reported = useRef({ query, sort });
  useEffect(() => {
    if (reported.current.query === query && reported.current.sort === sort) return;
    reported.current = { query, sort };
    onStateChange?.({ query, sort });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, sort]);

  // Right-click menus delegate from the body, exactly like the native grid.
  useEffect(() => {
    const body = bodyRef.current;
    if (!body || !buildRowMenu) return;
    return attachContextMenu(body, 'tr[data-row-key]', (target) => {
      const key = (target as HTMLElement).dataset.rowKey;
      const row = data.find((item) => String(getKey(item)) === key);
      return row ? buildRowMenu(row) : [];
    });
  }, [buildRowMenu, data, getKey]);

  useImperativeHandle(
    ref,
    () => ({
      setRows(next: unknown[]) {
        setData(next as Row[]);
        prune(next as Row[]);
      },
      getSelection: () => [...selected],
      clearSelection: () => setSelected(new Set()),
      refresh: () => setRevision((value) => value + 1),
    }),
    [selected, prune],
  );

  const toggleSort = (column: DataTableColumn<Row>) => {
    if (column.sortable === false) return;
    setSort((current) => ({ key: column.key, direction: current?.key === column.key && current.direction === 'asc' ? 'desc' : 'asc' }));
    setPage(0);
  };

  const onRowKeyDown = (event: KeyboardEvent<HTMLTableRowElement>, row: Row) => {
    if (event.key === 'Enter' && onRowClick) {
      event.preventDefault();
      onRowClick(row);
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const siblings = [...(bodyRef.current?.querySelectorAll<HTMLTableRowElement>('tr[data-row-key]') ?? [])];
      const index = siblings.indexOf(event.currentTarget);
      siblings[index + (event.key === 'ArrowDown' ? 1 : -1)]?.focus();
    }
  };

  const toggleSelected = (key: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const hasRows = visible.length > 0;

  return (
    <div className={cn('flex flex-col gap-3', className)} data-slot="data-table" data-mobile-cards={mobileCards ? 'true' : undefined}>
      <div className="flex flex-wrap items-center gap-2" data-slot="table-toolbar">
        {searchable ? (
          <div className="relative flex min-w-48 flex-1 items-center sm:max-w-72" data-slot="table-search">
            <Search aria-hidden className="pointer-events-none absolute left-3 size-4 text-faint" />
            <input
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(0);
              }}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="h-9 w-full rounded-control border border-line bg-surface-raised pl-9 pr-8 font-ui text-secondary text-ink placeholder:text-faint focus:border-line-accent focus:outline-none focus-visible:ring-3 focus-visible:ring-accent-ring"
            />
            {query ? (
              <IconButton
                label="清空搜索"
                icon={X}
                size="sm"
                variant="ghost"
                className="absolute right-1 size-7"
                onClick={() => {
                  setQuery('');
                  setPage(0);
                }}
              />
            ) : null}
          </div>
        ) : null}
        {filters}
        <span className="flex-1" data-slot="table-toolbar-spacer" />
        <span role="status" aria-live="polite" aria-atomic="true" className="t-caption t-muted tabular-nums" data-slot="table-count">
          {countLabel(visible.length)}
        </span>
        {actions}
      </div>

      {hasRows ? (
        <>
          <p className="t-caption t-muted" data-slot="table-scroll-hint">左右滑动查看全部列{onRowClick ? '；点击记录查看详情' : ''}。</p>
          <div
            tabIndex={0}
            role="region"
            aria-label="数据列表，可左右滑动查看全部列"
            className="table-wrap overflow-x-auto rounded-lg border border-line bg-surface-raised focus-visible:ring-3 focus-visible:ring-accent-ring"
          >
            <table className="w-full border-collapse font-ui text-secondary" data-slot="table">
              <thead>
                <tr className="border-b border-line bg-surface-muted/60">
                  {selectable ? (
                    <th scope="col" className="w-10 px-3 py-2">
                      <span className="sr-only">选择</span>
                    </th>
                  ) : null}
                  {columns.map((column) => {
                    const sortable = column.sortable !== false;
                    const active = sort?.key === column.key;
                    return (
                      <th
                        key={column.key}
                        scope="col"
                        tabIndex={sortable ? 0 : undefined}
                        aria-sort={sortable ? (active ? (sort?.direction === 'asc' ? 'ascending' : 'descending') : 'none') : undefined}
                        data-sortable={sortable ? 'true' : undefined}
                        data-sort={active ? sort?.direction : undefined}
                        onClick={sortable ? () => toggleSort(column) : undefined}
                        onKeyDown={
                          sortable
                            ? (event) => {
                                if (event.key === 'Enter' || event.key === ' ') {
                                  event.preventDefault();
                                  toggleSort(column);
                                }
                              }
                            : undefined
                        }
                        className={cn(
                          'px-3 py-2 text-left t-label whitespace-nowrap text-muted',
                          sortable && 'cursor-pointer select-none hover:text-ink',
                          column.align === 'right' && 'text-right',
                          column.className,
                        )}
                      >
                        <span className="inline-flex items-center gap-1">
                          <span>{column.label}</span>
                          {sortable ? (
                            <ArrowUp
                              aria-hidden
                              className={cn(
                                'size-3 transition-transform duration-150 ease-out',
                                active ? 'text-accent opacity-100' : 'opacity-30',
                                active && sort?.direction === 'desc' && 'rotate-180',
                              )}
                            />
                          ) : null}
                        </span>
                      </th>
                    );
                  })}
                  {buildRowMenu || buildRowAction ? (
                    <th scope="col" className="w-16 px-3 py-2 text-left t-label text-muted">
                      {buildRowMenu ? '操作' : rowActionLabel}
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody ref={bodyRef}>
                {pageRows.map((row) => {
                  const key = String(getKey(row));
                  const isSelected = selected.has(key);
                  return (
                    <tr
                      key={key}
                      ref={(node) => {
                        if (node) {
                          node.dataset.flipKey = key;
                          rowRefs.current.set(key, node);
                        } else rowRefs.current.delete(key);
                      }}
                      data-row-key={key}
                      data-clickable={onRowClick ? 'true' : undefined}
                      data-selected={isSelected ? 'true' : undefined}
                      tabIndex={onRowClick ? 0 : undefined}
                      onClick={onRowClick ? () => onRowClick(row) : undefined}
                      onKeyDown={(event) => onRowKeyDown(event, row)}
                      className={cn(
                        'border-b border-line last:border-b-0 transition-colors duration-150 ease-out',
                        onRowClick && 'cursor-pointer hover:bg-surface-muted/60',
                        isSelected && 'bg-accent-soft/50',
                      )}
                      data-slot="row"
                    >
                      {selectable ? (
                        <td className="w-10 px-3 py-2" data-label="选择" onClick={(event) => event.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={isSelected}
                            aria-label="选择该行"
                            onChange={() => toggleSelected(key)}
                            className="size-4 accent-[var(--action-primary)]"
                          />
                        </td>
                      ) : null}
                      {columns.map((column, index) => (
                        <td
                          key={column.key}
                          data-label={column.label}
                          data-summary={column.strong || index < 3 || /status|approval/i.test(column.key) ? 'true' : undefined}
                          className={cn(
                            'px-3 py-2 align-middle text-ink-secondary',
                            column.align === 'right' && 'text-right font-data tabular-nums',
                            column.mono && 'font-data tabular-nums',
                            column.strong && 'font-medium text-ink',
                            column.tight && 'w-px whitespace-nowrap',
                            column.className,
                          )}
                        >
                          {column.render ? column.render(row) : String(valueOf(row, column) ?? '—')}
                        </td>
                      ))}
                      {buildRowMenu ? (
                        <td
                          className="w-16 px-3 py-2 text-right"
                          data-label="操作"
                          onClick={(event) => event.stopPropagation()}
                          onKeyDown={(event) => event.stopPropagation()}
                        >
                          <span data-slot="row-action">
                            <IconButton
                              label="操作"
                              icon={ChevronDown}
                              size="sm"
                              variant="ghost"
                              onClick={(event) => menuFromTrigger(event.currentTarget, buildRowMenu(row))}
                            />
                          </span>
                        </td>
                      ) : buildRowAction ? (
                        <td
                          className="w-16 px-3 py-2 text-right"
                          data-label={rowActionLabel}
                          onClick={(event) => event.stopPropagation()}
                          onKeyDown={(event) => event.stopPropagation()}
                        >
                          <span data-slot="row-action">{buildRowAction(row)}</span>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : query ? (
        <EmptyState
          icon={Search}
          title="没有匹配的记录"
          description={`当前筛选条件下没有结果。可以清空关键词「${query}」或调整筛选。`}
          actions={
            <Button
              icon={X}
              onClick={() => {
                setQuery('');
                setPage(0);
              }}
            >
              清空搜索
            </Button>
          }
        />
      ) : (
        empty ?? <EmptyState icon={Inbox} title="这里还没有记录" description="当有新的业务数据时会自动出现在这里。" />
      )}

      {pageSize && pages > 1 ? (
        <nav aria-label="列表分页" className="flex items-center justify-center gap-3">
          <Button size="sm" disabled={currentPage === 0} onClick={() => setPage((value) => Math.max(0, value - 1))}>
            上一页
          </Button>
          <span role="status" className="t-caption t-muted tabular-nums">
            第 {currentPage + 1} / {pages} 页 · 每页 {pageSize} 条
          </span>
          <Button size="sm" disabled={currentPage >= pages - 1} onClick={() => setPage((value) => Math.min(pages - 1, value + 1))}>
            下一页
          </Button>
        </nav>
      ) : null}

      {selectable && selected.size ? (
        <div
          role="status"
          className="sticky bottom-4 z-dock mx-auto flex items-center gap-3 rounded-full border border-line bg-surface-inverse px-4 py-2 text-on-inverse shadow-e3"
          data-slot="selection-bar"
        >
          <span className="t-caption">已选择 {selected.size} 项</span>
          <span aria-hidden className="h-4 w-px bg-on-inverse/30" />
          <Button size="sm" variant="ghost" className="text-on-inverse hover:bg-on-inverse/10 hover:text-on-inverse" onClick={() => setSelected(new Set())}>
            清除选择
          </Button>
        </div>
      ) : null}
    </div>
  );
}