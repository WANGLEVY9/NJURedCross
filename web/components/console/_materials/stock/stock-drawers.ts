'use client';

/**
 * 库存写抽屉的打开入口（S1 独占，冻结）
 *
 * 原生是命令式 openDrawer(...)；React 侧 OverlayHost 挂在 root layout，
 * 位于 ConsoleShell（FlashProvider / ConsoleChromeProvider）之外，抽屉 body 里
 * 的组件拿不到 useFlash / useConsoleChrome。所以这里只登记一个请求，
 * 由页面树里的 <StockDrawerHost/> 渲染真正的声明式抽屉组件（报销域同样做法）。
 *
 * openInventoryCreateDrawer 的签名冻结于 spec §1.5，S3 的 intake 页直接 import。
 */
import { inventoryLifecycleEnabled } from '@njuredcross/shared/materials-model';
import type { Capabilities, InventoryItem, StockOperation } from '../model';

export interface CreateDrawerResult {
  item: InventoryItem;
  duplicate?: boolean;
}

export type StockDrawerRequest =
  | { kind: 'transaction'; id: number; item: InventoryItem; defaultOperation: StockOperation; onDone: () => void }
  | { kind: 'edit'; id: number; item: InventoryItem; onDone: () => void }
  | {
      kind: 'create';
      id: number;
      capabilities: Capabilities | undefined;
      inbound: boolean;
      onDone: (payload: CreateDrawerResult) => void;
    }
  | { kind: 'availability'; id: number; item: InventoryItem; capabilities: Capabilities | undefined; onDone: () => void }
  | { kind: 'scan'; id: number; onDone: () => void; onInspect?: (item: InventoryItem) => void };

let nextId = 1;
let requests: StockDrawerRequest[] = [];
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of [...listeners]) listener();
}

export function subscribeStockDrawers(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** useSyncExternalStore 需要稳定快照：只在增删时换数组身份。 */
export function stockDrawerSnapshot(): StockDrawerRequest[] {
  return requests;
}

function push(request: StockDrawerRequest): void {
  requests = [...requests, request];
  emit();
}

export function dismissStockDrawer(id: number): void {
  if (!requests.some((request) => request.id === id)) return;
  requests = requests.filter((request) => request.id !== id);
  emit();
}

/** MP:154 —— 默认操作不被允许时回落盘点增加（停用物资仍可核查）。 */
export function openTransactionDrawer(
  item: InventoryItem,
  { defaultOperation = '入库', onDone }: { defaultOperation?: StockOperation; onDone?: () => void } = {},
): void {
  push({ kind: 'transaction', id: nextId++, item, defaultOperation, onDone: onDone ?? (() => {}) });
}

/** MP:69 —— 编辑抽屉只维护资料，没有数量输入。 */
export function openInventoryEditDrawer(item: InventoryItem, { onDone }: { onDone?: () => void } = {}): void {
  push({ kind: 'edit', id: nextId++, item, onDone: onDone ?? (() => {}) });
}

/** ML:36 —— 能力不足直接 return，不开抽屉（§4.2：这不是缺陷）。 */
export function openInventoryCreateDrawer(opts: {
  capabilities: Capabilities | undefined;
  inbound?: boolean;
  onDone: (payload: CreateDrawerResult) => void;
}): void {
  if (!inventoryLifecycleEnabled({ capabilities: opts.capabilities }, 'create')) return;
  push({
    kind: 'create',
    id: nextId++,
    capabilities: opts.capabilities,
    inbound: opts.inbound === true,
    onDone: opts.onDone,
  });
}

/** ML:147 —— 同样能力不足直接 return。 */
export function openAvailabilityDrawer(
  item: InventoryItem,
  { capabilities, onDone }: { capabilities: Capabilities | undefined; onDone?: () => void },
): void {
  if (!inventoryLifecycleEnabled({ capabilities }, 'availability')) return;
  push({ kind: 'availability', id: nextId++, item, capabilities, onDone: onDone ?? (() => {}) });
}

/** MP:1206 —— 扫码定位；onInspect 缺省时「查看详情」禁用（§4-D 系列）。 */
export function openScanDrawer(onDone?: () => void, onInspect?: (item: InventoryItem) => void): void {
  push({ kind: 'scan', id: nextId++, onDone: onDone ?? (() => {}), onInspect });
}

export { StockDrawerHost } from './drawer-host';