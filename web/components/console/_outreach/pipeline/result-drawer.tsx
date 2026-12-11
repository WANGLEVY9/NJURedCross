'use client';

/**
 * 发布结果登记抽屉 —— outreach.js:948-1018。
 *
 * D15：原生只有 reportError 一条路径；这里补上 400/409 的 inline 分支
 * （`reasonField.setError` + shake）。已发布状态下失败原因框是隐藏的，
 * inline 报错看不见，所以那种情况额外在抽屉里挂一条 Notice，避免静默失败。
 * D11 / §11.30：成功后 markSaved + 清 busy，再关抽屉。
 */
import { useCallback, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { fullDateTime } from '@njuredcross/shared/format';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Segmented } from '@/components/ui/segmented';
import { Drawer, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { ApiError } from '@/lib/api';
import { shake } from '@/lib/motion';
import { outreachApi } from '../api';
import { notifyOutreach, reportWriteFailure } from '../bits';
import type { OutreachCampaign, Publication, ResultPayload } from '../model';

const RESULTS = [
  { value: 'published', label: '已发布' },
  { value: 'failed', label: '发布失败' },
] as const;

export function ResultDrawer({
  item,
  publication,
  onClosed,
  onDone,
}: {
  item: OutreachCampaign;
  publication: Publication;
  onClosed: () => void;
  onDone: () => void | Promise<void>;
}) {
  const [open, setOpen] = useState(true);
  const [controller, setController] = useState<OverlayController | null>(null);
  const [status, setStatus] = useState<'published' | 'failed'>('published');
  const [busy, setBusy] = useState(false);
  const [hiddenError, setHiddenError] = useState<string | null>(null);
  const busyRef = useRef(false);
  const doneRef = useRef(false);

  const linkRef = useRef<FieldHandle | null>(null);
  const reasonRef = useRef<FieldHandle | null>(null);

  const guard = useDrawerDraft(controller, {
    readExtraState: () => ({ status }),
    isBusy: () => busyRef.current,
  });

  const close = useCallback(() => setOpen(false), []);

  const submit = useCallback(async () => {
    if (busyRef.current) return;
    reasonRef.current?.setError(null);
    setHiddenError(null);
    const reason = (reasonRef.current?.control?.value ?? '').trim();
    if (status === 'failed' && !reason) {
      reasonRef.current?.setError('发布失败必须填写原因');
      shake(reasonRef.current?.control ?? null);
      return;
    }
    const body: ResultPayload = {
      status,
      publishedLink: (linkRef.current?.control?.value ?? '').trim(),
      failureReason: reason,
    };
    busyRef.current = true;
    setBusy(true);
    try {
      const payload = await outreachApi.result(item.id, body);
      guard?.markSaved();
      busyRef.current = false;
      setBusy(false);
      notifyOutreach({ tone: 'success', title: '结果已登记', message: payload.message });
      doneRef.current = true;
      close();
    } catch (error) {
      busyRef.current = false;
      setBusy(false);
      if (error instanceof ApiError && (error.status === 400 || error.isConflict)) {
        reasonRef.current?.setError(error.message);
        shake(reasonRef.current?.control ?? null);
        if (status === 'published') setHiddenError(error.message);
        return;
      }
      reportWriteFailure(notifyOutreach, error, '结果未登记');
    }
  }, [close, guard, item.id, status]);

  return (
    <Drawer
      open={open}
      eyebrow="发布结果登记"
      title={item.title}
      description={`${publication.channel} · 计划 ${fullDateTime(publication.plannedAt)} · 已重试 ${publication.retryCount || 0} 次`}
      width={480}
      onController={setController}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          onClosed();
          if (doneRef.current) void onDone();
        }
      }}
      footer={
        <>
          <span className="flex-1" />
          <Button variant="ghost" onClick={close}>
            取消
          </Button>
          <Button variant="primary" icon={Check} loading={busy} onClick={() => void submit()}>
            登记结果
          </Button>
        </>
      }
    >
      <div className="stack-4">
        <div className="flex flex-col gap-1.5" data-slot="field">
          <p className="t-label text-ink-secondary">发布结果</p>
          <Segmented
            items={[...RESULTS]}
            value={status}
            role="radiogroup"
            ariaLabel="发布结果"
            onChange={(value) => setStatus(value === 'failed' ? 'failed' : 'published')}
          />
        </div>
        {/* 原生用 hidden 切换而不是卸载：已填的链接/原因在来回切换时必须保留。 */}
        <Field
          ref={linkRef}
          label="发布链接"
          name="publishedLink"
          placeholder="https://…"
          hint="记录对外可访问的地址，便于日后核对。"
          className={status === 'failed' ? 'hidden' : undefined}
        />
        <Field
          ref={reasonRef}
          label="失败原因"
          name="failureReason"
          multiline
          rows={3}
          placeholder="例如：公众号素材未通过审核、群公告被限流"
          className={status === 'published' ? 'hidden' : undefined}
        />
        {hiddenError ? (
          <Notice tone="warning" title="结果未登记">
            {hiddenError}
          </Notice>
        ) : null}
        <Notice tone="warning">发布失败时，可重新登记发布结果。</Notice>
      </div>
    </Drawer>
  );
}