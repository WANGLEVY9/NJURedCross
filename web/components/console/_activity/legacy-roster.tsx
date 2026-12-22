'use client';

/**
 * 历史报名与请假名单 —— 原生 `console/pages/activity-legacy-roster.js`（190 行，
 * `legacyRosterPanel:24`）。分支 7（历史活动工作区）与活动中心共用。
 *
 * 相对原生的四处必修：
 *  - §6.6 #7：原生 `state` 按引用可变（面板直接写 `state.search`、`state.selected`）。
 *    这里改成父组件持有的受控状态 + `onStateChange`，选择集剔除放在 effect 里，
 *    不在渲染期改父级对象。
 *  - §5.4：批量拒绝原因是**可编辑表单**，原生用 openDrawer + `setCloseGuard(()=>!saving)`
 *    只挡保存中；这里装 `useDrawerDraft`，成功后先 markSaved 再落 busy 再 close。
 *  - 原生 `<details>` 行内「操作」在窄屏才折叠；宽屏直接铺开次级动作。React 侧宽屏铺
 *    按钮、窄屏用冻结 `ObjectMenu`（键盘导航 / 焦点归还由 Radix 负责）。
 *  - 原生整表 `replaceChildren` 重建；这里按 `_id` keyed 渲染，轮询不丢焦点与滚动位置。
 *
 * 分组表格（岗位组 + 班次子组 + 跨组连续序号）是业务语义，`DataTable` 不支持
 * 分组 tbody，所以这里沿用它的 class 词汇与 `.table-wrap` / `data-mobile-cards`
 * 投影手写同一张表；搜索 / 排序 / 筛选仍由本组件的受控 state 承担。
 */
