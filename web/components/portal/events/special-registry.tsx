'use client';

/**
 * Port of `public/app/portal/special-registry-page.js` (47 lines) — the
 * `registryType` destination that `/events/[eventId]` hands off to.
 *
 * Two shapes share one page: component donation (date + quantity) and province
 * service (date + location + start + end). The three auto-generated notices are
 * suppressed verbatim, custom notices lose any line pointing at the legacy
 * SeaTable form, and the proof photo goes through the same client-side
 * normalisation as attendance evidence.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { registryOpenStatus } from '@njuredcross/shared/special-activity';
import { Badge } from '@/components/ui/badge';
import { Button, ButtonLink } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { StatusIndicator } from '@/components/ui/status-indicator';
import { shellIcon } from '@/components/shell/icons';
import { ShellLink } from '@/components/shell/shell-link';
import { usePortalSession } from '@/components/portal/session-gate';
import { request } from '@/lib/api';
import { DefinitionList, FeedbackRegion, type Feedback, type Notify } from './activity-bits';
import { prepareAttendancePhoto, submitPhoto } from './attendance-photo';
import { PROVINCE_SERVICE_LOCATIONS } from './activity-semantics';
import type { DetailEvent } from './event-detail-model';

const ChevronLeftIcon = shellIcon('chevronLeft');
const CameraIcon = shellIcon('camera');
const CloseIcon = shellIcon('close');

const AUTO_NOTICES = [
  '长期开放。请选择服务日期登记，个人信息由已验证账号档案自动带入。',
  '长期开放。服务完成后填写日期、服务时间及岗位，并上传签到凭证。个人资料由账号自动带入。',
  '长期开放。请在实际献血完成后登记；实际献血时长不含交通时长。献血证截图可遮盖身份证号码等敏感信息。',
];

interface RegistryRow {
  code: string;
  date: string;
  status: string;
  hasHours?: boolean;
  registry?: {
    state?: string;
    quantity?: string | number;
    start?: string;
    end?: string;
    location?: string;
    reason?: string;
    photoId?: string;
  };
}

interface RegistryPayload {
  participant: {
    missing?: string[];
    realName?: string;
    studentId?: string;
    department?: string;
    email?: string;
    campus?: string;
  };
  rows: RegistryRow[];
  event: { status: string; notice?: string };
}

function beijingToday(): string {
  return new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
}

export function SpecialRegistryView({ event, onFeedback }: { event: DetailEvent; onFeedback: Notify }) {
  const { authenticated, ready } = usePortalSession();
  const id = event.workflowId || (event as { id?: string }).id || '';
  const root = `/api/portal/workflow/events/${encodeURIComponent(id)}`;
  const component = event.registryType === 'component-donation' || event.type === 'component-donation';

  const [payload, setPayload] = useState<RegistryPayload | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [date, setDate] = useState('');
  const [quantity, setQuantity] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [location, setLocation] = useState('');
  const [consent, setConsent] = useState(false);
  const [proofName, setProofName] = useState('');
  const [rowProofNames, setRowProofNames] = useState<Record<string, string>>({});
  const [tick, setTick] = useState(0);
  const requestId = useRef('');
  const photoRef = useRef<HTMLInputElement | null>(null);
  const dateRef = useRef<FieldHandle | null>(null);
  const quantityRef = useRef<FieldHandle | null>(null);
  const startRef = useRef<FieldHandle | null>(null);
  const endRef = useRef<FieldHandle | null>(null);
  const locationRef = useRef<FieldHandle | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const rowPhotoRefs = useRef(new Map<string, HTMLInputElement | null>());

  useEffect(() => {
    requestId.current = crypto.randomUUID();
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await request<RegistryPayload>(`${root}/registry`);
      setPayload(data);
      setFailure(null);
    } catch (error) {
      setFailure((error as Error)?.message || '登记信息加载失败');
    } finally {
      setLoading(false);
    }
  }, [root]);

  useEffect(() => {
    if (!ready || !authenticated) return;
    void load();
  }, [ready, authenticated, load, tick]);

  const submit = useCallback(async () => {
    const dateOk = dateRef.current?.control?.reportValidity() ?? false;
    const componentOk = component
      ? (quantityRef.current?.control?.reportValidity() ?? false)
      : (startRef.current?.control?.reportValidity() ?? false) &&
        (endRef.current?.control?.reportValidity() ?? false) &&
        (locationRef.current?.control?.reportValidity() ?? false);
    if (!dateOk || !consent || !componentOk) {
      if (!consent) onFeedback({ tone: 'warning', title: '请确认登记信息与用途' });
      return;
    }
    setBusy(true);
    try {
      const file = photoRef.current?.files?.[0];
      if (!file) throw new Error(component ? '请选择献血证截图或照片' : '请选择签到凭证');
      const upload = await prepareAttendancePhoto(file);
      const fields: Record<string, string> = { requestId: requestId.current, date };
      if (component) fields.quantity = quantity;
      else {
        fields.start = start;
        fields.end = end;
        fields.location = location;
      }
      await submitPhoto(`${root}/registry-certificate?${new URLSearchParams(fields)}`, upload);
      requestId.current = crypto.randomUUID();
      if (photoRef.current) photoRef.current.value = '';
      setProofName('');
      setConsent(false);
      onFeedback({ tone: 'success', title: '登记已提交，等待核验' });
      await load();
    } catch (error) {
      setFormError((error as Error)?.message || '登记未完成，请刷新核对后再重试');
    } finally {
      setBusy(false);
    }
  }, [component, consent, date, quantity, start, end, location, root, load, onFeedback]);

  const uploadRowProof = useCallback(
    async (row: RegistryRow) => {
      const input = rowPhotoRefs.current.get(row.code);
      try {
        const file = input?.files?.[0];
        if (!file) throw new Error('请选择签到凭证');
        const image = await prepareAttendancePhoto(file);
        await submitPhoto(
          `/api/portal/workflow/registrations/${encodeURIComponent(row.code)}/attendance`,
          image,
        );
        if (input) input.value = '';
        setRowProofNames((prev) => ({ ...prev, [row.code]: '' }));
        onFeedback({ tone: 'success', title: '凭证已提交，等待核验' });
        await load();
      } catch (error) {
        onFeedback({ tone: 'error', title: '凭证未提交', message: (error as Error)?.message });
      }
    },
    [load, onFeedback],
  );

  const ended = payload ? !registryOpenStatus(payload.event.status) : false;

  const header = (
    <header className="pdetail__hero event-editorial-heading">
      <div className="row-3 row-wrap">
        <ShellLink href="/events" className="pdetail__back t-caption t-muted row-2">
          <ChevronLeftIcon className="ico ico--sm" aria-hidden />
          <span>返回活动广场</span>
        </ShellLink>
      </div>
      <div className="row-3 row-wrap">
        <Badge tone="accent">{component ? '成分献血' : '排班专项'}</Badge>
        <StatusIndicator
          label={ended ? '登记已结束' : '长期开放 · 登记中'}
          tone={ended ? 'idle' : 'success'}
          live={!ended}
        />
      </div>
      <h1 className="t-display">{event.name}</h1>
    </header>
  );

  if (!ready) {
    return (
      <div className="view special-registry-page shell-container stack-4">
        {header}
        <SkeletonBlock className="registry-skeleton" />
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="view special-registry-page shell-container stack-4">
        {header}
        <div className="stack-4">
          <Notice tone="neutral">登录后可使用已验证的个人档案填写登记。</Notice>
          <ButtonLink
            href={`/login?next=${encodeURIComponent(`/events/${event.eventId}`)}`}
            variant="primary"
          >
            登录后登记
          </ButtonLink>
        </div>
      </div>
    );
  }

  if (loading && !payload) {
    return (
      <div className="view special-registry-page shell-container stack-4">
        {header}
        <SkeletonBlock className="registry-skeleton" />
      </div>
    );
  }

  if (failure && !payload) {
    return (
      <div className="view special-registry-page shell-container stack-4">
        {header}
        <div className="stack-4">
          <Notice tone="warning">{failure}</Notice>
          <Button
            variant="secondary"
            onClick={() => {
              setTick((value) => value + 1);
            }}
          >
            重试
          </Button>
        </div>
      </div>
    );
  }

  if (!payload) return null;

  const { participant, rows } = payload;
  const customNotice = AUTO_NOTICES.includes(payload.event.notice ?? '')
    ? ''
    : String(payload.event.notice || '')
        .split('\n')
        .filter((line) => !line.includes('table.nju.edu.cn/'))
        .join('\n');
  const missing = participant.missing || [];

  const form = (
    <form
      className="stack-3"
      ref={formRef}
      onSubmit={(event_) => {
        event_.preventDefault();
        void submit();
      }}
    >
      <div className="registry-form-grid">
        <Field
          ref={dateRef}
          label={component ? '实际献血日期' : '服务日期'}
          name="registry-date"
          type="date"
          required
          max={beijingToday()}
          value={date}
          onInput={(event_) => setDate(event_.currentTarget.value)}
        />
        {component ? (
          <Field
            ref={quantityRef}
            label="献血量"
            name="registry-quantity"
            type="number"
            required
            min={1}
            max={1000}
            step={1}
            hint="按献血证填写数字，与原表口径一致。"
            value={quantity}
            onInput={(event_) => setQuantity(event_.currentTarget.value)}
          />
        ) : (
          <>
            <Field
              ref={locationRef}
              label="服务岗位"
              name="registry-location"
              required
              options={[
                { value: '', label: '请选择岗位' },
                ...PROVINCE_SERVICE_LOCATIONS.map((value) => ({ value, label: value })),
              ]}
              value={location}
              onInput={(event_) => setLocation(event_.currentTarget.value)}
            />
            <Field
              ref={startRef}
              label="服务开始时间"
              name="registry-start"
              type="time"
              required
              value={start}
              onInput={(event_) => setStart(event_.currentTarget.value)}
            />
            <Field
              ref={endRef}
              label="服务结束时间"
              name="registry-end"
              type="time"
              required
              value={end}
              onInput={(event_) => setEnd(event_.currentTarget.value)}
            />
          </>
        )}
      </div>
      <div className="field registry-proof" data-slot="field">
        <span className="field__label">{component ? '献血证截图或照片（必填）' : '签到凭证（必填）'}</span>
        <div className="msub-upload">
          <input
            ref={photoRef}
            id="registry-proof-input"
            className="msub-upload__input"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label={component ? '献血证截图或照片' : '签到凭证'}
            onChange={(event_) => setProofName(event_.target.files?.[0]?.name ?? '')}
          />
          <label htmlFor="registry-proof-input" className="msub-upload__label">
            <CameraIcon aria-hidden className="ico ico--sm" />
            <b>{proofName ? '重新选择照片' : '选择照片或截图'}</b>
            <span className="t-secondary">JPG、PNG 或 WebP</span>
          </label>
        </div>
        <div className="msub-actions msub-actions--wrap msub-photo-status">
          <span className="t-caption" aria-live="polite">
            {proofName ? `已选择：${proofName}` : '支持照片或截图，可遮盖身份证号码等与核验无关的信息。'}
          </span>
          {proofName ? (
            <Button
              variant="ghost"
              size="sm"
              icon={CloseIcon}
              onClick={() => {
                if (photoRef.current) photoRef.current.value = '';
                setProofName('');
              }}
            >
              移除照片
            </Button>
          ) : null}
        </div>
      </div>
      <Checkbox
        label="本人确认填写信息真实，并同意用于志愿服务登记与核验。"
        checked={consent}
        onCheckedChange={(checked) => setConsent(checked === true)}
      />
      <div className="registry-form-submit">
        <Button variant="primary" loading={busy} disabled={ended || Boolean(missing.length)} onClick={() => void submit()}>
          提交登记
        </Button>
      </div>
      <div aria-live="polite">{formError ? <Notice tone="warning">{formError}</Notice> : null}</div>
    </form>
  );

  return (
    <div className="view special-registry-page shell-container stack-4">
      {header}
      <div className="pdetail">
        <div className="pdetail__main stack-5">
        <Panel title={component ? '成分献血 · 完成登记' : '省血液献血车 · 服务登记'}>
          <div className="stack-3">
            <section className="registry-introduction stack-2">
              <h3 className="t-title">参与说明</h3>
              <p className="workflow-copy">
                {component
                  ? '长期开放 · 南京红十字血液中心。请按血液中心要求自行预约，完成献血后在此登记；本页不办理献血预约。'
                  : '长期开放 · 请在服务完成后填写实际日期、服务时间和岗位，并上传签到凭证。'}
              </p>
              {component ? (
                <p className="t-caption">
                  自行前往的去程车费可按血液中心规定报销（上限60元）；献血完毕后有班车送至地铁站。志愿时长、交通补贴、劳务补助、餐饮、保险及用血优惠按活动实际规定执行。
                </p>
              ) : null}
              <p className="t-caption">
                登记后由负责人核验凭证、确认时长，经终审后统一处理；提交登记不代表时长已入账。
              </p>
              {customNotice ? <p className="workflow-copy">{customNotice}</p> : null}
            </section>
            {ended ? (
              <Notice tone="neutral">项目已结束登记，已有记录仍可查看。</Notice>
            ) : missing.length ? (
              <div className="stack-2">
                <Notice tone="warning">{`请先补全：${missing.join('、')}`}</Notice>
                <ButtonLink href="/me" variant="secondary">
                  完善个人资料
                </ButtonLink>
              </div>
            ) : (
              form
            )}
          </div>
        </Panel>
        <Panel title={`我的登记（${rows.length}）`}>
          {rows.length ? (
            <div className="activity-registration-table registry-table">
              <table className="table">
                <thead>
                  <tr>
                    {['日期', ...(component ? ['献血量'] : ['服务时间', '岗位']), '状态', '操作'].map((text) => (
                      <th key={text}>{text}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const state = row.registry?.state;
                    return (
                      <tr key={row.code}>
                        <td>{row.date}</td>
                        {component ? (
                          <td>{row.registry?.quantity}</td>
                        ) : (
                          <>
                            <td>{row.registry?.start ? `${row.registry.start}–${row.registry.end}` : '—'}</td>
                            <td>{row.registry?.location || '—'}</td>
                          </>
                        )}
                        <td>
                          {state === 'verified'
                            ? row.hasHours
                              ? '已核验 · 时长已处理'
                              : '已核验'
                            : state === 'returned'
                              ? `已退回：${row.registry?.reason || '请联系管理员'}`
                              : '待核验'}
                        </td>
                        <td>
                          <div className="row-2 row-wrap">
                            {state === 'returned' && !ended ? (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => {
                                  requestId.current = crypto.randomUUID();
                                  setDate(row.date);
                                  if (component) {
                                    setQuantity(String(row.registry?.quantity ?? ''));
                                  } else {
                                    setStart(row.registry?.start || '');
                                    setEnd(row.registry?.end || '');
                                    setLocation(row.registry?.location || '');
                                  }
                                  formRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
                                  dateRef.current?.focus();
                                }}
                              >
                                修改后重新登记
                              </Button>
                            ) : null}
                            {row.registry?.photoId ? (
                              <ButtonLink
                                size="sm"
                                variant="secondary"
                                href={`/api/portal/workflow/registrations/${encodeURIComponent(row.code)}/registry-certificate`}
                              >
                                查看凭证
                              </ButtonLink>
                            ) : null}
                            {!component && row.status === '已确认' ? (
                              <>
                                <div className="msub-upload msub-upload--compact">
                                  <input
                                    type="file"
                                    id={`registry-row-proof-${row.code}`}
                                    className="msub-upload__input"
                                    accept="image/jpeg,image/png,image/webp"
                                    aria-label={`签到凭证 ${row.date}`}
                                    ref={(node) => {
                                      rowPhotoRefs.current.set(row.code, node);
                                    }}
                                    onChange={(event_) =>
                                      setRowProofNames((prev) => ({
                                        ...prev,
                                        [row.code]: event_.target.files?.[0]?.name ?? '',
                                      }))
                                    }
                                  />
                                  <label htmlFor={`registry-row-proof-${row.code}`} className="msub-upload__label">
                                    <CameraIcon aria-hidden className="ico ico--sm" />
                                    <b>{rowProofNames[row.code] ? '重新选择' : '选择签到凭证'}</b>
                                  </label>
                                </div>
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  disabled={!rowProofNames[row.code]}
                                  onClick={() => void uploadRowProof(row)}
                                >
                                  提交凭证
                                </Button>
                              </>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <Notice tone="neutral">暂无登记记录</Notice>
          )}
        </Panel>
        </div>
        <aside className="pdetail__aside stack-4">
          <Panel title="个人档案">
            <div className="stack-3">
              <DefinitionList
                rows={[
                  ['姓名', participant.realName],
                  ['学号', participant.studentId],
                  ['部门', participant.department],
                  ['邮箱', participant.email],
                  ['校区', participant.campus],
                ]}
              />
              <ButtonLink href="/me" variant="secondary" block>
                在会员中心修改资料
              </ButtonLink>
            </div>
          </Panel>
          <Panel>
            <div className="stack-3">
              <p className="t-label">已经登记？</p>
              <p className="t-caption">登录后用编号查询进度。由他人代报时，还需填写报名邮箱。</p>
              <ButtonLink href="/status" variant="secondary" block>
                查询我的状态
              </ButtonLink>
            </div>
          </Panel>
        </aside>
      </div>
    </div>
  );
}

/** The detail view owns one feedback region for both itself and this page. */
export function SpecialRegistryFeedback({
  feedback,
  onDismiss,
}: {
  feedback: Feedback | null;
  onDismiss: () => void;
}) {
  return <FeedbackRegion feedback={feedback} onDismiss={onDismiss} />;
}
