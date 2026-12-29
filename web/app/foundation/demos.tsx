'use client';

/**
 * Interactive proof for every frozen contract. All data here is synthetic and
 * local: nothing is posted to a business API and no real record is touched.
 */
import { useRef, useState } from 'react';
import { AlertTriangle, ChevronDown, RefreshCw, Trash2 } from 'lucide-react';
import { STAGE_META, stageStatus, type StageId } from '@njuredcross/shared';
import { Button, ButtonLink, IconButton } from '@/components/ui/button';
import { Badge, Chip } from '@/components/ui/badge';
import { Checkbox, Separator, Switch } from '@/components/ui/controls';
import { ErrorState } from '@/components/ui/error-state';
import { Field, ReadonlyField, type FieldHandle } from '@/components/ui/field';
import { Metric, MetricRow } from '@/components/ui/metric';
import { Notice } from '@/components/ui/notice';
import { ObjectMenu } from '@/components/ui/object-menu';
import { Segmented } from '@/components/ui/segmented';
import { StatusFor, StatusIndicator } from '@/components/ui/status-indicator';
import { AsyncRegion, ReloadAction, SummaryMetric } from '@/components/ui/async-region';
import { DataTable, type DataTableHandle } from '@/components/ui/data-table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip } from '@/components/ui/tooltip';
import {
  confirmAction,
  menuFromTrigger,
  openDrawer,
  openModal,
  openSheet,
  protectDrawerDraft,
  requestText,
  showMenu,
  type DraftGuard,
} from '@/components/ui/overlay';
import { reportTiming, timeBrowserPhase } from '@/lib/telemetry';
import type { ErrorLike } from '@/lib/api';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/* ---- Button ------------------------------------------------------------- */
export function ButtonDemo() {
  const [log, setLog] = useState<string[]>([]);
  const append = (line: string) => setLog((current) => [...current.slice(-3), line]);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          onClick={async () => {
            await sleep(900);
            append('异步提交完成（忙碌态自动清除）');
          }}
        >
          异步提交
        </Button>
        <Button variant="danger" icon={Trash2} onClick={() => append('危险操作')}>
          危险操作
        </Button>
        <Button variant="ghost" onClick={() => append('幽灵按钮')}>
          幽灵
        </Button>
        <Button disabled>禁用</Button>
        <Button loading>外部忙碌</Button>
        <Tooltip content="图标按钮必须有可读名称">
          <IconButton label="刷新" icon={RefreshCw} onClick={() => append('图标按钮')} />
        </Tooltip>
        <ButtonLink href="/" variant="secondary">
          返回首页
        </ButtonLink>
      </div>
      <p className="t-caption t-muted" role="status">
        {log.length ? log.join(' · ') : '点击「异步提交」观察忙碌态与重复点击保护。'}
      </p>
    </div>
  );
}

/* ---- Field -------------------------------------------------------------- */
export function FieldDemo() {
  const fieldRef = useRef<FieldHandle>(null);
  return (
    <div className="flex flex-col gap-3">
      <Field ref={fieldRef} name="title" label="活动名称" required hint="错误槽使用 role=alert，并写入 aria-describedby。" placeholder="例如：无偿献血志愿服务" />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => fieldRef.current?.setError('请填写活动名称')}>
          setError
        </Button>
        <Button size="sm" variant="ghost" onClick={() => fieldRef.current?.setError(null)}>
          清除错误
        </Button>
        <Button size="sm" variant="ghost" onClick={() => fieldRef.current?.focus()}>
          聚焦 control
        </Button>
      </div>
      <Field name="category" label="栏目" options={['无偿献血', '应急救护', '社区服务']} defaultValue="无偿献血" />
      <Field name="note" label="说明" multiline maxLength={200} hint="最多 200 字。" />
      <ReadonlyField label="当前投稿栏目" value="无偿献血" hint="只读信息块，不进入 Tab 焦点链。" />
    </div>
  );
}

/* ---- Segmented + Tabs --------------------------------------------------- */
export function SegmentedDemo() {
  const [view, setView] = useState('list');
  const [density, setDensity] = useState('comfortable');
  return (
    <div className="flex flex-col gap-3">
      <Segmented
        ariaLabel="视图切换"
        items={[
          { value: 'list', label: '列表' },
          { value: 'calendar', label: '日历' },
          { value: 'board', label: '看板' },
        ]}
        value={view}
        onChange={setView}
      />
      <p className="t-caption t-muted">当前视图：{view}（方向键 / Home / End 可切换）</p>
      <Segmented
        role="radiogroup"
        layout="equal"
        ariaLabel="显示密度"
        items={[
          { value: 'comfortable', label: '舒展', compactLabel: '舒' },
          { value: 'compact', label: '紧凑', compactLabel: '紧' },
        ]}
        value={density}
        onChange={setDensity}
      />
      <Tabs defaultValue="a">
        <TabsList>
          <TabsTrigger value="a">Radix 标签 A</TabsTrigger>
          <TabsTrigger value="b">Radix 标签 B</TabsTrigger>
        </TabsList>
        <TabsContent value="a">
          <p className="t-secondary text-ink-secondary">标签面板由 Radix 管理焦点与 aria。</p>
        </TabsContent>
        <TabsContent value="b">
          <p className="t-secondary text-ink-secondary">第二个面板。</p>
        </TabsContent>
      </Tabs>
    </div>
  );
}

