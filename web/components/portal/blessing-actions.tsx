'use client';

/**
 * Shared delete action — port of public/app/portal/blessing-actions.js.
 *
 * The edit drawer and the inline row button share this one implementation, so
 * the irreversible confirmation, its two description variants and the feedback
 * copy can never drift between /community and /me.
 *
 * `confirmAction` resolves false on cancel and never throws (frozen overlay
 * contract); the caller only needs the boolean.
 */
import { confirmAction } from '@/components/ui/overlay';
import { request } from '@/lib/api';
import { blessingErrorFeedback, type BlessingFeedbackSink, type WrittenBlessing } from './blessing-letter';

export interface DeleteWrittenBlessingOptions {
  onChanged?: (() => void) | null;
  /**
   * Where the native toast goes. There is no toast primitive in web yet, so the
   * caller hands its inline-notice sink in; panels and the drawer always do.
   */
  feedback?: BlessingFeedbackSink | null;
}

/** blessing-actions.js:11-30 — resolves true only when the row really went away. */
export async function deleteWrittenBlessing(
  item: Pick<WrittenBlessing, 'id' | 'status'>,
  { onChanged, feedback }: DeleteWrittenBlessingOptions = {},
): Promise<boolean> {
  const ok = await confirmAction({
    title: '删除这条生日祝福？',
    description:
      item.status === '已通过'
        ? '删除后它会退出匹配与投递；已经收到它的同学仍能看到内容。此操作不可撤销。'
        : '删除后不可恢复。',
    confirmLabel: '确认删除',
    tone: 'danger',
  });
  if (!ok) return false;
  try {
    await request<{ message?: string }>(`/api/public/warmth/blessings/${encodeURIComponent(item.id)}/delete`, {
      method: 'POST',
      body: {},
    });
    feedback?.({ tone: 'success', title: '已删除', message: '这条生日祝福已删除。' });
    onChanged?.();
    return true;
  } catch (error) {
    const failure = blessingErrorFeedback(error, '删除失败');
    if (failure) feedback?.(failure);
    return false;
  }
}