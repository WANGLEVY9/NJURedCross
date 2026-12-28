'use client';

/**
 * 流水核查抽屉（S3 独占）—— materials-preview.js:1038-1104 `showFlowDrawer`
 *
 * 必须保留的语义：
 * - MP:1047 核查说明与初值相同 → 只发 info flash，不发请求（§4.2：不是缺陷）。
 * - MP:1049-1050 / :1064-1065 保存与重试同步两个按钮互斥禁用，否则并发写入撞锁。
 * - MP:1068-1072 重试后仍 syncPending → warning，不隐藏重试按钮。
 * - MP:1073-1077 重试成功 → 移除同步提示、隐藏重试按钮、追加 success 提示，
 *   填写中的核查说明保留可继续保存。
 * - D1：重试申请状态同步前加 confirmAction，文案写明「库存已变更，只补齐申请状态」。
 * - D3：草稿守卫覆盖 React state（核查说明 / 已同步标记）；成功只 markSaved()。
 * - D11：重试同步会改借用单状态，成功后 refreshTodos()。
 */
import { useCallback, useRef, useState, type ReactElement } from 'react';
import * as fmt from '@njuredcross/shared/format';
import { useConsoleChrome } from '@/components/console/chrome';
import { useFlash } from '@/components/console/flash';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { useMediaQuery } from '@/components/console/use-media';
import { DefinitionList } from '@/components/console/_activity/activity-bits';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Drawer, Sheet, confirmAction, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { retrySync, reviewFlow } from '../api';
import { CopyableCode } from '../bits';
import type { MaterialFlow } from '../model';

const CheckIcon = CONSOLE_ICONS.check ?? FALLBACK_ICON;
const RefreshIcon = CONSOLE_ICONS.refresh ?? FALLBACK_ICON;

export interface FlowReviewDrawerProps {
  open: boolean;
  flow: MaterialFlow;
  onDone: () => void;
  onOpenChange: (open: boolean) => void;
}

interface Feedback {
  tone: 'warning' | 'error' | 'success';
  title?: string;
  message: string;
}

