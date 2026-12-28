'use client';

/**
 * The administrator centre's embedded views — port of
 * `public/app/console/pages/settings.js` (status / audit / workspace).
 *
 * Native renders these through `settingsPage({ embedded: true, initialTab })`;
 * here each view is a component the centre mounts when its tab is active, so a
 * tab's read starts exactly when the tab opens (native `ensureLoaded`).
 */
import { useEffect, useState } from 'react';
import { ReloadAction, SummaryMetric, useAsyncRegion } from '@/components/ui/async-region';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { MetricRow } from '@/components/ui/metric';
import { Notice } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import { SkeletonRows } from '@/components/ui/skeleton';
import { StatusIndicator } from '@/components/ui/status-indicator';
import { Switch } from '@/components/ui/controls';
import { getSessionState } from '@/lib/api';
import { readPref, writePref } from '@/lib/preferences';
import { useTheme } from '@/lib/themes';
import { fullDateTime } from '@njuredcross/shared/format';
import { useModLabel } from '../account-menu';
import { useFlash } from '../flash';
import { CONSOLE_ICONS, FALLBACK_ICON } from '../icons';
import { readHealth, readRecentAudit, type AuditEntry, type AuditRecentPayload, type HealthPayload } from './ops-api';
import { OpsFacts, OpsRegion, OpsResultBadge } from './ops-bits';

const ActivityIcon = CONSOLE_ICONS.activity ?? FALLBACK_ICON;
const HelpIcon = CONSOLE_ICONS.help ?? FALLBACK_ICON;
const SidebarIcon = CONSOLE_ICONS.sidebar ?? FALLBACK_ICON;
const MenuIcon = CONSOLE_ICONS.menu ?? FALLBACK_ICON;

/* ---- 系统状态 (settings.js:38-45) ---------------------------------------- */

export function AdminStatusView() {
  const region = useAsyncRegion<HealthPayload>({ load: () => readHealth() });
  const username = getSessionState().user?.username;
  return (
    <div className="stack-4">
      <div className="row-3 row-wrap">
        <span className="flex-1" />
        <ReloadAction reload={region.reload} />
      </div>
      <OpsRegion region={region} errorTitle="系统状态暂时无法加载" skeleton={<SkeletonRows count={3} />}>
        {(payload) => (
          <Panel title="系统状态" actions={<StatusIndicator label="已连接" tone="success" />}>
            <OpsFacts
              items={[
                { label: '当前账号', value: username || '未登录' },
                { label: '数据表', value: `${payload.tables?.length ?? 0} 张` },
              ]}
            />
          </Panel>
        )}
      </OpsRegion>
    </div>
  );
}

/* ---- 操作记录 (settings.js:48-89) ---------------------------------------- */

export function AdminAuditView() {
  const region = useAsyncRegion<AuditRecentPayload>({ load: () => readRecentAudit(120) });

  const columns: DataTableColumn<AuditEntry>[] = [
    { key: 'at', label: '时间', render: (row) => <span className="t-caption">{fullDateTime(row.at)}</span> },
    { key: 'actor', label: '操作者', strong: true },
    { key: 'action', label: '动作', mono: true, render: (row) => <code className="t-data">{row.action}</code> },
    { key: 'target', label: '对象', render: (row) => <span className="t-caption t-clamp-1">{row.target || '—'}</span> },
    { key: 'result', label: '结果', sortable: false, render: (row) => <OpsResultBadge result={row.result} /> },
    {
      key: 'metadata',
      label: '摘要',
      sortable: false,
      render: (row) => (
        <span className="t-caption t-clamp-1">
          {Object.entries(row.metadata ?? {})
            .map(([key, value]) => `${key}=${String(value)}`)
            .join(' · ') || '—'}
        </span>
      ),
    },
  ];

  return (
    <div className="stack-4">
      <div className="row-3 row-wrap">
        <span className="flex-1" />
        <ReloadAction reload={region.reload} />
      </div>
      <OpsRegion region={region} errorTitle="操作记录无法加载" skeleton={<SkeletonRows count={8} />}>
        {(payload) => {
          const entries = payload.entries ?? [];
          if (!entries.length) {
            return <EmptyState icon={ActivityIcon} title="还没有操作记录" description="完成操作后，可在这里查看。" />;
          }
          const failures = entries.filter((entry) => entry.result !== 'success').length;
          return (
            <>
              <MetricRow columns={3}>
                <SummaryMetric label="最近记录" value={entries.length} unit="条" />
                <SummaryMetric label="非成功结果" value={failures} unit="条" tone={failures ? 'warning' : ''} />
                <SummaryMetric label="涉及操作者" value={new Set(entries.map((entry) => entry.actor)).size} unit="人" />
              </MetricRow>
              <DataTable<AuditEntry>
                columns={columns}
                rows={entries.map((entry, index) => ({ ...entry, id: `${entry.at ?? ''}-${index}` }))}
                getKey={(row) => row.id || `${row.at ?? ''}`}
                searchPlaceholder="搜索操作者、动作或对象"
                searchKeys={['actor', 'action', 'target']}
                countLabel={(count) => `${count} 条操作记录`}
                initialSort={{ key: 'at', direction: 'desc' }}
              />
            </>
          );
        }}
      </OpsRegion>
    </div>
  );
}

