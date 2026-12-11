'use client';

/**
 * 批量上传封面图 —— `showcase.js:153-226`（默认折叠）。
 *
 * 运营本机的《公众号推文图片提取器》抓得到封面并以文章标题命名，所以这里
 * 「把图片拖进来 → 文件名当标题 → 一次入库多条」。
 *
 * D22：`RequestOptions.onProgress` 没有百分比、`request` 没有 timeout 参数，
 * 所以**不做百分比进度条**，只用 `Button` 的 async-onClick 自动 busy；超时预算
 * 由 `showcaseApi.batch()` 内部按 `showcaseUploadDeadline(totalBytes)` 生成
 * AbortSignal，并把 TimeoutError 映射成「上传超时，网络太慢或已断开。」。
 * 请求体是 `request(path, { method:'POST', form })`：FormData 字段 `category`
 * （非空才 append）+ 重复 `files`，与 `core/api.js:946-955` 完全一致，
 * **不手写 Content-Type**（`lib/api.ts:144-149` 对 form 刻意不设）。
 *
 * D21：部分成功由 api 层还原成 payload，这里只渲染 imported/failed。
 */
import { useCallback, useId, useRef, useState, type DragEvent } from 'react';
import { Download, Image as ImageIcon, Upload } from 'lucide-react';
import { MB } from '@njuredcross/shared/upload-limits';
import { useFlash } from '@/components/console/flash';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { showcaseApi } from '../api';
import { reportWriteFailure } from '../bits';
import type { ShowcaseImportResult } from '../model';
import { SHOWCASE_IMAGE_MAX_BYTES, SHOWCASE_MAX_FILES, batchSelectionError, pickedSummary } from './api-limits';
import { ImportResults } from './results';

const DROP_HINT = `支持 JPG / PNG / GIF / WebP，单张 ≤${SHOWCASE_IMAGE_MAX_BYTES / MB}MB，一次最多 ${SHOWCASE_MAX_FILES} 张；文件名会作为文章标题。`;

export function BatchPanel({ category, onDone }: { category: string; onDone: () => void | Promise<void> }) {
  const { notify } = useFlash();
  const [open, setOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [picked, setPicked] = useState<File[]>([]);
  const [result, setResult] = useState<ShowcaseImportResult | null>(null);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const bodyId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const adopt = useCallback((files: File[]) => {
    setPicked(files);
    setSelectionError(null);
  }, []);

  const onDrop = useCallback(
    (event: DragEvent<HTMLLabelElement>) => {
      event.preventDefault();
      setDragging(false);
      adopt(Array.from(event.dataTransfer.files ?? []));
    },
    [adopt],
  );

  const upload = useCallback(async () => {
    if (!picked.length) {
      notify({ tone: 'warning', title: '还没有选图片', message: '先把提取器下载的封面图拖进来。' });
      return;
    }
    // 本地闸门：类型/张数/单张字节与服务端 413 同源，省一次跨境往返。
    const invalid = batchSelectionError(picked);
    if (invalid) {
      setSelectionError(invalid);
      return;
    }
    setSelectionError(null);
    try {
      const payload = await showcaseApi.batch({ category, files: picked });
      setResult(payload);
      if ((payload.imported ?? []).length) {
        notify({ tone: 'success', title: '已入库', message: payload.message || '' });
        if (inputRef.current) inputRef.current.value = '';
        setPicked([]);
        await onDone();
      } else {
        notify({ tone: 'warning', title: '没有入库', message: payload.message || '请查看逐条结果。' });
      }
    } catch (error) {
      if (error instanceof ApiError) {
        notify({ tone: 'warning', title: '上传未成功', message: error.message });
        return;
      }
      reportWriteFailure(notify, error, '上传失败');
    }
  }, [category, notify, onDone, picked]);

  return (
    <div className="stack-3">
      <div className="row-3 row-wrap">
        <Button variant="ghost" icon={ImageIcon} aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen((value) => !value)}>
          批量上传封面图（用提取器抓好的图片）
        </Button>
      </div>
      <div className="stack-3" id={bodyId} hidden={!open}>
        <label
          className={cn(
            'grid cursor-pointer justify-items-center gap-1 rounded-xl border border-dashed p-5 text-center transition-colors duration-150 ease-out',
            dragging ? 'border-line-accent bg-accent-soft' : 'border-line-strong bg-surface-muted hover:border-line-accent',
          )}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <Upload aria-hidden className="size-6 t-muted" />
          <span className="t-body t-strong">拖入图片，或点击选择</span>
          <span className="t-caption t-faint">{DROP_HINT}</span>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept="image/*"
            aria-label="选择封面图片"
            className="sr-only"
            onChange={(event) => adopt(Array.from(event.target.files ?? []))}
          />
        </label>
        {picked.length ? <p className="t-caption t-faint">{pickedSummary(picked)}</p> : null}
        <div className="row-3 row-wrap">
          <Button variant="secondary" icon={Download} onClick={upload}>
            上传并入库
          </Button>
        </div>
        {selectionError ? (
          <Notice tone="warning" title="这批图片不能提交">
            {selectionError}
          </Notice>
        ) : null}
        {result ? <ImportResults payload={result} variant="batch" /> : null}
      </div>
    </div>
  );
}