export function FlowReviewDrawer({ open, flow, onDone, onOpenChange }: FlowReviewDrawerProps): ReactElement {
  const { notify } = useFlash();
  const { refreshTodos } = useConsoleChrome();
  const narrow = useMediaQuery('(max-width: 720px)');
  const Surface = narrow ? Sheet : Drawer;

  const initialNote = flow.resolution?.note || '';
  const [note, setNote] = useState(initialNote);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [retrying, setRetrying] = useState(false);
  /** MP:1075 —— 重试成功后隐藏重试按钮，但核查说明仍可继续保存。 */
  const [synced, setSynced] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [controller, setController] = useState<OverlayController | null>(null);
  const busyRef = useRef(false);
  const noteRef = useRef<FieldHandle | null>(null);

  const guard = useDrawerDraft(controller, {
    readExtraState: () => ({ note, synced, saving, retrying }),
    isBusy: () => busyRef.current,
  });

  const close = useCallback(() => {
    if (controller) void controller.close();
    else onOpenChange(false);
  }, [controller, onOpenChange]);

  const save = useCallback(async () => {
    setNoteError(null);
    const value = note.trim();
    if (!value) {
      setNoteError('请填写核查说明');
      noteRef.current?.focus();
      return;
    }
    // MP:1047 —— 与初值相同不发请求（§4.2：这不是缺陷）。
    if (value === initialNote) {
      notify({ tone: 'info', title: '没有需要保存的改动', message: '修改核查说明后再保存。' });
      return;
    }
    busyRef.current = true;
    setSaving(true);
    setFeedback(null);
    try {
      await reviewFlow(flow.id, value);
      notify({ tone: 'success', title: '核查说明已保存', message: '原流水与数量未改动。' });
      guard?.markSaved();
      onDone();
      close();
    } catch (caught) {
      setFeedback({
        tone: 'error',
        title: '核查说明未保存',
        message: (caught as Error)?.message || '填写内容已保留，请重试保存。',
      });
    } finally {
      busyRef.current = false;
      setSaving(false);
    }
  }, [close, flow.id, guard, initialNote, note, notify, onDone]);

  const retry = useCallback(async () => {
    // D1：原生 MP:1063-1077 无确认，迁移后必须确认。
    const confirmed = await confirmAction({
      title: '确认重试申请状态同步？',
      description: '这条流水的库存已变更，重试只补齐借用单状态，不会再次写入库存或重复扣减。',
      confirmLabel: '确认恢复同步',
      tone: 'warning',
    });
    if (!confirmed) return;
    busyRef.current = true;
    setRetrying(true);
    setFeedback(null);
    try {
      const payload = await retrySync(flow.id);
      if (payload.syncPending || payload.flow?.syncPending) {
        setFeedback({ tone: 'warning', message: payload.message || '申请状态仍待同步，请稍后再试。' });
        return;
      }
      notify({ tone: 'success', title: '申请状态已同步', message: '恢复同步未重复写入库存流水。' });
      setSynced(true);
      setFeedback({
        tone: 'success',
        message: '申请状态已同步，库存没有重复变更。填写中的核查说明已保留，可继续保存。',
      });
      guard?.markSaved();
      onDone();
      void refreshTodos();
    } catch (caught) {
      setFeedback({
        tone: 'error',
        title: '恢复同步失败',
        message: (caught as Error)?.message || '同步未完成，请重试。',
      });
    } finally {
      busyRef.current = false;
      setRetrying(false);
    }
  }, [flow.id, guard, notify, onDone, refreshTodos]);

  const pending = flow.syncPending && !synced;
  const resolutionText = flow.resolution
    ? `${flow.resolution.note || '未填写'}（${flow.resolution.operator || '未记录操作人'} · ${fmt.dateTime(flow.resolution.date)}）`
    : '未填写';

  return (
    <Surface
      open={open}
      eyebrow="物资流水核查"
      title={`${flow.operation} · ${flow.material}`}
      description={flow.id}
      width={560}
      onController={setController}
      onOpenChange={onOpenChange}
      className="mt-flow-drawer"
      footer={
        <>
          <span className="flex-1" />
          <Button variant="ghost" onClick={close} disabled={saving || retrying}>关闭</Button>
          <Button
            variant="primary"
            icon={CheckIcon}
            loading={saving}
            disabled={retrying}
            onClick={() => void save()}
          >
            保存核查说明
          </Button>
        </>
      }
    >
      <div className="stack-4 mt-flow-drawer__body">
        <DefinitionList
          items={[
            ['资产编码', <CopyableCode key="code" value={flow.assetCode} />],
            ['关联申请', flow.applicationId || '无'],
            ['数量 / 损耗', `${flow.quantity} / ${flow.loss || 0}`],
            ['库存变化', `${flow.before} → ${flow.after}`],
            ['操作人', flow.operator],
            ['时间', fmt.dateTime(flow.date)],
            ['流转去向', flow.destination || '未填写'],
            ['原操作备注', flow.note || '未填写'],
            ['已有核查记录', resolutionText],
          ]}
        />
        {pending ? (
          <Notice tone="warning" title="状态待同步">
            这条流水已影响库存，但申请状态待同步。恢复同步会沿用现有流水，不能重复登记相同操作。
          </Notice>
        ) : null}
        {pending ? (
          <div className="row-3 row-wrap">
            <Button
              variant="secondary"
              icon={RefreshIcon}
              loading={retrying}
              disabled={saving}
              onClick={() => void retry()}
            >
              重试申请状态同步
            </Button>
          </div>
        ) : null}
        <div aria-live="polite" className="stack-3">
          {feedback ? <Notice tone={feedback.tone} title={feedback.title}>{feedback.message}</Notice> : null}
        </div>
        <Field
          ref={noteRef}
          label={flow.resolution ? '更新核查说明' : '核查说明'}
          name="reviewNote"
          multiline
          rows={3}
          maxLength={1000}
          value={note}
          disabled={saving || retrying}
          error={noteError}
          hint="保存会更新本条流水的核查说明；不会结清借用单或清除损耗标记。"
          placeholder="记录核查结果、后续处置及负责人。"
          onInput={(event) => {
            setNote(event.target.value);
            setNoteError(null);
          }}
        />
      </div>
    </Surface>
  );
}