/* ---- 工作区偏好 (settings.js:92-155) ------------------------------------- */

/**
 * The shell's live bindings. `core/keys.js` reads `navigator.platform` at module
 * scope and its registry is native-only, so there is no shared React registry to
 * forward yet; these are the bindings the React shell actually installs
 * (console-shell.tsx:255-288, command-palette.tsx:116-121).
 */
const SHELL_SHORTCUTS: Array<{ label: string; caps: string[] }> = [
  { label: '命令面板', caps: ['MOD', 'K'] },
  { label: '快速搜索（非输入状态）', caps: ['/'] },
  { label: '通知中心', caps: ['MOD', 'I'] },
  { label: '折叠 / 展开导航', caps: ['MOD', 'B'] },
  { label: '切换信息密度', caps: ['MOD', '⇧', 'D'] },
  { label: '关闭浮层与移动端导航', caps: ['Esc'] },
];

export function AdminWorkspaceView() {
  const { density, setDensity } = useTheme();
  const { notify } = useFlash();
  const [navCollapsed, setNavCollapsed] = useState(false);
  const mod = useModLabel();

  useEffect(() => {
    setNavCollapsed(readPref<boolean>('navCollapsed', false));
  }, []);

  return (
    <div className="stack-6">
      <Panel title="信息密度与导航" description="调整页面密度和导航显示。">
        <div className="stack-4">
          <div className="ops-pref">
            <SidebarIcon aria-hidden className="ops-pref__icon size-5" />
            <Switch
              label="紧凑模式"
              description="缩小行高与控件尺寸，适合大批量数据核对。"
              className="flex-1"
              checked={density === 'compact'}
              onCheckedChange={(next) => {
                setDensity(next ? 'compact' : 'comfortable');
                notify({
                  tone: 'info',
                  title: '已更新信息密度',
                  message: next ? '紧凑模式已启用。' : '已回到标准模式。',
                });
              }}
            />
          </div>
          <div className="ops-pref">
            <MenuIcon aria-hidden className="ops-pref__icon size-5" />
            <Switch
              label="默认折叠导航"
              description={`下次进入时保持折叠状态；也可以随时用 ${mod}B 切换。`}
              className="flex-1"
              checked={navCollapsed}
              onCheckedChange={(next) => {
                writePref('navCollapsed', next);
                setNavCollapsed(next);
                notify({
                  tone: 'info',
                  title: '已更新导航偏好',
                  message: next ? '下次进入将默认折叠导航。' : '下次进入将默认展开导航。',
                });
              }}
            />
          </div>
        </div>
      </Panel>

      <Panel title="可用快捷键" description="高频操作都可以不依赖鼠标完成。">
        <div className="ops-keys">
          {SHELL_SHORTCUTS.map((entry) => (
            <div className="ops-keys__item" key={entry.label}>
              <span className="t-secondary t-clamp-1">{entry.label}</span>
              <span className="row-2">
                {entry.caps.map((cap) => (
                  <kbd className="ops-kbd" key={cap}>
                    {cap === 'MOD' ? mod : cap}
                  </kbd>
                ))}
              </span>
            </div>
          ))}
        </div>
        <Notice tone="neutral" icon={HelpIcon} className="mt-4">
          这里列出的是工作区壳层当前生效的绑定；模块级快捷键会在对应模块迁移后注册。
        </Notice>
      </Panel>
    </div>
  );
}