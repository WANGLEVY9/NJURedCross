'use client';

/**
 * 库存资产 inspector（S1 独占）—— materials-preview.js:685-773
 *
 * 一律走 useConsoleChrome().openInspector（窄屏自动变 Drawer，宽屏是右侧 aside）。
 * D8：状态历史标题与停用/恢复按钮的「（本地演示）」后缀按 capabilities.mode 决定。
 * 服务端算术只读 payload：quantity / difference / thresholdStatus / untrackedDifference。
 */
import type { ReactElement } from 'react';
import { inventoryLifecycleEnabled, inventoryOperationAllowed } from '@njuredcross/shared/materials-model';
import * as fmt from '@njuredcross/shared/format';
import { DefinitionList } from '@/components/console/_activity/activity-bits';
import type { InspectorConfig } from '@/components/console/chrome';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { qrUrl } from '../api';
import { BarTrack, CopyableCode } from '../bits';
import {
  assetSyncPending,
  inventoryHealth,
  lifecycleLabel,
  thresholdText,
  type InventoryItem,
  type MaterialsSnapshot,
} from '../model';
import { openAvailabilityDrawer, openInventoryEditDrawer, openTransactionDrawer } from './stock-drawers';

const PinIcon = CONSOLE_ICONS.pin ?? FALLBACK_ICON;
const ArrowRightIcon = CONSOLE_ICONS.arrowRight ?? FALLBACK_ICON;
const PlusIcon = CONSOLE_ICONS.plus ?? FALLBACK_ICON;
const UploadIcon = CONSOLE_ICONS.upload ?? FALLBACK_ICON;
const ScanIcon = CONSOLE_ICONS.scan ?? FALLBACK_ICON;
const AlertIcon = CONSOLE_ICONS.alert ?? FALLBACK_ICON;
const EditIcon = CONSOLE_ICONS.edit ?? FALLBACK_ICON;

const ACTION_LABELS: Record<string, string> = { create: '新增', disable: '停用', restore: '恢复' };

export interface InventoryInspectorContext {
  snapshot: MaterialsSnapshot;
  reload: () => Promise<void>;
  openInspector: (config: InspectorConfig) => void;
  closeInspector: () => void;
  onClose?: () => void;
}

