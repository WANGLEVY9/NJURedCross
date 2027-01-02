'use client';

/**
 * 归还 / 入库核对抽屉（S3 独占）—— MR:30-58、MB:31-55
 *
 * 保留的语义：
 * - width 620、closeOnBackdrop:false → `dismissible={false}`（spec §5.4）。
 * - 未勾选就 approve → warning「请先完成实物核对并勾选确认。」，不发请求。
 * - reject 理由必填，空理由 setError + focus。
 * - 提交期间四个控件全禁用，finally 恢复；失败只在抽屉内 Notice，不关抽屉。
 * - MR:36 reject 的 disabled 守卫 `Boolean(flowId || processing)`；
 *   D2：inbound 原生缺这一条，迁移后两页都补齐。
 * - D1：approve / reject / 重试同步前都要 confirmAction（原生完全没有确认）。
 * - D3：草稿守卫覆盖勾选与说明；成功只 markSaved()。
 * - D11：核对入账会改待办计数，成功后 refreshTodos()。
 */
import { useCallback, useRef, useState, type ReactElement } from 'react';
import { useConsoleChrome } from '@/components/console/chrome';
import { DefinitionList } from '@/components/console/_activity/activity-bits';
import { useMediaQuery } from '@/components/console/use-media';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Drawer, Sheet, confirmAction, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import type { ReviewConfig } from './review-config';
import type { MaterialsReviewRecord } from '../api';

export interface ReviewDrawerProps {
  open: boolean;
  record: MaterialsReviewRecord;
  config: ReviewConfig;
  onDone: () => void;
  onOpenChange: (open: boolean) => void;
}

export function ReviewDrawer({ open, record, config, onDone, onOpenChange }: ReviewDrawerProps): ReactElement {
  const { refreshTodos } = useConsoleChrome();
  const narrow = useMediaQuery('(max-width: 720px)');
  const Surface = narrow ? Sheet : Drawer;
  const pending = record.status === 'pending';
  const retrySync = Boolean(record.syncPending && config.retryConfirm);

  const [checked, setChecked] = useState(false);
  const [note, setNote] = useState(record.processing ? record.reviewNote ?? '' : '');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'warning' | 'error'; message: string } | null>(null);
  const [controller, setController] = useState<OverlayController | null>(null);
  const busyRef = useRef(false);
  const noteRef = useRef<FieldHandle | null>(null);

  const guard = useDrawerDraft(controller, {
    readExtraState: () => ({ checked, note }),
    isBusy: () => busyRef.current,
  });

  const close = useCallback(() => {
    if (controller) void controller.close();
    else onOpenChange(false);
  }, [controller, onOpenChange]);

  // MR:36 / D2 —— 已入账或正在处理的登记不能再退回。
  const rejectDisabled = Boolean(record.flowId || record.processing);

  const decide = useCallback(
    async (action: 'approve' | 'reject') => {
      if (busyRef.current) return;
      setFeedback(null);
      const reason = note.trim();
      if (action === 'approve' && !checked) {
        setFeedback({ tone: 'warning', message: '请先完成实物核对并勾选确认。' });
        return;
      }
      if (action === 'reject' && !reason) {
        setNoteError(config.reasonError);
        noteRef.current?.focus();
        return;
      }
      setNoteError(null);

      const confirmed = await confirmAction(
        action === 'reject'
          ? {
              title: '确认退回这条登记？',
              description: `退回后用户会看到这条理由：${reason}`,
              confirmLabel: '确认退回',
              tone: 'danger',
            }
          : retrySync && config.retryConfirm
            ? {
                title: config.retryConfirm.title,
                description: `${config.retryConfirm.description} ${record.name} · ${record.quantity} ${record.unit} · ${record.assetCode}。`,
                confirmLabel: config.retryConfirm.label,
                tone: 'warning',
              }
            : {
                title: config.approveConfirm.title,
                description: `${record.name} · ${record.quantity} ${record.unit} · ${record.assetCode}。将写入共用台账并更新库存，请核对实物。`,
                confirmLabel: config.approveConfirm.label,
                tone: 'danger',
              },
      );
      if (!confirmed) return;

      busyRef.current = true;
      setBusy(true);
      try {
        await config.submit(record.id, {
          action,
          revision: record.revision,
          physicalChecked: checked,
          note: reason,
        });
        guard?.markSaved();
        // 守卫在 isBusy() 为真时直接拒绝关闭（overlay/draft.ts:70），所以必须先落 busy
        // 再 close()，否则写入已成功、浮层却永远留在屏幕上。
        busyRef.current = false;
        setBusy(false);
        onDone();
        void refreshTodos();
        close();
      } catch (caught) {
        setFeedback({ tone: 'error', message: (caught as Error)?.message || '核对未完成，填写内容已保留。' });
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [checked, close, config, guard, note, onDone, record, refreshTodos, retrySync],
  );

  return (
    <Surface
      open={open}
      title={config.drawerTitle(record)}
      width={620}
      dismissible={false}
      onController={setController}
      onOpenChange={onOpenChange}
      className="mt-review-drawer"
      footer={
        pending ? (
          <>
            <span className="flex-1" />
            <Button
              variant="secondary"
              disabled={busy || rejectDisabled}
              onClick={() => void decide('reject')}
            >
              {config.rejectLabel}
            </Button>
            <Button variant="primary" loading={busy} onClick={() => void decide('approve')}>
              {config.approveLabel(record)}
            </Button>
          </>
        ) : undefined
      }
    >
      <div className="stack-4 mt-review-drawer__body">
        <DefinitionList items={config.details(record)} />
        {config.photo ? (
          record.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- 服务端投影出的归还照片 URL，尺寸未知且不经资产管线；next/image 需要远端 patterns 配置
            <img className="mt-review-photo" src={record.photoUrl} alt="申请人上传的归还照片" />
          ) : (
            <Notice tone="neutral">该登记未上传照片，请现场核对归还实物、数量与完好情况。</Notice>
          )
        ) : null}
        {pending ? (
          <div className="stack-4">
            {record.processing ? <Notice tone="warning">上次核对的入账结果尚待确认，请由原审核人核对实物后按原意见重试。</Notice> : null}
            {retrySync && config.syncNotice ? <Notice tone="warning">{config.syncNotice}</Notice> : null}
            <Checkbox
              label={config.checkboxLabel}
              checked={checked}
              disabled={busy}
              onCheckedChange={(value) => setChecked(value === true)}
            />
            <Field
              ref={noteRef}
              label="核对说明"
              name={config.noteName}
              multiline
              rows={2}
              maxLength={500}
              value={note}
              readOnly={Boolean(record.processing)}
              disabled={busy}
              error={noteError}
              hint={record.processing ? '重试时须保留原核对说明。' : config.noteHint}
              onInput={(event) => {
                setNote(event.target.value);
                setNoteError(null);
              }}
            />
            <div aria-live="polite">
              {feedback ? <Notice tone={feedback.tone}>{feedback.message}</Notice> : null}
            </div>
          </div>
        ) : null}
      </div>
    </Surface>
  );
}