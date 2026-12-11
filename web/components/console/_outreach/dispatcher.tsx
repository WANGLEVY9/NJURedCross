'use client';

/**
 * 宣传管理 dispatcher —— outreach.js:1023-2108 的 React 等价物。
 *
 * 九个 tab，`?tab=` 是唯一的路由级参数（SPEC §0.3）。九个 region 全部已实现，
 * 注册表 `OUTREACH_REGIONS` 漏一个就是编译错误。
 *
 * D8：overview 只读一次，region 提升到这里，board 与 tasks 共用 data + reload。
 * D14：切 tab 一律写 URL（含空态里的「前往内容看板」）。
 * 观测：只有 URL 变化包 timeBrowserPhase(route,'navigation')；request() 自己上报
 * api phase，这里绝不再包一层。
 */
import { useCallback, useEffect, useState, type ComponentType } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ExternalLink } from 'lucide-react';
import { ReloadAction, useAsyncRegion, type AsyncRegionController } from '@/components/ui/async-region';
import { ButtonLink } from '@/components/ui/button';
import { PageHead } from '@/components/ui/panel';
import { Segmented } from '@/components/ui/segmented';
import { useConsoleChrome } from '@/components/console/chrome';
import { useFlash } from '@/components/console/flash';
import { timeBrowserPhase } from '@/lib/telemetry';
import { outreachApi } from './api';
import { bindOutreachFlash } from './bits';
import type { OutreachOverview } from './model';
import { BoardRegion, PublicRegion, TasksRegion } from './pipeline';
import { ClaimsRegion, MediaRegion, SchemaRegion, SkillsRegion, WishlistRegion } from './queues';
import { ShowcaseRegion } from './showcase';

/* --------------------------------------------------------------------------
   Tab 表（outreach.js:1031-1042，逐字、逐序）
   -------------------------------------------------------------------------- */

export type OutreachTab = 'board' | 'public' | 'wishlist' | 'tasks' | 'media' | 'skills' | 'claims' | 'showcase' | 'schema';

export const OUTREACH_TABS: readonly { value: OutreachTab; label: string }[] = [
  { value: 'board', label: '内容看板' },
  { value: 'public', label: '公众投稿' },
  { value: 'wishlist', label: '任务发布' },
  { value: 'tasks', label: '发布排期' },
  { value: 'media', label: '影像审核' },
  { value: 'skills', label: '技能审核' },
  { value: 'claims', label: '任务审核' },
  { value: 'showcase', label: '宣传展示' },
  { value: 'schema', label: '数据结构' },
];

const TAB_VALUES: ReadonlySet<string> = new Set(OUTREACH_TABS.map((item) => item.value));

export function isOutreachTab(value: string | null): value is OutreachTab {
  return value !== null && TAB_VALUES.has(value);
}

/* --------------------------------------------------------------------------
   区域契约（冻结：queues / showcase 只 import 类型，不改本文件的分支）
   -------------------------------------------------------------------------- */

export interface OutreachRegionProps {
  /** 当前 tab；共用一个函数身份的 region 用它选渲染分支。 */
  tab: OutreachTab;
  /** D8：board 与 tasks 共用的 overview region；其余 tab 忽略。 */
  overview: AsyncRegionController<OutreachOverview>;
  /** D14：写 URL 的切 tab，同时清掉 submission / campaign 两个深链参数。 */
  setTab: (tab: OutreachTab) => void;
  /** 审核 / 申领成功后刷新壳层待办计数（chrome.tsx:33）。 */
  refreshTodos: () => Promise<void>;
  /** 把本 tab 的 reload 交给工具条「刷新」；卸载时传 null。 */
  registerReload: (reload: (() => Promise<void>) | null) => void;
  /** §0.5 `?campaign=`：仅 board，一次性；null = 无目标或已消费。 */
  campaignTarget: string | null;
  /** §0.5 `?submission=`：仅 public，一次性；null = 无目标或已消费。 */
  submissionTarget: string | null;
  /** 目标已处理（命中或未命中都要调）：置闸门并从 URL 清掉参数。 */
  onCampaignHandled: () => void;
  onSubmissionHandled: () => void;
}

export type OutreachRegion = ComponentType<OutreachRegionProps>;

/** 九个 tab 全部必须有实现，漏一个就是编译错误。 */
export type OutreachRegionRegistry = Record<OutreachTab, OutreachRegion>;

export const OUTREACH_REGIONS: OutreachRegionRegistry = {
  board: BoardRegion,
  public: PublicRegion,
  tasks: TasksRegion,
  wishlist: WishlistRegion,
  media: MediaRegion,
  skills: SkillsRegion,
  claims: ClaimsRegion,
  schema: SchemaRegion,
  showcase: ShowcaseRegion,
};

