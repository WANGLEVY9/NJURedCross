'use client';

/**
 * 借用申请写抽屉的宿主（S2 独占）—— 与 stock/drawer-host.tsx 同一套写法。
 *
 * 壳层 materials.tsx 只挂 StockDrawerHost，且四个区域常驻挂载（D5），
 * 所以每个区域自带一份宿主与本地请求表：从任务队列或申请表格打开的抽屉
 * 都由本区域渲染，声明式 Drawer 自身返回 null（overlay/declarative.tsx:97），
 * 浮层由 root layout 的 OverlayHost 投影，不受父级 hidden 影响。
 *
 * MP:369-372 的前置守卫在这里执行：不满足条件时只发 warning flash，不开抽屉。
 * D13：inspector 侧同时把按钮 disabled 并给 title，让用户点之前就知道不可用。
 */
import { useCallback, useRef, useState, type ReactElement } from 'react';
import { useFlash } from '@/components/console/flash';
import type { InventoryItem, MaterialApplication } from '../model';
import { FulfilmentDrawer, type FulfilmentMode } from './fulfilment-drawer';
import { RejectDrawer } from './reject-drawer';

interface DrawerRequest {
  id: number;
  application: MaterialApplication;
  mode: FulfilmentMode | 'reject';
  onDone: () => void;
}

export interface ApplicationDrawers {
  openReject: (application: MaterialApplication, onDone: () => void) => void;
  /** 返回 false 表示前置守卫拦下，抽屉没有打开。 */
  openFulfilment: (application: MaterialApplication, mode: FulfilmentMode, onDone: () => void) => boolean;
  host: ReactElement;
}

export function useApplicationDrawers(inventory: InventoryItem[]): ApplicationDrawers {
  const { notify } = useFlash();
  const [requests, setRequests] = useState<DrawerRequest[]>([]);
  const nextId = useRef(0);

  const dismiss = useCallback((id: number) => {
    setRequests((previous) => previous.filter((request) => request.id !== id));
  }, []);

  const openReject = useCallback((application: MaterialApplication, onDone: () => void) => {
    nextId.current += 1;
    const id = nextId.current;
    setRequests((previous) => [...previous, { id, application, mode: 'reject', onDone }]);
  }, []);

  const openFulfilment = useCallback(
    (application: MaterialApplication, mode: FulfilmentMode, onDone: () => void) => {
      const originalItem = inventory.find((item) => item.code === application.assetCode);
      if (application.syncPending || application.returnProgress === 'unverified' || (mode === 'return' && !originalItem)) {
        notify({
          tone: 'warning',
          title: '暂时不能登记',
          message: application.syncPending
            ? '请先在出入库流水中恢复申请状态同步。'
            : '原出库或归还历史尚未核实，请先核查历史流水。',
        });
        return false;
      }
      nextId.current += 1;
      const id = nextId.current;
      setRequests((previous) => [...previous, { id, application, mode, onDone }]);
      return true;
    },
    [inventory, notify],
  );

  const host = (
    <>
      {requests.map((request) =>
        request.mode === 'reject' ? (
          <RejectDrawer
            key={request.id}
            open
            application={request.application}
            onDone={request.onDone}
            onOpenChange={(open) => {
              if (!open) dismiss(request.id);
            }}
          />
        ) : (
          <FulfilmentDrawer
            key={request.id}
            open
            mode={request.mode}
            application={request.application}
            inventory={inventory}
            onDone={request.onDone}
            onOpenChange={(open) => {
              if (!open) dismiss(request.id);
            }}
          />
        ),
      )}
    </>
  );

  return { openReject, openFulfilment, host };
}