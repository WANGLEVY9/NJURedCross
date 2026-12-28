'use client';

/**
 * 签到核验与时长录入工作区 —— 原生 `pages/activity-service.js`（399 行）。
 *
 * 状态归属：原生那个按引用可变的 `state`（drafts / selected / search / filter / sort /
 * boardSelecting / result）全部收进本组件的 useState，刷新（onSaved → 父级重取数据）不丢。
 * 跨 tab 不保留：冻结契约 `ServiceRecordsProps` 没有 `state` 入口，父级按 tab 重挂本组件，
 * 而原生是两个工作区共用同一个 state 对象。
 *
 * 草稿模型：原生 `state.drafts` 存「七字段扁平值 + version + expectedDigest + dirty」，
 * version（台账 `核对摘要 || 状态`）一变就整条重建、丢弃编辑。这里拆成「由台账派生的基线」
 * 与「按 version 键控的编辑覆盖」两层，语义等价。抽屉里的表单是基线的副本
 * （原生 hoursFields(value) 只把值塞进 input，不回写），所以抽屉内编辑不污染表格草稿。
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactElement, type Ref } from 'react';
import { ArrowUpDown, Bell, Search, X } from 'lucide-react';
import { hoursLocked, hoursReadiness, supportsHoursSubmission } from '@njuredcross/shared/hours-submission';
import { bloodWeekArchived } from '@njuredcross/shared/blood-lifecycle';
import { scheduledSession } from '@njuredcross/shared/schedule-board-layout';
import { createPositionLabels } from '@njuredcross/shared/position-labels';
import { Badge } from '@/components/ui/badge';
import { Button, ButtonLink } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { EmptyState } from '@/components/ui/empty-state';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { SkeletonRows } from '@/components/ui/skeleton';
import { useAsyncRegion } from '@/components/ui/async-region';
import { confirmAction, openDrawer, type OverlayController } from '@/components/ui/overlay';
import { useFlash, type ConsoleFlash } from '@/components/console/flash';
import type { ApiError } from '@/lib/api';
import { DefinitionList } from './activity-bits';
import { ActivityHoursEmbed } from './hours-embed';
import { BloodPhaseBoard } from './blood-phase-board';
import { ServiceRecordTable } from './service-record-table';
import { BULK_FIELD_EMPTY_ERROR, BulkHoursFields, HoursFields, bulkPatch, draftValues, makeHoursDraft, type HoursDraft } from './hours-fields';
import {
  readAttendancePhoto,
  readAttendanceRequests,
  readEventMembers,
  readServiceAttendanceDetail,
  sendAttendanceReminder,
  markBloodAbsence,
  submitAttendanceBatch,
  uploadAttendanceSupplement,
  SERVICE_BATCH_LIMIT,
  type AttendanceBatchItem,
  type AttendanceRequest,
  type BatchOutcome,
  type ServiceAttendanceDetail,
  type ServiceMember,
  type ServiceMembersPayload,
} from './registry-api';
import {
  attendanceBlockReason,
  attendanceEvidenceState,
  entryValues,
  generatedBloodOf,
  hoursValuesError,
  ledgerTone,
  matchesServiceContext,
  matchesServiceFilter,
  parseConfig,
  serviceSession,
  serviceStatus,
  text,
  type HoursValueKey,
  type HoursValues,
  type ServiceContext,
  type ServiceEvent,
  type ServiceLedgerRow,
  type ServiceRegistrationRow,
} from './service-state';
import { useUncertainAction } from './uncertain-action';
import type { HoursHandle, ServiceHandle, ServiceRecordRow, ServiceRecordsProps } from './service-contract';

type Notify = (flash: ConsoleFlash) => void;

/** openDrawer 同步返回 controller，但 body 元素先构造，所以用持有器回填。 */
interface Holder {
  current: OverlayController | null;
}

const FAILURE_HINT = '请稍后重试，或联系平台管理员。';

/** core/toast.js:141-147 的 reportError：AbortError 静默，离线换标题。 */
function reportFailure(notify: Notify, error: unknown, fallbackTitle: string): void {
  const failure = error as ApiError;
  if (failure?.name === 'AbortError') return;
  notify({
    tone: 'error',
    title: failure?.isOffline ? '网络连接中断' : fallbackTitle,
    message: (error as Error)?.message || FAILURE_HINT,
  });
}

/** activity-service.js:92-97，逐字。 */
function memberLabel(member: ServiceMember | undefined): string {
  const center = member?.center ?? '';
  if (center === '主席团 / 指导组') return '主席团成员';
  if (center === '苏州') return '苏州分部';
  if (['生命中心', '博爱中心', '综事中心'].includes(center)) return center;
  return !member || member.membership === 'unknown' ? '待确认' : '志愿者';
}

/** activity-service.js:308，逐字：空值 '未记录'，无效日期原样显示。 */
function timeLabel(value: string | undefined): string {
  if (!value) return '未记录';
  const parsed = new Date(value);
  return parsed.toString() === 'Invalid Date' ? value : parsed.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });
}

/** 手机卡的 hours 是数值投影；空串/非法值落 null，由 `?? 0` 兜底。 */
function hourNumber(value: string): number | null {
  const raw = value.trim();
  if (!raw) return null;
  const numeric = Number(raw);
  return Number.isFinite(numeric) ? numeric : null;
}

/* ------------------------------------------------------------------ *
 *  签到凭证照片预处理 —— portal/attendance-photo.js 的域内重写
 *  （portal 页面模块不可转发）
 * ------------------------------------------------------------------ */

const MAX_UPLOAD = 4 * 1024 * 1024;
const MAX_SOURCE = 20 * 1024 * 1024;
const MAX_EDGE = 2400;

const invalidPhoto = (): Error => new Error('无法读取这张照片，请在相册中导出为 JPEG，或截图后重新选择上传。');

interface DecodedPhoto {
  image: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}

async function decodePhoto(file: Blob): Promise<DecodedPhoto> {
  if (typeof createImageBitmap === 'function') {
    try {
      const image = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { image, width: image.width, height: image.height, release: () => image.close() };
    } catch {
      // Older Safari falls back to the image element below.
    }
  }
  const url = URL.createObjectURL(file);
  const image = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(invalidPhoto()), 10000);
      image.onload = () => {
        clearTimeout(timer);
        resolve();
      };
      image.onerror = () => {
        clearTimeout(timer);
        reject(invalidPhoto());
      };
      image.src = url;
    });
    return {
      image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      release: () => {
        image.src = '';
        URL.revokeObjectURL(url);
      },
    };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

