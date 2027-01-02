'use client';

/**
 * Export panel — reimbursement-ledger.js:21-71.
 *
 * Two binary verbs, both through the frozen `requestBlob` boundary in ../api.ts:
 * `ledgerExport` (POST, columns + filters in the body) and `ledgerArchive`
 * (GET, 60s timeout). The native page hand-rolled fetch + CSRF for the export
 * (:43-45); that legacy defect is deliberately not reproduced here.
 */
import { useEffect, useRef, useState } from 'react';
import { LEDGER_ARCHIVE_HINT } from '@njuredcross/shared/reimbursement-ledger-fields';
import { CONSOLE_ICONS } from '@/components/console/icons';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Field } from '@/components/ui/field';
import { Notice, type NoticeTone } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import type { ApiError } from '@/lib/api';
import { reimbursementsApi } from '../api';
import { useBlobDownload } from './download';
import {
  EXPORT_CAPTION,
  EXPORT_MODE_OPTIONS,
  REQUEST_DEFAULT_COLUMNS,
  archiveFileName,
  columnsFor,
  defaultColumns,
  exportFileName,
  filtersQuery,
  orderedColumns,
  type LedgerExportMode,
  type LedgerFilters,
} from './model';

const DownloadIcon = CONSOLE_ICONS.download;
const ArchiveIcon = CONSOLE_ICONS.box;
const ARCHIVE_TIMEOUT = 60000;

interface Feedback {
  tone: NoticeTone;
  text: string;
}

const messageOf = (error: unknown, fallback: string): string => (error as ApiError | null)?.message || fallback;

export function LedgerExportPanel({ filters }: { filters: LedgerFilters }) {
  const [mode, setMode] = useState<LedgerExportMode>('requests');
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set(REQUEST_DEFAULT_COLUMNS));
  const [month, setMonth] = useState('');
  const [monthError, setMonthError] = useState<string | null>(null);
  const [exportFeedback, setExportFeedback] = useState<Feedback | null>(null);
  const [archiveFeedback, setArchiveFeedback] = useState<Feedback | null>(null);
  const download = useBlobDownload();
  const alive = useRef(true);
  const inflight = useRef<AbortController | null>(null);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      inflight.current?.abort();
      inflight.current = null;
    };
  }, []);

  const definitions = columnsFor(mode);

  const changeMode = (next: LedgerExportMode) => {
    setMode(next);
    setSelected(new Set(defaultColumns(next)));
    setExportFeedback(null);
  };

  const toggleColumn = (key: string, checked: boolean) => {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  const runExport = async (): Promise<void> => {
    setExportFeedback(null);
    const columns = orderedColumns(mode, selected);
    if (!columns.length) {
      setExportFeedback({ tone: 'warning', text: '请至少选择一列。' });
      return;
    }
    const abort = new AbortController();
    inflight.current = abort;
    try {
      const { blob } = await reimbursementsApi.ledgerExport({ mode, columns, filters: filtersQuery(filters) }, abort.signal);
      if (!alive.current) return;
      download(blob, exportFileName(mode));
      setExportFeedback({ tone: 'success', text: '已按当前筛选条件导出。' });
    } catch (error) {
      if (!alive.current) return;
      setExportFeedback({ tone: 'error', text: messageOf(error, '导出失败，请刷新后重试。') });
    } finally {
      if (inflight.current === abort) inflight.current = null;
    }
  };

  const runArchive = async (): Promise<void> => {
    if (!month) {
      setMonthError('请选择归档月份');
      return;
    }
    setMonthError(null);
    setArchiveFeedback(null);
    try {
      const { blob } = await reimbursementsApi.ledgerArchive(
        { month, activityId: filters.activityId },
        AbortSignal.timeout(ARCHIVE_TIMEOUT),
      );
      if (!alive.current) return;
      download(blob, archiveFileName(month));
    } catch (error) {
      if (!alive.current) return;
      setArchiveFeedback({ tone: 'error', text: messageOf(error, '归档下载失败，请稍后重试。') });
    }
  };

  return (
    <Panel className="rb-ledger__export" title="选择导出信息">
      <div className="stack-4">
        <Field
          label="导出内容"
          name="ledgerExportMode"
          className="rb-ledger__mode"
          options={EXPORT_MODE_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
          value={mode}
          onInput={(event) => changeMode(event.target.value === 'items' ? 'items' : 'requests')}
        />

        <div className="rb-ledger__columns" role="group" aria-label="导出列">
          {definitions.map((column) => (
            <Checkbox
              key={column.key}
              name={`export-${column.key}`}
              label={column.label}
              checked={selected.has(column.key)}
              onCheckedChange={(next) => toggleColumn(column.key, next === true)}
            />
          ))}
        </div>

        <p className="t-caption t-muted rb-ledger__caption">{EXPORT_CAPTION}</p>

        <div className="rb-ledger__export-actions">
          <Button variant="primary" icon={DownloadIcon} onClick={() => runExport()}>
            导出 Excel
          </Button>
        </div>
        <div aria-live="polite" className="rb-ledger__feedback">
          {exportFeedback ? <Notice tone={exportFeedback.tone}>{exportFeedback.text}</Notice> : null}
        </div>

        <div className="stack-3 rb-ledger__archive">
          <Field
            label="归档月份"
            name="reimbursementArchiveMonth"
            type="month"
            className="rb-ledger__month"
            value={month}
            error={monthError}
            hint={LEDGER_ARCHIVE_HINT}
            onInput={(event) => {
              setMonth(event.target.value);
              setMonthError(null);
            }}
          />
          <div className="rb-ledger__export-actions">
            <Button variant="secondary" icon={ArchiveIcon} onClick={() => runArchive()}>
              下载月度报销材料
            </Button>
          </div>
          <div aria-live="polite" className="rb-ledger__feedback">
            {archiveFeedback ? <Notice tone={archiveFeedback.tone}>{archiveFeedback.text}</Notice> : null}
          </div>
        </div>
      </div>
    </Panel>
  );
}