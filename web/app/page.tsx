import Link from 'next/link';
import { ArrowRight, Blocks, Layers, ShieldCheck } from 'lucide-react';
import { ButtonLink } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { PageHead, Panel } from '@/components/ui/panel';
import { Badge } from '@/components/ui/badge';

export const dynamic = 'force-dynamic';

const CONTRACTS = [
  { title: 'Button', detail: '异步 onClick 自动进入忙碌态，aria-busy，焦点不丢失。' },
  { title: 'Field', detail: 'control / setError 句柄，aria-invalid + role=alert 错误槽。' },
  { title: 'Segmented', detail: 'tablist / radiogroup，漫游 tabindex，方向键与 Home/End。' },
  { title: 'Metric', detail: '数字滚动；汇总指标 animate:false，轮询不重播动画。' },
  { title: 'ErrorState', detail: '离线 / 401 / 403 / 429 / 5xx 固定文案与重试。' },
  { title: 'Overlay', detail: 'Drawer / Sheet / Modal / Menu；beforeClose 与 closeGuard 必须返回 true。' },
  { title: 'confirmAction / requestText', detail: '替代 window.confirm / prompt，取消与空值可区分。' },
  { title: 'protectDrawerDraft', detail: '脏数据守卫；提交中拒绝关闭，确认后再查一次忙碌态。' },
  { title: 'asyncRegion', detail: '序号守卫、首屏骨架、401/403 清空、刷新失败保留数据。' },
  { title: 'dataTable', detail: '只读浏览与筛选；zh-CN 排序；键控增量更新保留焦点与选择。' },
];

export default function FoundationHome() {
  return (
    <main className="mx-auto flex w-full max-w-content flex-col gap-6 px-5 py-10">
      <PageHead
        label="前端现代化 · 阶段 0"
        title="共享基座已就绪"
        description="Next.js + React + TypeScript + Tailwind v4 的走通骨架。原生站点继续按路由服务，本应用只承载已迁移的路由。"
        meta={
          <>
            <Badge tone="accent" icon={Layers}>
              5 套主题 · 2 个界面
            </Badge>
            <Badge tone="success" icon={ShieldCheck}>
              每请求 CSP nonce
            </Badge>
            <Badge icon={Blocks}>冻结契约语义复刻</Badge>
          </>
        }
        actions={
          /* Icons are functions: a Server Component cannot pass one as a prop to
             a Client Component. Pass an element as children instead. */
          <ButtonLink href="/foundation" variant="primary">
            打开契约验证页
            <ArrowRight aria-hidden className="size-4" />
          </ButtonLink>
        }
      />

      <Notice tone="info" title="这是基座，不是业务页面">
        页面级迁移由后续阶段完成。此处只验证共享组件、令牌、主题、观测与关闭守卫等契约是否成立。
      </Notice>

      <Panel title="已实现的冻结契约" description="语义与原生 public/app/ui 保持一致，交互细节可在验证页逐项触发。">
        <ul className="grid gap-3 sm:grid-cols-2">
          {CONTRACTS.map((contract) => (
            <li key={contract.title} className="rounded-lg border border-line bg-surface px-4 py-3">
              <p className="t-title text-ink">{contract.title}</p>
              <p className="t-caption t-muted mt-1">{contract.detail}</p>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title="接下来" description="路由级绞杀迁移的前置条件。">
        <ol className="t-secondary flex list-decimal flex-col gap-2 pl-5 text-ink-secondary">
          <li>
            阅读 <Link className="text-accent underline" href="/foundation">/foundation</Link> 验证页，确认每个契约的行为。
          </li>
          <li>按 docs 中的迁移 ADR 逐路由接入；未迁移路由仍由原生 shell 服务。</li>
          <li>部署侧改动（nginx 路由、systemd 兄弟服务、发布白名单）见 web/NOTES.md。</li>
        </ol>
      </Panel>
    </main>
  );
}