/* ---- Metric + status ---------------------------------------------------- */
export function MetricDemo() {
  const [count, setCount] = useState(128);
  return (
    <div className="flex flex-col gap-3">
      <MetricRow columns={3}>
        <Metric label="本月活动" value={count} unit="场" hint="数字滚动动画" />
        <SummaryMetric label="待审核" value={17} unit="条" tone="warning" hint="animate:false，立即正确" />
        <Metric label="服务时长" value={3421.5} unit="小时" decimals={1} tone="success" />
      </MetricRow>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => setCount((value) => value + 12)}>
          增加 12
        </Button>
        <Separator orientation="vertical" className="h-6" />
        {(Object.keys(STAGE_META) as StageId[]).map((stage) => {
          const meta = STAGE_META[stage];
          return (
            <Badge key={stage} tone={meta.tone}>
              {meta.label}
            </Badge>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <StatusIndicator label="报名中" tone="success" live />
        <StatusIndicator label="已归档" tone="idle" />
        <StatusFor value="待审核" live />
        <StatusFor value="已驳回" />
        <Chip selected count={4}>
          筛选芯片
        </Chip>
      </div>
      <p className="t-caption t-muted [overflow-wrap:anywhere]">{`stageStatus('running') → ${JSON.stringify(stageStatus('running'))}`}</p>
    </div>
  );
}

/* ---- ErrorState --------------------------------------------------------- */
const ERRORS: Record<string, ErrorLike> = {
  offline: { message: '网络连接中断，请检查网络后重试。', status: 0, isOffline: true },
  auth: { message: '登录状态已失效。', status: 401, isAuth: true },
  forbidden: { message: '没有访问该数据的权限。', status: 403, isForbidden: true },
  rate: { message: '请求过于频繁。', status: 429, isRateLimited: true },
  server: { message: '内部错误细节不应展示给用户。', status: 503 },
};

export function ErrorDemo() {
  const [kind, setKind] = useState<string>('offline');
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {Object.keys(ERRORS).map((key) => (
          <Button key={key} size="sm" variant={kind === key ? 'primary' : 'secondary'} onClick={() => setKind(key)}>
            {key}
          </Button>
        ))}
      </div>
      <ErrorState error={ERRORS[kind]} onRetry={() => setKind('offline')} onBack={() => setKind('offline')} />
    </div>
  );
}

/* ---- asyncRegion -------------------------------------------------------- */
export function RegionDemo() {
  const failNext = useRef(false);
  const [armed, setArmed] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant={armed ? 'danger' : 'secondary'}
          onClick={() => {
            failNext.current = !failNext.current;
            setArmed(failNext.current);
          }}
        >
          {armed ? '下次加载将失败' : '让下次加载失败'}
        </Button>
      </div>
      <AsyncRegion
        load={async ({ fresh }) => {
          await sleep(600);
          if (failNext.current) {
            failNext.current = false;
            setArmed(false);
            throw Object.assign(new Error('服务暂时不可用。'), { status: 503 });
          }
          return { total: fresh ? 42 : 41, updatedAt: new Date().toLocaleTimeString('zh-CN') };
        }}
      >
        {(data, { reload }) => (
          <div className="flex flex-col gap-2 rounded-lg border border-line bg-surface-raised p-4">
            <SummaryMetric label="记录总数" value={data.total} hint={`更新于 ${data.updatedAt}`} />
            <ReloadAction reload={reload} />
          </div>
        )}
      </AsyncRegion>
      <Notice tone="neutral">首屏显示骨架；已有数据时刷新失败只追加错误条，数据与焦点保留。</Notice>
    </div>
  );
}

/* ---- dataTable ---------------------------------------------------------- */
interface DemoRow {
  id: string;
  name: string;
  category: string;
  hours: number;
  status: string;
}

const INITIAL_ROWS: DemoRow[] = [
  { id: 'a-1', name: '无偿献血宣传', category: '无偿献血', hours: 12, status: '报名中' },
  { id: 'a-2', name: '应急救护培训', category: '应急救护', hours: 8, status: '待审核' },
  { id: 'a-3', name: '社区敬老服务', category: '社区服务', hours: 20, status: '进行中' },
  { id: 'a-4', name: '骨髓捐献登记', category: '无偿献血', hours: 4, status: '已结束' },
  { id: 'a-5', name: '防艾同伴教育', category: '健康教育', hours: 6, status: '草稿' },
  { id: 'a-6', name: '校园急救站值守', category: '应急救护', hours: 16, status: '报名中' },
  { id: 'a-7', name: '暑期支教筹备', category: '社区服务', hours: 24, status: '待发布' },
];

export function TableDemo() {
  const [rows, setRows] = useState(INITIAL_ROWS);
  const tableRef = useRef<DataTableHandle>(null);
  const [selection, setSelection] = useState<string[]>([]);
  const [polls, setPolls] = useState(0);

  const poll = () => {
    setPolls((value) => value + 1);
    // Incremental update: one row changes, every other DOM node is reused.
    setRows((current) =>
      current.map((row, index) =>
        index === polls % current.length ? { ...row, hours: row.hours + 1, status: row.status === '报名中' ? '进行中' : row.status } : row,
      ),
    );
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" icon={RefreshCw} onClick={poll}>
          模拟轮询（保留焦点与选择）
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setRows(INITIAL_ROWS)}>
          重置数据
        </Button>
        <Button size="sm" variant="ghost" onClick={() => tableRef.current?.clearSelection()}>
          清除选择
        </Button>
        <span className="t-caption t-muted">已选择 {selection.length} 项 · 轮询 {polls} 次</span>
      </div>
      <DataTable<DemoRow>
        ref={tableRef}
        rows={rows}
        selectable
        pageSize={5}
        mobileCards
        initialSort={{ key: 'hours', direction: 'desc' }}
        onSelectionChange={setSelection}
        columns={[
          { key: 'name', label: '活动', strong: true },
          { key: 'category', label: '栏目' },
          { key: 'hours', label: '时长', align: 'right', mono: true },
          { key: 'status', label: '状态', render: (row) => <StatusFor value={row.status} live /> },
        ]}
        onRowClick={(row) =>
          openDrawer({
            title: row.name,
            eyebrow: '只读详情',
            description: '业务写操作一律离开表格，进入抽屉流程。',
            body: (
              <div className="flex flex-col gap-3">
                <ReadonlyField label="栏目" value={row.category} />
                <ReadonlyField label="时长" value={`${row.hours} 小时`} />
                <StatusFor value={row.status} live />
              </div>
            ),
          })
        }
        buildRowMenu={(row) => [
          { label: '查看详情', onSelect: () => openSheet({ title: row.name, body: <p className="t-secondary">窄屏抽屉（Sheet）。</p> }) },
          { label: '编辑（抽屉流程）', onSelect: () => openDraftDrawer() },
          { separator: true },
          {
            label: '删除',
            variant: 'danger',
            onSelect: async () => {
              const ok = await confirmAction({
                title: `删除「${row.name}」？`,
                description: '该操作不可撤销。',
                confirmLabel: '删除',
                tone: 'danger',
                requirePhrase: '删除',
                details: [`记录编号 ${row.id}`, `当前状态 ${row.status}`],
              });
              if (ok) setRows((current) => current.filter((item) => item.id !== row.id));
            },
          },
        ]}
      />
      <p className="t-caption t-muted">先点选一行或聚焦某个单元格，再点「模拟轮询」：DOM 节点被复用，焦点不丢失。右键行也可打开菜单。</p>
    </div>
  );
}

