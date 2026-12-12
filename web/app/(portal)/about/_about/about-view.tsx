'use client';

/**
 * 关于平台 (`/about`) — port of public/app/portal/pages/about.js (15 lines).
 *
 * Fully static: no session, no fetch, no guard, no interactive state. The copy
 * is verbatim and the section list is closed — pageHead + 「在这里可以做什么」
 * (5 definition rows) + 「联系与反馈」 (one prose paragraph) + the two bottom
 * buttons. Nothing is expanded or added.
 *
 * `/about` is in main.js's `publicFirstPaint`, so the markup is server-rendered
 * in full; the only browser phase this page owns is `paint` (double rAF, the
 * tasks/showcase pattern). `observePageResources` is already mounted by
 * PortalShell, and there is no request to report an `api` phase for.
 *
 * Native root is `view formpage stack-6`; portal.css loads after base.css, so
 * `.formpage`'s gap (s8) wins over `.stack-6`'s (s6). `.about-formpage` in
 * site.css reproduces the winning cascade, not the losing class.
 */
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { ButtonLink } from '@/components/ui/button';
import { PageHead, Panel } from '@/components/ui/panel';
import { timeBrowserPhase } from '@/lib/telemetry';
import { AboutDefinitionList } from './definition-list';

const WHAT_ROWS: [string, string][] = [
  ['活动报名', '浏览活动、选择场次，并在会员中心查看报名进度。'],
  ['志愿服务', '提交签到、查看志愿时长和参与记录。'],
  ['物资借用', '选择所需物资、提交借用申请，按约定归还。'],
  ['内容投稿', '实名稿件与笔名文创在投稿台提交，活动照片在影像库归档。'],
  ['温暖连接', '参加祝福与同行计划，随时调整参与方式。'],
];

export function AboutView() {
  const pathname = usePathname();
  const route = pathname || '/about';

  useEffect(() => {
    void timeBrowserPhase(
      route,
      'paint',
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
  }, [route]);

  return (
    <div className="view about-page shell-container">
      <div className="about-formpage">
        <PageHead title="南京大学红十字会" description="参与校园公益活动，让关怀成为日常。" />
        <Panel title="在这里可以做什么">
          <AboutDefinitionList rows={WHAT_ROWS} />
        </Panel>
        <Panel title="联系与反馈">
          <p className="about-prose">活动安排、报名调整或资料更正，请联系对应活动负责人；其他问题可联系红十字会负责同学。</p>
        </Panel>
        <div className="about-actions">
          <ButtonLink href="/events" variant="primary">
            浏览活动
          </ButtonLink>
          <ButtonLink href="/">返回首页</ButtonLink>
        </div>
      </div>
    </div>
  );
}