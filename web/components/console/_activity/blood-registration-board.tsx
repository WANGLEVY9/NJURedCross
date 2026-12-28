'use client';

// 选择状态与名单视图共用，故由父组件持有（受控 props），本组件只读并回写。
// 不套 useUncertainAction：本文件不发请求，写操作全部委托调用方，幂等与
// 部分成功上报由调用方的 processBoard 拥有，再包一层会重复报错。
import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { registrationOpen } from '@njuredcross/shared/activity-management';
import { bloodWeekArchived } from '@njuredcross/shared/blood-lifecycle';
import { BLOOD_POINTS } from '@njuredcross/shared/blood-points';
import { isLegacyHongyangAutoConfirmed } from '@njuredcross/shared/registration-leave';
import { scheduleBoardLayout } from '@njuredcross/shared/schedule-board-layout';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Field } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Drawer, confirmAction } from '@/components/ui/overlay';
import { useFlash } from '@/components/console/flash';
import { getSessionState } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useCssVars } from '@/lib/use-css-vars';
import { bloodAttendanceMark } from './blood-attendance-mark';
import { REGISTRATION_BATCH_LIMIT, approvalAccessOf } from './roster-api';
import { parseConfig, text, type ServiceEvent, type ServiceRegistrationRow } from './service-state';

export type BloodSelectionMode = 'approval' | 'leave' | 'notice';
export type BloodBatchDecision = 'confirm' | 'reject';

export interface BloodRegistrationBoardProps {
  events: readonly ServiceEvent[];
  registrations: readonly ServiceRegistrationRow[];
  selected: ReadonlySet<string>;
  onSelectedChange: (next: ReadonlySet<string>) => void;
  selectionMode: BloodSelectionMode;
  onSelectionModeChange: (mode: BloodSelectionMode) => void;
  batchEditing: boolean;
  onBatchEditingChange: (next: boolean) => void;
  /** 原生 state.boardScrollLeft：跨重绘保留横向滚动位置。 */
  scrollLeft?: number;
  onScrollLeft?: (value: number) => void;
  busy?: boolean;
  canManage?: boolean;
  hasLedgerEvidence?: (row: ServiceRegistrationRow) => boolean;
  onApprove: (row: ServiceRegistrationRow) => void | Promise<void>;
  onReject: (row: ServiceRegistrationRow) => void | Promise<void>;
  onLeave: (row: ServiceRegistrationRow, approved: boolean) => void | Promise<void>;
  onBatch: (
    rows: ServiceRegistrationRow[],
    decision: BloodBatchDecision,
    reopen?: boolean,
    reason?: string,
    progress?: (done: number, total: number) => void,
  ) => void | Promise<void>;
  onBatchLeave?: (approved: boolean) => void | Promise<void>;
  /** 原生只在 generatedBlood(row) 时传入；control 用于调用方置 disabled/aria-busy。 */
  onToggleSession?: ((event: ServiceEvent, enabled: boolean, control: HTMLElement) => void | Promise<void>) | null;
  onRenotify?: (rows: ServiceRegistrationRow[]) => void | Promise<void>;
}

const WEEKDAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const DEFAULT_NAMES = ['印象汇', '中央', '弘阳广场', '学则路'];
const DEFAULT_PERIODS = ['上午', '下午'];

interface BoardConfig {
  sourceRegistration?: { enabled?: boolean };
  recurringDuty?: unknown;
}

function configOf(event: ServiceEvent | undefined): BoardConfig {
  return parseConfig(event) as BoardConfig;
}

function mondayOf(value: string): string {
  const day = new Date(value + 'T00:00:00Z');
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}

function weekStart(value: string): Date {
  const start = new Date(value + 'T00:00:00Z');
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  return start;
}

function registrationControlOf(event: ServiceEvent | undefined): { enabled?: boolean } | undefined {
  return (event as { registrationControl?: { enabled?: boolean } } | undefined)?.registrationControl;
}

