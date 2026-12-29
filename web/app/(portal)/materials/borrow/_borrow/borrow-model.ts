/**
 * Pure rules for 物资借用, lifted verbatim from materials-borrow.js so the copy
 * and the validation order stay identical:
 *  - option label / stock hint   :110, :48-60
 *  - live quantity check         :62-69
 *  - submit validation order     :152-164
 *  - email pattern               :160
 * Nothing here touches the DOM, the clock or the network.
 */
import { date } from '@njuredcross/shared/format';
import type { BorrowRequest, CatalogItem } from './borrow-data';

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Native's `invalid ||= …` chain: the first failing control is shaken/focused. */
export const BORROW_FIELD_ORDER = [
  'materialId',
  'quantity',
  'purpose',
  'name',
  'studentId',
  'email',
  'plannedBorrowDate',
  'plannedReturnDate',
] as const;

export type BorrowFieldName = (typeof BORROW_FIELD_ORDER)[number];

export type BorrowErrors = Partial<Record<BorrowFieldName, string>>;

export interface BorrowValues {
  materialId: string;
  quantity: string;
  purpose: string;
  name: string;
  studentId: string;
  email: string;
  plannedBorrowDate: string;
  plannedReturnDate: string;
}

export const EMPTY_BORROW_VALUES: BorrowValues = {
  materialId: '',
  quantity: '1',
  purpose: '',
  name: '',
  studentId: '',
  email: '',
  plannedBorrowDate: '',
  plannedReturnDate: '',
};

export function catalogOptions(items: readonly CatalogItem[]): { value: string; label: string }[] {
  return [
    { value: '', label: '请选择要借用的物资' },
    ...items.map((item) => ({
      value: item.id,
      label: `${item.name}（剩 ${item.remaining} ${item.unit}） · ${item.location}`,
    })),
  ];
}

export function stockHintText(item: CatalogItem | null): string {
  if (!item) return '请先选择物资种类，再填写借用数量。';
  if (item.remaining <= 0) return '该物资当前无库存，暂时无法借用。';
  return `当前剩余 ${item.remaining} ${item.unit} · 存放于 ${item.location}。${
    item.approvalMode === 'automatic'
      ? '马甲借用免人工审批，提交后自动通过，出库时登记实际数量。'
      : '提交后由管理员审批。'
  }`;
}

/** updateStock's companion: silent until both a material and a quantity exist. */
export function liveQuantityError(item: CatalogItem | null, raw: string): string | null {
  const quantity = Number(raw);
  if (!item || !raw.trim()) return null;
  if (!Number.isSafeInteger(quantity) || quantity < 1) return '借用数量须为正整数';
  if (quantity > item.remaining) return `剩余数量不足，最多可借 ${item.remaining} ${item.unit}`;
  return null;
}

export function validateBorrow(values: BorrowValues, item: CatalogItem | null, today: string): BorrowErrors {
  const errors: BorrowErrors = {};
  if (!values.materialId || !item) errors.materialId = '请选择要借用的物资';
  const quantity = Number(values.quantity);
  if (!Number.isSafeInteger(quantity) || quantity < 1) errors.quantity = '借用数量须为正整数';
  else if (item && quantity > item.remaining) errors.quantity = `剩余数量不足，最多可借 ${item.remaining} ${item.unit}`;
  if (!values.purpose.trim()) errors.purpose = '请填写借用用途';
  if (!values.name.trim()) errors.name = '请填写姓名';
  if (!values.studentId.trim()) errors.studentId = '请填写学号';
  if (!EMAIL_PATTERN.test(values.email.trim())) errors.email = '请填写有效的邮箱地址';
  const borrow = values.plannedBorrowDate;
  const back = values.plannedReturnDate;
  if (!borrow || borrow < today) errors.plannedBorrowDate = '请选择今天或之后的借用日期';
  if (!back || back < (borrow || today)) errors.plannedReturnDate = '请选择归还日期，且不能早于借用日期';
  return errors;
}

export function firstInvalid(errors: BorrowErrors): BorrowFieldName | null {
  return BORROW_FIELD_ORDER.find((name) => Boolean(errors[name])) ?? null;
}

export function borrowCycle(request: BorrowRequest): string {
  return `${date(request.plannedBorrowDate)} → ${date(request.plannedReturnDate)}`;
}

/** SessionUser carries an index signature; only strings may prefill an input. */
export function profileText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}
