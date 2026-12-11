/**
 * 出入库登记的纯派生（S3 独占）—— materials-intake.js（MI）
 *
 * 跨域纯逻辑一律转发 @njuredcross/shared/materials-model，不在这里复制：
 * integerInput / inventoryOperationAllowed / MOVEMENT_REASONS /
 * movementApplications / returnProgress。
 *
 * 冻结层的两处缺口在这里补，不改 api.ts：
 * - TransactionPayload 没有 flowId（MI:218 用 result.flowId）。
 * - TransactionPayload.item 是可选的（MI:218 直接读 result.item.quantity）。
 * 两者都按「服务端没给就如实说明」处理，不静默编造数字。
 */
import {
  MOVEMENT_REASONS,
  integerInput,
  inventoryOperationAllowed,
  movementApplications,
  returnProgress,
} from '@njuredcross/shared/materials-model';
import type { TransactionPayload } from '../api';
import type { InventoryItem, MaterialApplication } from '../model';

export type Direction = 'in' | 'out';

export const DIRECTION_OPTIONS: { value: Direction; label: string }[] = [
  { value: 'in', label: '入库' },
  { value: 'out', label: '出库' },
];

/** MI:114 —— 入库把「借用归还」提到首位；出库沿用 MOVEMENT_REASONS.out。 */
export function reasonValues(direction: Direction): string[] {
  return direction === 'in'
    ? ['借用归还', ...MOVEMENT_REASONS.in.filter((value) => value !== '借用归还')]
    : [...MOVEMENT_REASONS.out];
}

/** MI:37 / :115 —— 「借用备货」在登记页一律显示为「借用出库」。 */
export function reasonLabel(reason: string): string {
  return reason === '借用备货' ? '借用出库' : reason;
}

export function reasonOptions(direction: Direction): { value: string; label: string }[] {
  return reasonValues(direction).map((value) => ({ value, label: reasonLabel(value) }));
}

/**
 * MI:97 —— movementApplications 的返回类型是 MaterialApplicationLike（没有
 * id/code/applicant），所以逐条判定来保留控制台的完整行类型，语义等价。
 */
export function movementCandidates(
  applications: readonly MaterialApplication[],
  reason: string,
): MaterialApplication[] {
  return applications.filter((application) => movementApplications([application], null, reason).length > 0);
}

/** MI:98 —— 归还时列出「借出中但不可直接入账」的记录，作为禁用项。 */
export function unavailableReturns(
  applications: readonly MaterialApplication[],
  candidates: readonly MaterialApplication[],
  returning: boolean,
): MaterialApplication[] {
  if (!returning) return [];
  return applications.filter(
    (application) =>
      !application.returned &&
      String(application.status).includes('借出') &&
      !candidates.some((candidate) => candidate.id === application.id),
  );
}

/** MI:233 —— 备用物资下拉只列出当前方向允许操作的物资。 */
export function assetOptions(
  inventory: readonly InventoryItem[],
  direction: Direction,
): { value: string; label: string }[] {
  const operation = direction === 'in' ? '入库' : '出库';
  return inventory
    .filter((item) => inventoryOperationAllowed(item, operation))
    .map((item) => ({
      value: item.code,
      label: `${item.name} · 库存 ${item.quantity} ${item.unit} · ${item.center || ''} ${item.cabinet || ''}`,
    }));
}

/** MI:99-101 —— 首项文案随归还 / 出库切换，不可用记录禁用并说明原因。 */
export function applicationOptions(
  candidates: readonly MaterialApplication[],
  unavailable: readonly MaterialApplication[],
  returning: boolean,
): { value: string; label: string; disabled?: boolean }[] {
  return [
    { value: '', label: returning ? '请选择要归还的借用单' : '请选择待出库的借用单' },
    ...candidates.map((candidate) => ({
      value: candidate.id,
      label: `${candidate.code} · ${candidate.applicant} · ${candidate.items} · ${candidate.purpose}`,
    })),
    ...unavailable.map((candidate) => ({
      value: candidate.id,
      label: `${candidate.code} · ${candidate.items}（需核查物资、出库数量或待同步状态）`,
      disabled: true,
    })),
  ];
}

