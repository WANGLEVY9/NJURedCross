'use client';

/**
 * 宣传展示（showcase 切片）—— `showcase.js:363-495` 的 React 等价物。
 *
 * §0.6 两条入口、**同一个真组件**：
 *   · `/console/showcase`            → `showcase/page.tsx` 渲染 `<ShowcaseAdmin />`
 *   · `/console/outreach?tab=showcase` → `<ShowcaseRegion />`（OutreachRegion 契约）
 * 两者都自带 PageHead（原生 outreach.js:1589-1595 就是把整页 node 塞进 tab region，
 * 所以 tab 内同样出现展示页头），标题/面包屑由各自入口的 `ConsoleMeta` 决定，
 * **组件内部不读路由**。原生返回对象没有 dispose，React 侧自己收尾巴：
 * 本切片不创建 objectURL、不起定时器，region 与浮层的清理由各自语负责。
 *
 * D21：`.extract()/.manual()/.batch()` 的部分成功已在 api 层还原，页面只看
 *      imported/failed/skipped，绝不判 `payload.ok`。
 * D22：上传只用 Button 的 async-onClick 自动 busy，没有百分比进度条。
 * 观测：`request()` 自己上报一次 api phase，这里不再包 timeBrowserPhase。
 */
import { useEffect, useMemo } from 'react';
import { AlertTriangle, ExternalLink } from 'lucide-react';
import { SummaryMetric, useAsyncRegion } from '@/components/ui/async-region';
import { ButtonLink } from '@/components/ui/button';
import { Separator } from '@/components/ui/controls';
import { MetricRow } from '@/components/ui/metric';
import { Notice } from '@/components/ui/notice';
import { PageHead } from '@/components/ui/panel';
import { SkeletonMetrics, SkeletonRows } from '@/components/ui/skeleton';
import { showcaseApi } from './api';
import { RegionShell } from './bits';
import type { OutreachRegionProps } from './dispatcher';
import { SHOWCASE_CATEGORY_FALLBACK, type ShowcaseListPayload } from './model';
import { ImportPanel } from './showcase/import-panel';
import { ListPanel } from './showcase/list-panel';

const DESCRIPTION = '把公众号文章半自动收进展示墙：粘链接 → 抓封面与正文图 → 落库；再对条目做分类、排序与上下架。';

/** Box 主库兜底顺序照抄原生：`libraries.main || libraries.primary || null`。 */
function ShowcaseWorkspace({ payload, reload }: { payload: ShowcaseListPayload; reload: () => Promise<void> }) {
  const items = useMemo(() => payload.items ?? [], [payload.items]);
  // 11 项展示墙分节，顺序与投稿栏目字典不同，**不许合并**（SPEC §1.4）。
  const categories = useMemo(
    () => (payload.categories?.length ? payload.categories : SHOWCASE_CATEGORY_FALLBACK),
    [payload.categories],
  );
  const libraries = payload.libraries ?? {};
  const main = libraries.main || libraries.primary || null;
  const ungrouped = items.filter((item) => !item.showGroup).length;

  return (
    <div className="stack-6">
      <MetricRow columns={3}>
        <SummaryMetric label="展示条目" value={items.length} unit="条" />
        <SummaryMetric label="未分类" value={ungrouped} unit="条" tone={ungrouped ? 'warning' : ''} />
        <SummaryMetric label="Box 主库" value={main?.configured ? '已配置' : '未配置'} tone={main?.configured ? '' : 'warning'} />
      </MetricRow>

      {main?.configured === false ? (
        <Notice tone="warning" icon={AlertTriangle}>
          NJU Box 主库未配置，导入时无法上传封面（条目仍会写入，但不含封面）。请在服务器 .env 补齐 NJUBOX_MAIN_TOKEN。
        </Notice>
      ) : null}

      <ImportPanel categories={categories} onDone={reload} />
      <Separator />
      <ListPanel items={items} categories={categories} reload={reload} />
    </div>
  );
}

/**
 * 唯一的展示维护组件。`onReloadChange` 只是把 region 的 reload 交给入口：
 * 独立路由不需要（页头没有工具条），outreach tab 用它接工具条「刷新」。
 */
export function ShowcaseAdmin({ onReloadChange }: { onReloadChange?: (reload: (() => Promise<void>) | null) => void }) {
  const region = useAsyncRegion<ShowcaseListPayload>({ load: () => showcaseApi.items(), lazy: true });
  const { reload, ensureLoaded } = region;

  /* 挂载即 ensureLoaded（showcase.js:478）；effect 声明在 hook 之后。 */
  useEffect(() => {
    ensureLoaded();
  }, [ensureLoaded]);

  useEffect(() => {
    onReloadChange?.(reload);
    return () => onReloadChange?.(null);
  }, [onReloadChange, reload]);

  return (
    <div className="stack-6">
      <PageHead
        label="宣传中心"
        title="宣传展示维护"
        description={DESCRIPTION}
        actions={
          /* /showcase 是公众端原生页：ButtonLink 对未迁移地址渲染裸 anchor，
             整文档加载，绝不跨 surface 用 next/link（NOTES §9）。 */
          <ButtonLink href="/showcase" variant="ghost" iconAfter={ExternalLink}>
            公众端展示墙
          </ButtonLink>
        }
      />
      <RegionShell<ShowcaseListPayload>
        region={region}
        errorTitle="展示条目无法加载"
        skeleton={
          <div className="stack-6">
            <SkeletonMetrics count={3} />
            <SkeletonRows count={6} />
          </div>
        }
      >
        {(payload, context) => <ShowcaseWorkspace payload={payload} reload={context.reload} />}
      </RegionShell>
    </div>
  );
}

/**
 * outreach tab 入口（`OutreachRegion` 契约），与 `/console/showcase` 共用组件。
 * 其余 tab 的参数（overview / setTab / 深链）本视图用不到。
 */
export function ShowcaseRegion({ registerReload }: OutreachRegionProps) {
  return <ShowcaseAdmin onReloadChange={registerReload} />;
}