/* ---- Overlays ----------------------------------------------------------- */
function DraftForm({ busyRef, markSaved, onDone }: { busyRef: { current: boolean }; markSaved: () => void; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <Field name="draft-title" label="活动名称" required defaultValue="" hint="修改后尝试关闭抽屉。" />
      <Field name="draft-note" label="说明" multiline maxLength={200} />
      <Checkbox label="我确认信息准确" description="Radix Checkbox，带标签与描述。" />
      <Button
        variant="primary"
        onClick={async () => {
          busyRef.current = true;
          await sleep(800);
          busyRef.current = false;
          markSaved();
          setSaved(true);
          onDone();
        }}
      >
        保存草稿
      </Button>
      {saved ? <Notice tone="success">已保存，守卫基线已更新。</Notice> : null}
    </div>
  );
}

function openDraftDrawer() {
  const busyRef = { current: false };
  const guardRef = { current: null as DraftGuard | null };
  const controller = openDrawer({
    title: '新建活动',
    eyebrow: '草稿守卫',
    description: '未保存的修改会触发放弃确认；提交中拒绝关闭。',
    width: 520,
    body: <DraftForm busyRef={busyRef} markSaved={() => guardRef.current?.markSaved()} onDone={() => void controller.close()} />,
    footer: (
      <>
        <span className="t-caption t-muted">关闭前会检查脏数据</span>
        <span className="flex-1" />
        <Button variant="ghost" onClick={() => void controller.close()}>
          关闭
        </Button>
      </>
    ),
  });
  guardRef.current = protectDrawerDraft(controller, { isBusy: () => busyRef.current });
}

