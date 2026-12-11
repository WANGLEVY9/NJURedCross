'use client';

/**
 * 库存写抽屉的渲染宿主（S1 独占）—— 与 stock-drawers.ts 的登记表配对。
 *
 * 必须挂在 ConsoleShell 内部：抽屉 body 里的组件要用 useFlash / useConsoleChrome，
 * 而 root layout 的 OverlayHost 在 ConsoleShell 之外。
 *
 * 请求只在 overlay 真正关闭后才出登记表：声明式 Drawer 卸载时只摘 close guard，
 * 不会关掉已挂载的 overlay，提前移除 owner 会留下无人认领的浮层。
 */
import { useSyncExternalStore, type ReactElement } from 'react';
import { AvailabilityDrawer } from './availability-drawer';
import { CreateDrawer } from './create-drawer';
import { EditDrawer } from './edit-drawer';
import { ScanDrawer } from './scan-drawer';
import { TransactionDrawer } from './transaction-drawer';
import {
  dismissStockDrawer,
  stockDrawerSnapshot,
  subscribeStockDrawers,
  type StockDrawerRequest,
} from './stock-drawers';

const EMPTY: StockDrawerRequest[] = [];
const serverSnapshot = (): StockDrawerRequest[] => EMPTY;

function StockDrawer({ request }: { request: StockDrawerRequest }): ReactElement {
  const onOpenChange = (open: boolean): void => {
    if (!open) dismissStockDrawer(request.id);
  };

  switch (request.kind) {
    case 'transaction':
      return (
        <TransactionDrawer
          open
          item={request.item}
          defaultOperation={request.defaultOperation}
          onDone={request.onDone}
          onOpenChange={onOpenChange}
        />
      );
    case 'edit':
      return <EditDrawer open item={request.item} onDone={request.onDone} onOpenChange={onOpenChange} />;
    case 'create':
      return (
        <CreateDrawer
          open
          capabilities={request.capabilities}
          inbound={request.inbound}
          onDone={request.onDone}
          onOpenChange={onOpenChange}
        />
      );
    case 'availability':
      return (
        <AvailabilityDrawer
          open
          item={request.item}
          capabilities={request.capabilities}
          onDone={request.onDone}
          onOpenChange={onOpenChange}
        />
      );
    case 'scan':
      return <ScanDrawer open onDone={request.onDone} onInspect={request.onInspect} onOpenChange={onOpenChange} />;
  }
}

export function StockDrawerHost(): ReactElement {
  const requests = useSyncExternalStore(subscribeStockDrawers, stockDrawerSnapshot, serverSnapshot);
  return (
    <>
      {requests.map((request) => (
        <StockDrawer key={request.id} request={request} />
      ))}
    </>
  );
}