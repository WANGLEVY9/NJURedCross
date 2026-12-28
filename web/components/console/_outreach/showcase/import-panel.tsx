'use client';

/**
 * 半自动导入面板 —— `showcase.js:33-295`。
 *
 * 分类是**面板级**状态：批量上传与手动补全都取当前选中的分类（SPEC §4.2），
 * 所以三块共用一个 `category`，不是各自一份。
 * 校验顺序照抄原生：0 条 → 超过 30 条 → 发请求；400 落在链接字段 inline + shake，
 * 其余走 `reportWriteFailure(…, '导入未完成')`。
 * 逐条结果留在页面上（`ImportResults`），不是只发 toast。
 */
import { useCallback, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { useFlash } from '@/components/console/flash';
import { Chip } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Field, type FieldHandle } from '@/components/ui/field';
import { ApiError } from '@/lib/api';
import { shake } from '@/lib/motion';
import { showcaseApi } from '../api';
import { reportWriteFailure } from '../bits';
import type { ShowcaseImportResult } from '../model';
import { SHOWCASE_MAX_LINKS, parseLinks } from './api-limits';
import { BatchPanel } from './batch-panel';
import { ManualPanel } from './manual-panel';
import { ImportResults } from './results';
import { ShowcaseSection } from './section';

const LINKS_PLACEHOLDER = '每行一条，例如：\nhttps://mp.weixin.qq.com/s/xxxxxxxx\nhttps://mp.weixin.qq.com/s/yyyyyyyy';

export function ImportPanel({ categories, onDone }: { categories: readonly string[]; onDone: () => void | Promise<void> }) {
  const { notify } = useFlash();
  const [category, setCategory] = useState(categories[0] || '活动总结');
  const [withBodyImages, setWithBodyImages] = useState(false);
  const [result, setResult] = useState<ShowcaseImportResult | null>(null);
  const linksRef = useRef<FieldHandle | null>(null);

  const submit = useCallback(async () => {
    const control = linksRef.current?.control ?? null;
    linksRef.current?.setError(null);
    const links = parseLinks(control?.value ?? '');
    if (!links.length) {
      linksRef.current?.setError('请至少粘贴一条链接');
      shake(control);
      return;
    }
    if (links.length > SHOWCASE_MAX_LINKS) {
      linksRef.current?.setError(`单次最多 ${SHOWCASE_MAX_LINKS} 条（当前 ${links.length} 条）`);
      shake(control);
      return;
    }
    try {
      const payload = await showcaseApi.extract({ links, category, withBodyImages });
      setResult(payload);
      if ((payload.imported ?? []).length) {
        notify({ tone: 'success', title: '导入完成', message: payload.message });
        if (control) control.value = '';
        await onDone();
      } else {
        notify({ tone: 'warning', title: '没有新条目被导入', message: payload.message });
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 400) {
        linksRef.current?.setError(error.message);
        shake(linksRef.current?.control ?? null);
        return;
      }
      reportWriteFailure(notify, error, '导入未完成');
    }
  }, [category, notify, onDone, withBodyImages]);

  return (
    <ShowcaseSection
      label="半自动导入"
      title="粘贴链接 → 一键提取入库"
      description="封面与标题自动抓取并上传到 NJU Box；重复内容按「标题 + 链接」自动跳过，不会产生重复行。"
    >
      <div className="stack-4">
        <Field
          ref={linksRef}
          label="公众号文章链接"
          name="links"
          multiline
          rows={6}
          placeholder={LINKS_PLACEHOLDER}
          hint={`单次最多 ${SHOWCASE_MAX_LINKS} 条。支持任意 http(s) 文章页，会自动抓取标题与封面图。`}
        />
        <div className="flex flex-col gap-1.5" data-slot="field">
          <p className="t-label text-ink-secondary">展示分类（决定展示墙分节）</p>
          <div className="row-2 row-wrap" role="group" aria-label="展示分类">
            {categories.map((option) => (
              <Chip key={option} selected={option === category} onClick={() => setCategory(option)}>
                {option}
              </Chip>
            ))}
          </div>
        </div>
        <Checkbox
          name="withBodyImages"
          label="同时抓取正文全文图"
          description="打开后会把正文里的图片一并下载到「宣传展示 / 栏目 / 标题」子目录。图片多时耗时更长，失败不影响条目本身。"
          checked={withBodyImages}
          onCheckedChange={(value) => setWithBodyImages(value === true)}
        />
        <div className="row-3 row-wrap">
          <Button variant="primary" icon={Download} onClick={submit}>
            提取并导入
          </Button>
        </div>
        {result ? <ImportResults payload={result} variant="extract" /> : null}
        <BatchPanel category={category} onDone={onDone} />
        <ManualPanel category={category} onDone={onDone} />
      </div>
    </ShowcaseSection>
  );
}