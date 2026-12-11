import { Notice } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';

export const dynamic = 'force-dynamic';

/**
 * TEMPORARY placeholder — the real home page replaces this file next.
 * It exists only to give the shared portal shell one h1 and a scrollable body.
 */
export default function PortalHomePlaceholder() {
  return (
    <div className="shell-container flex flex-col gap-6 py-10">
      <Panel>
        <div className="flex flex-col gap-3">
          <p className="t-label text-accent">临时占位 · 待主页迁移替换</p>
          <h1 className="t-h1 text-ink">公众端壳层验证</h1>
          <p className="t-secondary max-w-prose text-ink-secondary">
            本页只验证共享壳层：页头与主导航、资料提示条、页脚三组导航、移动端广场导航、主题切换、⌘K
            命令面板与问题反馈抽屉。真实主页将在下一个任务中替换本文件，壳层不需要再改。
          </p>
          <Notice tone="info" title="给下一位 Agent">
            替换 <code>web/app/(portal)/page.tsx</code> 即可；容器请复用 <code>.shell-container</code>（1360 / ≥1700 时 1600，40px
             gutter，小屏 16px），链接一律走 <code>ShellLink</code>，未迁移路由会自动降级为整页跳转。
          </Notice>
        </div>
      </Panel>
      <div className="h-[120vh]" aria-hidden />
    </div>
  );
}