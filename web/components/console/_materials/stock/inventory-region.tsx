'use client';

/**
 * 库存台账区域（S1 独占）—— materials-preview.js:939-989
 *
 * D5：区域常驻挂载，筛选只改 URL 与行数据，DataTable 用 getKey 做增量行更新。
 * D8：新增/停用/恢复按钮的「（本地演示）」后缀按 capabilities.mode 决定。
 * D9：复制资产编码必须 await 剪贴板并给出成功/失败反馈。
 * D15：停用物资的盘点/报损入口保留可用，但菜单文案标注「（物资已停用）」。
 */
import { useCallback, useMemo, useState, type ReactElement } from 'react';
import { inventoryLifecycleEnabled, inventoryOperationAllowed } from '@njuredcross/shared/materials-model';
import * as fmt from '@njuredcross/shared/format';
import { useConsoleRecordLink } from '@/components/console/use-console-record-link';
import { useConsoleChrome } from '@/components/console/chrome';
import { useFlash } from '@/components/console/flash';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { Field } from '@/components/ui/field';
import type { MenuItem } from '@/components/ui/overlay/store';
import { Segmented } from '@/components/ui/segmented';
import { useMaterialsQuery } from '../bits';
import {
  AVAILABILITY_FILTERS,
  INVENTORY_HEALTH_FILTERS,
  assetSyncPending,
  filterInventory,
  inventoryHealth,
  isAvailabilityFilter,
  isInventoryHealthFilter,
  lifecycleLabel,
  type AvailabilityFilter,
  type InventoryHealthFilter,
  type InventoryItem,
  type MaterialsRegionProps,
} from '../model';
import { showInventoryInspector } from './inventory-inspector';
import {
  openAvailabilityDrawer,
  openInventoryCreateDrawer,
  openInventoryEditDrawer,
  openScanDrawer,
  openTransactionDrawer,
} from './stock-drawers';

const EyeIcon = CONSOLE_ICONS.eye ?? FALLBACK_ICON;
const EditIcon = CONSOLE_ICONS.edit ?? FALLBACK_ICON;
const CloseIcon = CONSOLE_ICONS.close ?? FALLBACK_ICON;
const CheckIcon = CONSOLE_ICONS.check ?? FALLBACK_ICON;
const PlusIcon = CONSOLE_ICONS.plus ?? FALLBACK_ICON;
const UploadIcon = CONSOLE_ICONS.upload ?? FALLBACK_ICON;
const ScanIcon = CONSOLE_ICONS.scan ?? FALLBACK_ICON;
const CopyIcon = CONSOLE_ICONS.copy ?? FALLBACK_ICON;
const AlertIcon = CONSOLE_ICONS.alert ?? FALLBACK_ICON;
const QrIcon = CONSOLE_ICONS.qr ?? FALLBACK_ICON;