export function showInventoryInspector(item: InventoryItem, context: InventoryInspectorContext): void {
  const { snapshot, reload, openInspector, closeInspector, onClose } = context;
  const health = inventoryHealth(item);
  const HealthIcon = health.icon ? CONSOLE_ICONS[health.icon] ?? FALLBACK_ICON : null;
  const lifecycleDemo = inventoryLifecycleEnabled(snapshot, 'availability');
  const disabled = item.availability === 'disabled';
  const syncPending = assetSyncPending(item, snapshot.applications);
  const action = disabled ? '恢复' : '停用';

  const body = (
    <div className="stack-4 mt-inspector">
      <div className="stack-3">
        <div className="row-3 row-wrap">
          <Badge tone={health.tone} icon={HealthIcon ?? undefined}>{health.label}</Badge>
          <Badge tone="neutral" icon={PinIcon}>{`${item.cabinet} 柜 ${item.level} 层`}</Badge>
        </div>
        <div className="row-2 items-baseline">
          <b className="t-h1 t-data">{String(item.quantity)}</b>
          <span className="t-caption t-muted">{`${item.unit} · 在库${disabled ? '（已停用）' : ''}`}</span>
        </div>
        {item.initial ? (
          <BarTrack
            segments={[
              {
                label: '当前在库',
                value: item.quantity,
                color: disabled || item.lowStock ? 'var(--warning)' : 'var(--success)',
              },
              { label: '差额', value: Math.max(0, item.initial - item.quantity), color: 'var(--error)' },
            ]}
          />
        ) : null}
      </div>
      <hr className="mt-divider" />
      <DefinitionList
        items={[
          ['资产编码', <CopyableCode key="code" value={item.code} />],
          ['初始数量', `${item.initial} ${item.unit}`],
          ['当前数量', `${item.quantity} ${item.unit}`],
          ['库存差额', `${fmt.signed(item.difference)} ${item.unit}`],
          ['预警阈值', thresholdText(item)],
          ['新系统流水', `入 ${item.inbound} / 出 ${item.outbound} / 还 ${item.returned} / 损 ${item.loss}`],
          ['未关联差额', item.untrackedDifference ? `${item.untrackedDifference} ${item.unit}` : '无'],
          ...(item.availability
            ? ([
                ['管理状态', disabled ? '停用' : '启用'],
                ['状态原因', item.availabilityReason || '未填写'],
              ] as [string, string][])
            : []),
        ]}
      />
      {disabled ? (
        <Notice tone="warning">
          已停用，库存仍保留在台账中。禁止入库与新增出库；原借出物资可以归还，盘点和报损可以继续核查。
        </Notice>
      ) : null}
      {lifecycleDemo && !disabled && syncPending ? (
        <Notice tone="warning" title="暂时不能停用">
          此物资有关联申请状态待同步，请先到出入库流水恢复同步，再停用。
        </Notice>
      ) : null}
      {item.availabilityHistory?.length ? (
        <div className="stack-3">
          <p className="t-label text-accent">{lifecycleLabel(snapshot.capabilities, '物资状态历史')}</p>
          {item.availabilityHistory
            .slice()
            .reverse()
            .map((entry, index) => (
              <div className="stack-1" key={entry.key ?? `${entry.date}-${index}`}>
                <b className="t-secondary">
                  {`${ACTION_LABELS[entry.action] || '状态变更'} · ${entry.operator || '未记录操作人'}`}
                </b>
                <p className="t-caption t-muted">{`${fmt.dateTime(entry.date)} · ${entry.reason || '未填写原因'}`}</p>
              </div>
            ))}
        </div>
      ) : null}
      {item.untrackedDifference ? (
        <Notice tone="warning" title="存在未关联的差额">请核对历史库存差额，再进行盘点调整。</Notice>
      ) : null}
      {item.destinations?.length ? (
        <div className="stack-3">
          <p className="t-label text-accent">已关联的流转去向</p>
          <div className="stack-2">
            {item.destinations.slice(0, 6).map((destination, index) => (
              <div className="row-3" key={`${destination.applicationId}-${index}`}>
                <ArrowRightIcon aria-hidden className="size-3.5 flex-none t-faint" />
                <span className="t-caption t-muted flex-1 truncate">{destination.label}</span>
                <span className="t-data">{String(destination.quantity)}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      <hr className="mt-divider" />
      <div className="stack-3">
        <p className="t-label text-accent">资产二维码</p>
        <div className="row-4 items-start">
          {/* eslint-disable-next-line @next/next/no-img-element -- 二维码由 API 即时生成，不是静态资产；next/image 会把它当远端图再优化一次 */}
          <img className="mt-qr mt-qr--sm" alt={`${item.name} 资产二维码`} src={qrUrl(item.id)} />
          <p className="t-caption t-muted">
            二维码只编码不透明资产码，不含姓名、用途或数量。扫码查询同样需要有效会话。
          </p>
        </div>
      </div>
    </div>
  );

  const footer = (
    <div className="stack-2 mt-inspector-foot">
      <div className="row-2 row-wrap">
        <Button
          variant="primary"
          size="sm"
          icon={PlusIcon}
          disabled={!inventoryOperationAllowed(item, '入库')}
          onClick={() => openTransactionDrawer(item, { defaultOperation: '入库', onDone: () => void reload() })}
        >
          入库
        </Button>
        <Button
          variant="secondary"
          size="sm"
          icon={UploadIcon}
          disabled={!inventoryOperationAllowed(item, '出库')}
          onClick={() => openTransactionDrawer(item, { defaultOperation: '出库', onDone: () => void reload() })}
        >
          出库
        </Button>
        {/* 盘点永不禁用：停用物资仍可核查（§2.5-15）。 */}
        <Button
          variant="secondary"
          size="sm"
          icon={ScanIcon}
          onClick={() => openTransactionDrawer(item, { defaultOperation: '盘点增加', onDone: () => void reload() })}
        >
          盘点
        </Button>
      </div>
      <Button
        variant="secondary"
        size="sm"
        block
        icon={EditIcon}
        onClick={() =>
          openInventoryEditDrawer(item, {
            onDone: () => {
              closeInspector();
              void reload();
            },
          })
        }
      >
        编辑物资资料
      </Button>
      {lifecycleDemo ? (
        <Button
          variant={disabled ? 'secondary' : 'danger'}
          size="sm"
          block
          disabled={!disabled && syncPending}
          onClick={() =>
            openAvailabilityDrawer(item, {
              capabilities: snapshot.capabilities,
              onDone: () => {
                closeInspector();
                void reload();
              },
            })
          }
        >
          {lifecycleLabel(snapshot.capabilities, `${action}物资`)}
        </Button>
      ) : null}
      <Button
        variant="danger"
        size="sm"
        block
        icon={AlertIcon}
        onClick={() => openTransactionDrawer(item, { defaultOperation: '报损', onDone: () => void reload() })}
      >
        报损登记
      </Button>
    </div>
  );

  openInspector({
    eyebrow: '库存资产',
    title: item.name,
    subtitle: `${item.code} · ${item.center}`,
    body,
    footer,
    onClose,
  });
}

/** 供 S2/S3 复用的空态占位（不隐藏数据缺失）。 */
export function InspectorPlaceholder(): ReactElement {
  return <p className="t-caption t-muted">请选择一项物资查看详情。</p>;
}