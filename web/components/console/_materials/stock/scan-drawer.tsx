'use client';

/**
 * 扫码定位抽屉（S1 独占）—— materials-preview.js:1211-1267
 *
 * 动作级失败保留抽屉内 Notice（D7），不用 ErrorState：已输入的编码必须保住。
 * 三个后续按钮都先关本抽屉再开下一个（MP:1257-1259）。
 */
import { useCallback, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import { inventoryOperationAllowed } from '@njuredcross/shared/materials-model';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Drawer, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { shake } from '@/lib/motion';
import { scan } from '../api';
import { Receipt } from '../bits';
import { thresholdText, type InventoryItem } from '../model';
import { openTransactionDrawer } from './stock-drawers';

const QrIcon = CONSOLE_ICONS.qr ?? FALLBACK_ICON;
const SearchIcon = CONSOLE_ICONS.search ?? FALLBACK_ICON;
const PlusIcon = CONSOLE_ICONS.plus ?? FALLBACK_ICON;
const UploadIcon = CONSOLE_ICONS.upload ?? FALLBACK_ICON;

const CODE_PATTERN = /^NJU-RC-[A-Za-z0-9_-]+$/;

export interface ScanDrawerProps {
  open: boolean;
  onDone: () => void;
  onInspect?: (item: InventoryItem) => void;
  onOpenChange: (open: boolean) => void;
}

export function ScanDrawer({ open, onDone, onInspect, onOpenChange }: ScanDrawerProps): ReactElement {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [item, setItem] = useState<InventoryItem | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [controller, setController] = useState<OverlayController | null>(null);
  const codeRef = useRef<FieldHandle | null>(null);

  const guard = useDrawerDraft(controller, {
    readExtraState: () => ({ located: item?.code ?? null }),
    isBusy: () => busyRef.current,
  });

  const close = useCallback(() => {
    if (controller) void controller.close();
    else onOpenChange(false);
  }, [controller, onOpenChange]);

  const lookup = useCallback(async () => {
    const value = code.trim();
    setError(null);
    setFailure(null);
    if (!CODE_PATTERN.test(value)) {
      setError('编码格式应为 NJU-RC- 开头');
      shake(codeRef.current?.control ?? null);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setItem(null);
    try {
      const payload = await scan(value);
      setItem(payload.item);
      guard?.markSaved();
    } catch (error) {
      setFailure((error as Error)?.message || '未能定位该编码。');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [code, guard]);

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      void lookup();
    },
    [lookup],
  );

  const next = useCallback(
    (operation: '入库' | '出库') => {
      if (!item) return;
      const target = item;
      close();
      openTransactionDrawer(target, { defaultOperation: operation, onDone });
    },
    [close, item, onDone],
  );

  return (
    <Drawer
      open={open}
      eyebrow="扫码定位"
      title="按资产编码定位库存"
      description="扫码查询需要有效会话；未注册或格式不正确的编码会被拒绝。"
      width={460}
      onController={setController}
      onOpenChange={onOpenChange}
      className="mt-stock-drawer"
      footer={
        <>
          <span className="flex-1" />
          <Button variant="ghost" onClick={close} disabled={busy}>关闭</Button>
          <Button variant="primary" icon={SearchIcon} loading={busy} onClick={() => void lookup()}>
            定位物资
          </Button>
        </>
      }
    >
      <div className="stack-4">
        {/* Field 不透传 onKeyDown；回车触发在容器上监听冒泡（MP:1225-1227）。 */}
        <div onKeyDown={onKeyDown}>
          <Field
            ref={codeRef}
            label="资产编码"
            name="code"
            placeholder="NJU-RC-XXXXXXXX"
            hint="可用扫码枪直接输入，或手工录入二维码内容。"
            icon={QrIcon}
            value={code}
            error={error}
            onInput={(event) => setCode(event.target.value)}
          />
        </div>
        {busy ? <SkeletonBlock /> : null}
        {item ? (
          <div className="stack-3">
            <Receipt
              title={`已定位：${item.name}`}
              rows={[
                ['资产编码', item.code],
                ['位置', `${item.center} · ${item.cabinet} 柜 ${item.level} 层`],
                ['当前数量', `${item.quantity} ${item.unit}`],
                ['预警阈值', thresholdText(item)],
                ...(item.availability
                  ? ([
                      ['管理状态', item.availability === 'disabled' ? '停用（允许原借出归还）' : '启用'],
                      ['状态原因', item.availabilityReason || '未填写'],
                    ] as [string, string][])
                  : []),
              ]}
            />
            <div className="row-2 row-wrap">
              <Button
                variant="primary"
                size="sm"
                icon={PlusIcon}
                disabled={!inventoryOperationAllowed(item, '入库')}
                onClick={() => next('入库')}
              >
                入库
              </Button>
              <Button
                variant="secondary"
                size="sm"
                icon={UploadIcon}
                disabled={!inventoryOperationAllowed(item, '出库')}
                onClick={() => next('出库')}
              >
                出库
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={!onInspect}
                title={onInspect ? undefined : '请回到库存台账查看详情'}
                onClick={() => {
                  if (!item || !onInspect) return;
                  const target = item;
                  close();
                  onInspect(target);
                }}
              >
                查看详情
              </Button>
            </div>
          </div>
        ) : null}
        {failure ? (
          <div aria-live="polite">
            <Notice tone="error" title="查询失败">{failure}</Notice>
          </div>
        ) : null}
      </div>
    </Drawer>
  );
}