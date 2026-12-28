'use client';

import { Suspense, useEffect, type ReactNode } from 'react';
import { ConsoleGate } from '@/components/console/gate';
import { ConsoleMeta } from '@/components/console/chrome';
import { useFlash } from '@/components/console/flash';
import { SkeletonRows } from '@/components/ui/skeleton';
import { ShowcaseAdmin } from '@/components/console/_outreach/showcase';
import { bindOutreachFlash } from '@/components/console/_outreach/bits';

/**
 * `/console/showcase` — requireConsoleScope('outreach')（main.js:200）。
 * 标题与面包屑逐字取自 showcase.js:481-482。页体与 `/console/outreach?tab=showcase`
 * 是**同一个组件** `<ShowcaseAdmin />`（SPEC §0.6），本路由无任何 query 参数（§0.5）。
 * 导航高亮仍归「宣传管理」段，由 consoleSection 的别名映射消费，不新增导航项。
 * 外壳照 outreach/page.tsx 的 ConsoleGate → ConsoleMeta → Suspense 三层。
 */
export const dynamic = 'force-dynamic';

/**
 * 编辑抽屉 body 由 root layout 的 OverlayHost 投影，位于 FlashProvider 之外，
 * 只能走 bits 的 flash 中继。tab 入口的中继由 `dispatcher.tsx:129-132` 绑定，
 * 独立路由没有 dispatcher，所以在这里补绑一次（先例：_materials/materials.tsx:54-57）。
 * **只在独立路由绑定**：若放进 `ShowcaseAdmin`，切 tab 卸载时会把 dispatcher
 * 绑好的中继清成 null，其它 tab 的抽屉就没有 toast 了。
 */
function ShowcaseFlashBridge({ children }: { children: ReactNode }) {
  const { notify } = useFlash();
  useEffect(() => {
    bindOutreachFlash(notify);
    return () => bindOutreachFlash(null);
  }, [notify]);
  return <>{children}</>;
}

export default function ConsoleShowcasePage() {
  return (
    <ConsoleGate guard={{ scope: 'outreach' }}>
      <ConsoleMeta title="宣传展示" crumb="宣传中心 · 宣传展示" />
      <Suspense fallback={<SkeletonRows count={4} />}>
        <div className="wspad">
          <ShowcaseFlashBridge>
            <ShowcaseAdmin />
          </ShowcaseFlashBridge>
        </div>
      </Suspense>
    </ConsoleGate>
  );
}