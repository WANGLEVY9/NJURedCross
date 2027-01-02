'use client';

/**
 * batch-toolbar.tsx — port of `batchApprovalControls`
 * (public/app/console/community-review-controls.js, 106 lines, no window.*).
 *
 * Semantics preserved verbatim:
 *  - eligible = `status === '待审核'`; selection is pruned to eligible rows;
 *  - one toggle button: 全选待审核 ↔ 取消已选;
 *  - 通过所选（N） → `confirmAction` (title 批量通过选中的投稿？, details 昵称 · id)
 *    → **sequential** per-row approve → succeeded ids leave the selection, failed
 *    ids keep it → warning「批量审核部分完成」/ success「批量审核完成」→ `onDone`
 *    applies the incremental list update.
 *
 * The grid itself stays read-only: the write leaves the table through the modal
 * confirmation, never from a cell (spec §4.5). Styling is Tailwind only — the
 * native `.community-review-*` classes are deliberately not re-declared (§6.4).
 */
import { useCallback, useRef, useState, type ReactElement } from 'react';
import { reviewSelection } from '@njuredcross/shared/warmth-console';
import { Button } from '@/components/ui/button';
import { confirmAction } from '@/components/ui/overlay';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { communityFailure, notifyCommunity } from '../community-bits';

const CheckIcon = CONSOLE_ICONS.check ?? FALLBACK_ICON;

export const BATCH_PENDING_STATUS = '待审核';

/** Minimal row shape the toolbar needs, so reports can reuse it unchanged. */
export interface BatchApprovableRow {
  id: string;
  status: string;
  nickname?: string;
  realName?: string;
}

/** Use the grid's own search results so select-all and the confirmation agree. */
export function useReviewScope<Row extends BatchApprovableRow>(
  selectedIds: ReadonlySet<string>,
  onSelectedChange: (next: ReadonlySet<string>) => void,
) {
  const [eligible, setEligible] = useState<Row[]>([]);
  const onFilteredRowsChange = useCallback((rows: Row[]) => {
    const scope = reviewSelection(rows, selectedIds);
    setEligible((previous) => previous.length === scope.eligible.length && previous.every((row, i) => row === scope.eligible[i])
      ? previous : scope.eligible);
    if (scope.selected.size !== selectedIds.size) onSelectedChange(scope.selected);
  }, [onSelectedChange, selectedIds]);
  const toggleAll = useCallback(() => {
    onSelectedChange(selectedIds.size ? new Set<string>() : new Set(eligible.map((row) => row.id)));
  }, [eligible, onSelectedChange, selectedIds]);
  return { eligible, onFilteredRowsChange, toggleAll };
}

export interface BatchApprovalResult {
  succeeded: string[];
  failed: string[];
}

export interface BatchToolbarProps<Row extends BatchApprovableRow> {
  rows: Row[];
  selectedIds: ReadonlySet<string>;
  label?: string;
  unit?: string;
  confirmationDescription?: string;
  onApprove: (row: Row) => Promise<unknown>;
  /** 全选待审核 when nothing is selected, 取消已选 otherwise (native :24-29). */
  onToggleAll: () => void;
  /** Lets the grid disable its checkboxes while the batch write is in flight. */
  onBusyChange?: (busy: boolean) => void;
  onDone: (result: BatchApprovalResult) => void | Promise<void>;
}

export function BatchToolbar<Row extends BatchApprovableRow>({
  rows,
  selectedIds,
  label = '投稿',
  unit = '条',
  confirmationDescription = '审核通过后会按当前流程生效。',
  onApprove,
  onToggleAll,
  onBusyChange,
  onDone,
}: BatchToolbarProps<Row>): ReactElement {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const eligible = rows.filter((row) => row.status === BATCH_PENDING_STATUS);
  const selected = eligible.filter((row) => selectedIds.has(row.id));
  const count = selected.length;

  const flagBusy = useCallback(
    (value: boolean) => {
      busyRef.current = value;
      setBusy(value);
      onBusyChange?.(value);
    },
    [onBusyChange],
  );

  const approveSelected = useCallback(async () => {
    if (!selected.length || busyRef.current) return;
    const confirmed = await confirmAction({
      title: `批量通过选中的${label}？`,
      description: confirmationDescription,
      confirmLabel: '全部通过',
      details: selected.map((row) => `${row.nickname || row.realName || row.id} · ${row.id}`),
    });
    if (!confirmed) return;
    flagBusy(true);
    const succeeded: string[] = [];
    const failed: string[] = [];
    for (const row of selected) {
      try {
        await onApprove(row);
        succeeded.push(row.id);
      } catch {
        failed.push(row.id);
      }
    }
    flagBusy(false);
    if (failed.length) {
      notifyCommunity({
        tone: 'warning',
        title: '批量审核部分完成',
        message: `${succeeded.length} 条通过，${failed.length} 条失败并保留选择。`,
      });
    } else {
      notifyCommunity({ tone: 'success', title: '批量审核完成', message: `${succeeded.length} 条已通过。` });
    }
    try {
      await onDone({ succeeded, failed });
    } catch (caught) {
      notifyCommunity(communityFailure(caught, '审核已处理，列表刷新失败'));
    }
  }, [selected, label, confirmationDescription, onApprove, onDone, flagBusy]);

  return (
    <div className="flex flex-wrap items-center gap-3" data-slot="batch-toolbar">
      <span className="t-caption" role="status" aria-live="polite">
        {`已选择 ${count} ${unit}`}
      </span>
      <Button variant="secondary" disabled={busy || eligible.length === 0} onClick={onToggleAll}>
        {count > 0 ? '取消已选' : '全选待审核'}
      </Button>
      <Button variant="primary" icon={CheckIcon} disabled={busy || count === 0} loading={busy} onClick={() => void approveSelected()}>
        {`通过所选（${count}）`}
      </Button>
    </div>
  );
}