import { Fragment, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { registrationCapabilities } from '@njuredcross/shared/registration-capabilities';
import { createPositionLabels } from '@njuredcross/shared/position-labels';
import { certificateStatus, registrationParticipant, type ParticipantProfile } from '@njuredcross/shared/registration-profile';
import { initials } from '@njuredcross/shared/format';
import { useFlash } from '@/components/console/flash';
import { useMediaQuery } from '@/components/console/use-media';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { EmptyState } from '@/components/ui/empty-state';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { ObjectMenu } from '@/components/ui/object-menu';
import { Drawer, useDrawerDraft, type MenuItem, type OverlayController } from '@/components/ui/overlay';
import { Panel } from '@/components/ui/panel';
import { cn } from '@/lib/cn';
import type { ApiError } from '@/lib/api';
import { DefinitionList } from './activity-bits';
import { BatchLeaveButton, leaveStatus, pendingLeave } from './leave-review';
import { RegistrationDownloadButton } from './registration-download';
import { ROSTER_COLUMN_HINT, ROSTER_COLUMN_PICKER_LABEL, ROSTER_COLUMN_RESET_LABEL, useRosterColumns } from './roster-columns';
import { rosterConfig, textOf, type ParticipantRow, type RegistrationRow } from './roster-api';
import type { CatalogEvent } from './workspace-model';

/* ------------------------------------------------------------------ *
 *  冻结契约：D1（legacy-detail）按此形状挂载
 * ------------------------------------------------------------------ */

export type LegacyRosterOrder = 'asc' | 'desc' | 'name' | 'id';
export type LegacyRosterSelectionMode = 'approval' | 'leave';
export type LegacyRosterFilterKey = 'search' | 'date' | 'position' | 'session' | 'status' | 'campus' | 'leave';

export interface LegacyRosterState {
  search: string;
  date: string;
  position: string;
  session: string;
  status: string;
  campus: string;
  leave: string;
  order: LegacyRosterOrder;
  selectionMode: LegacyRosterSelectionMode;
  selected: ReadonlySet<string>;
}

export function createLegacyRosterState(): LegacyRosterState {
  return { search: '', date: '', position: '', session: '', status: '', campus: '', leave: '', order: 'asc', selectionMode: 'approval', selected: new Set() };
}

/** 原生 legacy-activity-workspace.js:211-214 的 legacyRosterContext 返回值。 */
export interface LegacyRosterContext {
  date: string;
  slot: string;
  position: string;
  location: string;
  session: string;
  campus?: string;
}

export const LEGACY_ROSTER_COLUMNS = ['序号', '选择', '姓名', '学号', '部门', '日期 / 班次', '报名 / 请假', '操作'];

export interface LegacyRosterPanelProps {
  event: CatalogEvent;
  events?: readonly CatalogEvent[];
  registrations?: readonly RegistrationRow[];
  directory?: readonly ParticipantRow[] | { participants?: readonly ParticipantRow[] } | null;
  directoryError?: boolean;
  state: LegacyRosterState;
  onStateChange: (next: LegacyRosterState) => void;
  busy?: boolean;
  onBatch?: () => void;
  onBatchLeave?: (approved: boolean) => void;
  onApprove?: (row: RegistrationRow) => void;
  /** 原生 reasonAction(label, path)：path 是相对 `/api/volunteer/workflow` 的后缀。 */
  onReason?: (label: string, path: string) => void;
  onDetails?: (row: RegistrationRow) => void;
  onProcess?: (rows: RegistrationRow[], decision: 'confirm' | 'reject', reopen: boolean, reason: string, progress?: (saved: number, total: number) => void) => Promise<unknown>;
  onRenotify?: (rows: RegistrationRow[]) => void;
  onRefresh?: () => void | Promise<void>;
  context: (row: RegistrationRow) => LegacyRosterContext;
  matches: (row: RegistrationRow, state: LegacyRosterState) => boolean;
  compact?: boolean;
  showLegend?: boolean;
  headerActions?: ReactNode;
  /** 原生 registration-download.js:6 直接 import selectExportWeeks，任何面板都自带周次选择；
      web 的 schedule-total 属 D1 宿主，故由宿主注入。排班场次的列表视图同样需要它。 */
  selectWeeks?: (event: CatalogEvent) => Promise<string[] | null>;
  /** 排班专项的任务条已提供「下载报名信息表」时为 true，避免同一屏出现两个下载入口。 */
  hideDownload?: boolean;
}

/* ------------------------------------------------------------------ *
 *  纯语义（原生 :11-22，逐字）
 * ------------------------------------------------------------------ */

const canApprove = (row: RegistrationRow): boolean => row['报名状态'] === '待筛选' && row['请假状态'] !== '待审批';

const result = (row: RegistrationRow): string =>
  row['报名状态'] === '待筛选'
    ? '待审批'
    : row['报名状态'] === '未入选'
      ? '报名失败'
      : ['已确认', '已签到'].includes(row['报名状态'] ?? '')
        ? '报名成功'
        : row['报名状态'] || '未提供';

const compare = (a: unknown, b: unknown): number => String(a || '').localeCompare(String(b || ''), 'zh-CN', { numeric: true });

const registrationTone = (label: string): BadgeTone => (label === '报名成功' ? 'success' : label === '报名失败' ? 'error' : label === '已请假' ? 'neutral' : 'warning');

const certificateLabel = (state: 'yes' | 'no' | 'unknown'): string => (state === 'yes' ? '已具备' : state === 'no' ? '未具备' : '待核对');
const certificateTone = (state: 'yes' | 'no' | 'unknown'): BadgeTone => (state === 'yes' ? 'success' : state === 'no' ? 'neutral' : 'warning');

const FAILURE_HINT = '请稍后重试，或联系平台管理员。';
const ORDER_OPTIONS = [
  { value: 'asc', label: '日期升序' },
  { value: 'desc', label: '日期降序' },
  { value: 'name', label: '姓名排序' },
  { value: 'id', label: '学号排序' },
];
const NOTIFY_STATES = ['已确认', '已签到', '未入选'];

function ProfileValue({ value, fallback = '未提供' }: { value: unknown; fallback?: string }): ReactElement {
  const text = String(value ?? '').trim();
  return <span className={text ? undefined : 't-muted'}>{text || fallback}</span>;
}

function ProfileSection({ title, items }: { title: string; items: ([string, ReactNode] | null)[] }): ReactElement {
  return (
    <section className="stack-3 min-w-0">
      <h3 className="t-title border-b border-line pb-2 text-ink">{title}</h3>
      <div className="legacy-roster__facts">
        <DefinitionList items={items} />
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ *
 *  志愿者资料（原生 showDetails:66-115）—— 只读，宽 780，保持名单在视野内
 * ------------------------------------------------------------------ */

interface ProfileDrawerProps {
  row: RegistrationRow;
  value: LegacyRosterContext;
  profiles: readonly ParticipantRow[];
  onClose: () => void;
}

function RegistrationProfileDrawer({ row, value, profiles, onClose }: ProfileDrawerProps): ReactElement {
  const participant = registrationParticipant(row, (profiles.find((profile) => profile.accountId === row['账号ID']) ?? {}) as ParticipantProfile);
  const name = row['姓名'] || '未提供姓名';
  const resultLabel = result(row);
  const certificate = certificateStatus(participant.certificate);
  const leaveLabel = leaveStatus(row);
  const leaveTone: BadgeTone = leaveLabel.includes('待审批') ? 'error' : 'neutral';
  const linkLabel = String(row['关联状态'] || '待完善');

  return (
    <Drawer
      open
      title={`志愿者资料 · ${name}`}
      width={780}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      footer={
        <>
          <span className="flex-1" />
          <Button onClick={onClose}>关闭</Button>
        </>
      }
    >
      <div className="stack-5 min-w-0">
        <div className="flex flex-wrap items-center gap-4 rounded-lg border border-line bg-surface-muted p-4">
          <span aria-hidden className="avatar legacy-roster__avatar">
            {initials(name)}
          </span>
          <div className="grid min-w-0 flex-1 gap-[3px]">
            <strong className="t-h3 break-words text-ink">{name}</strong>
            <span className="t-secondary t-muted break-words tabular-nums">{`学号 ${row['学号'] || '未提供'}`}</span>
            <span className="t-secondary t-muted break-words tabular-nums">{`报名编号 ${row['报名ID'] || '未提供'}`}</span>
          </div>
          <div className="flex flex-none flex-wrap items-center justify-end gap-2">
            <Badge tone={registrationTone(resultLabel)}>{resultLabel}</Badge>
            {row['请假状态'] ? <Badge tone={leaveTone}>{leaveLabel}</Badge> : null}
          </div>
        </div>

        <ProfileSection
          title="联系方式与学籍"
          items={[
            ['邮箱', <ProfileValue key="email" value={row['邮箱'] || participant.email} />],
            ['校区', <ProfileValue key="campus" value={participant.campus} />],
            ['院系', <ProfileValue key="department" value={participant.department} />],
            ['年级', <ProfileValue key="grade" value={participant.grade} />],
            ['性别', <ProfileValue key="gender" value={participant.gender} />],
            ['电话', <ProfileValue key="phone" value={participant.phone} />],
            ['QQ', <ProfileValue key="qq" value={participant.qq} />],
            [
              '急救证',
              <div key="certificate" className="flex flex-wrap items-center gap-2">
                <Badge tone={certificateTone(certificate)}>{certificateLabel(certificate)}</Badge>
                <ProfileValue value={participant.certificate} />
              </div>,
            ],
          ]}
        />

        <ProfileSection
          title="报名与资料关联"
          items={[
            ['活动类别', <ProfileValue key="category" value={row['活动类别']} fallback="未分类" />],
            ['地区', <ProfileValue key="region" value={row['地区']} />],
            ['日期 / 班次', <ProfileValue key="date" value={[value.date, value.slot].filter(Boolean).join(' · ')} fallback="待完善" />],
            ['地点 / 岗位', <ProfileValue key="location" value={[value.location, value.position || row['岗位']].filter(Boolean).join(' · ')} fallback="待完善" />],
            ['报名结果', <Badge key="result" tone={registrationTone(resultLabel)}>{resultLabel}</Badge>],
            ['请假状态', row['请假状态'] ? <Badge key="leave" tone={leaveTone}>{leaveLabel}</Badge> : <ProfileValue key="leave" value="" fallback="无" />],
            ['资料来源', <ProfileValue key="source" value={row['资料来源']} fallback="历史报名资料" />],
            ['关联状态', <Badge key="link" tone={linkLabel.includes('已关联') ? 'success' : 'warning'}>{linkLabel}</Badge>],
          ]}
        />

        <ProfileSection
          title="补充说明"
          items={[
            ['请假原因', <ProfileValue key="leaveReason" value={row['请假原因']} fallback="无" />],
            ['处理说明', <ProfileValue key="reason" value={row['处理说明']} fallback="无" />],
            ['备注', <ProfileValue key="remark" value={row['备注']} fallback="无" />],
            ['备注2', <ProfileValue key="remark2" value={row['备注2']} fallback="无" />],
            ['注意事项', <ProfileValue key="notes" value={row['注意事项']} fallback="无" />],
          ]}
        />
      </div>
    </Drawer>
  );
}

/* ------------------------------------------------------------------ *
 *  批量拒绝报名并通知（原生 :182-187）
 * ------------------------------------------------------------------ */

interface BatchRejectDrawerProps {
  rows: RegistrationRow[];
  onProcess: NonNullable<LegacyRosterPanelProps['onProcess']>;
  onClose: () => void;
}

function BatchRejectDrawer({ rows, onProcess, onClose }: BatchRejectDrawerProps): ReactElement {
  const { notify } = useFlash();
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [controller, setController] = useState<OverlayController | null>(null);
  const savingRef = useRef(false);
  const reasonRef = useRef<FieldHandle | null>(null);
  const guard = useDrawerDraft(controller, { readExtraState: () => reason, isBusy: () => savingRef.current });

  const save = async () => {
    if (savingRef.current) return;
    const control = reasonRef.current?.control;
    if ((control && !control.reportValidity()) || !reason.trim()) {
      reasonRef.current?.focus();
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setFailure(null);
    try {
      await onProcess(rows, 'reject', true, reason.trim());
      guard?.markSaved();
      savingRef.current = false;
      setSaving(false);
      onClose();
    } catch (error) {
      savingRef.current = false;
      setSaving(false);
      setFailure((error as Error)?.message || FAILURE_HINT);
      notify({
        tone: 'error',
        title: (error as ApiError)?.isOffline ? '网络连接中断' : '批量拒绝未完成',
        message: (error as Error)?.message || FAILURE_HINT,
      });
    }
  };

  return (
    <Drawer
      open
      title={`拒绝 ${rows.length} 条报名`}
      width={560}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      onController={setController}
      footer={
        <>
          <Button variant="ghost" disabled={saving} onClick={onClose}>
            取消
          </Button>
          <span className="flex-1" />
          <Button variant="primary" loading={saving} onClick={save}>
            确认拒绝并通知
          </Button>
        </>
      }
    >
      <div className="stack-3">
        {failure ? <Notice tone="error">{failure}</Notice> : null}
        <Field
          ref={reasonRef}
          label="拒绝原因"
          name="batchRejectReason"
          multiline
          rows={4}
          required
          maxLength={500}
          disabled={saving}
          value={reason}
          onInput={(change) => setReason(change.target.value)}
        />
      </div>
    </Drawer>
  );
}

/* ------------------------------------------------------------------ *
 *  行内操作
 * ------------------------------------------------------------------ */

interface RowActionsProps {
  row: RegistrationRow;
  busy: boolean;
  narrow: boolean;
  onReason?: (label: string, path: string) => void;
  onDetails: (row: RegistrationRow) => void;
}

function LeaveDecisionButtons({ row, busy, onReason }: { row: RegistrationRow; busy: boolean; onReason?: (label: string, path: string) => void }): ReactElement {
  return (
    <div className="row-2 row-wrap">
      <Button size="sm" disabled={busy} onClick={() => onReason?.('驳回请假', `/registrations/${row._id}/leave-reject`)}>
        驳回请假
      </Button>
      <Button size="sm" variant="primary" disabled={busy} onClick={() => onReason?.('批准请假', `/registrations/${row._id}/leave-approve`)}>
        批准请假
      </Button>
    </div>
  );
}

/** 原生 secondaryActions:116-124。宽屏铺开，窄屏收进对象菜单。 */
function RowActions({ row, busy, narrow, onReason, onDetails }: RowActionsProps): ReactElement {
  const approvable = canApprove(row);
  const leavePending = row['请假状态'] === '待审批';
  const reject = () => onReason?.('拒绝录取并通知', `/registrations/${row._id}/reject`);

  if (narrow) {
    const items: MenuItem[] = [
      { label: '更多资料', onSelect: () => onDetails(row) },
      ...(approvable ? [{ label: '拒绝录取并通知', disabled: busy, onSelect: reject }] : []),
      ...(leavePending
        ? [
            { label: '批准请假', disabled: busy, onSelect: () => onReason?.('批准请假', `/registrations/${row._id}/leave-approve`) },
            { label: '驳回请假', disabled: busy, onSelect: () => onReason?.('驳回请假', `/registrations/${row._id}/leave-reject`) },
          ]
        : []),
    ];
    return (
      <ObjectMenu
        items={items}
        label={`${row['姓名'] || '未提供姓名'}的操作`}
        trigger={
          <Button size="sm" variant="ghost">
            操作
          </Button>
        }
      />
    );
  }

  return (
    <div className="flex flex-wrap justify-end gap-1">
      <Button size="sm" variant="ghost" onClick={() => onDetails(row)}>
        更多资料
      </Button>
      {approvable ? (
        <Button size="sm" disabled={busy} aria-label="拒绝录取并通知" title="拒绝录取并通知" onClick={reject}>
          拒绝并通知
        </Button>
      ) : null}
      {leavePending ? <LeaveDecisionButtons row={row} busy={busy} onReason={onReason} /> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ *
 *  主面板
 * ------------------------------------------------------------------ */

export function LegacyRosterPanel({
  event,
  events = [],
  registrations = [],
  directory = [],
  directoryError = false,
  state,
  onStateChange,
  busy = false,
  onBatch,
  onBatchLeave,
  onApprove,
  onReason,
  onDetails,
  onProcess,
  onRenotify,
  onRefresh = async () => {},
  context,
  matches,
  compact = false,
  showLegend = true,
  headerActions,
  selectWeeks,
  hideDownload = false,
}: LegacyRosterPanelProps): ReactElement {
  const narrow = useMediaQuery('(max-width: 860px)');
  const searchRef = useRef<FieldHandle | null>(null);
  const [profileRow, setProfileRow] = useState<RegistrationRow | null>(null);
  const [rejectRows, setRejectRows] = useState<RegistrationRow[] | null>(null);

  const capabilities = registrationCapabilities(event);
  const positions = createPositionLabels({ event, events, registrations });
  const columns = useRosterColumns({ columns: LEGACY_ROSTER_COLUMNS, key: `registration-${event._id}`, defaultHidden: ['部门'] });
  const profiles: readonly ParticipantRow[] = Array.isArray(directory)
    ? (directory as readonly ParticipantRow[])
    : ((directory as { participants?: readonly ParticipantRow[] } | null | undefined)?.participants ?? []);

  // 原生 :27 在 compact 下就地清空四个筛选并锁定升序；受控状态下改为派生视图，
  // 不反向写父级（§6.6 #7 禁止跨组件按引用改对象）。
  const view: LegacyRosterState = compact ? { ...state, position: '', session: '', campus: '', leave: '', order: 'asc' } : state;

  const rowContext = (row: RegistrationRow): LegacyRosterContext => {
    const value = context(row);
    const source = events.find((item) => item['活动ID'] === value.session) ?? event;
    const settings = rosterConfig(source) as { ordinary?: { campus?: string }; blood?: { campus?: string } };
    return { ...value, campus: value.campus || settings.ordinary?.campus || settings.blood?.campus || textOf(source['校区']) || '' };
  };

  const contexts = registrations.map(rowContext);
  const visibleRows = registrations.filter((row) => matches(row, view));
  const selectable = view.selectionMode === 'leave' ? pendingLeave : canApprove;
  const eligible = visibleRows.filter(selectable);
  const eligibleIds = new Set(eligible.map((row) => row._id));
  // 原生 renderRows:149 每次渲染都剔除不再可处理的 id。受控状态下先在渲染期派生，
  // 再由 effect 回写父级，避免渲染期改父级对象（§6.6 #7）。
  const selected = new Set([...view.selected].filter((id) => eligibleIds.has(id)));
  const selectionSignature = `${[...view.selected].join('|')}=>${[...selected].join('|')}`;
  const latestSelection = useRef({ view, selected });
  useEffect(() => {
    latestSelection.current = { view, selected };
  });
  useEffect(() => {
    const { view: current, selected: kept } = latestSelection.current;
    if (kept.size !== current.selected.size) onStateChange({ ...current, selected: kept });
  }, [selectionSignature, onStateChange]);

  const setFilter = (key: LegacyRosterFilterKey, value: string) => onStateChange({ ...view, [key]: value });
  const toggleRow = (id: string, checked: boolean) => {
    const next = new Set(selected);
    if (checked) next.add(id);
    else next.delete(id);
    onStateChange({ ...view, selected: next });
  };

  const optionsOf = (key: 'date' | 'position' | 'campus') =>
    [...new Set(contexts.map((value) => value[key]).filter((value): value is string => Boolean(value)))]
      .sort(compare)
      .map((value) => ({ value, label: value }));

  const sessionOptions = [
    ...new Map(
      contexts.map((value) => [value.session, { value: value.session, label: `${value.date} ${value.slot} ${value.location} ${value.position}` }] as [string, { value: string; label: string }]),
    ).values(),
  ];
  const statusOptions = [
    ...[...new Set(registrations.map((row) => row['报名状态']).filter((value): value is string => Boolean(value)))].map((value) => ({ value, label: value === '待筛选' ? '待审批' : value })),
    { value: 'leave', label: '请假待审批' },
  ];
  const leaveOptions = [
    { value: 'none', label: '未请假' },
    ...[...new Set(registrations.map((row) => row['请假状态']).filter((value): value is string => Boolean(value)))].map((value) => ({ value, label: value })),
  ];

  const resetFilters = () => {
    onStateChange({ ...view, search: '', date: '', position: '', session: '', status: '', campus: '', leave: '', order: 'asc' });
    searchRef.current?.focus();
  };

  const showDetails = (row: RegistrationRow) => {
    if (onDetails) {
      onDetails(row);
      return;
    }
    setProfileRow(row);
  };

  const openBatchReject = () => {
    const rows = visibleRows.filter((row) => selected.has(row._id) && canApprove(row));
    if (busy || !rows.length) return;
    setRejectRows(rows);
  };

  /* 分组：岗位组 → 班次子组 → 行（原生 :151-170，序号跨组连续）。 */
  const groups = new Map<string, { key: string; number: number; label: string; rows: RegistrationRow[] }>();
  for (const row of visibleRows) {
    const value = rowContext(row);
    const entry = positions.entryFor(row);
    const key = entry?.label || value.position || '';
    const group = groups.get(key);
    if (group) group.rows.push(row);
    else
      groups.set(key, {
        key,
        number: entry?.number || Number.MAX_SAFE_INTEGER,
        label: entry ? `${entry.label} · ${entry.name || value.position || '未命名岗位'}` : value.position || '不限岗位',
        rows: [row],
      });
  }

  const direction = view.order === 'desc' ? -1 : 1;
  const sortValue = (row: RegistrationRow) => (view.order === 'name' ? row['姓名'] : view.order === 'id' ? row['学号'] : row['创建时间']);
  const compareRows = (a: RegistrationRow, b: RegistrationRow) => compare(sortValue(a), sortValue(b)) * direction || compare(a._id, b._id);

  const grouped = [...groups.values()]
    .sort((a, b) => a.number - b.number || compare(a.label, b.label))
    .map((group) => {
      const sessions = new Map<string, { value: LegacyRosterContext; rows: RegistrationRow[] }>();
      for (const row of group.rows) {
        const value = rowContext(row);
        const key = JSON.stringify([value.date, value.slot, value.session]);
        const session = sessions.get(key);
        if (session) session.rows.push(row);
        else sessions.set(key, { value, rows: [row] });
      }
      return {
        ...group,
        sessions: [...sessions.values()]
          .sort((a, b) => (compare(a.value.date, b.value.date) || compare(a.value.slot, b.value.slot) || compare(a.value.session, b.value.session)) * direction)
          .map((session) => ({ ...session, rows: [...session.rows].sort(compareRows) })),
      };
    });

  const numbers = new Map<string, number>();
  let counter = 0;
  for (const group of grouped) for (const session of group.sessions) for (const row of session.rows) numbers.set(row._id, ++counter);

  const countLabel = `显示 ${visibleRows.length} / ${registrations.length} 条 · 可处理 ${eligible.length} 条 · 已选 ${selected.size} 条`;
  const colSpan = Math.max(1, columns.visible.length);

  const filters = (
    <div className="legacy-roster__filters special-roster-filters" data-compact={compact ? 'true' : undefined}>
      <Field
        ref={searchRef}
        label="查找志愿者"
        labelHidden
        name="rosterSearch"
        type="search"
        placeholder="姓名或学号"
        value={view.search}
        onInput={(change) => setFilter('search', change.target.value)}
      />
      <Field label="报名日期" labelHidden name="rosterDate" options={[{ value: '', label: '全部报名日期' }, ...optionsOf('date')]} value={view.date} onInput={(change) => setFilter('date', change.target.value)} />
      {compact ? null : (
        <>
          <Field label="报名岗位" labelHidden name="rosterPosition" options={[{ value: '', label: '全部报名岗位' }, ...optionsOf('position')]} value={view.position} onInput={(change) => setFilter('position', change.target.value)} />
          <Field label="报名班次" labelHidden name="rosterSession" options={[{ value: '', label: '全部报名班次' }, ...sessionOptions]} value={view.session} onInput={(change) => setFilter('session', change.target.value)} />
        </>
      )}
      <Field label="报名状态" labelHidden name="rosterStatus" options={[{ value: '', label: '全部报名状态' }, ...statusOptions]} value={view.status} onInput={(change) => setFilter('status', change.target.value)} />
      {compact ? null : (
        <>
          <Field label="活动校区" labelHidden name="rosterCampus" options={[{ value: '', label: '全部活动校区' }, ...optionsOf('campus')]} value={view.campus} onInput={(change) => setFilter('campus', change.target.value)} />
          <Field label="请假状态" labelHidden name="rosterLeave" options={[{ value: '', label: '全部请假状态' }, ...leaveOptions]} value={view.leave} onInput={(change) => setFilter('leave', change.target.value)} />
          <Field label="名单排序" labelHidden name="rosterOrder" options={ORDER_OPTIONS} value={view.order} onInput={(change) => onStateChange({ ...view, order: change.target.value as LegacyRosterOrder })} />
        </>
      )}
      <Button variant="ghost" size="sm" className="special-roster-filters__reset" onClick={resetFilters}>
        清除报名筛选
      </Button>
    </div>
  );

  const selectionHint =
    view.selectionMode === 'leave' ? '当前勾选：请假申请' : '当前勾选：待审批报名';

  return (
    <Panel title="报名与请假" actions={headerActions} className="special-roster-panel">
      <div className="stack-4 min-w-0">
        {directoryError ? <Notice tone="warning">志愿者补充资料暂不可用，以下仍显示报名时保存的资料。</Notice> : null}
        {showLegend && positions.legend ? <p className="t-caption">{positions.legend}</p> : null}
        {filters}

        <div className="legacy-roster__batch special-roster-batch">
          <div className="special-roster-batch__row">
            <span role="status" aria-live="polite" className="special-roster-batch__status t-secondary tabular-nums">
              {countLabel}
            </span>
            <div className="legacy-roster__tools special-roster-batch__tools">
              {onRenotify ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => {
                    if (busy) return;
                    onRenotify(visibleRows.filter((row) => NOTIFY_STATES.includes(textOf(row['报名状态']))));
                  }}
                >
                  再次通知当前报名结果
                </Button>
              ) : null}
              {capabilities.batchLeave && capabilities.rangeSelection ? <BatchLeaveButton getRows={() => (busy ? [] : visibleRows)} refresh={onRefresh} /> : null}
              <details className="relative flex-none roster-column-picker">
                <summary>{ROSTER_COLUMN_PICKER_LABEL}</summary>
                <div className="absolute right-0 top-[calc(100%+6px)] z-[25] w-60 max-w-[calc(100vw-40px)] rounded-lg border border-line bg-surface-raised p-3 shadow-e1">
                  <div className="grid grid-cols-2 gap-2.5">
                    {LEGACY_ROSTER_COLUMNS.map((name) => (
                      <Checkbox key={name} label={name} checked={columns.isVisible(name)} onCheckedChange={(checked) => columns.toggle(name, checked === true)} />
                    ))}
                  </div>
                  <p className="t-caption t-muted mt-3">{ROSTER_COLUMN_HINT}</p>
                  <Button variant="ghost" size="sm" className="mt-2" onClick={columns.reset}>
                    {ROSTER_COLUMN_RESET_LABEL}
                  </Button>
                </div>
              </details>
              {capabilities.exportRegistration && !hideDownload ? (
                <RegistrationDownloadButton event={event} canDownload={() => !busy} selectWeeks={selectWeeks} />
              ) : null}
            </div>
          </div>

          <div className="legacy-roster__decisions special-decisionbar" data-active={selected.size ? 'true' : undefined}>
            <div className="special-decisionbar__select">
              <Button
                size="sm"
                variant="ghost"
                disabled={busy || !visibleRows.some(canApprove)}
                onClick={() => onStateChange({ ...view, selectionMode: 'approval', selected: new Set(visibleRows.filter(canApprove).map((row) => row._id)) })}
              >
                全选当前可处理报名
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={busy || !onBatchLeave || !visibleRows.some(pendingLeave)}
                onClick={() => onStateChange({ ...view, selectionMode: 'leave', selected: new Set(visibleRows.filter(pendingLeave).map((row) => row._id)) })}
              >
                全选当前请假申请
              </Button>
              <Button size="sm" variant="ghost" disabled={busy || !selected.size} onClick={() => onStateChange({ ...view, selected: new Set() })}>
                取消选择
              </Button>
              {selected.size ? <span className="special-decisionbar__status t-caption">{selectionHint}</span> : null}
            </div>
            <div className="special-decisionbar__actions">
              {view.selectionMode === 'leave' ? (
                <>
                  <Button size="sm" disabled={busy || !onBatchLeave || !selected.size} onClick={() => onBatchLeave?.(false)}>
                    批量驳回请假
                  </Button>
                  <Button variant="primary" size="sm" disabled={busy || !onBatchLeave || !selected.size} onClick={() => onBatchLeave?.(true)}>
                    批量批准请假
                  </Button>
                </>
              ) : (
                <>
                  {capabilities.batchAdmission && onProcess ? (
                    <Button size="sm" disabled={busy || !selected.size} onClick={openBatchReject}>
                      批量拒绝报名并通知
                    </Button>
                  ) : null}
                  <Button variant="primary" size="sm" disabled={busy || !selected.size} onClick={() => onBatch?.()}>
                    批量批准并通知
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="legacy-roster__table min-w-0" data-mobile-cards="true">
          {visibleRows.length ? (
            <div className="table-wrap overflow-x-auto rounded-lg border border-line bg-surface-raised">
              <table className="w-full min-w-[960px] table-auto border-collapse font-ui text-secondary max-[720px]:min-w-0" aria-label="报名与请假名单">
                <thead>
                  <tr className="border-b border-line bg-surface-muted/60">
                    {LEGACY_ROSTER_COLUMNS.filter(columns.isVisible).map((label) => (
                      <th
                        key={label}
                        scope="col"
                        data-roster-column={label}
                        className={cn(
                          'px-3 py-2 text-left t-label whitespace-nowrap text-muted',
                          label === '序号' && 'w-11',
                          label === '选择' && 'w-11',
                          label === '姓名' && 'w-22',
                          label === '学号' && 'w-30',
                          label === '部门' && 'w-24',
                          label === '操作' && 'text-right',
                        )}
                      >
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                {grouped.map((group) => (
                  <tbody key={group.key}>
                    <tr className="legacy-roster__group">
                      <th colSpan={colSpan} scope="rowgroup" data-roster-group="true" className="bg-surface-raised px-3 pb-2 pt-3.5 text-left font-semibold text-ink">
                        {`${group.label} · ${group.rows.length} 人`}
                      </th>
                    </tr>
                    {group.sessions.map((session) => (
                      <Fragment key={`${group.key}-${JSON.stringify([session.value.date, session.value.slot, session.value.session])}`}>
                        <tr className="legacy-roster__session">
                          <th colSpan={colSpan} data-roster-group="true" className="t-caption px-3 py-1.5 text-left font-normal text-ink-secondary">
                            {`${session.value.date || '日期待完善'} ${session.value.slot} · ${session.value.location || '地点待完善'} · ${session.rows.length} 人`}
                          </th>
                        </tr>
                        {session.rows.map((row) => {
                          const value = rowContext(row);
                          const approvable = canApprove(row);
                          const leaveLabel = leaveStatus(row);
                          const showLeave = ['待审批', '已批准'].includes(row['请假状态'] ?? '');
                          const label = showLeave ? leaveLabel : result(row);
                          const tone: BadgeTone = showLeave ? (row['请假状态'] === '待审批' ? 'error' : 'success') : ['已确认', '已签到'].includes(row['报名状态'] ?? '') ? 'success' : 'warning';
                          const department = row['部门'] || profiles.find((profile) => profile.accountId === row['账号ID'])?.organizationDepartment || '未提供';
                          return (
                            <tr key={row._id} data-registration-id={row._id} data-slot="row" className="border-b border-line last:border-b-0">
                              {columns.isVisible('序号') ? (
                                <td data-label="序号" data-roster-column="序号" className="px-3 py-2 align-middle tabular-nums text-ink-secondary">
                                  {numbers.get(row._id)}
                                </td>
                              ) : null}
                              {columns.isVisible('选择') ? (
                                <td data-label="选择" data-roster-column="选择" className="px-3 py-2 align-middle">
                                  {selectable(row) ? (
                                    <Checkbox
                                      label={<span className="sr-only">{`选择${row['姓名'] ?? ''}`}</span>}
                                      checked={selected.has(row._id)}
                                      disabled={busy}
                                      onCheckedChange={(checked) => toggleRow(row._id, checked === true)}
                                    />
                                  ) : null}
                                </td>
                              ) : null}
                              {columns.isVisible('姓名') ? (
                                <td data-label="姓名" data-roster-column="姓名" className="px-3 py-2 align-middle font-medium text-ink">
                                  <strong>{row['姓名'] || '未提供姓名'}</strong>
                                </td>
                              ) : null}
                              {columns.isVisible('学号') ? (
                                <td data-label="学号" data-roster-column="学号" className="px-3 py-2 align-middle tabular-nums text-ink-secondary">
                                  {row['学号'] || '未提供学号'}
                                </td>
                              ) : null}
                              {columns.isVisible('部门') ? (
                                <td data-label="部门" data-roster-column="部门" className="px-3 py-2 align-middle text-ink-secondary">
                                  {department}
                                </td>
                              ) : null}
                              {columns.isVisible('日期 / 班次') ? (
                                <td data-label="日期 / 班次" data-roster-column="日期 / 班次" className="px-3 py-2 align-middle text-ink-secondary">
                                  <span className="block">{`${value.date || '日期待完善'} ${value.slot}`}</span>
                                  <span className="t-caption block">{[value.campus, value.location].filter(Boolean).join(' · ') || '地点待完善'}</span>
                                </td>
                              ) : null}
                              {columns.isVisible('报名 / 请假') ? (
                                <td data-label="状态" data-roster-column="报名 / 请假" className="px-3 py-2 align-middle text-ink-secondary">
                                  <Badge tone={tone}>{label}</Badge>
                                  {row['请假状态'] === '已驳回' ? <span className="t-caption mt-1 block">请假已驳回</span> : null}
                                  {row['请假原因'] ? <span className="t-caption mt-1 block">{`请假：${row['请假原因']}`}</span> : null}
                                  {row['处理说明'] ? <span className="t-caption mt-1 block">{row['处理说明']}</span> : null}
                                </td>
                              ) : null}
                              {columns.isVisible('操作') ? (
                                <td data-label="操作" data-roster-column="操作" className="px-3 py-2 text-right align-middle">
                                  <div className="special-row-actions">
                                    {pendingLeave(row) ? (
                                      <LeaveDecisionButtons row={row} busy={busy} onReason={onReason} />
                                    ) : (
                                      <RowActions row={row} busy={busy} narrow={narrow} onReason={onReason} onDetails={showDetails} />
                                    )}
                                    {approvable ? (
                                      <Button
                                        variant="primary"
                                        size="sm"
                                        disabled={busy}
                                        aria-label="批准录取并通知"
                                        title="批准录取并通知"
                                        onClick={() => onApprove?.(row)}
                                      >
                                        批准并通知
                                      </Button>
                                    ) : null}
                                  </div>
                                </td>
                              ) : null}
                            </tr>
                          );
                        })}
                      </Fragment>
                    ))}
                  </tbody>
                ))}
              </table>
            </div>
          ) : (
            <EmptyState
              title={registrations.length ? '没有符合筛选条件的报名' : '暂无报名记录'}
              description={registrations.length ? '请调整或清除筛选条件。' : '审批并发布活动后，报名记录会显示在这里。'}
            />
          )}
        </div>
      </div>

      {profileRow ? (
        <RegistrationProfileDrawer row={profileRow} value={rowContext(profileRow)} profiles={profiles} onClose={() => setProfileRow(null)} />
      ) : null}
      {rejectRows && onProcess ? <BatchRejectDrawer rows={rejectRows} onProcess={onProcess} onClose={() => setRejectRows(null)} /> : null}
    </Panel>
  );
}