function labelOf(row: ServiceRegistrationRow): string {
  if (row['请假状态'] === '待审批') return '请假待审批';
  if (row['请假状态'] === '已批准') return '请假已批准';
  if (row['报名状态'] === '待筛选') return '待审批';
  if (row['报名状态'] === '未入选') return '报名失败';
  if (['已确认', '已签到'].includes(text(row['报名状态']))) return '报名成功';
  return text(row['报名状态']);
}

// 未审批红色、已批准/报名成功绿色：两者原来都是灰色，负责人看不出哪条还没处理。
function BoardStatus({ value }: { value: string }): ReactElement {
  const modifier = ['待审批', '请假待审批', '待审核'].includes(value)
    ? 'blood-board-status--red'
    : ['报名成功', '已确认', '已签到', '请假已批准'].includes(value)
      ? 'blood-board-status--success'
      : ['报名中', '报名失败', '未入选', '停点'].includes(value)
        ? 'blood-board-status--red'
        : 'blood-board-status--muted';
  return <strong className={cn('blood-board-status', modifier)}>{value}</strong>;
}

function PersonLine({
  row,
  selecting,
  checked,
  disabled,
  onSelect,
}: {
  row: ServiceRegistrationRow;
  selecting: boolean;
  checked: boolean;
  disabled: boolean;
  onSelect: (checked: boolean) => void;
}): ReactElement {
  const name = text(row['姓名']);
  return (
    <div>
      {selecting ? (
        <Checkbox
          className="blood-person-select"
          label={<span className="sr-only">{'选择 ' + name}</span>}
          aria-label={'选择 ' + name}
          checked={checked}
          disabled={disabled}
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
          onCheckedChange={(next) => onSelect(next === true)}
        />
      ) : null}
      <span>{[row['姓名'], row['学号']].filter(Boolean).join(' ')}</span>
      {bloodAttendanceMark(row)}
    </div>
  );
}

