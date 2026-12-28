'use client';

/**
 * Page-local pieces for the SeaTable data centre (`console/pages/data.js`).
 *
 * Everything here is either native page logic that is not exported from
 * `@njuredcross/shared` (the sensitive-column pattern, the preview cell
 * vocabulary, the drawer's editable-column filter) or a native primitive the
 * frozen React set does not cover (`region()`, `copyableCode()`, the master
 * list row, the unlock bar). Line references point at the native source.
 *
 * The `.wsregion*` geometry is the shared one (app/styles/console-activity.css:
 * 239-249); only the `dc-*` pieces are declared in console-data.css.
 */
import { useCallback, type ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import type { ApiError } from '@/lib/api';
import { useFlash, type ConsoleFlash } from '../flash';
import { CONSOLE_ICONS, FALLBACK_ICON } from '../icons';
import type { DataColumn, DataSchemaTable } from './data-api';

const CopyIcon = CONSOLE_ICONS.copy ?? FALLBACK_ICON;
const LockIcon = CONSOLE_ICONS.lock ?? FALLBACK_ICON;
const ChevronRightIcon = CONSOLE_ICONS.chevronRight ?? FALLBACK_ICON;

/* ---- Native page logic (data.js:19-31, 119) ------------------------------ */

/** data.js:19 — the column *name* decides sensitivity, never the value. */
const SENSITIVE_PATTERN = /手机|电话|身份证|银行|微信|QQ|邮箱|学号|住址|地址|密码/;

/** data.js:20 — the typed phrase that unlocks raw writes for this page only. */
export const UNLOCK_PHRASE = 'UNLOCK-WRITE';

export function isSensitive(columnName: unknown): boolean {
  return SENSITIVE_PATTERN.test(String(columnName || ''));
}

/** data.js:26-31 — arrays collapse to a count, objects to JSON, blanks to —. */
export function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (Array.isArray(value)) return value.length ? `${value.length} 项` : '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

/** data.js:119 — server-owned column types are never offered in the drawer. */
const READ_ONLY_TYPES = ['creator', 'ctime', 'last-modifier', 'mtime', 'auto-number', 'formula', 'link', 'link-formula', 'button'];

export function editableColumns(table: DataSchemaTable): DataColumn[] {
  return table.columns.filter((column) => !READ_ONLY_TYPES.includes(column.type));
}

/**
 * Native `reportError` (core/toast.js:141-147): an aborted request stays silent,
 * offline gets its own headline, everything else keeps the caller's title and
 * falls back to the same sentence. Returns null when nothing should be shown.
 */
export function dataFailure(error: unknown, title: string): ConsoleFlash | null {
  const failure = error as ApiError & { name?: string };
  if (failure?.name === 'AbortError') return null;
  return {
    tone: 'error',
    title: failure?.status === 0 ? '网络连接中断' : title,
    message: failure?.message || '请稍后重试，或联系平台管理员。',
  };
}

/**
 * data.js:230,256 — copying a row ID from the row menu is deliberately silent:
 * native fires `navigator.clipboard?.writeText(row._id)` with no toast and no
 * catch. The rejection is swallowed here so it cannot surface as an unhandled
 * promise; the visible behaviour (no feedback) is unchanged.
 */
export function copyRowId(rowId: string): void {
  void navigator.clipboard?.writeText(rowId).catch(() => {
    /* native ignores the clipboard promise as well */
  });
}

/* ---- region() (console/lib.js) ------------------------------------------- */

export function DataRegion({
  label,
  title,
  description,
  actions,
  dense = false,
  children,
  className,
}: {
  label?: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  dense?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('wsregion', dense && 'wsregion--dense', className)}>
      <div className="wsregion__head">
        <div className="wsregion__heading">
          {label ? <p className="t-label text-accent">{label}</p> : null}
          <h2 className="t-h3 text-ink">{title}</h2>
          {description ? <p className="t-secondary t-muted">{description}</p> : null}
        </div>
        {actions ? <div className="row-2 row-wrap">{actions}</div> : null}
      </div>
      <div className="wsregion__body">{children}</div>
    </section>
  );
}

/* ---- copyableCode() (ui/primitives.js:872-896) ---------------------------- */

/** The two native outcomes, verbatim: success toast with the value, or the
 *  clipboard warning. The label is the tooltip text ('复制表 ID'). */
export function DataCopyCode({ value, label = '复制', className }: { value: string; label?: string; className?: string }) {
  const { notify } = useFlash();
  const text = String(value ?? '');

  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(text);
      notify({ tone: 'success', title: '已复制到剪贴板', message: text });
    } catch {
      notify({ tone: 'warning', title: '无法访问剪贴板', message: '请手动选择文本后复制。' });
    }
  }, [notify, text]);

  return (
    <button type="button" className={cn('dc-copy row-2', className)} title={label} aria-label={`${label}：${text}`} onClick={() => void copy()}>
      <code className="t-data">{text}</code>
      <CopyIcon aria-hidden className="size-3.5 t-faint" />
    </button>
  );
}

/* ---- Master list row (data.js:84-112) ------------------------------------ */

export function DataListRow({ table, selected, onSelect }: { table: DataSchemaTable; selected: boolean; onSelect: () => void }) {
  const sensitiveCount = table.columns.filter((column) => isSensitive(column.name)).length;
  return (
    <button type="button" role="option" aria-selected={selected} className="dc-listrow" onClick={onSelect}>
      <span className="dc-listrow__text">
        <span className="t-secondary t-strong t-clamp-1">{table.name}</span>
        <span className="row-2 row-wrap">
          <span className="t-caption">
            {table.columns.length} 字段 · {table.views.length} 视图
          </span>
          {sensitiveCount ? <Badge tone="warning">{sensitiveCount} 敏感字段</Badge> : null}
          {table.dataAccess?.write === false ? (
            <Badge tone="info" icon={LockIcon}>
              专用流程保护
            </Badge>
          ) : null}
        </span>
      </span>
      <ChevronRightIcon aria-hidden className="size-4 t-faint" />
    </button>
  );
}

/* ---- Field dictionary (data.js:325-336) ---------------------------------- */

export function DataFieldGrid({ columns }: { columns: DataColumn[] }) {
  return (
    <div className="dc-fieldgrid">
      {columns.map((column) => {
        const sensitive = isSensitive(column.name);
        return (
          <div className="dc-fieldgrid__item" data-sensitive={sensitive ? 'true' : undefined} key={column.key || column.name}>
            <span className="t-secondary t-strong t-clamp-1">{column.name}</span>
            <span className="row-2">
              <code className="t-data t-faint">{column.type}</code>
              {sensitive ? (
                <Badge tone="warning" icon={LockIcon}>
                  敏感
                </Badge>
              ) : null}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/* ---- Unlock bar (data.js:306-318) ---------------------------------------- */

/**
 * Native renders a bare `toggle({ label: '' })` beside its own text block; the
 * frozen `Switch` carries the label itself, so the two are one control here.
 * The switch stays controlled: a refused or cancelled confirmation never leaves
 * it visually unlocked (native re-rendered the toggle from `writeUnlocked`).
 */
export function DataUnlockBar({ unlocked, onToggle }: { unlocked: boolean; onToggle: (next: boolean) => void }) {
  return (
    <div className="dc-unlock-bar row-3">
      <LockIcon aria-hidden className="dc-unlock-bar__icon size-5" />
      <Switch
        label="原始数据写入"
        description="默认锁定。解锁需要输入确认短语，并且只在当前页面有效。"
        checked={unlocked}
        onCheckedChange={onToggle}
        className="dc-unlock-bar__switch"
      />
    </div>
  );
}