export function InventoryRegion({ snapshot, reload }: MaterialsRegionProps): ReactElement {
  const { openInspector, closeInspector } = useConsoleChrome();
  const { notify } = useFlash();
  const { searchParams, write } = useMaterialsQuery();
  const [selected, setSelected] = useState<string | null>(null);

  const healthParam = searchParams.get('health');
  const health: InventoryHealthFilter = isInventoryHealthFilter(healthParam) ? healthParam : 'all';
  const availabilityParam = searchParams.get('availability');
  const lifecycleDemo = inventoryLifecycleEnabled(snapshot, 'availability');
  // MP:940-941 —— 能力关闭时强制放开管理状态筛选。
  const availability: AvailabilityFilter =
    lifecycleDemo && isAvailabilityFilter(availabilityParam) ? availabilityParam : 'all';

  const rows = useMemo(() => filterInventory(snapshot, health, availability), [snapshot, health, availability]);

  const inspect = useCallback(
    (item: InventoryItem) => {
      setSelected(item.code);
      showInventoryInspector(item, {
        snapshot,
        reload,
        openInspector,
        closeInspector,
        onClose: () => setSelected(null),
      });
    },
    [closeInspector, openInspector, reload, snapshot],
  );

  useConsoleRecordLink('inventory', 'application', true, (id) => {
    const target = snapshot.inventory.find((item) => item.id === id);
    if (target) inspect(target);
    else {
      closeInspector();
      notify({ tone: 'warning', title: '当前列表未找到对应记录', message: '记录可能已变更或当前不可见，请刷新列表核对。' });
    }
  }, 'inventory');

  const copyCode = useCallback(
    async (code: string) => {
      try {
        if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
        await navigator.clipboard.writeText(code);
        notify({ tone: 'success', title: '已复制资产编码', message: code });
      } catch {
        notify({ tone: 'warning', title: '复制失败，请手动选择编码', message: code });
      }
    },
    [notify],
  );

  const columns: DataTableColumn<InventoryItem>[] = [
    {
      key: 'name',
      label: '物资名称',
      strong: true,
      render: (row) => (
        <div className="stack-1">
          <span className="t-secondary t-strong">{row.name}</span>
          <span className="t-caption t-muted">{`${row.center} · ${row.cabinet} 柜 ${row.level} 层`}</span>
        </div>
      ),
    },
    {
      key: 'code',
      label: '资产编码',
      mono: true,
      render: (row) => <code className="t-data t-faint">{fmt.shortCode(row.code, 8)}</code>,
    },
    { key: 'initial', label: '初始', align: 'right', render: (row) => <span>{fmt.int(row.initial)}</span> },
    {
      key: 'quantity',
      label: '当前',
      align: 'right',
      render: (row) => <span className={row.thresholdStatus === 'critical' ? 't-accent' : undefined}>{fmt.int(row.quantity)}</span>,
    },
    {
      key: 'difference',
      label: '差额',
      align: 'right',
      render: (row) => <span className={row.difference > 0 ? 't-muted' : undefined}>{fmt.signed(row.difference)}</span>,
    },
    {
      key: 'threshold',
      label: '阈值',
      align: 'right',
      render: (row) => <span>{row.thresholdEnabled === false || row.threshold === null ? '—' : fmt.int(row.threshold)}</span>,
    },
    {
      key: 'health',
      label: '状态',
      sortable: false,
      render: (row) => {
        const descriptor = inventoryHealth(row);
        const Icon = descriptor.icon ? CONSOLE_ICONS[descriptor.icon] ?? FALLBACK_ICON : null;
        return (
          <div className="row-2 row-wrap">
            {lifecycleDemo && row.availability !== 'disabled' ? <Badge tone="success">启用</Badge> : null}
            <Badge tone={descriptor.tone} icon={Icon ?? undefined}>{descriptor.label}</Badge>
          </div>
        );
      },
    },
  ];

  const buildRowMenu = useCallback(
    (row: InventoryItem): MenuItem[] => {
      const disabled = row.availability === 'disabled';
      const syncPending = assetSyncPending(row, snapshot.applications);
      const suffix = disabled ? '（物资已停用）' : '';
      const items: MenuItem[] = [
        { label: '查看资产详情', icon: EyeIcon, onSelect: () => inspect(row) },
        { label: '编辑物资资料', icon: EditIcon, onSelect: () => openInventoryEditDrawer(row, { onDone: () => void reload() }) },
      ];
      if (lifecycleDemo) {
        items.push({
          label: lifecycleLabel(snapshot.capabilities, `${disabled ? '恢复' : '停用'}物资`),
          icon: disabled ? CheckIcon : CloseIcon,
          // §4.2：停用中的物资允许恢复，不受 syncPending 阻塞。
          disabled: !disabled && syncPending,
          onSelect: () =>
            openAvailabilityDrawer(row, { capabilities: snapshot.capabilities, onDone: () => void reload() }),
        });
      }
      items.push(
        { separator: true },
        {
          label: '登记入库',
          icon: PlusIcon,
          disabled: !inventoryOperationAllowed(row, '入库'),
          onSelect: () => openTransactionDrawer(row, { defaultOperation: '入库', onDone: () => void reload() }),
        },
        {
          label: '登记出库',
          icon: UploadIcon,
          disabled: !inventoryOperationAllowed(row, '出库'),
          onSelect: () => openTransactionDrawer(row, { defaultOperation: '出库', onDone: () => void reload() }),
        },
        {
          label: `盘点调整${suffix}`,
          icon: ScanIcon,
          onSelect: () => openTransactionDrawer(row, { defaultOperation: '盘点增加', onDone: () => void reload() }),
        },
        { separator: true },
        { label: '复制资产编码', icon: CopyIcon, onSelect: () => void copyCode(row.code) },
        {
          label: `报损登记${suffix}`,
          icon: AlertIcon,
          variant: 'danger',
          onSelect: () => openTransactionDrawer(row, { defaultOperation: '报损', onDone: () => void reload() }),
        },
      );
      return items;
    },
    [copyCode, inspect, lifecycleDemo, reload, snapshot],
  );

  return (
    <div className="mt-stock stack-3" data-selected={selected ?? undefined}>
      <div className="mt-list-head">
        <h2 className="t-h4">{health === 'low' ? '低库存物资' : '库存台账'}</h2>
        {health === 'low' ? <p className="t-caption t-muted">{snapshot.policy.thresholdRule}</p> : null}
      </div>
      <DataTable<InventoryItem>
        columns={columns}
        rows={rows}
        getKey={(row) => row.code}
        initialSort={{ key: 'quantity', direction: 'asc' }}
        searchPlaceholder="搜索物资名称、编码或位置"
        searchKeys={['name', 'code', 'center', 'cabinet', 'level']}
        countLabel={(count) => `${count} / ${rows.length} 项 · 全台账 ${snapshot.inventory.length} 项`}
        onRowClick={inspect}
        buildRowMenu={buildRowMenu}
        mobileCards
        filters={
          <>
            <Field
              label="库存状态"
              name="inventoryHealth"
              value={health}
              options={INVENTORY_HEALTH_FILTERS}
              onInput={(event) => {
                const next = event.target.value;
                write((params) => {
                  params.set('health', next);
                  if (next === 'low') params.set('availability', 'all');
                });
              }}
            />
            {lifecycleDemo ? (
              <Segmented
                items={AVAILABILITY_FILTERS}
                value={availability}
                ariaLabel="物资管理状态筛选"
                role="radiogroup"
                onChange={(value) => write((params) => params.set('availability', value))}
              />
            ) : null}
          </>
        }
        actions={
          <>
            {inventoryLifecycleEnabled(snapshot, 'create') ? (
              <Button
                variant="primary"
                size="sm"
                icon={PlusIcon}
                onClick={() =>
                  openInventoryCreateDrawer({
                    capabilities: snapshot.capabilities,
                    onDone: () => void reload(),
                  })
                }
              >
                {lifecycleLabel(snapshot.capabilities, '新增物资')}
              </Button>
            ) : null}
            <Button
              variant="secondary"
              size="sm"
              icon={QrIcon}
              onClick={() => openScanDrawer(() => void reload(), inspect)}
            >
              扫码定位
            </Button>
          </>
        }
      />
    </div>
  );
}