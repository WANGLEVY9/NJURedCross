/**
 * Pure rules for 物资归还, lifted verbatim from materials-return.js:
 *  - status labels / badge tone  :8, :85
 *  - loan option + balance copy  :56-57, :65
 *  - quantity bound              :101
 *  - photo acceptance            :12, :14, :20, :102
 *
 * The 8 MB / JPEG-PNG-WebP photo rule is local to this flow: shared FILE_RULES
 * (@njuredcross/shared/upload-limits) has no return-photo entry, and the server
 * enforces the same two bounds in production-workflow.js:53-54. Only the `MB`
 * unit is taken from the forward so the byte math has one source.
 *
 * Native renders no overdue marker on this page. `plannedReturnDate` is returned
 * by /loans but never read by materials-return.js, so no overdue badge is
 * invented here.
 */
import { MB } from '@njuredcross/shared/upload-limits';
import type { BadgeTone } from '@/components/ui/badge';
import type { MaterialLoan, ReturnRecord } from './return-data';

export const RETURN_LABELS: Record<string, string> = {
  pending: '待核对',
  approved: '已归还入账',
  rejected: '已退回',
};

export const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp';
export const PHOTO_MAX_BYTES = 8 * MB;
export const PHOTO_TYPE_PATTERN = /^image\/(jpeg|png|webp)$/;
export const PHOTO_ERROR = '照片仅支持 JPG、PNG 或 WebP，单张不超过 8 MB';
export const PHOTO_INITIAL_HINT = '选填：管理员核对时可当面确认，未拍照也可提交。';
export const PHOTO_EMPTY_HINT = '选填：JPG、PNG 或 WebP，单张不超过 8 MB。';

/** `labels[status]` is undefined for an unknown status; native would paint an empty badge. */
export function returnStatusLabel(record: ReturnRecord): string {
  if (record.syncPending) return '已记账，状态待同步';
  return RETURN_LABELS[record.status] ?? record.status;
}

export function returnStatusTone(record: ReturnRecord): BadgeTone {
  return record.status === 'pending' ? 'warning' : 'neutral';
}

export function loanOptions(loans: readonly MaterialLoan[]): { value: string; label: string }[] {
  return [
    { value: '', label: '请选择原借用单' },
    ...loans
      .filter((loan) => !loan.pendingReturn)
      .map((loan) => ({ value: loan.id, label: `${loan.name} · 待还 ${loan.outstanding} ${loan.unit} · ${loan.code}` })),
  ];
}

export function balanceText(loan: MaterialLoan | null): string {
  return loan
    ? `${loan.name} · 当前待还 ${loan.outstanding} ${loan.unit}，支持分次归还。`
    : '选择已出库的个人借用单。';
}

export function returnQuantityError(loan: MaterialLoan, raw: string): string | null {
  const count = Number(raw);
  if (!Number.isSafeInteger(count) || count < 1 || count > loan.outstanding) {
    return `请填写 1 到 ${loan.outstanding} 之间的整数`;
  }
  return null;
}

export function photoError(file: File | null): string | null {
  if (!file) return null;
  if (!file.size || !PHOTO_TYPE_PATTERN.test(file.type) || file.size > PHOTO_MAX_BYTES) return PHOTO_ERROR;
  return null;
}

/** `touched` distinguishes the first-visit hint from the post-change hint (:14 vs :20). */
export function photoStatusText(file: File | null, touched: boolean): string {
  if (file) return `已选择：${file.name} · ${(file.size / MB).toFixed(2)} MB`;
  return touched ? PHOTO_EMPTY_HINT : PHOTO_INITIAL_HINT;
}