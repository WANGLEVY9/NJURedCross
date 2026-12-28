'use client';

/**
 * 我的报名与签到 — port of the `mine` region in
 * `public/app/portal/pages/workflow-events.js:95-116`.
 *
 * EVENTS_SPEC.md §14 D9: native keeps the leave reason and the check-in photo
 * inside inline `<details>` disclosures with no draft guard, and carries their
 * live DOM values across a region rebuild with `preserveParticipation`
 * (booking-presentation.js:28-49). Here both transactions live in a Drawer
 * (Sheet on narrow screens) protected by `useDrawerDraft`, so a 60s poll can
 * never discard a half-written reason or a chosen photo. The read-only 活动详情
 * disclosure stays a native `<details>`: it holds no draft.
 *
 * Every eligibility test, label and sentence below is native's: the leave
 * disclosure gate (:115), the attendance gate (:115), the four-step progress
 * list with its screen-reader suffixes (:110), the auto-approved wording
 * (:105), the photo acceptance error (:106) and the make-up explanation states
 * (:96-104).
 */
import { useCallback, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { activitySchedule } from '@njuredcross/shared/format';
import { isLegacyHongyangAutoConfirmedRegistration } from '@njuredcross/shared/registration-leave';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import { Drawer, Sheet, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { useMediaQuery } from '@/components/console/use-media';
import { shellIcon } from '@/components/shell/icons';
import { request, type ErrorLike } from '@/lib/api';
import {
  ActivityFacts,
  DefinitionList,
  ParticipationAction,
  errorFeedback,
  focusSessionChoices,
  type Notify,
} from '@/components/portal/events/activity-bits';
import { BloodCheckinGuide, BloodRecordDetails } from '@/components/portal/events/participation-guide';
import { prepareAttendancePhoto, submitPhoto } from '@/components/portal/events/attendance-photo';
import { registrationPresentation, type WorkflowRegistration } from '@/components/portal/events/activity-semantics';
import { registrationPath, type AttendanceRequest, type ServiceProfile } from './workflow-data';

const CalendarIcon = shellIcon('calendar');
const PinIcon = shellIcon('pin');
const UsersIcon = shellIcon('users');
const CheckIcon = shellIcon('check');
const ClockIcon = shellIcon('clock');
const InfoIcon = shellIcon('info');
const CameraIcon = shellIcon('camera');
const FileIcon = shellIcon('file');

const STATE_ICONS: Record<string, LucideIcon> = {
  check: CheckIcon,
  clock: ClockIcon,
  info: InfoIcon,
  camera: CameraIcon,
  calendar: CalendarIcon,
  file: FileIcon,
};

const LEAVE_EVENT_STATES = ['报名中', '进行中', '停点'];
const LEAVE_RECORD_STATES = ['待筛选', '已确认'];

/** The shared in-flight set the 60s poll consults before refreshing (native :129). */
export type MutationSet = { current: Set<string> };

export function RecordsRegion({
  records,
  recordsOnly,
  recordsView,
  onRecordsView,
  attendanceRequests,
  profile,
  showProfile,
  mutations,
  onFeedback,
  refreshAll,
}: {
  records: readonly WorkflowRegistration[];
  recordsOnly: boolean;
  recordsView: 'active' | 'history';
  onRecordsView: (value: 'active' | 'history') => void;
  attendanceRequests: readonly AttendanceRequest[];
  profile?: ServiceProfile;
  showProfile: boolean;
  mutations: MutationSet;
  onFeedback: Notify;
  refreshAll: (options?: { fresh?: boolean }) => Promise<void>;
}) {
  const [leaveFor, setLeaveFor] = useState<WorkflowRegistration | null>(null);
  const [attendanceFor, setAttendanceFor] = useState<WorkflowRegistration | null>(null);

  return (
    <section id="workflow-records" className="workflow-records">
      <Panel title="我的报名与签到">
        <div className="stack-5">
          {recordsOnly ? (
            <div className="row-2 row-wrap" aria-label="报名记录分类">
              <Button
                variant={recordsView === 'active' ? 'primary' : 'secondary'}
                onClick={() => onRecordsView('active')}
              >
                正在进行
              </Button>
              <Button
                variant={recordsView === 'history' ? 'primary' : 'secondary'}
                onClick={() => onRecordsView('history')}
              >
                历史报名
              </Button>
            </div>
          ) : null}
          {records.map((record) => (
            <RegistrationRecord
              key={record.code}
              record={record}
              onLeave={() => setLeaveFor(record)}
              onAttendance={() => setAttendanceFor(record)}
            />
          ))}
          {records.length ? null : (
            <div className="row-between row-wrap">
              <p>{recordsView === 'history' ? '暂无历史报名记录。' : '暂无正在进行的报名。'}</p>
              <Button variant="secondary" onClick={focusSessionChoices}>
                选择班次
              </Button>
            </div>
          )}
          {showProfile && profile ? (
            <DefinitionList
              rows={[
                ['已入账服务时长', `${profile.serviceHours} 小时`],
                ['培训时长', `${profile.trainingHours} 小时`],
                ['交通时长', `${profile.travelHours} 小时`],
              ]}
            />
          ) : null}
        </div>
      </Panel>
      {leaveFor ? (
        <LeaveDrawer
          key={leaveFor.code}
          record={leaveFor}
          mutations={mutations}
          onFeedback={onFeedback}
          refreshAll={refreshAll}
          onClose={() => setLeaveFor(null)}
        />
      ) : null}
      {attendanceFor ? (
        <AttendanceDrawer
          key={attendanceFor.code}
          record={attendanceFor}
          attendanceRequest={attendanceRequests.find((item) => item.registration_code === attendanceFor.code)}
          mutations={mutations}
          onFeedback={onFeedback}
          refreshAll={refreshAll}
          onClose={() => setAttendanceFor(null)}
        />
      ) : null}
    </section>
  );
}

function RegistrationRecord({
  record,
  onLeave,
  onAttendance,
}: {
  record: WorkflowRegistration;
  onLeave: () => void;
  onAttendance: () => void;
}) {
  const state = registrationPresentation(record);
  const StateIcon = STATE_ICONS[state.symbol] ?? InfoIcon;
  const autoLeave = record.status === '待筛选' || isLegacyHongyangAutoConfirmedRegistration(record);
  const cancellation = record.ordinary ? '申请取消报名' : '申请请假';
  const leaveOpen =
    record.leaveAllowed !== false &&
    LEAVE_EVENT_STATES.includes(record.eventStatus) &&
    LEAVE_RECORD_STATES.includes(record.status) &&
    (!autoLeave || !record.attendanceSubmitted) &&
    record.leaveStatus !== '待审批';
  const attendanceOpen =
    (record.attendanceOpen === true || (record.attendanceOpen === undefined && record.eventStatus === '报名中')) &&
    record.status === '已确认' &&
    record.leaveStatus !== '待审批';
  const hours = record.hours?.hours;

  return (
    <section className="blood-registration" data-status={state.label} data-registration-code={record.code}>
      <div className="blood-registration__heading">
        <h3>{record.eventName}</h3>
        <div className="row-2 row-wrap">
          <Badge tone={state.tone} icon={StateIcon}>
            {state.label}
          </Badge>
          {record.leaveStatus ? (
            <Badge tone="warning" icon={ClockIcon}>
              {`请假${record.leaveStatus}`}
            </Badge>
          ) : null}
        </div>
      </div>
      <ActivityFacts
        items={[
          { label: '服务时间', value: activitySchedule(record.date, record.slot), icon: CalendarIcon },
          { label: '服务点位', value: record.location, icon: PinIcon },
          { label: '服务岗位', value: record.position, icon: UsersIcon },
        ]}
      />
      <div className="blood-registration__journey">
        <ol className="registration-progress" aria-label="报名处理进度">
          {state.steps.map((step, index) => (
            <li
              key={step.text}
              data-done={String(step.done)}
              data-current={String(step.current)}
              aria-current={step.current ? 'step' : undefined}
            >
              <span className="registration-progress__mark" aria-hidden>
                {step.done ? <CheckIcon className="ico ico--sm" /> : String(index + 1)}
              </span>
              <span>{step.text}</span>
              <span className="sr-only">{step.done ? '，已完成' : step.current ? '，当前步骤' : '，未完成'}</span>
            </li>
          ))}
        </ol>
        <p className="blood-registration__hint">{state.hint}</p>
      </div>
      <div className="blood-registration__actions">
        <ParticipationAction title="活动详情" subtitle="参与安排与说明" symbol="file">
          {record.blood ? (
            <BloodRecordDetails record={record} />
          ) : (
            <DefinitionList
              rows={[
                ['报名编号', record.code],
                ['报名结果', record.result || '—'],
                record.category ? ['活动类别', record.category] : null,
                record.region ? ['地区', record.region] : null,
                ['时长录入', record.hours?.label || record.entryStatus || '待录入'],
                hours
                  ? ['核定志愿时长', `${hours.serviceHours} 小时（培训 ${hours.trainingHours}、交通 ${hours.travelHours} 另列）`]
                  : null,
                record.tableHours != null ? ['报名表时长', `${record.tableHours} 小时`] : null,
              ]}
            />
          )}
          {record.eventStatus === '停点' ? (
            <Notice tone="warning">{`本班次已停点：${record.stopReason || '请联系负责人'}。`}</Notice>
          ) : null}
          {record.reason ? <Notice tone="neutral">{record.reason}</Notice> : null}
          {record.remark ? <Notice tone="neutral">{`备注：${record.remark}`}</Notice> : null}
          {record.notes ? <Notice tone="neutral">{record.notes}</Notice> : null}
        </ParticipationAction>
        {leaveOpen ? (
          <div className="blood-registration__transaction">
            <Button variant="secondary" icon={CalendarIcon} onClick={onLeave}>
              {cancellation}
            </Button>
            <p className="t-caption">填写原因</p>
          </div>
        ) : null}
        {attendanceOpen ? (
          record.attendanceSubmitted ? (
            <Notice tone="info">签到已提交。</Notice>
          ) : (
            <div className="blood-registration__transaction">
              <Button variant="secondary" icon={CameraIcon} onClick={onAttendance}>
                现场签到
              </Button>
              <p className="t-caption">上传照片</p>
            </div>
          )
        ) : null}
      </div>
    </section>
  );
}

/** 请假 / 取消报名 — native :105, moved into a guarded Drawer per D9. */
function LeaveDrawer({
  record,
  mutations,
  onFeedback,
  refreshAll,
  onClose,
}: {
  record: WorkflowRegistration;
  mutations: MutationSet;
  onFeedback: Notify;
  refreshAll: (options?: { fresh?: boolean }) => Promise<void>;
  onClose: () => void;
}) {
  const narrow = useMediaQuery('(max-width: 720px)');
  const [controller, setController] = useState<OverlayController | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const reasonRef = useRef<FieldHandle | null>(null);
  const cancellation = record.ordinary ? '申请取消报名' : '申请请假';
  const guard = useDrawerDraft(controller, { isBusy: () => busyRef.current });

  const submit = async () => {
    const control = reasonRef.current?.control;
    const pending = mutations.current;
    if (!control || pending.has(record.code) || !control.reportValidity()) return;
    pending.add(record.code);
    busyRef.current = true;
    setBusy(true);
    try {
      const response = await request<{ result?: { autoApproved?: boolean } }>(`${registrationPath(record.code)}/leave`, {
        method: 'POST',
        body: { reason: control.value },
      });
      if (control) control.value = '';
      onFeedback({
        tone: 'success',
        title: response.result?.autoApproved ? '报名已取消，原因已记录' : '申请已提交，等待负责人审核',
      });
      guard?.markSaved();
      await refreshAll();
      // §11.30: busy must be false before close(), or canLeave() refuses outright.
      busyRef.current = false;
      setBusy(false);
      onClose();
    } catch (error) {
      busyRef.current = false;
      setBusy(false);
      onFeedback(errorFeedback(error as ErrorLike, '申请或记录刷新未完成'));
    } finally {
      pending.delete(record.code);
    }
  };

  const Overlay = narrow ? Sheet : Drawer;
  return (
    <Overlay
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      onController={setController}
      eyebrow={record.eventName}
      title={cancellation}
      description="填写原因"
      width={520}
      footer={
        <>
          <span className="spacer" />
          <Button variant="ghost" onClick={onClose}>
            取消
          </Button>
          <Button variant="primary" loading={busy} onClick={() => void submit()}>
            {cancellation}
          </Button>
        </>
      }
    >
      <div className="stack-4 booking-transaction">
        <Field
          ref={reasonRef}
          label="请假原因"
          name="reason"
          multiline
          rows={3}
          hint="请填写原因。"
          required
          maxLength={500}
        />
      </div>
    </Overlay>
  );
}

/** 现场签到 + 补签说明 — native :96-104 and :106, in one guarded Drawer. */
function AttendanceDrawer({
  record,
  attendanceRequest,
  mutations,
  onFeedback,
  refreshAll,
  onClose,
}: {
  record: WorkflowRegistration;
  attendanceRequest?: AttendanceRequest;
  mutations: MutationSet;
  onFeedback: Notify;
  refreshAll: (options?: { fresh?: boolean }) => Promise<void>;
  onClose: () => void;
}) {
  const narrow = useMediaQuery('(max-width: 720px)');
  const [controller, setController] = useState<OverlayController | null>(null);
  const [busy, setBusy] = useState(false);
  const [requestBusy, setRequestBusy] = useState(false);
  const busyRef = useRef(false);
  const photoRef = useRef<HTMLInputElement | null>(null);
  const requestRef = useRef<FieldHandle | null>(null);
  const guard = useDrawerDraft(controller, { isBusy: () => busyRef.current });

  const submit = async () => {
    const pending = mutations.current;
    if (pending.has(record.code)) return;
    const file = photoRef.current?.files?.[0];
    if (!file) {
      onFeedback({ tone: 'error', title: '请选择 JPEG、PNG 或 WebP 现场照片' });
      return;
    }
    pending.add(record.code);
    busyRef.current = true;
    setBusy(true);
    try {
      const upload = await prepareAttendancePhoto(file);
      await submitPhoto(`${registrationPath(record.code)}/attendance`, upload);
      if (photoRef.current) photoRef.current.value = '';
      onFeedback({ tone: 'success', title: '签到证据已提交，等待管理员核验' });
      guard?.markSaved();
      await refreshAll();
      busyRef.current = false;
      setBusy(false);
      onClose();
    } catch (error) {
      busyRef.current = false;
      setBusy(false);
      onFeedback(errorFeedback(error as ErrorLike, '签到或记录刷新未完成'));
    } finally {
      pending.delete(record.code);
    }
  };

  const submitRequest = useCallback(async () => {
    const control = requestRef.current?.control;
    const reason = control?.value ?? '';
    if (!reason.trim()) return;
    setRequestBusy(true);
    try {
      await request(`${registrationPath(record.code)}/attendance-request`, { method: 'POST', body: { reason } });
      onFeedback({ tone: 'success', title: '补签说明已提交' });
      guard?.markSaved();
      await refreshAll();
    } catch (error) {
      onFeedback(errorFeedback(error as ErrorLike, '补签说明未提交'));
    } finally {
      setRequestBusy(false);
    }
  }, [record.code, onFeedback, guard, refreshAll]);

  const Overlay = narrow ? Sheet : Drawer;
  return (
    <Overlay
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      onController={setController}
      eyebrow={record.eventName}
      title="现场签到"
      description="上传照片"
      width={520}
      footer={
        <>
          <span className="spacer" />
          <Button variant="ghost" onClick={onClose}>
            取消
          </Button>
          <Button variant="primary" icon={CameraIcon} loading={busy} onClick={() => void submit()}>
            提交照片签到
          </Button>
        </>
      }
    >
      <div className="stack-4 booking-transaction">
        {record.blood ? <BloodCheckinGuide /> : null}
        <input
          ref={photoRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aria-label="现场签到照片"
          className="booking-photo-input"
        />
        <div className="stack-2">
          <p className="t-caption">
            {attendanceRequest
              ? `补签说明${attendanceRequest.status === 'pending' ? '待核实' : attendanceRequest.status === 'approved' ? '已核实' : '未通过'}`
              : ''}
          </p>
          <Field
            ref={requestRef}
            label="补签说明"
            name="attendanceRequestReason"
            multiline
            rows={2}
            maxLength={300}
            defaultValue={attendanceRequest?.reason || ''}
          />
          <div>
            <Button
              variant="secondary"
              size="sm"
              loading={requestBusy}
              disabled={attendanceRequest?.status === 'pending'}
              onClick={() => void submitRequest()}
            >
              提交补签说明
            </Button>
          </div>
        </div>
      </div>
    </Overlay>
  );
}