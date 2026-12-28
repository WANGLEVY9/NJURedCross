'use client';

import { PageHead, Panel } from '@/components/ui/panel';
import { ThemePicker } from '@/components/ui/theme-picker';
import {
  ButtonDemo,
  ErrorDemo,
  FieldDemo,
  MetricDemo,
  OverlayDemo,
  RegionDemo,
  SegmentedDemo,
  TableDemo,
  TelemetryDemo,
} from './demos';

export default function FoundationShowcase() {
  return (
    <main className="mx-auto flex w-full max-w-content flex-col gap-6 px-5 py-10">
      <PageHead
        label="阶段 0 · 走通骨架"
        title="冻结契约验证页"
        description="逐项触发共享组件的语义契约。所有数据均为本地合成，不写入任何业务接口。"
      />
      <Panel title="Button" description="异步 onClick 自动忙碌、aria-busy、焦点保留。">
        <ButtonDemo />
      </Panel>
      <Panel title="Field" description="control / setError 句柄与无障碍错误槽。">
        <FieldDemo />
      </Panel>
      <Panel title="Segmented / Tabs" description="tablist 与 radiogroup 两种语义，漫游 tabindex。">
        <SegmentedDemo />
      </Panel>
      <Panel title="Metric / Badge / Status" description="数字滚动、汇总立即正确、状态永远颜色+文字。">
        <MetricDemo />
      </Panel>
      <Panel title="ErrorState" description="离线 / 401 / 403 / 429 / 5xx 的固定文案与重试。">
        <ErrorDemo />
      </Panel>
      <Panel title="asyncRegion" description="序号守卫、首屏骨架、刷新失败保留数据。">
        <RegionDemo />
      </Panel>
      <Panel title="dataTable" description="只读浏览与筛选；键控增量更新保留焦点与选择。">
        <TableDemo />
      </Panel>
      <Panel title="Overlay" description="Drawer / Sheet / Modal / Menu 与关闭守卫、草稿守卫、两个共享提示。">
        <OverlayDemo />
      </Panel>
      <Panel title="Telemetry" description="同源上报、采样与脱敏白名单。">
        <TelemetryDemo />
      </Panel>
      <Panel title="主题 / 动效 / 密度" description="与原生 shell 共用 localStorage 偏好键。">
        <ThemePicker />
      </Panel>
    </main>
  );
}