/* --------------------------------------------------------------------------
   Dispatcher
   -------------------------------------------------------------------------- */

export function OutreachDispatcher() {
  const route = usePathname();
  const router = useRouter();
  const search = useSearchParams();
  const { notify } = useFlash();
  const { refreshTodos } = useConsoleChrome();

  /**
   * OverlayHost 在 root layout（ConsoleShell 之外），抽屉 body 与窄屏 inspector
   * 拿不到 FlashProvider。页面树绑定一次，浮层内的小件走 bits 的中继。
   */
  useEffect(() => {
    bindOutreachFlash(notify);
    return () => bindOutreachFlash(null);
  }, [notify]);

  /** 保留其它参数地改 query（先例：_materials/bits.tsx:210-231）。 */
  const write = useCallback(
    (mutate: (params: URLSearchParams) => void) => {
      const params = new URLSearchParams(search.toString());
      mutate(params);
      const query = params.toString();
      const href = query ? `${route}?${query}` : route;
      void timeBrowserPhase(route, 'navigation', () => {
        router.replace(href, { scroll: false });
      });
    },
    [route, router, search],
  );

  const requested = search.get('tab');
  const tab: OutreachTab = isOutreachTab(requested) ? requested : 'board';

  /**
   * 有意偏离原生（SPEC §0.3）：原生未知 tab 静默回落 boardRegion 但地址栏不变；
   * React 把规范化后的值写回 URL，包括「没有 tab 参数」的情况。
   */
  useEffect(() => {
    if (requested === tab) return;
    write((params) => params.set('tab', tab));
  }, [requested, tab, write]);

  /* 一次性深链闸门（outreach.js:1026-1027）。用 state 而非 ref：render 期不得读 ref。 */
  const [campaignHandled, setCampaignHandled] = useState(false);
  const [submissionHandled, setSubmissionHandled] = useState(false);

  const setTab = useCallback(
    (next: OutreachTab) => {
      setCampaignHandled(true);
      setSubmissionHandled(true);
      write((params) => {
        params.set('tab', next);
        params.delete('submission');
        params.delete('campaign');
      });
    },
    [write],
  );

  const rawCampaign = search.get('campaign');
  const rawSubmission = search.get('submission');
  const campaignTarget = tab === 'board' && !campaignHandled && rawCampaign !== null ? rawCampaign : null;
  const submissionTarget = tab === 'public' && !submissionHandled && rawSubmission !== null ? rawSubmission : null;

  const onCampaignHandled = useCallback(() => {
    setCampaignHandled(true);
    write((params) => params.delete('campaign'));
  }, [write]);

  const onSubmissionHandled = useCallback(() => {
    setSubmissionHandled(true);
    write((params) => params.delete('submission'));
  }, [write]);

  /* D8：board 与 tasks 共用一次 /api/outreach/overview。 */
  const overview = useAsyncRegion<OutreachOverview>({
    load: ({ fresh }) => outreachApi.overview({ fresh }),
    lazy: true,
  });
  const { ensureLoaded } = overview;
  useEffect(() => {
    if (tab === 'board' || tab === 'tasks') ensureLoaded();
  }, [tab, ensureLoaded]);

  /* 工具条「刷新」绑定当前 tab 的 region（SPEC §0.3）。 */
  const [activeReload, setActiveReload] = useState<(() => Promise<void>) | null>(null);
  const registerReload = useCallback((reload: (() => Promise<void>) | null) => {
    setActiveReload(() => reload);
  }, []);

  const Region = OUTREACH_REGIONS[tab];

  return (
    <div className="wspad outreach-desk stack-6">
      <PageHead
        label="内容流水线 · 审核与排期"
        title="审核内容，安排发布"
        description="征集、审核、排期与发布结果登记在一条流水线上。外部渠道仍由人工确认发布，平台负责记录与追溯。"
        actions={
          <ButtonLink href="/submit" variant="secondary" iconAfter={ExternalLink}>
            公众端投稿页
          </ButtonLink>
        }
      />

      <div className="row-3 row-wrap outreach-toolbar">
        <Segmented items={[...OUTREACH_TABS]} value={tab} role="tablist" ariaLabel="宣传管理视图" onChange={(value) => setTab(value as OutreachTab)} />
        <span className="flex-1" />
        {activeReload ? <ReloadAction reload={activeReload} label="刷新" /> : null}
      </div>

      <Region
        tab={tab}
        overview={overview}
        setTab={setTab}
        refreshTodos={refreshTodos}
        registerReload={registerReload}
        campaignTarget={campaignTarget}
        submissionTarget={submissionTarget}
        onCampaignHandled={onCampaignHandled}
        onSubmissionHandled={onSubmissionHandled}
      />
    </div>
  );
}