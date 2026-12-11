'use client';

/**
 * 物资中心 · 壳 + 概览 + tab 容器（S1 独占）
 *
 * 对应 materials-preview.js:620-678、:1269-1302。
 * D4：跨标签页刷新保留 focus / visibilitychange / BroadcastChannel 三个触发源，
 *     可见性守卫在 useMaterialChanges 内（materials-sync.js:15），不新增轮询，
 *     乱序响应由 useAsyncRegion 的序号守卫丢弃。
 * D5：四个 tab 组件常驻挂载，用 hidden 切换，reload() 只换数据不换组件树。
 * D7：区域级失败 → ErrorState；刷新失败保留数据并在下方追加 refreshError。
 */
import { useCallback, useEffect, type ReactElement } from 'react';
import { useFlash } from '@/components/console/flash';
import { useMaterialChanges } from '@/components/console/_reimbursements/queue/sync';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { ReloadAction, useAsyncRegion } from '@/components/ui/async-region';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Notice } from '@/components/ui/notice';
import { PageHead } from '@/components/ui/panel';
import { Segmented } from '@/components/ui/segmented';
import { SkeletonMetrics, SkeletonRows } from '@/components/ui/skeleton';
import { overview } from './api';
import { bindMaterialsFlash, useMaterialsQuery } from './bits';
import {
  TAB_ITEMS,
  isApplicationFilter,
  isInventoryHealthFilter,
  isMaterialsTab,
  type ApplicationFilter,
  type InventoryHealthFilter,
  type MaterialsSnapshot,
  type MaterialsTab,
} from './model';
import { MaterialsSummary } from './summary';
import { ServicesNav } from './services-nav';
import { TasksRegion, ApplicationsRegion } from './applications/regions';
import { FlowsRegion } from './flows/flows-region';
import { InventoryRegion } from './stock/inventory-region';
import { StockDrawerHost, openScanDrawer } from './stock/stock-drawers';

const QrIcon = CONSOLE_ICONS.qr ?? FALLBACK_ICON;

/** materials-sync.js:12 —— 物资域只监听 borrow-created。 */
const SYNC_TYPES = ['borrow-created'];

export function MaterialsConsole(): ReactElement {
  const { notify } = useFlash();
  const { searchParams, write } = useMaterialsQuery();
  const region = useAsyncRegion<MaterialsSnapshot>({ load: () => overview() });
  const { reload } = region;

  useEffect(() => {
    bindMaterialsFlash(notify);
    return () => bindMaterialsFlash(null);
  }, [notify]);

  useMaterialChanges(reload, SYNC_TYPES);

  const tabParam = searchParams.get('tab');
  const tab: MaterialsTab = isMaterialsTab(tabParam) ? tabParam : 'tasks';
  const filterParam = searchParams.get('filter');
  const applicationFilter: ApplicationFilter = isApplicationFilter(filterParam) ? filterParam : 'all';
  const healthParam = searchParams.get('health');
  const inventoryHealth: InventoryHealthFilter = isInventoryHealthFilter(healthParam) ? healthParam : 'all';

  /** switchTab(value, filter)（MP:661-678）：同时改 tab 与对应筛选，写 URL 保留其它参数。 */
  const navigate = useCallback(
    (nextTab: MaterialsTab, filter?: string) => {
      write((params) => {
        params.set('tab', nextTab);
        if (nextTab === 'applications') {
          params.set('filter', isApplicationFilter(filter) ? filter : 'all');
        }
        if (nextTab === 'inventory') {
          const nextHealth = isInventoryHealthFilter(filter) ? filter : 'all';
          params.set('health', nextHealth);
          // MP:666 —— 低库存筛选强制放开管理状态筛选。
          if (nextHealth === 'low') params.set('availability', 'all');
        }
      });
      // MP:670-677 的 scrollIntoView 不复刻：.wsmain 是唯一滚动容器，
      // 滚动位置由壳层保管（spec §0.3）。这里不移动焦点也不滚动。
    },
    [write],
  );

  const snapshot = region.data;
  const incompleteReads = snapshot
    ? Object.entries(snapshot.reads ?? {}).filter(([, meta]) => meta?.truncated)
    : [];
  const regionProps = snapshot ? { snapshot, reload, navigate } : null;

  return (
    <div className="wspad mt-shell">
      <ServicesNav active="loan" />
      <PageHead
        label="物资中心"
        title="物资管理"
        description="查看库存与借还台账，处理借用审批和待办事项。"
        actions={
          <>
            <Button variant="secondary" icon={QrIcon} onClick={() => openScanDrawer(reload)}>
              扫码定位
            </Button>
            <ReloadAction reload={reload} label="刷新数据" />
          </>
        }
      />
      <div className="flex flex-col gap-3" aria-busy={region.loading || undefined} data-slot="region">
        {region.loading && !region.loaded ? (
          <div className="stack-6">
            <SkeletonMetrics count={4} />
            <SkeletonRows count={8} />
          </div>
        ) : null}
        {snapshot && regionProps ? (
          <>
            <MaterialsSummary
              snapshot={snapshot}
              tab={tab}
              applicationFilter={applicationFilter}
              inventoryHealth={inventoryHealth}
              navigate={navigate}
            />
            {incompleteReads.length ? (
              <Notice tone="warning" title="数据读取不完整">
                {`以下数据读取达到服务端上限：${incompleteReads.map(([name]) => name).join('、')}。当前统计是下界，不能视为完整总量。`}
              </Notice>
            ) : null}
            <div className="stack-5 mt-body">
              <div className="row-3 row-wrap">
                <Segmented
                  items={TAB_ITEMS}
                  value={tab}
                  ariaLabel="物资管理视图"
                  onChange={(value) => navigate(value as MaterialsTab)}
                />
                <span className="flex-1" />
                <span className="t-caption t-faint">{`数据来源：${snapshot.policy.source}`}</span>
              </div>
              {/* D5：四个区域常驻挂载，hidden 切换，绝不条件卸载。 */}
              <div className="mt-panels">
                <div role="tabpanel" aria-label="任务队列" hidden={tab !== 'tasks'}>
                  <TasksRegion {...regionProps} />
                </div>
                <div role="tabpanel" aria-label="库存台账" hidden={tab !== 'inventory'}>
                  <div className="mt-panel">
                    <InventoryRegion {...regionProps} />
                  </div>
                </div>
                <div role="tabpanel" aria-label="借用申请" hidden={tab !== 'applications'}>
                  <div className="mt-panel">
                    <ApplicationsRegion {...regionProps} />
                  </div>
                </div>
                <div role="tabpanel" aria-label="出入库流水" hidden={tab !== 'flows'}>
                  <div className="mt-panel">
                    <FlowsRegion {...regionProps} />
                  </div>
                </div>
              </div>
            </div>
          </>
        ) : null}
        {region.error ? <ErrorState title="物资数据无法加载" error={region.error} onRetry={reload} /> : null}
        {region.refreshError ? (
          <div data-slot="region-refresh-error">
            <ErrorState title="物资数据无法加载" error={region.refreshError} onRetry={reload} />
          </div>
        ) : null}
      </div>
      <StockDrawerHost />
    </div>
  );
}