/** 解码成功后统一归一化为静态 JPEG，再交给服务端严格校验。 */
async function prepareAttendancePhoto(file: File): Promise<Blob> {
  if (!file.size || (file.type && !['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(file.type))) throw invalidPhoto();
  if (file.size > MAX_SOURCE) throw new Error('原照片超过20MB，请在相册中压缩或截图后上传。');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isJpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  const isPng = bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte);
  const ascii = (offset: number, length: number): string => String.fromCharCode(...bytes.subarray(offset, offset + length));
  const isWebp = ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP';
  if (!isJpeg && !isPng && !isWebp) throw invalidPhoto();
  if (isPng) {
    const view = new DataView(bytes.buffer);
    for (let offset = 8; offset + 12 <= bytes.length; ) {
      const length = view.getUint32(offset);
      if (ascii(offset + 4, 4) === 'acTL') throw new Error('签到照片需为静态图片，请选择单张照片或截图。');
      if (length > bytes.length - offset - 12) throw invalidPhoto();
      offset += length + 12;
    }
  }
  if (isWebp && ascii(12, 4) === 'VP8X' && bytes[20] & 2) throw new Error('签到照片需为静态图片，请选择单张照片或截图。');
  let decoded: DecodedPhoto | undefined;
  try {
    decoded = await decodePhoto(file);
    const { width, height, image } = decoded;
    if (!width || !height || width * height > 50_000_000 || Math.max(width, height) > 16000) throw invalidPhoto();
    const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw invalidPhoto();
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const result = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    canvas.width = canvas.height = 0;
    if (!result || result.size > MAX_UPLOAD) throw new Error('照片处理后仍超过4MB，请截图或缩小图片后上传。');
    return result;
  } catch (error) {
    throw error instanceof Error ? error : invalidPhoto();
  } finally {
    decoded?.release();
  }
}

/* ------------------------------------------------------------------ *
 *  记录搜索 —— ui/search-field.js：180ms 防抖 + 输入法合成 + 回车立即提交
 * ------------------------------------------------------------------ */

function RecordSearch({ value, onChange, focusRef }: { value: string; onChange: (next: string) => void; focusRef: { current: HTMLInputElement | null } }): ReactElement {
  const [draft, setDraft] = useState(value);
  const timer = useRef<number | null>(null);
  const composing = useRef(false);
  const emit = useRef(onChange);

  useEffect(() => {
    emit.current = onChange;
  }, [onChange]);

  // 外部「清除筛选」把 value 归零时，输入框也要跟着清空。
  useEffect(() => {
    setDraft(value);
  }, [value]);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  const schedule = (next: string) => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => emit.current(next), 180);
  };

  const commit = (next: string) => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    emit.current(next);
  };

  return (
    <div className="service-search-field relative flex min-w-0 items-center">
      <Search aria-hidden className="pointer-events-none absolute left-3 size-4 text-faint" />
      <input
        ref={(node) => {
          focusRef.current = node;
        }}
        type="search"
        value={draft}
        placeholder="姓名、学号或岗位"
        aria-label="记录搜索"
        autoComplete="off"
        className="h-10 w-full rounded-control border border-line bg-surface-raised pl-9 pr-8 font-ui text-secondary text-ink placeholder:text-faint hover:border-line-hover focus:border-line-accent focus:outline-none focus-visible:ring-3 focus-visible:ring-accent-ring"
        onChange={(event) => {
          const next = event.target.value;
          setDraft(next);
          if (!composing.current) schedule(next);
        }}
        onCompositionStart={() => {
          composing.current = true;
          if (timer.current !== null) window.clearTimeout(timer.current);
        }}
        onCompositionEnd={(event) => {
          composing.current = false;
          schedule(event.currentTarget.value);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !composing.current) commit(event.currentTarget.value);
        }}
      />
      {draft ? (
        <Button
          variant="ghost"
          size="sm"
          className="absolute right-1 size-7 px-0"
          aria-label="清除搜索"
          onClick={() => {
            setDraft('');
            commit('');
            focusRef.current?.focus();
          }}
        >
          <X aria-hidden className="size-3.5" />
        </Button>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ *
 *  签到照片 —— 受权二进制端点，必须走 requestBlob，不能裸 URL
 * ------------------------------------------------------------------ */

function AttendancePhoto({ registrationId }: { registrationId: string }): ReactElement {
  const [failed, setFailed] = useState(false);
  const retry = useRef(0);
  const load = useCallback(async () => {
    const { blob } = await readAttendancePhoto(registrationId, retry.current || undefined);
    return URL.createObjectURL(blob);
  }, [registrationId]);
  const { data, error, loading, loaded, reload } = useAsyncRegion<string>({ load });

  useEffect(() => {
    if (!data) return;
    return () => URL.revokeObjectURL(data);
  }, [data]);

  const retryNow = () => {
    retry.current = Date.now();
    setFailed(false);
    void reload();
  };

  if (loading && !loaded) return <SkeletonRows count={1} />;
  if (error || failed || !data) {
    return (
      <div className="stack-2">
        <Notice tone="warning">照片暂时无法加载。</Notice>
        <Button onClick={retryNow}>重新加载照片</Button>
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- objectURL 来自受权二进制端点，next/image 会改写 URL 并丢失鉴权语义
    <img className="service-evidence" src={data} alt="本次活动签到凭证" onError={() => setFailed(true)} />
  );
}

/* ------------------------------------------------------------------ *
 *  登记未到场（嵌套抽屉）—— activity-service.js:293-294
 * ------------------------------------------------------------------ */

function AbsenceReasonForm({ holder, onSubmit }: { holder: Holder; onSubmit: (reason: string) => Promise<boolean> }): ReactElement {
  const [controller, setController] = useState<OverlayController | null>(null);
  const [reason, setReason] = useState('');
  const field = useRef<FieldHandle | null>(null);

  useEffect(() => {
    setController(holder.current);
  }, [holder]);

  useEffect(() => {
    controller?.setFooter(
      <Button
        variant="primary"
        onClick={async () => {
          const control = field.current?.control;
          if (!control || !control.reportValidity()) return;
          if (await onSubmit(reason)) await controller.close();
        }}
      >
        确认未到场
      </Button>,
    );
  }, [controller, onSubmit, reason]);

  return <Field ref={field} name="bloodAbsenceReason" label="未到场说明" required multiline rows={4} maxLength={500} value={reason} onInput={(event) => setReason(event.target.value)} />;
}

/* ------------------------------------------------------------------ *
 *  签到详情抽屉 —— activity-service.js:251-320
 * ------------------------------------------------------------------ */

interface AttendanceDrawerProps {
  registration: ServiceRegistrationRow;
  event: ServiceEvent;
  session: ServiceContext;
  positionLabel: string;
  member: ServiceMember | undefined;
  enabled: boolean;
  manual: boolean;
  initial: HoursDraft;
  expectedDigest: string | undefined;
  showSupplement: boolean;
  showAbsence: boolean;
  absenceMarked: boolean;
  loadDetail: () => Promise<ServiceAttendanceDetail>;
  notify: Notify;
  onSaved: () => void | Promise<void>;
  onSubmitted: (id: string) => void;
  holder: Holder;
}

function AttendanceDrawerBody({
  registration,
  event,
  session,
  positionLabel,
  member,
  enabled,
  manual,
  initial,
  expectedDigest,
  showSupplement,
  showAbsence,
  absenceMarked,
  loadDetail,
  notify,
  onSaved,
  onSubmitted,
  holder,
}: AttendanceDrawerProps): ReactElement {
  const [controller, setController] = useState<OverlayController | null>(null);
  const [form, setForm] = useState<HoursDraft>(initial);
  const [reason, setReason] = useState('');
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const reasonField = useRef<FieldHandle | null>(null);
  const photo = useRef<HTMLInputElement | null>(null);
  const done = useRef(false);
  // 守卫读 ref 而不是闭包：setState 不会同步更新已注册的守卫，busy 必须先落 ref 再 close()。
  const savingRef = useRef(false);

  useEffect(() => {
    setController(holder.current);
  }, [holder]);

  const detail = useAsyncRegion<ServiceAttendanceDetail>({ load: loadDetail });

  const close = useCallback(async () => {
    await controller?.close();
  }, [controller]);

  const canLeave = useCallback(async () => {
    if (savingRef.current) return false;
    if (done.current) return true;
    if (JSON.stringify(draftValues(form)) === JSON.stringify(draftValues(initial)) && !reason.trim()) return true;
    return (await confirmAction({ title: '放弃未提交的服务信息？', confirmLabel: '放弃修改' })) === true && !savingRef.current;
  }, [form, initial, reason]);

  useEffect(() => {
    if (!controller) return;
    controller.setCloseGuard(canLeave);
    return () => controller.setCloseGuard(null);
  }, [controller, canLeave]);

  const beginSaving = () => {
    savingRef.current = true;
    setSaving(true);
  };

  const endSaving = () => {
    savingRef.current = false;
    setSaving(false);
  };

  const submit = useCallback(async () => {
    if (savingRef.current || !enabled || !checked) return;
    const invalid = hoursValuesError(draftValues(form));
    if (invalid) {
      setFormError(invalid);
      return;
    }
    if (manual) {
      const control = reasonField.current?.control;
      if (!control || !control.reportValidity()) return;
    }
    setFormError(null);
    setFeedback(null);
    beginSaving();
    const hours: Record<string, string> = { ...draftValues(form) };
    if (expectedDigest !== undefined) hours.expectedDigest = expectedDigest;
    const item: AttendanceBatchItem = { id: registration._id, hours };
    if (manual) item.attendanceConfirmation = { confirmed: true, reason };
    try {
      const out = await submitAttendanceBatch(event._id, [item]);
      const result = out.results.find((row) => row.id === registration._id);
      if (!result?.ok) {
        setFeedback(result?.message || '未完成，请核对记录后重试');
        return;
      }
      onSubmitted(registration._id);
      done.current = true;
      endSaving();
      await close();
      notify({
        tone: 'success',
        title: supportsHoursSubmission(event) ? '签到及实际时长已保存，请完整处理名单后提交整份时长表' : '签到及实际时长已提交，等待复核',
      });
      await onSaved();
    } catch (error) {
      setFeedback((error as Error)?.message || '提交未完成，输入已保留；请核对最新状态后重试');
    } finally {
      endSaving();
    }
  }, [checked, close, enabled, event, expectedDigest, form, manual, notify, onSaved, onSubmitted, reason, registration._id]);

  useEffect(() => {
    if (!enabled) {
      controller?.setFooter(null);
      return;
    }
    controller?.setFooter(
      <Button variant="primary" loading={saving} disabled={!checked || saving} onClick={() => void submit()}>
        确认签到并录入时长
      </Button>,
    );
  }, [checked, controller, enabled, saving, submit]);

  const uploadSupplement = async () => {
    if (savingRef.current) return;
    const file = photo.current?.files?.[0];
    if (!file) {
      notify({ tone: 'warning', title: '请选择现场签到或纸质签到凭证照片' });
      return;
    }
    beginSaving();
    try {
      const prepared = await prepareAttendancePhoto(file);
      await uploadAttendanceSupplement(registration._id, prepared);
      done.current = true;
      endSaving();
      await close();
      notify({ tone: 'success', title: '签到凭证已保存，请重新打开核验并录入实际时长' });
      await onSaved();
    } catch (error) {
      reportFailure(notify, error, '签到凭证未确认保存，请刷新核对');
    } finally {
      endSaving();
    }
  };

  const toggleAbsence = async () => {
    if (savingRef.current) return;
    if (absenceMarked) {
      beginSaving();
      try {
        await markBloodAbsence(registration._id, null);
        done.current = true;
        endSaving();
        await close();
        await onSaved();
      } catch (error) {
        reportFailure(notify, error, '未到场标记未确认保存');
      } finally {
        endSaving();
      }
      return;
    }
    const nested: Holder = { current: null };
    nested.current = openDrawer({
      title: '登记未到场',
      body: (
        <AbsenceReasonForm
          holder={nested}
          onSubmit={async (value) => {
            try {
              await markBloodAbsence(registration._id, value);
              done.current = true;
              await close();
              await onSaved();
              return true;
            } catch (error) {
              reportFailure(notify, error, '未到场标记未确认保存');
              return false;
            }
          }}
        />
      ),
    });
  };

  const data = detail.data;

  return (
    <div className="field-inspector blood-attendance-inspector stack-4">
      <div className="attendance-inspector-section stack-3">
        {detail.loading && !detail.loaded ? <Notice tone="neutral">正在读取签到记录…</Notice> : null}
        {detail.error ? <Notice tone="warning">{detail.error.message || '签到记录加载失败，请重新打开核对。'}</Notice> : null}
        {data ? (
          <>
            <h3 className="t-h3">签到记录</h3>
            <DefinitionList
              items={[
                ['学号', data.studentId],
                ['院系', registration['院系'] || '未填写'],
                ['部门', member?.department || '待确认'],
                ['红会身份', memberLabel(member)],
                ['急救证', member?.certificate || '未记录'],
                ['岗位', `${positionLabel} · ${registration['岗位'] || session.position || '未填写'}`],
                ['凭证提交时间', timeLabel(data.submittedAt)],
                ['管理员核验', data.verified ? `${data.verified.by} · ${timeLabel(data.verified.at)}` : '尚未核验'],
                ['核验说明', data.verified?.note || '暂无'],
              ]}
            />
            {data.hasPhoto ? (
              <>
                <h3 className="t-h3">本次提交的签到照片</h3>
                <AttendancePhoto registrationId={registration._id} />
              </>
            ) : null}
            <h3 className="t-h3">旧签到表关联记录</h3>
            {data.legacy.length ? null : (
              <p className="t-caption">未找到可唯一关联的旧表签到记录。请按姓名、学号、活动、日期、时段和岗位在原表核对。</p>
            )}
            {data.legacy.map((record, index) => (
              <div className="stack-3" key={`${record.time}-${index}`}>
                <DefinitionList
                  items={[
                    ['活动时间', timeLabel(record.time)],
                    ['提交时间', timeLabel(record.submittedAt)],
                    ['备注', record.note || '无'],
                    ['原表核对状态', record.status || '未记录'],
                  ]}
                />
                {record.photos.map((url, photoIndex) => (
                  <ButtonLink key={url} href={url} target="_blank" rel="noopener noreferrer" variant="secondary">
                    {`打开原表照片 ${photoIndex + 1}`}
                  </ButtonLink>
                ))}
              </div>
            ))}
            {data.warnings.map((warning) => (
              <Notice tone="warning" key={warning}>
                {warning}
              </Notice>
            ))}
            <p className="t-caption">原表照片可能需要登录 NJUTable。</p>
          </>
        ) : null}
      </div>

      {showSupplement || showAbsence ? (
        <section className="attendance-inspector-section stack-3">
          {showSupplement ? (
            <>
              <h3 className="t-h3">上传签到凭证</h3>
              <p className="t-caption">核对同学实际到场后，上传现场照片或纸质签到凭证。</p>
              <input
                ref={photo}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                aria-label="签到凭证照片"
                disabled={saving}
                className="w-full rounded-control border border-dashed border-line p-3 font-ui text-secondary"
              />
              <Button variant="secondary" loading={saving} disabled={saving} onClick={() => void uploadSupplement()}>
                上传签到凭证
              </Button>
            </>
          ) : null}
          {showAbsence ? (
            <Button variant="ghost" disabled={saving} onClick={() => void toggleAbsence()}>
              {absenceMarked ? '取消未到场标记' : '登记未到场'}
            </Button>
          ) : null}
        </section>
      ) : null}

      {enabled ? (
        <section className="attendance-inspector-section stack-3">
          <h3 className="t-h3">{manual ? '核实到场与负责人初审' : '实际服务信息'}</h3>
          {manual ? <Notice tone="neutral">没有线上签到记录，请核实实际到场并填写说明。</Notice> : null}
          <HoursFields draft={form} onChange={setForm} disabled={saving} error={formError} namePrefix={`attendance-${registration._id}`} />
          {manual ? (
            <Field
              ref={reasonField}
              name="attendanceConfirmationReason"
              label="到场核实说明"
              required
              multiline
              rows={4}
              maxLength={400}
              placeholder="说明如何确认本人实际到场与服务，例如现场核实、值班医生确认。"
              disabled={saving}
              value={reason}
              onInput={(event) => setReason(event.target.value)}
            />
          ) : null}
          <Checkbox
            label={manual ? '本人已核实该同学实际到场，确认初审信息真实' : '已核对签到依据与实际到场情况'}
            checked={checked}
            disabled={saving}
            onCheckedChange={(next) => setChecked(next === true)}
          />
          <Notice tone="neutral">
            {supportsHoursSubmission(event) ? '先保存本人的实际时长，完整处理名单后再提交整份时长表。' : '提交后进入待复核。'}
          </Notice>
          <div aria-live="polite">{feedback ? <Notice tone="warning">{feedback}</Notice> : null}</div>
        </section>
      ) : (
        <DefinitionList
          items={[
            ['服务时长', initial.values.serviceHours],
            ['培训时长', initial.values.trainingHours],
            ['交通时长', initial.values.travelHours],
            ['具体工作地点', initial.values.location],
            ['正式工作日期', initial.values.dates],
            ['工作内容', initial.values.work],
            ['备注', initial.values.remark || '无'],
          ]}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ *
 *  批量初审确认抽屉 —— activity-service.js:224-235
 * ------------------------------------------------------------------ */

interface ManualBatchProps {
  items: AttendanceBatchItem[];
  manualIds: Set<string>;
  registrations: readonly ServiceRegistrationRow[];
  requests: readonly AttendanceRequest[];
  onCommit: (items: AttendanceBatchItem[]) => Promise<void>;
  holder: Holder;
}

function ManualBatchDrawerBody({ items, manualIds, registrations, requests, onCommit, holder }: ManualBatchProps): ReactElement {
  const [controller, setController] = useState<OverlayController | null>(null);
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const reasonField = useRef<FieldHandle | null>(null);

  useEffect(() => {
    setController(holder.current);
  }, [holder]);

  const requestByCode = new Map(requests.map((request) => [request.registration_code, request]));

  useEffect(() => {
    controller?.setFooter(
      <Button
        variant="primary"
        disabled={!confirmed}
        onClick={async () => {
          const control = reasonField.current?.control;
          if (!confirmed || !control || !control.reportValidity()) return;
          const final = items.map((item) => (manualIds.has(item.id) ? { ...item, attendanceConfirmation: { confirmed: true as const, reason } } : item));
          await controller.close();
          await onCommit(final);
        }}
      >
        {`确认初审通过 ${items.length} 人`}
      </Button>,
    );
  }, [confirmed, controller, items, manualIds, onCommit, reason]);

  return (
    <div className="stack-4">
      <Notice tone="warning">{`本次初审 ${items.length} 人，其中 ${manualIds.size} 人没有线上签到凭证。请逐一核实到场。`}</Notice>
      <ul className="stack-2 list-disc pl-5">
        {items.map((item) => {
          const person = registrations.find((row) => row._id === item.id);
          const application = requestByCode.get(person?.['报名ID'] ?? '');
          return (
            <li key={item.id}>
              <span>{person?.['姓名']}</span>
              {application ? <p className="t-caption">{`补签说明：${application.reason}`}</p> : null}
            </li>
          );
        })}
      </ul>
      <Field
        ref={reasonField}
        name="batchConfirmationReason"
        label="到场核实说明"
        required
        multiline
        rows={4}
        maxLength={400}
        placeholder="说明如何确认所选同学实际到场并完成服务。"
        value={reason}
        onInput={(event) => setReason(event.target.value)}
      />
      <Checkbox label="本人已逐一核实所选同学实际到场，确认初审信息真实" checked={confirmed} onCheckedChange={(next) => setConfirmed(next === true)} />
    </div>
  );
}

/* ------------------------------------------------------------------ *
 *  批量修改抽屉 —— activity-service.js:321-332
 * ------------------------------------------------------------------ */

/** 只校验勾选字段：其余键填合法占位，让 hoursValuesError 单独暴露该键的错误。 */
const VALID_HOURS: HoursValues = { location: '—', dates: '—', trainingHours: '0', travelHours: '0', serviceHours: '0', work: '—', remark: '' };

function BulkEditDrawerBody({ initial, onApply, holder }: { initial: HoursDraft; onApply: (patch: Partial<HoursValues>) => void; holder: Holder }): ReactElement {
  const [controller, setController] = useState<OverlayController | null>(null);
  const [draft, setDraft] = useState<HoursDraft>(initial);
  const [enabled, setEnabled] = useState<HoursValueKey[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setController(holder.current);
  }, [holder]);

  useEffect(() => {
    controller?.setFooter(
      <Button
        variant="primary"
        onClick={async () => {
          if (!enabled.length) {
            setError(BULK_FIELD_EMPTY_ERROR);
            return;
          }
          const values = draftValues(draft);
          for (const key of enabled) {
            const invalid = hoursValuesError({ ...VALID_HOURS, [key]: values[key] });
            if (invalid) {
              setError(invalid);
              return;
            }
          }
          setError(null);
          await controller.close();
          onApply(bulkPatch(enabled, draft));
        }}
      >
        应用到所选名单
      </Button>,
    );
  }, [controller, draft, enabled, onApply]);

  return <BulkHoursFields draft={draft} onChange={setDraft} enabled={enabled} onEnabledChange={setEnabled} error={error} namePrefix="service-bulk" />;
}

/* ------------------------------------------------------------------ *
 *  工作区本体
 * ------------------------------------------------------------------ */

interface DraftEdit {
  version: string;
  values: Partial<HoursValues>;
}

const TABLE_COLUMNS = ['姓名', '场次 / 岗位', '学号', '签到依据', '服务时长', '培训时长', '交通时长', '志愿者工作内容', '状态', '操作'];
const COLUMN_WIDTHS = ['w-[44px]', 'w-[84px]', 'w-[196px]', 'w-[132px]', 'w-[176px]', 'w-[96px]', 'w-[96px]', 'w-[96px]', 'w-[210px]', 'w-[92px]', 'w-[148px]'];
const HOUR_KEYS = [
  { key: 'serviceHours', label: '服务时长' },
  { key: 'trainingHours', label: '培训时长' },
  { key: 'travelHours', label: '交通时长' },
] as const;

const HOUR_INPUT =
  'service-hour-input h-9 w-full rounded-control border border-line bg-surface-raised px-2 text-center font-data tabular-nums text-secondary text-ink focus:border-line-accent focus:outline-none focus-visible:ring-3 focus-visible:ring-accent-ring disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-muted';

const WORK_INPUT =
  'service-work-input w-full rounded-control border border-line bg-surface-raised px-2 py-1 font-ui text-secondary text-ink focus:border-line-accent focus:outline-none focus-visible:ring-3 focus-visible:ring-accent-ring disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-muted';

function ServiceWorkspace({ event, events = [event], registrations, ledger, onSaved, onNavigate, bloodBoard, ref }: ServiceRecordsProps & { ref?: Ref<ServiceHandle> }): ReactElement {
  const { notify } = useFlash();
  const board = bloodBoard;
  const boardView = board?.view === 'board';

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState(board ? 'all' : 'todo');
  const [registrationStatus, setRegistrationStatus] = useState('ready');
  const [date, setDate] = useState('');
  const [position, setPosition] = useState('');
  const [sessionFilter, setSessionFilter] = useState('');
  const [sort, setSort] = useState('time');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [boardSelecting, setBoardSelecting] = useState(false);
  const [boardScrollLeft, setBoardScrollLeft] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [edits, setEdits] = useState<Map<string, DraftEdit>>(() => new Map());
  const [submitted, setSubmitted] = useState<Set<string>>(() => new Set());
  const [result, setResult] = useState<BatchOutcome | null>(null);
  const [reminding, setReminding] = useState<Set<string>>(() => new Set());
  const [now, setNow] = useState(() => Date.now());

  const root = useRef<HTMLElement | null>(null);
  const searchInput = useRef<HTMLInputElement | null>(null);
  const detailCache = useRef(new Map<string, Promise<ServiceAttendanceDetail>>());
  const busyRef = useRef(false);

  const { run: runBatch, busy, uncertain, confirmLabel: batchConfirmLabel } = useUncertainAction<AttendanceBatchItem[]>({
    confirmLabel: '确认签到并录入',
    uncertainTitle: '确认签到并录入未完成',
    uncertainMessage: '未完成记录可能已核验签到，请按原因核对时长状态。',
  });

  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  // 原生每次重建工作区都重置 submitted（它是实例局部量），并重新读时钟。
  useEffect(() => {
    setNow(Date.now());
    setSubmitted(new Set());
  }, [registrations, ledger, event]);

  // 献血「登记未到场」窗口按配置结束时间开启；渲染期不能读时钟，所以每分钟采样一次。
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  const loadMembers = useCallback(() => readEventMembers(event._id), [event._id]);
  const members = useAsyncRegion<ServiceMembersPayload>({ load: loadMembers });
  const memberById = new Map((members.data?.people ?? []).map((person) => [person.id, person]));

  const positionLabels = createPositionLabels({ event, events, registrations });
  const ledgerByRegistration = new Map(ledger.map((row) => [row['报名行ID'], row]));
  const locked = hoursLocked(event) || (event['状态'] === '已结束' && supportsHoursSubmission(event));

  const actualEventOf = (registration: ServiceRegistrationRow): ServiceEvent => events.find((row) => row['活动ID'] === registration['活动ID']) || event;
  const sessionFor = (registration: ServiceRegistrationRow): ServiceContext => serviceSession(registration, events, event);
  const ownLedger = (registration: ServiceRegistrationRow): ServiceLedgerRow | undefined => ledgerByRegistration.get(registration._id);
  const positionOf = (registration: ServiceRegistrationRow): string => positionLabels.labelFor(registration);
  const versionOf = (id: string): string => {
    const entry = ledger.find((row) => row['报名行ID'] === id);
    return entry?.['核对摘要'] || entry?.['状态'] || '';
  };

  const blockReason = (registration: ServiceRegistrationRow, entry: ServiceLedgerRow | undefined): string => {
    if (event.bloodAbsences?.[registration._id]) return '已登记未到场，核对后可取消标记。';
    if (locked) return '整份时长表已提交或活动已结束，当前只读。';
    if (event.hoursSubmission?.absences?.[registration._id]) return '已标记缺席，请先取消缺席。';
    return attendanceBlockReason(registration, entry, sessionFor(registration).blood, { draft: !!event.hoursSubmission && !locked });
  };

  const eligible = (registration: ServiceRegistrationRow, manual = true): boolean => {
    const actual = actualEventOf(registration);
    if (scheduledSession(actual)) {
      const config = parseConfig(actual) as { bloodWeekArchive?: unknown; ordinary?: { start?: string } };
      if (config.bloodWeekArchive || now < Date.parse(config.ordinary?.start ?? '')) return false;
    }
    const reason = blockReason(registration, ownLedger(registration));
    return !submitted.has(registration._id) && (!reason || (manual && generatedBloodOf(actual) && reason === '等待参与者提交签到照片。'));
  };

  const draftOf = (registration: ServiceRegistrationRow) => {
    const entry = ownLedger(registration);
    const version = entry?.['核对摘要'] || entry?.['状态'] || '';
    const base = entryValues(entry, registration, actualEventOf(registration));
    const edit = edits.get(registration._id);
    const live = edit && edit.version === version ? edit.values : null;
    return { version, expectedDigest: entry?.['核对摘要'], values: live ? { ...base, ...live } : base, dirty: Boolean(live) };
  };

  const recordEdit = (id: string, patch: Partial<HoursValues>) => {
    const version = versionOf(id);
    setEdits((previous) => {
      const next = new Map(previous);
      const existing = next.get(id);
      next.set(id, { version, values: { ...(existing && existing.version === version ? existing.values : {}), ...patch } });
      return next;
    });
  };

  const sorted = (rows: readonly ServiceRegistrationRow[]): ServiceRegistrationRow[] => {
    const direction = sortDirection === 'desc' ? -1 : 1;
    return [...rows].sort((a, b) =>
      direction *
      (sort === 'name'
        ? text(a['姓名']).localeCompare(text(b['姓名']), 'zh-CN')
        : sort === 'id'
          ? text(a['学号']).localeCompare(text(b['学号']))
          : String(a['创建时间'] || '').localeCompare(String(b['创建时间'] || ''))),
    );
  };

  const matches = (registration: ServiceRegistrationRow, entry: ServiceLedgerRow | undefined): boolean => {
    const query = search.trim().toLowerCase();
    const member = memberById.get(registration._id);
    const haystack = `${registration['姓名']} ${registration['学号']} ${registration['岗位'] || ''} ${positionOf(registration)} ${member?.department || ''}`.toLowerCase();
    const matchesWork = matchesServiceFilter(filter, entry, false, { returnedSheet: event.hoursSubmission?.phase === 'returned' });
    const processed = registration['请假状态'] === '已批准' || event.hoursSubmission?.absences?.[registration._id] || event.bloodAbsences?.[registration._id];
    return (
      (!query || haystack.includes(query)) &&
      matchesWork &&
      (filter !== 'todo' || !processed) &&
      matchesServiceContext({ date, position, session: sessionFilter, registrationStatus }, sessionFor(registration), registration)
    );
  };

  const rows = sorted(registrations).filter((row) => matches(row, ownLedger(row)));
  const visible = rows.map((row) => ({ id: row._id, enabled: eligible(row) }));
  const selectable = visible.filter((item) => item.enabled);
  const currentIds = new Set(selectable.map((item) => item.id));
  // 原生 renderTable() 每次重绘都把不在当前可核验集合里的选择永久删除。
  // 依赖用 id 串而不是 Set：集合字面量每次重绘都是新对象，会把 effect 变成每帧执行。
  const selectableKey = selectable.map((item) => item.id).join('|');
  useEffect(() => {
    const ids = new Set(selectableKey ? selectableKey.split('|') : []);
    setSelected((previous) => {
      const next = new Set([...previous].filter((id) => ids.has(id)));
      return next.size === previous.size ? previous : next;
    });
  }, [selectableKey]);

  const allSelected = selectable.length > 0 && selectable.every((item) => selected.has(item.id));
  const someSelected = selectable.some((item) => selected.has(item.id)) && !allSelected;
  const selectedText = `筛选结果 ${visible.length} 条 · 可核验 ${selectable.length} 条 · 已选 ${selected.size} 条`;

  const contexts = registrations.map(sessionFor);
  const optionsOf = (key: 'date' | 'position'): { value: string; label: string }[] =>
    [...new Set(contexts.map((row) => row[key]).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, 'zh-CN'))
      .map((value) => ({ value, label: value }));
  const dateOptions = optionsOf('date');
  const positionOptions = optionsOf('position');
  const sessionOptions = [...new Map(contexts.map((row) => [row.id, { value: row.id, label: `${row.date} ${row.slot} ${row.location}` }])).values()];
  const registrationOptions = [
    { value: 'ready', label: '已确认 / 已签到' },
    { value: 'all', label: '全部报名状态' },
    ...[...new Set(['已确认', '已签到', '待筛选', ...registrations.map((row) => row['报名状态']).filter(Boolean)])].map((value) => ({
      value: text(value),
      label: value === '待筛选' ? '待审批（不能签到）' : text(value),
    })),
  ];

  const pendingCount = hoursReadiness([...registrations], [...ledger], event.hoursSubmission || { absences: event.bloodAbsences }).pending.length;
  const pendingLedger = ledger.filter((row) => row['状态'] === '待批准').length;
  const approvedLedger = ledger.filter((row) => ['已批准', '已入账'].includes(text(row['状态']))).length;

  const loadAttendanceDetail = useCallback((registration: ServiceRegistrationRow) => {
    const id = registration._id;
    const cached = detailCache.current.get(id);
    if (cached) return cached;
    const pending = readServiceAttendanceDetail(id).catch((error: unknown) => {
      detailCache.current.delete(id);
      throw error;
    });
    detailCache.current.set(id, pending);
    return pending;
  }, []);

  const forgetDraft = useCallback((id: string) => {
    setSubmitted((previous) => new Set([...previous, id]));
    setSelected((previous) => {
      const next = new Set(previous);
      next.delete(id);
      return next;
    });
    setEdits((previous) => {
      const next = new Map(previous);
      next.delete(id);
      return next;
    });
  }, []);

  const submitBatch = useCallback(
    async (items: AttendanceBatchItem[]) => {
      if (busyRef.current) return;
      await runBatch(
        () => items,
        async (payload) => {
          const outcome = await submitAttendanceBatch(event._id, payload);
          setResult(outcome);
          for (const row of outcome.results) if (row.ok) forgetDraft(row.id);
          await onSaved();
        },
      );
    },
    [event._id, forgetDraft, onSaved, runBatch],
  );

  const attendanceContext = (registration: ServiceRegistrationRow): Omit<AttendanceDrawerProps, 'holder'> => {
    const actual = actualEventOf(registration);
    const session = sessionFor(registration);
    const entry = ownLedger(registration);
    const draft = draftOf(registration);
    const config = parseConfig(actual) as { blood?: { end?: string }; ordinary?: { end?: string } };
    return {
      registration,
      event,
      session,
      positionLabel: positionOf(registration),
      member: memberById.get(registration._id),
      enabled: eligible(registration, true),
      manual: generatedBloodOf(actual) && registration['报名状态'] === '已确认' && !registration['签到照片ID'],
      initial: makeHoursDraft(draft.values),
      expectedDigest: draft.expectedDigest,
      showSupplement:
        generatedBloodOf(actual) &&
        !bloodWeekArchived(event) &&
        !locked &&
        registration['报名状态'] === '已确认' &&
        !['待审批', '已批准'].includes(text(registration['请假状态'])) &&
        !registration['签到照片ID'] &&
        !entry &&
        !event.bloodAbsences?.[registration._id],
      showAbsence:
        generatedBloodOf(event) &&
        !bloodWeekArchived(event) &&
        registration['报名状态'] === '已确认' &&
        !registration['签到照片ID'] &&
        !entry &&
        now >= Date.parse(config.blood?.end || config.ordinary?.end || ''),
      absenceMarked: Boolean(event.bloodAbsences?.[registration._id]),
      loadDetail: () => loadAttendanceDetail(registration),
      notify,
      onSaved,
      onSubmitted: forgetDraft,
    };
  };

  // 三个 opener 都是零依赖 useCallback：全部上下文由调用方在事件里算好后传入，
  // 这样 holder 的写入发生在回调内（编译器认可的事件作用域），而不是渲染作用域。
  const openAttendance = useCallback((context: Omit<AttendanceDrawerProps, 'holder'>) => {
    const holder: Holder = { current: null };
    const controller = openDrawer({
      title: `${context.registration['姓名']} · 签到详情`,
      width: 880,
      workspace: true,
      className: 'field-edit-dialog blood-attendance-dialog',
      body: <AttendanceDrawerBody {...context} holder={holder} />,
    });
    holder.current = controller;
  }, []);

  const openManualBatch = useCallback((context: Omit<ManualBatchProps, 'holder'>) => {
    const holder: Holder = { current: null };
    const controller = openDrawer({
      title: '确认批量初审',
      width: 640,
      body: <ManualBatchDrawerBody {...context} holder={holder} />,
    });
    holder.current = controller;
  }, []);

  const openBulkEdit = useCallback((context: { count: number; initial: HoursDraft; onApply: (patch: Partial<HoursValues>) => void }) => {
    const holder: Holder = { current: null };
    const controller = openDrawer({
      title: `批量修改 ${context.count} 人`,
      description: '修改先保留在当前页面，确认签到并录入后才会提交。',
      width: 680,
      body: <BulkEditDrawerBody initial={context.initial} onApply={context.onApply} holder={holder} />,
    });
    holder.current = controller;
  }, []);

  const remind = async (registration: ServiceRegistrationRow) => {
    if (reminding.has(registration._id)) return;
    setReminding((previous) => new Set([...previous, registration._id]));
    try {
      const outcome = await sendAttendanceReminder(actualEventOf(registration)._id, registration._id);
      notify({ tone: outcome.status === 'checked_in' ? 'warning' : 'success', title: outcome.message });
      await onSaved();
    } catch (error) {
      reportFailure(notify, error, '签到提醒未完成，请核对发送结果后再试');
    } finally {
      setReminding((previous) => {
        const next = new Set(previous);
        next.delete(registration._id);
        return next;
      });
    }
  };

  const save = async () => {
    if (busyRef.current) return;
    const ids = [...selected].filter((id) => currentIds.has(id));
    if (!ids.length) {
      notify({ tone: 'warning', title: '请先勾选名单' });
      return;
    }
    const items: AttendanceBatchItem[] = ids.map((id) => {
      const registration = registrations.find((row) => row._id === id);
      const draft = registration ? draftOf(registration) : null;
      const hours: Record<string, string> = draft ? { ...draft.values } : {};
      if (draft?.expectedDigest !== undefined) hours.expectedDigest = draft.expectedDigest;
      return { id, hours };
    });
    if (items.length > SERVICE_BATCH_LIMIT) {
      notify({ tone: 'warning', title: '每次最多处理200条记录' });
      return;
    }
    const manualIds = new Set(
      items
        .filter((item) => {
          const registration = registrations.find((row) => row._id === item.id);
          return registration ? generatedBloodOf(actualEventOf(registration)) && registration['报名状态'] === '已确认' && !registration['签到照片ID'] : false;
        })
        .map((item) => item.id),
    );
    if (manualIds.size) {
      const requests = await readAttendanceRequests(event._id)
        .then((data) => data.requests || [])
        .catch(() => []);
      openManualBatch({ items, manualIds, registrations, requests, onCommit: submitBatch });
      return;
    }
    const confirmed = await confirmAction({
      title: `确认 ${items.length} 人的到场与实际时长？`,
      description: '请先逐人核对签到依据。提交后进入时长复核。',
      confirmLabel: '确认签到并录入',
    });
    if (!confirmed) return;
    await submitBatch(items);
  };

  const editSelected = () => {
    const targets = registrations.filter((registration) => selected.has(registration._id) && eligible(registration) && matches(registration, ownLedger(registration)));
    if (!targets.length) {
      notify({ tone: 'warning', title: '请先勾选需要批量修改的名单' });
      return;
    }
    openBulkEdit({
      count: targets.length,
      initial: makeHoursDraft(draftOf(targets[0]).values),
      onApply: (patch) => {
        setEdits((previous) => {
          const next = new Map(previous);
          for (const registration of targets) {
            const version = versionOf(registration._id);
            const existing = next.get(registration._id);
            next.set(registration._id, {
              version,
              values: { ...(existing && existing.version === version ? existing.values : {}), ...patch },
            });
          }
          return next;
        });
        notify({ tone: 'success', title: `已批量更新 ${targets.length} 人，请确认后提交` });
      },
    });
  };

  const resetFilters = () => {
    setSearch('');
    setFilter('todo');
    setRegistrationStatus('ready');
    setDate('');
    setPosition('');
    setSessionFilter('');
    searchInput.current?.focus();
  };

  const toggleOne = (id: string, checked: boolean) => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const statusOf = (registration: ServiceRegistrationRow): string => {
    const entry = ownLedger(registration);
    if (event.bloodAbsences?.[registration._id]) return '未到场';
    if (event.hoursSubmission?.absences?.[registration._id]) return '缺席';
    if (entry?.['状态'] === '待批准' && !locked) return '已录入，待整表提交';
    return serviceStatus(entry, false, registration, sessionFor(registration).blood);
  };

  const recordRows: ServiceRecordRow[] = rows.map((registration) => {
    const draft = draftOf(registration);
    const session = sessionFor(registration);
    const enabled = eligible(registration);
    const manual = generatedBloodOf(actualEventOf(registration)) && registration['报名状态'] === '已确认' && !registration['签到照片ID'];
    return {
      id: registration._id,
      name: text(registration['姓名']),
      studentId: text(registration['学号']),
      context: `${session.date} ${session.slot} · ${positionOf(registration)}`,
      hours: {
        serviceHours: hourNumber(draft.values.serviceHours),
        trainingHours: hourNumber(draft.values.trainingHours),
        travelHours: hourNumber(draft.values.travelHours),
      },
      status: statusOf(registration),
      tone: ledgerTone(ownLedger(registration)),
      enabled,
      action: enabled ? (manual ? '核实到场与初审' : '核验并录入') : '查看签到详情',
    };
  });

  useImperativeHandle(
    ref,
    () => ({
      hasUnsaved: () =>
        [...edits].some(([id, edit]) => {
          const entry = ledger.find((row) => row['报名行ID'] === id);
          return edit.version === (entry?.['核对摘要'] || entry?.['状态'] || '');
        }),
      isSaving: () => busyRef.current,
      discard: () => setEdits(new Map()),
      focusWorkspace: () => root.current?.scrollIntoView({ block: 'start' }),
    }),
    [edits, ledger],
  );

  const primaryLabel = busy ? '正在处理…' : uncertain ? batchConfirmLabel : board ? `初审通过所选（${selected.size}人）` : '确认签到并录入';
  const primaryHidden = boardView ? !boardSelecting : !selected.size;

  return (
    <section ref={root} className={`service-workspace field-attendance stack-4${board ? ' blood-attendance-workspace' : ''}`} aria-label="签到核验与时长录入">
      <header className="service-heading">
        <div className="stack-2">
          <h3 className="t-h3">签到与时长录入</h3>
        </div>
        <div className="service-primary-actions">
          {board?.switcher}
          {onNavigate && !board ? <Button onClick={() => onNavigate('hours')}>去审核时长 →</Button> : null}
        </div>
      </header>

      <div className="service-workflow-summary special-metrics" aria-label="签到处理概览">
        <div className="service-workflow-summary__item special-metrics__item" data-tone={pendingCount ? 'warning' : undefined}>
          <span className="service-workflow-summary__label">待处理</span>
          <strong className="service-workflow-summary__value">{pendingCount}<small>人</small></strong>
        </div>
        <div className="service-workflow-summary__item special-metrics__item">
          <span className="service-workflow-summary__label">已录入</span>
          <strong className="service-workflow-summary__value">{pendingLedger + approvedLedger}<small>人</small></strong>
        </div>
        <div className="service-workflow-summary__item special-metrics__item">
          <span className="service-workflow-summary__label">当前环节</span>
          <strong className="service-workflow-summary__value">签到与初审</strong>
        </div>
      </div>

      <section className="service-table-operations service-filter-panel" aria-label="签到记录筛选">
        <div className="service-tools service-tools--attendance service-context-filters">
          <div className="service-filter-fields">
            <div className="service-search-group">
              <span className="service-search-group__label">搜索</span>
              <RecordSearch value={search} onChange={setSearch} focusRef={searchInput} />
            </div>
            {board ? (
              <Field name="serviceDate" label="日期" type="date" value={date} onInput={(change) => setDate(change.target.value)} />
            ) : (
              <Field name="serviceDate" label="日期" value={date} options={[{ value: '', label: '全部日期' }, ...dateOptions]} onInput={(change) => setDate(change.target.value)} />
            )}
            {board ? null : (
              <Field name="servicePosition" label="岗位" value={position} options={[{ value: '', label: '全部岗位' }, ...positionOptions]} onInput={(change) => setPosition(change.target.value)} />
            )}
            {board ? null : (
              <Field name="serviceSession" label="场次" value={sessionFilter} options={[{ value: '', label: '全部场次' }, ...sessionOptions]} onInput={(change) => setSessionFilter(change.target.value)} />
            )}
            <Field name="serviceRegistrationStatus" label="报名状态" value={registrationStatus} options={registrationOptions} onInput={(change) => setRegistrationStatus(change.target.value)} />
            <Field
              name="serviceFilter"
              label="状态筛选"
              value={filter}
              options={[
                { value: 'todo', label: '待核验 / 录入' },
                { value: 'submitted', label: '已录入' },
                { value: 'all', label: '全部名单' },
              ]}
              onInput={(change) => setFilter(change.target.value)}
            />
          </div>
          <div className="service-filter-actions">
            <Button variant="ghost" size="sm" className={`service-reset-filters${board ? ' blood-clear-filters' : ''}`} onClick={resetFilters}>
              清除筛选
            </Button>
            {board ? null : (
              <details className="service-sort-options">
                <summary>调整排列</summary>
                <Field
                  name="serviceSort"
                  label="排列方式"
                  className="service-sort-field"
                  value={sort}
                  options={[
                    { value: 'time', label: '报名时间' },
                    { value: 'name', label: '姓名' },
                    { value: 'id', label: '学号' },
                  ]}
                  onInput={(change) => setSort(change.target.value)}
                />
                <Button variant="secondary" icon={ArrowUpDown} className="service-sort-toggle" onClick={() => setSortDirection((previous) => (previous === 'asc' ? 'desc' : 'asc'))}>
                  {sortDirection === 'asc' ? '升序 ↑' : '降序 ↓'}
                </Button>
              </details>
            )}
          </div>
        </div>
      </section>

      <div aria-live="polite">
        {members.error ? (
          <div className="stack-2">
            <Notice tone="warning">成员资料暂时无法读取，身份显示待确认。</Notice>
            <Button onClick={() => void members.reload()}>重试成员资料</Button>
          </div>
        ) : members.data?.warning ? (
          <Notice tone="warning">{members.data.warning}</Notice>
        ) : null}
      </div>

      <div aria-live="polite" className="stack-2">
        {result?.succeeded && !result.failed ? (
          <Notice tone="success">
            {`${result.succeeded} 人已核验并保存时长；${supportsHoursSubmission(event) ? '全部处理后提交整份时长表。' : '本批可进入时长审核。'}`}
          </Notice>
        ) : null}
        {result?.failed ? (
          <>
            <Notice tone="warning">{`已完成 ${result.succeeded} 人，${result.failed} 人需要处理；未完成记录可能已核验签到，请按原因核对时长状态。`}</Notice>
            <ul className="service-failures">
              {result.results
                .filter((row) => !row.ok)
                .map((row) => {
                  const registration = registrations.find((item) => item._id === row.id);
                  const entry = ledger.find((item) => item._id === row.id);
                  return <li key={row.id}>{`${registration?.['姓名'] || entry?.['姓名'] || '所选记录'}：${row.message}`}</li>;
                })}
            </ul>
          </>
        ) : null}
      </div>

      <div className="service-selection-tools service-attendance-actions special-decisionbar" data-active={selected.size ? 'true' : 'false'} aria-label="初审批量操作">
        <span className="special-decisionbar__status" aria-live="polite">{selectedText}</span>
        <div className="service-selection-tools__actions">
          {boardView && !boardSelecting ? null : (
            <Button
              variant="secondary"
              size="sm"
              disabled={busy || !selectable.length}
              onClick={() => {
                if (busyRef.current) return;
                setSelected((previous) => new Set([...previous, ...selectable.map((item) => item.id)]));
              }}
            >
              全选当前名单
            </Button>
          )}
          {selected.size ? (
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => setSelected(new Set())}>
              取消选择
            </Button>
          ) : null}
          {selected.size ? (
            <Button variant="secondary" size="sm" className="service-edit-button" disabled={busy} onClick={editSelected}>
              批量修改
            </Button>
          ) : null}
          {primaryHidden ? null : (
            <Button variant="primary" size="sm" disabled={busy || !selected.size} onClick={() => void save()}>
              {primaryLabel}
            </Button>
          )}
        </div>
      </div>

      <div className="service-content">
        {!rows.length && !boardView ? <EmptyState title="当前没有符合条件的记录" description="已提交记录请到「时长录入与导出」复核，也可调整筛选查看。" /> : null}

        {boardView && board ? (
          <BloodPhaseBoard
            events={board.events}
            phase="签到审核"
            batchMode={boardSelecting}
            onBatchMode={(next) => {
              setBoardSelecting(next);
              setSelected(new Set());
            }}
            scrollLeft={boardScrollLeft}
            onScrollLeft={setBoardScrollLeft}
            rows={rows.map((registration) => ({
              id: registration._id,
              name: text(registration['姓名']),
              studentId: text(registration['学号']),
              activityId: text(registration['活动ID']),
              registration,
            }))}
            selected={selected}
            enabled={(row) => eligible(row.registration)}
            label={(row) => {
              if (event.bloodAbsences?.[row.id]) return '未到场';
              const entry = ownLedger(row.registration);
              if (entry?.['状态'] === '待批准') return '审核中';
              if (['已批准', '已入账'].includes(text(entry?.['状态']))) return '终审通过，待导出';
              return serviceStatus(entry, false, row.registration, sessionFor(row.registration).blood);
            }}
            onOpen={(row) => openAttendance(attendanceContext(row.registration))}
            onSelect={toggleOne}
          />
        ) : null}

        {!boardView && rows.length ? (
          <>
            <ServiceRecordTable
              rows={recordRows}
              selected={selected}
              busy={busy}
              open={(row) => {
                const registration = registrations.find((item) => item._id === row.id);
                if (registration) openAttendance(attendanceContext(registration));
              }}
              onSelect={toggleOne}
            />

            <div className="service-table-scroll service-desktop-records" tabIndex={0} aria-label="签到核验表">
              <table className="service-table service-table--fit">
                <caption className="sr-only">签到及实际时长录入表</caption>
                <colgroup>
                  {COLUMN_WIDTHS.map((width, index) => (
                    <col key={index} className={width} />
                  ))}
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col">
                      {selectable.length ? (
                        <Checkbox
                          label={<span className="sr-only">选择当前筛选结果</span>}
                          aria-label="选择当前筛选结果"
                          checked={allSelected ? true : someSelected ? 'indeterminate' : false}
                          disabled={busy || !selectable.length}
                          onCheckedChange={(next) => {
                            setSelected((previous) => {
                              const updated = new Set(previous);
                              for (const item of selectable) {
                                if (next === true) updated.add(item.id);
                                else updated.delete(item.id);
                              }
                              return updated;
                            });
                          }}
                        />
                      ) : (
                        '—'
                      )}
                    </th>
                    {TABLE_COLUMNS.map((label) => (
                      <th scope="col" key={label}>
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((registration) => {
                    const entry = ownLedger(registration);
                    const enabled = eligible(registration);
                    const id = registration._id;
                    const draft = draftOf(registration);
                    const session = sessionFor(registration);
                    const evidence = attendanceEvidenceState(registration, undefined, session.blood);
                    const signedIn = registration['签到照片ID'] || registration['签到行ID'] || registration['报名状态'] === '已签到';
                    const evidenceLabel = signedIn ? evidence.label : board ? '未签到（可核对原表）' : '待核对签到记录';
                    const manual = generatedBloodOf(actualEventOf(registration)) && registration['报名状态'] === '已确认' && !registration['签到照片ID'];
                    return (
                      <tr key={id} data-registration-id={id} className={selected.has(id) ? 'is-selected' : undefined}>
                        <td data-label="选择" className="service-select-cell">
                          {enabled ? (
                            <Checkbox
                              label={<span className="sr-only">{`选择${registration['姓名']}的签到记录`}</span>}
                              aria-label={`选择${registration['姓名']}的签到记录`}
                              checked={selected.has(id)}
                              disabled={busy}
                              onCheckedChange={(next) => toggleOne(id, next === true)}
                            />
                          ) : (
                            <span className="t-caption">—</span>
                          )}
                        </td>
                        <td data-label="姓名" className="service-name-cell">
                          <strong>{registration['姓名']}</strong>
                        </td>
                        <td data-label="场次 / 岗位" className="service-session-cell">
                          <div className="stack-1">
                            <span>{`${session.date} ${session.slot}`}</span>
                            <small>{session.location}</small>
                            <small title={session.position}>{positionOf(registration)}</small>
                          </div>
                        </td>
                        <td data-label="学号">
                          <span className="service-student-id">{registration['学号']}</span>
                        </td>
                        <td data-label="签到依据">
                          <div className="service-evidence-summary stack-1">
                            <span className={evidenceLabel.startsWith('未签到') ? 'service-evidence-missing' : undefined}>{evidenceLabel}</span>
                            <div className="service-evidence-actions">
                              {board ? (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  icon={Bell}
                                  className="service-reminder-button"
                                  title="向该同学发送签到提醒邮件"
                                  disabled={reminding.has(id)}
                                  onClick={() => void remind(registration)}
                                >
                                  {reminding.has(id) ? '正在提醒…' : '提醒签到'}
                                </Button>
                              ) : null}
                              <Button variant="secondary" size="sm" onClick={() => openAttendance(attendanceContext(registration))}>
                                查看签到记录
                              </Button>
                            </div>
                          </div>
                        </td>
                        {HOUR_KEYS.map(({ key, label }) => (
                          <td data-label={label} className="service-hours-cell" key={key}>
                            {enabled ? (
                              <input
                                className={HOUR_INPUT}
                                type="number"
                                min={0}
                                step="any"
                                value={draft.values[key]}
                                disabled={busy}
                                aria-label={`${registration['姓名']} ${label}`}
                                onChange={(change) => recordEdit(id, { [key]: change.target.value })}
                              />
                            ) : (
                              <span>{draft.values[key]}</span>
                            )}
                          </td>
                        ))}
                        <td data-label="志愿者工作内容">
                          {enabled && !board ? (
                            <textarea
                              className={WORK_INPUT}
                              rows={2}
                              maxLength={500}
                              disabled={busy}
                              aria-label={`${registration['姓名']} 工作内容`}
                              value={draft.values.work}
                              onChange={(change) => recordEdit(id, { work: change.target.value })}
                            />
                          ) : (
                            <span>{draft.values.work}</span>
                          )}
                        </td>
                        <td data-label="状态">
                          <div className="stack-2">
                            <Badge tone={ledgerTone(entry)}>{statusOf(registration)}</Badge>
                          </div>
                        </td>
                        <td data-label="操作">
                          <div className="service-attendance-actions stack-2">
                            <Button
                              variant={enabled ? 'primary' : 'secondary'}
                              size="sm"
                              className="service-edit-button whitespace-nowrap"
                              onClick={() => openAttendance(attendanceContext(registration))}
                            >
                              {enabled ? (manual ? '核实到场与初审' : '核验并录入') : '查看签到详情'}
                            </Button>
                            {!enabled ? (
                              <small className="t-caption">
                                {submitted.has(id) ? '已录入，请刷新查看最新记录' : blockReason(registration, entry)}
                              </small>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}

export const ActivityServiceRecords = forwardRef<ServiceHandle, ServiceRecordsProps>(function ActivityServiceRecords({ kind, ...props }, ref) {
  if (kind === 'hours') {
    // HoursHandle 是 ServiceHandle 去掉 discard；组合层只读 hasUnsaved/isSaving。
    return (
      <ActivityHoursEmbed
        ref={ref as Ref<HoursHandle>}
        event={props.event}
        actor={props.actor}
        superAdmin={props.superAdmin}
        onSaved={props.onSaved}
        onNavigate={props.onNavigate}
        bloodBoard={props.bloodBoard}
      />
    );
  }
  return <ServiceWorkspace {...props} ref={ref} />;
});

export type { ServiceHandle, ServiceRecordsProps };