/** MI:128-135 —— 余额行三态，逐字保留。 */
export function balanceLine(
  item: InventoryItem | null,
  quantity: string,
  direction: Direction,
  returning: boolean,
): { text: string; error: boolean } {
  if (!item) return { text: '', error: false };
  const count = integerInput(quantity, { allowZero: returning });
  const insufficient = count !== null && direction === 'out' && count > item.quantity;
  if (count === null) return { text: '请输入有效的整数数量。', error: true };
  if (insufficient) {
    return { text: `库存不足：当前 ${item.quantity} ${item.unit}，拟出库 ${count} ${item.unit}。`, error: true };
  }
  const after = item.quantity + (direction === 'in' ? count : -count);
  return {
    text: `库存：${item.quantity} ${direction === 'in' ? '+' : '−'} ${count} = ${after} ${item.unit}`,
    error: false,
  };
}

/** MI:110-111 —— 四种占位文案。 */
export function referencePlaceholder(direction: Direction, returning: boolean, borrowing: boolean): string {
  if (returning) return '例如：已核对原借用记录，归还至 A 柜';
  if (borrowing) return '例如：已按申请核对物资，备货放在空教室供领取';
  return direction === 'out' ? '例如：活动名称、领用人或消耗用途' : '例如：采购单号、捐赠人或调拨来源';
}

/** MI:172-173 —— 定位成功后的右侧核对表。 */
export function locatedRows(item: InventoryItem): [string, string][] {
  return [
    ['物资', item.name],
    ['类别码', item.code],
    ['当前库存', `${item.quantity} ${item.unit}`],
    ['存放位置', `${item.center || ''} · ${item.cabinet || ''} 柜 ${item.level || ''} 层`],
  ];
}

/** MI:175 —— 归还默认待核销件数，借用出库默认申请件数，其余为 1。 */
export function initialQuantity(selected: MaterialApplication | null, returning: boolean): string {
  if (!selected) return '1';
  return String(returning ? returnProgress(selected).outstanding : Math.max(1, Number(selected.quantity) || 1));
}

export interface ReceiptData {
  title: string;
  rows: [string, string][];
}

/** MI:216-220 —— 登记回执，行序与条件行逐字保留。 */
export function movementReceipt(args: {
  result: TransactionPayload;
  reason: string;
  name: string;
  unit: string;
  count: number;
  loss: number;
  returning: boolean;
  selected: MaterialApplication | null;
  production: boolean;
}): ReceiptData {
  const { result, reason, name, unit, count, loss, returning, selected, production } = args;
  const after = result.item?.quantity;
  const rows: [string, string][] = [
    ['物资', name],
    ['登记数量', `${count} ${unit}`],
  ];
  if (returning) rows.push(['损耗', `${loss} ${unit}`]);
  rows.push(['当前库存', after === undefined ? '服务端未返回库存，请刷新记录核对' : `${after} ${unit}`]);
  rows.push(['流水编号', result.flowId || '服务端未返回流水编号']);
  if (selected) {
    const settled = count + loss === returnProgress(selected).outstanding;
    rows.push([
      '借用状态',
      result.syncPending ? '待同步' : returning ? (settled ? '已归还' : '借出中（部分归还）') : '借出中',
    ]);
  }
  if (result.syncPending) rows.push(['申请同步', '流水已登记，请到共用台账重试同步，勿重复登记']);
  return {
    title: result.duplicate
      ? '本次登记已有记录，库存未重复变更'
      : `${reasonLabel(reason)}已${production ? '' : '在本地'}登记`,
    rows,
  };
}

/** MI:56-59 —— 新增物资并入库的回执。 */
export function createdReceipt(item: InventoryItem): ReceiptData {
  return {
    title: '新物资已入库',
    rows: [
      ['物资', item.name],
      ['类别码', item.code],
      ['当前库存', `${item.quantity} ${item.unit}`],
      ['后续操作', '本次数量已登记，可直接用于借用；同一批物资无需再次入库。'],
    ],
  };
}