export function OverlayDemo() {
  const [result, setResult] = useState('尚未触发');
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Button onClick={openDraftDrawer}>Drawer + 草稿守卫</Button>
        <Button
          onClick={() =>
            openSheet({
              title: '窄屏面板',
              description: '同一流程在窄屏上的形态。',
              body: <p className="t-secondary text-ink-secondary">Sheet 用于窄屏；桌面端 Drawer 在 ≤720px 自动变为底部面板。</p>,
            })
          }
        >
          Sheet
        </Button>
        <Button
          onClick={async () => {
            const ok = await confirmAction({
              title: '归档这批记录？',
              description: '归档后不可恢复，需要输入短语二次确认。',
              confirmLabel: '归档',
              tone: 'danger',
              requirePhrase: '归档',
              details: ['共 12 条记录', '包含 3 条待审核'],
            });
            setResult(`confirmAction → ${ok}`);
          }}
        >
          Modal 确认（短语）
        </Button>
        <Button
          onClick={async () => {
            const text = await requestText({ title: '驳回说明', description: '请填写驳回原因，取消与空说明可区分。', required: true, maxLength: 120 });
            setResult(`requestText → ${text === null ? 'null（取消）' : JSON.stringify(text)}`);
          }}
        >
          requestText
        </Button>
        <Button
          icon={ChevronDown}
          onClick={(event) => menuFromTrigger(event.currentTarget, [
            { label: '查看详情', onSelect: () => setResult('菜单：查看详情') },
            { label: '复制链接', keys: ['⌘', 'C'], onSelect: () => setResult('菜单：复制链接') },
            { separator: true },
            { label: '删除', variant: 'danger', onSelect: () => setResult('菜单：删除') },
          ])}
        >
          menuFromTrigger
        </Button>
        <ObjectMenu
          items={[
            { label: 'Radix 菜单项', onSelect: () => setResult('ObjectMenu：项 A') },
            { label: '另一项', onSelect: () => setResult('ObjectMenu：项 B') },
          ]}
        />
        <Button
          variant="ghost"
          onClick={() => {
            showMenu({ x: 120, y: 200 }, [
              { heading: true, label: '坐标菜单' },
              { label: '在指针位置打开', onSelect: () => setResult('showMenu：坐标') },
            ]);
          }}
        >
          showMenu(x, y)
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            const controller = openModal({
              title: '守卫拒绝关闭',
              tone: 'warning',
              body: (
                <p className="t-secondary text-ink-secondary">
                  closeGuard 返回 false —— Esc、遮罩与关闭按钮都无法关闭，直到守卫被移除。
                </p>
              ),
              footer: (
                <Button
                  variant="primary"
                  onClick={() => {
                    controller.setCloseGuard(null);
                    void controller.close();
                  }}
                >
                  允许关闭
                </Button>
              ),
            });
            controller.setCloseGuard(() => false);
          }}
        >
          守卫拒绝关闭
        </Button>
      </div>
      <p className="t-caption t-muted" role="status">
        {result}
      </p>
      <div
        className="rounded-lg border border-dashed border-line p-4"
        onContextMenu={(event) => {
          event.preventDefault();
          showMenu({ x: event.clientX, y: event.clientY }, [
            { label: '右键菜单项', onSelect: () => setResult('右键菜单') },
            { label: '第二项', onSelect: () => setResult('右键菜单 2') },
          ]);
        }}
      >
        <p className="t-secondary text-ink-secondary">在此区域右键打开上下文菜单。</p>
      </div>
      <Switch label="开关控件" description="Radix Switch，带标签。" defaultChecked />
    </div>
  );
}

/* ---- Telemetry ---------------------------------------------------------- */
export function TelemetryDemo() {
  const [note, setNote] = useState('观测客户端已就绪：同源 POST /api/telemetry/client，带 X-Client-Trace-ID。');
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          onClick={async () => {
            try {
              await timeBrowserPhase('/foundation', 'render', async () => {
                await sleep(1200);
              });
              setNote('已上报一次 render 阶段计时（>1s，必然采样）。');
            } catch {
              setNote('计时失败也会上报，并原样抛出错误。');
            }
          }}
        >
          上报 render 计时
        </Button>
        <Button
          size="sm"
          variant="ghost"
          icon={AlertTriangle}
          onClick={() => {
            reportTiming({ route: '/foundation', phase: 'api', method: 'GET', status: 503, durationMs: 820, outcome: 'http' });
            setNote('已上报一次失败计时（失败不采样）。');
          }}
        >
          上报失败计时
        </Button>
      </div>
      <p className="t-caption t-muted" role="status">
        {note}
      </p>
    </div>
  );
}