export function BloodRegistrationBoard({
  events,
  registrations,
  selected,
  onSelectedChange,
  selectionMode,
  onSelectionModeChange,
  batchEditing,
  onBatchEditingChange,
  scrollLeft,
  onScrollLeft,
  busy = false,
  canManage = false,
  hasLedgerEvidence = () => false,
  onApprove,
  onReject,
  onLeave,
  onBatch,
  onBatchLeave,
  onToggleSession,
  onRenotify,
}: BloodRegistrationBoardProps): ReactElement {
  const { notify } = useFlash();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [week, setWeek] = useState('');
  const [details, setDetails] = useState<{ day: string; location: string; period: string } | null>(null);
  const [rejectRows, setRejectRows] = useState<ServiceRegistrationRow[] | null>(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [vacancy, setVacancy] = useState('open');
  const [rejectBusy, setRejectBusy] = useState(false);
  const savingRef = useRef(false);
  const rejectBusyRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const leftRef = useRef(scrollLeft ?? 0);
  const reportedRef = useRef<number | null>(null);

  const superAdmin = getSessionState().user?.role === 'super_admin';
  const canManageRegistration = (event: ServiceEvent | undefined): boolean =>
    Boolean(event) && (superAdmin || approvalAccessOf(event).canManageRegistration === true);

  const canApprove = useCallback(
    (row: ServiceRegistrationRow): boolean =>
      canManage &&
      !busy &&
      row['报名状态'] === '待筛选' &&
      !['待审批', '已批准'].includes(text(row['请假状态'])) &&
      events.some(
        (event) => event['活动ID'] === row['活动ID'] && !bloodWeekArchived(event) && ['报名中', '进行中', '已结束'].includes(text(event['状态'])),
      ),
    [canManage, busy, events],
  );

  const canAdjustLegacy = (row: ServiceRegistrationRow): boolean => {
    const event = events.find((item) => item['活动ID'] === row['活动ID']);
    return (
      canManage &&
      !busy &&
      event?.['状态'] === '报名中' &&
      !row['签到照片ID'] &&
      !row['签到行ID'] &&
      !hasLedgerEvidence(row) &&
      !['待审批', '已批准'].includes(text(row['请假状态'])) &&
      isLegacyHongyangAutoConfirmed(event, row)
    );
  };

  const eligible = useCallback(
    (row: ServiceRegistrationRow): boolean => {
      if (selectionMode === 'notice') {
        return canManage && !busy && ['已确认', '已签到', '未入选'].includes(text(row['报名状态'])) && row['请假状态'] !== '待审批';
      }
      if (selectionMode === 'leave') {
        return canManage && !busy && row['请假状态'] === '待审批' && ['待筛选', '已确认'].includes(text(row['报名状态']));
      }
      return canApprove(row);
    },
    [selectionMode, canManage, busy, canApprove],
  );

  const weeks = [
    ...new Set(
      events
        .map((event) => event['报名日期'])
        .filter((value): value is string => Boolean(value))
        .map(mondayOf),
    ),
  ].sort();
  const weekValue = weeks.includes(week) ? week : (weeks[0] ?? '');
  // 原生还建了「服务日期」「服务点位」两个 field，但从未 append 进 root
  // （blood-registration-board.js:23-24,110），值恒为 ''，两个谓词恒真。
  const shownEvents = events.filter((event) => !weekValue || (event['报名日期'] ? mondayOf(event['报名日期']) === weekValue : false));
  const shownRows = registrations.filter((row) => shownEvents.some((event) => event['活动ID'] === row['活动ID']));

  const select = (list: readonly ServiceRegistrationRow[], checked: boolean) => {
    const next = new Set(selected);
    for (const row of list.filter(eligible)) {
      if (checked) next.add(row._id);
      else next.delete(row._id);
    }
    setMessage(null);
    onSelectedChange(next);
  };

  const begin = (mode: BloodSelectionMode) => {
    onSelectionModeChange(mode);
    onBatchEditingChange(true);
    setMessage(null);
    onSelectedChange(new Set());
  };

  const exit = () => {
    onBatchEditingChange(false);
    setMessage(null);
    onSelectedChange(new Set());
  };

  const decide = async (decision: BloodBatchDecision) => {
    const rows = shownRows.filter((row) => selected.has(row._id) && eligible(row));
    if (!rows.length || savingRef.current) return;
    if (rows.length > REGISTRATION_BATCH_LIMIT) {
      setMessage(`单次最多处理${REGISTRATION_BATCH_LIMIT}人，请减少选择`);
      return;
    }
    if (decision === 'reject') {
      setReason('');
      setReasonError(null);
      setRejectError(null);
      setVacancy('open');
      setRejectRows(rows);
      return;
    }
    const confirmed = await confirmAction({
      title: `确认 ${rows.length} 人报名成功？`,
      description: '确认后沿用现有邮件通知流程。',
      confirmLabel: '确认成功并通知',
    });
    if (!confirmed) return;
    savingRef.current = true;
    setSaving(true);
    setMessage(`正在处理报名，已确认 0 / ${rows.length} 人…`);
    try {
      await onBatch(rows, decision, undefined, undefined, (done, total) => {
        setMessage(`正在处理报名，已确认 ${done} / ${total} 人…`);
      });
    } catch (caught) {
      notify({ tone: 'error', title: (caught as Error)?.message || '批量报名未完成，请刷新名单核对。' });
    } finally {
      savingRef.current = false;
      setSaving(false);
      setMessage(null);
    }
  };

  const submitReject = async () => {
    const rows = rejectRows;
    if (!rows || rejectBusyRef.current) return;
    const trimmed = reason.trim();
    if (!trimmed) {
      setReasonError('请填写失败原因');
      return;
    }
    setReasonError(null);
    setRejectError(null);
    rejectBusyRef.current = true;
    savingRef.current = true;
    setRejectBusy(true);
    setSaving(true);
    try {
      await onBatch(rows, 'reject', vacancy === 'open', trimmed);
      // beforeClose 在 busy 时拒绝关闭，故先清 busy 再关抽屉。
      rejectBusyRef.current = false;
      savingRef.current = false;
      setRejectBusy(false);
      setSaving(false);
      setRejectRows(null);
      setReason('');
      setMessage(null);
    } catch (caught) {
      rejectBusyRef.current = false;
      savingRef.current = false;
      setRejectBusy(false);
      setSaving(false);
      setRejectError((caught as Error)?.message || '报名失败处理未完成，填写内容已保留，请核对后重试。');
    }
  };

  // 原生每次 render 都剔除已不再符合条件的选择。
  useEffect(() => {
    const next = new Set<string>();
    for (const id of selected) {
      if (registrations.some((row) => row._id === id && eligible(row))) next.add(id);
    }
    if (next.size !== selected.size) onSelectedChange(next);
  }, [selected, registrations, eligible, onSelectedChange]);

  useEffect(() => {
    if (scrollLeft === undefined) return;
    if (reportedRef.current !== null && reportedRef.current === scrollLeft) return;
    leftRef.current = scrollLeft;
  }, [scrollLeft]);

  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    if (node.scrollLeft !== leftRef.current) node.scrollLeft = leftRef.current;
  });

  const boardDates = [...new Set(shownEvents.map((event) => event['报名日期']).filter((value): value is string => Boolean(value)))].sort();
  const layout = boardDates.length ? scheduleBoardLayout([...shownEvents]) : null;
  const start = boardDates.length ? weekStart(boardDates[0]) : null;
  const days =
    layout?.days ??
    (start
      ? Array.from({ length: 7 }, (_, index) => {
          const day = new Date(start);
          day.setUTCDate(day.getUTCDate() + index);
          return day.toISOString().slice(0, 10);
        })
      : []);
  const recurringDuty = Boolean(layout) && shownEvents.some((event) => Boolean(configOf(event).recurringDuty));
  const gridRef = useCssVars<HTMLDivElement>({ '--schedule-columns': layout ? days.length : null });

  const points = layout?.locations ?? [BLOOD_POINTS[1], BLOOD_POINTS[0], BLOOD_POINTS[3], BLOOD_POINTS[2]];
  const names = layout?.locations ?? DEFAULT_NAMES;
  const selectedCount = shownRows.filter((row) => selected.has(row._id)).length;
  const actionDisabled = busy || saving || !selectedCount;
  const countText =
    message ??
    `当前筛选已选 ${selectedCount} 人；${selectionMode === 'notice' ? '仅已有报名结果可选' : selectionMode === 'leave' ? '仅待审批请假可选' : '仅待审批报名可选'}。`;

  const cells: ReactElement[] = [];
  for (const [index, location] of points.entries()) {
    for (const period of layout ? layout.periods(location) : DEFAULT_PERIODS) {
      for (const day of days) {
        if (!layout && location === BLOOD_POINTS[2] && period === '上午') continue;
        if (batchEditing && day === days[0]) {
          const ids = new Set(
            shownEvents
              .filter((event) => event['地点'] === location && String(event['报名时段']).startsWith(period))
              .map((event) => event['活动ID']),
          );
          const list = shownRows.filter((row) => ids.has(row['活动ID']) && eligible(row));
          cells.push(
            <Checkbox
              key={`select-${location}-${period}`}
              className="blood-row-select"
              label={<span className="sr-only">{'全选 ' + names[index] + ' ' + period}</span>}
              aria-label={'全选 ' + names[index] + ' ' + period}
              disabled={!list.length}
              checked={Boolean(list.length) && list.every((row) => selected.has(row._id))}
              onCheckedChange={(next) => select(list, next === true)}
            />,
          );
        }
        const event = shownEvents.find(
          (item) => item['地点'] === location && item['报名日期'] === day && String(item['报名时段'] || '').startsWith(period),
        );
        const rows = event ? registrations.filter((row) => row['活动ID'] === event['活动ID']) : [];
        const live = rows.filter((row) => !['未入选', '已取消', '已请假'].includes(text(row['报名状态'])) && row['请假状态'] !== '已批准');
        const displayRows = live.slice(0, 2);
        const status = text(event?.['状态']);
        const configEnabled = configOf(event).sourceRegistration?.enabled !== false;
        const cellLabel = !event
          ? '未排班'
          : ['已结束', '停点', '已归档'].includes(status)
            ? status
            : live.some((row) => row['请假状态'] === '待审批')
              ? '请假待审批'
              : live.some((row) => row['报名状态'] === '待筛选')
                ? '待审批'
                : live.length
                  ? '报名成功'
                  : status === '报名中' && configEnabled && (!layout || registrationOpen(event))
                    ? '可报名'
                    : layout && status === '报名中'
                      ? registrationControlOf(event)?.enabled === false || !configEnabled
                        ? '报名已暂停'
                        : '报名已截止'
                      : configEnabled
                        ? status
                        : '报名已暂停';
        const tone =
          cellLabel === '可报名'
            ? 'available'
            : ['报名成功', '已签到', '请假已批准'].includes(cellLabel)
              ? 'success'
              : ['待审批', '请假待审批'].includes(cellLabel)
                ? 'pending'
                : cellLabel === '报名中'
                  ? 'open'
                  : cellLabel === '进行中'
                    ? 'running'
                    : ['报名失败', '停点'].includes(cellLabel)
                      ? 'failed'
                      : cellLabel.startsWith('请假')
                        ? 'leave'
                        : 'ended';
        const open = () => setDetails({ day, location, period });
        cells.push(
          <article
            key={`${location}-${period}-${day}`}
            className={cn('blood-schedule-card', !event && 'is-unplanned')}
            tabIndex={0}
            role="button"
            aria-label={day + ' ' + names[index] + ' ' + period + ' ' + cellLabel}
            onClick={open}
            onKeyDown={(keyEvent) => {
              if (keyEvent.target === keyEvent.currentTarget && (keyEvent.key === 'Enter' || keyEvent.key === ' ')) {
                keyEvent.preventDefault();
                open();
              }
            }}
          >
            <div className="blood-schedule-card__title">
              <span className={`blood-schedule-status blood-schedule-status--${tone}`}>{cellLabel}</span>
              <strong>
                {(configOf(event).recurringDuty ? '组宣部' : names[index]) + '·' + (layout ? layout.label(period) : period)}
              </strong>
            </div>
            <div className="blood-schedule-card__people">
              {layout ? <small className="t-caption">{layout.time(period)}</small> : null}
              {displayRows.map((row) => (
                <PersonLine
                  key={row._id}
                  row={row}
                  selecting={batchEditing && eligible(row)}
                  checked={selected.has(row._id)}
                  disabled={saving}
                  onSelect={(checked) => select([row], checked)}
                />
              ))}
              {displayRows.length ? null : <span className="t-muted">{event ? '暂无报名' : '—'}</span>}
              {rows.length > 2 ? <small>{`共 ${rows.length} 条记录，点击查看全部`}</small> : null}
            </div>
          </article>,
        );
      }
    }
  }

  const detailEvent = details
    ? shownEvents.find(
        (item) => item['地点'] === details.location && item['报名日期'] === details.day && String(item['报名时段'] || '').startsWith(details.period),
      )
    : undefined;
  const detailRows = detailEvent ? registrations.filter((row) => row['活动ID'] === detailEvent['活动ID']) : [];
  const detailStatus = text(detailEvent?.['状态']);
  const detailOpen = ['报名中', '进行中'].includes(detailStatus);
  const sourceEnabled = configOf(detailEvent).sourceRegistration?.enabled !== false;
  const vacancyOptions = [
    { value: 'open', label: '释放名额，允许其他同学报名' },
    ...(events.some((event) => scheduleBoardLayout([event])) ? [] : [{ value: 'closed', label: '关闭该名额，不再接受报名' }]),
  ];

  return (
    <section
      className="blood-registration-board"
      aria-label={scheduleBoardLayout([...events]) ? '报名排班看板' : '献血车排班看板'}
    >
      {weeks.length > 1 ? (
        <Field
          name="blood-registration-week"
          label="排班周"
          options={weeks.map((value) => ({ value, label: value + ' 起的一周' }))}
          value={weekValue}
          onInput={(event) => {
            setWeek(event.target.value);
            setMessage(null);
            onSelectedChange(new Set());
          }}
        />
      ) : null}
      {batchEditing ? null : (
        <div className="blood-batch-entry row-2 row-wrap">
          <Button onClick={() => begin('approval')}>批量审批报名</Button>
          <Button onClick={() => begin('leave')}>批量处理请假</Button>
          <Button onClick={() => begin('notice')}>再次通知</Button>
        </div>
      )}
      {batchEditing ? (
        <div className="blood-batch-toolbar row-2 row-wrap">
          <Button onClick={exit}>退出批量操作</Button>
          <p aria-live="polite" className="t-caption">
            {countText}
          </p>
          <Button onClick={() => select(shownRows, true)}>全选当前待处理记录</Button>
          <Button
            onClick={() => {
              setMessage(null);
              onSelectedChange(new Set());
            }}
          >
            清空选择
          </Button>
          {selectionMode === 'approval' ? (
            <>
              <Button disabled={actionDisabled} loading={saving} onClick={() => void decide('confirm')}>
                批量报名成功并通知
              </Button>
              <Button disabled={actionDisabled} onClick={() => void decide('reject')}>
                批量报名失败并通知
              </Button>
            </>
          ) : null}
          {selectionMode === 'leave' ? (
            <>
              <Button disabled={actionDisabled} onClick={() => void onBatchLeave?.(true)}>
                批量批准请假
              </Button>
              <Button disabled={actionDisabled} onClick={() => void onBatchLeave?.(false)}>
                批量驳回请假
              </Button>
            </>
          ) : null}
          {selectionMode === 'notice' ? (
            <Button
              disabled={actionDisabled}
              onClick={() => void onRenotify?.(shownRows.filter((row) => selected.has(row._id) && eligible(row)))}
            >
              确认再次通知
            </Button>
          ) : null}
        </div>
      ) : null}
      <div
        className="blood-registration-board__grid"
        ref={scrollRef}
        onScroll={() => {
          const node = scrollRef.current;
          if (!node) return;
          leftRef.current = node.scrollLeft;
          reportedRef.current = node.scrollLeft;
          onScrollLeft?.(node.scrollLeft);
        }}
      >
        {boardDates.length ? (
          <div
            className={cn('blood-card-grid', batchEditing && 'is-selecting', layout && 'special-schedule-grid', recurringDuty && 'recurring-duty-grid')}
            aria-label="每周卡片排班"
            ref={gridRef}
          >
            {batchEditing ? <header className="blood-row-select">选择岗位</header> : null}
            {days.map((day, index) => {
              const ids = new Set(shownEvents.filter((event) => event['报名日期'] === day).map((event) => event['活动ID']));
              const list = shownRows.filter((row) => ids.has(row['活动ID']) && eligible(row));
              return (
                <header className="blood-card-grid__heading" key={day}>
                  <strong>{layout ? layout.weekday(day) : WEEKDAYS[index]}</strong>
                  <small>{day}</small>
                  {batchEditing ? (
                    <Checkbox
                      className="blood-heading-select"
                      label={<span className="sr-only">{'全选 ' + day}</span>}
                      aria-label={'全选 ' + day}
                      disabled={!list.length}
                      checked={Boolean(list.length) && list.every((row) => selected.has(row._id))}
                      onCheckedChange={(next) => select(list, next === true)}
                    />
                  ) : null}
                </header>
              );
            })}
            {cells}
          </div>
        ) : (
          <p>暂无排班</p>
        )}
      </div>

      <Drawer
        open={details !== null}
        onOpenChange={(open) => {
          if (!open) setDetails(null);
        }}
        title="班次详情"
      >
        <div className="stack-4">
          <p className="t-body">{(details?.day ?? '') + ' ' + (details?.location ?? '') + ' ' + (detailEvent?.['报名时段'] || '未排班')}</p>
          {detailEvent && detailOpen && !sourceEnabled ? (
            <Notice tone="info">本场新报名已停止：已有报名、签到与时长记录保留，公开报名入口不再展示。</Notice>
          ) : null}
          {detailRows.map((row) => (
            <section className="stack-3" key={row._id}>
              <BoardStatus value={labelOf(row)} />
              <p>{[row['姓名'], row['学号']].filter(Boolean).join(' ')}</p>
              <p>{row['报名状态'] === '已签到' ? '已签到' : row['签到照片ID'] ? '已提交签到资料' : '未提交签到资料'}</p>
              {row['请假原因'] ? <p>{'请假原因：' + row['请假原因']}</p> : null}
              <div className="row-2 row-wrap">
                {canApprove(row) ? (
                  <>
                    <Button onClick={() => onApprove(row)}>报名成功</Button>
                    <Button onClick={() => onReject(row)}>报名失败</Button>
                  </>
                ) : canAdjustLegacy(row) ? (
                  <Button onClick={() => onReject(row)}>报名失败</Button>
                ) : null}
                {canManage && !busy && row['请假状态'] === '待审批' ? (
                  <>
                    <Button onClick={() => onLeave(row, true)}>批准请假</Button>
                    <Button onClick={() => onLeave(row, false)}>驳回请假</Button>
                  </>
                ) : null}
              </div>
            </section>
          ))}
          {detailEvent && onToggleSession && canManageRegistration(detailEvent) && detailOpen ? (
            <Button
              onClick={(event) => {
                void onToggleSession(detailEvent, !sourceEnabled, event.currentTarget);
              }}
            >
              {sourceEnabled ? '停止本场新报名' : '恢复本场新报名'}
            </Button>
          ) : null}
          {detailRows.length ? null : <p>{detailEvent ? '暂无报名人员' : '该日期未安排此岗位'}</p>}
        </div>
      </Drawer>

      <Drawer
        open={rejectRows !== null}
        onOpenChange={(open) => {
          if (!open && !rejectBusyRef.current) setRejectRows(null);
        }}
        title={`处理 ${rejectRows?.length ?? 0} 人报名失败`}
        beforeClose={() => !rejectBusyRef.current}
        footer={
          <>
            <Button variant="ghost" disabled={rejectBusy} onClick={() => setRejectRows(null)}>
              取消
            </Button>
            <span className="flex-1" />
            <Button variant="primary" loading={rejectBusy} disabled={rejectBusy} onClick={() => void submitReject()}>
              确认失败并通知
            </Button>
          </>
        }
      >
        <div className="stack-4">
          <Notice>仅影响所选报名对应的名额，不关闭整个班次。</Notice>
          <Field
            name="blood-reject-reason"
            label="失败原因"
            multiline
            required
            maxLength={500}
            value={reason}
            error={reasonError}
            disabled={rejectBusy}
            onInput={(event) => setReason(event.target.value)}
          />
          <Field
            name="blood-reject-vacancy"
            label="所选名额后续安排"
            options={vacancyOptions}
            value={vacancy}
            disabled={rejectBusy}
            onInput={(event) => setVacancy(event.target.value)}
          />
          {rejectError ? <Notice tone="error">{rejectError}</Notice> : null}
        </div>
      </Drawer>
    </section>
  );
}