'use client';

/**
 * 手动补全通道 —— `showcase.js:92-147`（默认折叠）。
 *
 * 生产服务器在境外，微信对机房 IP 只回「环境异常」占位页，抓取必然失败；
 * 但图床 mmbiz.qpic.cn 从境外可下载，所以允许手填标题 + 封面图地址。
 * `category` **取导入面板当前选中的分类**，不是独立字段（SPEC §4.2）。
 *
 * D21：`showcaseApi.manual()` 已把 200/`ok:false` 的失败还原成 payload。
 * 服务端两条分支都带 `...result`（`lib/attachment/showcase.js:369-378`），
 * 成功必然 `imported.length > 0`，失败必然为 0 —— 所以判据是**逐条结果**，
 * 不是 `payload.ok`（页面里永远不许判它）。
 */
import { useCallback, useId, useRef, useState } from 'react';
import { Check, Info, Pencil } from 'lucide-react';
import { useFlash } from '@/components/console/flash';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { ApiError } from '@/lib/api';
import { shake } from '@/lib/motion';
import { showcaseApi } from '../api';
import { reportWriteFailure } from '../bits';
import type { ShowcaseImportResult, WriteResult } from '../model';

/** 服务端 manual 响应 = WriteResult + importShowcaseItems 的逐条结果。 */
type ManualPayload = WriteResult & Partial<ShowcaseImportResult>;

export function ManualPanel({ category, onDone }: { category: string; onDone: () => void | Promise<void> }) {
  const { notify } = useFlash();
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const linkRef = useRef<FieldHandle | null>(null);
  const titleRef = useRef<FieldHandle | null>(null);
  const coverRef = useRef<FieldHandle | null>(null);

  const submit = useCallback(async () => {
    linkRef.current?.setError(null);
    titleRef.current?.setError(null);
    coverRef.current?.setError(null);
    const linkControl = linkRef.current?.control ?? null;
    const titleControl = titleRef.current?.control ?? null;
    const link = (linkControl?.value ?? '').trim();
    const title = (titleControl?.value ?? '').trim();
    if (!link) {
      linkRef.current?.setError('请填写文章链接');
      shake(linkControl);
      return;
    }
    if (!title) {
      titleRef.current?.setError('请填写文章标题');
      shake(titleControl);
      return;
    }
    try {
      const payload: ManualPayload = await showcaseApi.manual({
        link,
        title,
        coverUrl: (coverRef.current?.control?.value ?? '').trim(),
        category,
      });
      if (!(payload.imported ?? []).length) {
        notify({ tone: 'warning', title: '没有入库', message: payload.message || '请检查链接与标题。' });
        return;
      }
      notify({ tone: 'success', title: '已入库', message: payload.message || title });
      // 与原生一致：清空三字段（Field 是非受控的，直接落 control.value）。
      if (linkControl) linkControl.value = '';
      if (titleControl) titleControl.value = '';
      const coverControl = coverRef.current?.control;
      if (coverControl) coverControl.value = '';
      await onDone();
    } catch (error) {
      if (error instanceof ApiError) {
        notify({ tone: 'warning', title: '没有入库', message: error.message });
        return;
      }
      reportWriteFailure(notify, error, '手动入库失败');
    }
  }, [category, notify, onDone]);

  return (
    <div className="stack-3">
      <Notice tone="info" icon={Info}>
        线上抓取公众号常被反爬拦下（服务器在境外，微信只回「环境异常」页）。抓不到时用下面的手动通道：标题 + 封面图地址照样能入库并落到云盘。
      </Notice>
      <div className="row-3 row-wrap">
        <Button variant="ghost" icon={Pencil} aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen((value) => !value)}>
          抓不到？手动补一条
        </Button>
      </div>
      {/* 折叠用 hidden 而不是卸载：原生 body.hidden 保留已填写内容，来回开合不丢草稿。 */}
      <div className="stack-4" id={bodyId} hidden={!open}>
        <Field ref={linkRef} label="文章链接" name="manual-link" required placeholder="https://mp.weixin.qq.com/s/..." />
        <Field
          ref={titleRef}
          label="文章标题"
          name="manual-title"
          required
          maxLength={120}
          placeholder="从公众号页面直接复制标题"
        />
        <Field
          ref={coverRef}
          label="封面图地址（可留空）"
          name="manual-cover"
          placeholder="https://mmbiz.qpic.cn/..."
          hint="在微信里长按封面图 → 复制图片地址；服务器能把这张图下载并存到云盘。"
        />
        <div className="row-3 row-wrap">
          <Button variant="secondary" icon={Check} onClick={submit}>
            手动入库
          </Button>
        </div>
      </div>
    </div>
  );
}