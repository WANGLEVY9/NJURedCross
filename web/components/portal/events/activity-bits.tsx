'use client';

/**
 * Presentational pieces shared by `/events/[eventId]` and `/workflow-events`.
 *
 * Each component is a port of a native builder whose DOM lives in
 * `public/app/ui/primitives.js` (activityFacts / guidanceCards / receipt /
 * barTrack / steps / definitionList / copyableCode) or
 * `public/app/portal/booking-presentation.js` (selectedSession /
 * participantIdentity / focusSessionChoices). Class names are kept verbatim so
 * the ported stylesheet keeps the framed, paper-and-ink visual language; the
 * frozen web primitives are used wherever they already own the same contract
 * (Badge, Notice, Button, Panel).
 *
 * `preserveParticipation` is deliberately not ported: it copies live DOM values
 * across a full region re-render. React keeps the same component instances keyed
 * by registration code, so uncontrolled inputs and `<details open>` already
 * survive a refresh without a DOM transplant.
 */
import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { activitySchedule } from '@njuredcross/shared/format';
import { ICONS } from '@njuredcross/shared/icon-paths';
import { Button, ButtonLink, IconButton } from '@/components/ui/button';
import { Notice, type NoticeTone } from '@/components/ui/notice';
import { shellIcon } from '@/components/shell/icons';
import { setCssVars } from '@/lib/use-css-vars';
import { workflowEventPath, type WorkflowEvent } from './activity-semantics';

const CalendarIcon = shellIcon('calendar');
const PinIcon = shellIcon('pin');
const CheckIcon = shellIcon('check');
const CopyIcon = shellIcon('copy');
const CloseIcon = shellIcon('close');
const UserIcon = shellIcon('user');
const HeartIcon = shellIcon('heart');
const MailIcon = shellIcon('mail');
const InfoIcon = shellIcon('info');
const ClockIcon = shellIcon('clock');
const ChevronDownIcon = shellIcon('chevronDown');

/** `participationAction` takes a caller-supplied glyph name, and
    react-hooks/static-components forbids resolving a component during render.
    The elements are built once here; an unknown name falls back to info, as
    native `icon()` does. */
const ACTION_ICONS = new Map(
  Object.keys(ICONS).map((name) => {
    const Glyph = shellIcon(name);
    return [name, <Glyph key={name} className="ico" aria-hidden />] as const;
  }),
);

/* ------------------------------------------------------------- feedback */

export interface Feedback {
  tone: NoticeTone;
  title: string;
  message?: string;
}

export type Notify = (feedback: Feedback) => void;

/** Native toast → a fixed, self-dismissing role="status" region (no toast primitive in web). */
export function FeedbackRegion({ feedback, onDismiss }: { feedback: Feedback | null; onDismiss: () => void }) {
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(onDismiss, 7000);
    return () => clearTimeout(timer);
  }, [feedback, onDismiss]);
  if (!feedback) return null;
  return (
    <div className="booking-feedback" role="status" aria-live="polite" aria-atomic="true">
      <Notice tone={feedback.tone} title={feedback.title}>
        {feedback.message}
      </Notice>
      <IconButton label="关闭提示" icon={CloseIcon} variant="ghost" size="sm" onClick={onDismiss} />
    </div>
  );
}

/** `reportError(error, title)` — the native toast wording, kept verbatim. */
export function errorFeedback(error: { message?: string } | null | undefined, title: string): Feedback {
  return { tone: 'error', title, message: error?.message || '请稍后重试。' };
}

/* --------------------------------------------------- primitives.js ports */

export interface FactItem {
  label: string;
  value: ReactNode;
  icon?: ReturnType<typeof shellIcon>;
}

/** Activity metadata shared by ordinary activities and generated roster details. */
export function ActivityFacts({ items, className }: { items: FactItem[]; className?: string }) {
  return (
    <dl className={className ? `activity-facts ${className}` : 'activity-facts'}>
      {items.map((item) => {
        const Icon = item.icon ?? CalendarIcon;
        return (
          <div className="activity-facts__item" key={item.label}>
            <dt>
              <Icon className="ico ico--sm" aria-hidden />
              <span>{item.label}</span>
            </dt>
            <dd>{item.value}</dd>
          </div>
        );
      })}
    </dl>
  );
}

export interface GuidanceItem {
  icon?: ReturnType<typeof shellIcon>;
  title: string;
  text: string;
}

export function GuidanceCards({ items, title = '' }: { items: GuidanceItem[]; title?: string }) {
  return (
    <section className="guidance" aria-label={title || '参与说明'}>
      {title ? <h3 className="guidance__heading">{title}</h3> : null}
      <ul className="guidance__grid">
        {items.map((item) => {
          const Icon = item.icon ?? InfoIcon;
          return (
            <li className="guidance__card" key={item.title}>
              <span className="guidance__icon">
                <Icon className="ico" aria-hidden />
              </span>
              <div className="guidance__content">
                <h4>{item.title}</h4>
                <p>{item.text}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function Receipt({
  title,
  rows,
  actions,
}: {
  title: string;
  rows: [string, ReactNode][];
  actions?: ReactNode;
}) {
  return (
    <div className="receipt">
      <div className="row-2">
        <CheckIcon className="ico ico--sm" aria-hidden />
        <b className="t-title">{title}</b>
      </div>
      <dl className="receipt__rows">
        {rows.map(([term, description]) => (
          <div className="receipt__row" key={term}>
            <dt>{term}</dt>
            <dd>{description}</dd>
          </div>
        ))}
      </dl>
      {actions ? <div className="row-2">{actions}</div> : null}
    </div>
  );
}

export interface BarSegment {
  label: string;
  value: number;
  color?: string;
}

function BarSegmentSpan({ segment, total }: { segment: BarSegment; total: number }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const width = `${((Number(segment.value) || 0) / total) * 100}%`;
  const color = segment.color || 'var(--accent)';
  useEffect(() => {
    setCssVars(ref.current, { '--w': width, '--c': color });
  }, [width, color]);
  return <span ref={ref} />;
}

export function BarTrack({ segments }: { segments: BarSegment[] }) {
  const total = segments.reduce((sum, segment) => sum + (Number(segment.value) || 0), 0) || 1;
  return (
    <div className="bar-track" role="img" aria-label={segments.map((s) => `${s.label} ${s.value}`).join('，')}>
      {segments.map((segment) => (
        <BarSegmentSpan key={segment.label} segment={segment} total={total} />
      ))}
    </div>
  );
}

export function Steps({ items, activeIndex }: { items: string[]; activeIndex: number }) {
  return (
    <div className="steps">
      {items.map((item, index) => {
        const state = index < activeIndex ? 'done' : index === activeIndex ? 'active' : 'pending';
        return (
          <div className="steps__item" data-state={state} key={item}>
            <span className="steps__dot">
              {state === 'done' ? <CheckIcon className="ico" aria-hidden /> : <span>{index + 1}</span>}
            </span>
            <span className="steps__name">{item}</span>
            {index < items.length - 1 ? <span className="steps__link" aria-hidden /> : null}
          </div>
        );
      })}
    </div>
  );
}

export type DefinitionRow = [string, ReactNode] | false | null | undefined;

export function DefinitionList({ rows, className }: { rows: DefinitionRow[]; className?: string }) {
  const visible = rows.filter(Boolean) as [string, ReactNode][];
  return (
    <dl className={className ? `dl ${className}` : 'dl'}>
      {visible.map(([term, description]) => (
        <div className="dl__row" key={term}>
          <dt className="t-caption t-muted">{term}</dt>
          <dd className="t-secondary">{description}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Copy-to-clipboard affordance for codes and identifiers. */
export function CopyableCode({
  value,
  label = '复制',
  onFeedback,
}: {
  value: string;
  label?: string;
  onFeedback?: Notify;
}) {
  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(String(value));
      onFeedback?.({ tone: 'success', title: '已复制到剪贴板', message: String(value) });
    } catch {
      onFeedback?.({ tone: 'warning', title: '无法访问剪贴板', message: '请手动选择文本后复制。' });
    }
  }, [value, onFeedback]);
  return (
    <button type="button" className="row-2 copyable-code" onClick={() => void copy()} aria-label={label + ' ' + value} title={label}>
      <code className="t-data">{String(value)}</code>
      <CopyIcon className="ico ico--sm t-faint" aria-hidden />
    </button>
  );
}

/* ------------------------------------------- booking-presentation.js ports */

/** Time and place lead; role and server-provided capacity remain secondary. */
export function SelectedSession({ event }: { event: WorkflowEvent }) {
  const capacity = event.flexibleRegistration
    ? `需求 ${event.capacity} 人`
    : event.quotaMode === 'review'
      ? `推荐录取 ${event.capacity} 人`
      : `剩余 ${event.remaining ?? event.capacity} / ${event.capacity} 人`;
  return (
    <section className="workflow-slot-summary" aria-label="确认所选班次">
      <div className="booking-appointment">
        <span className="booking-appointment__date" aria-hidden="true">
          <strong>{event.date?.slice(8) || '—'}</strong>
          <span>{`${event.date?.slice(5, 7) || '—'}月`}</span>
        </span>
        <div className="booking-appointment__copy">
          <p className="booking-appointment__label">当前班次</p>
          <h3>{activitySchedule(event.date, event.slot)}</h3>
          <p className="booking-appointment__place">
            <PinIcon className="ico" aria-hidden />
            <span>{event.location}</span>
          </p>
        </div>
      </div>
      <dl className="booking-appointment__meta">
        <div>
          <dt>服务岗位</dt>
          <dd>{event.position || (event.scheduled ? event.location : '待公布')}</dd>
        </div>
        <div>
          <dt>报名名额</dt>
          <dd>{capacity}</dd>
        </div>
      </dl>
    </section>
  );
}

export function focusSessionChoices() {
  const target = document.querySelector<HTMLElement>(
    '.ordinary-sessions [role="radio"][aria-checked="true"], .blood-calendar__date[aria-pressed="true"], .blood-signup-controls input, .blood-detail-submit a',
  );
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: 'center', behavior: 'instant' });
}

export interface Participant {
  missing?: string[];
  qualificationState?: string;
  realName?: string;
  email?: string;
  campus?: string;
  studentId?: string;
  department?: string;
  grade?: string;
}

export function ParticipantIdentity({ person }: { person: Participant }) {
  return (
    <div className="booking-identity">
      <div className="booking-identity__heading">
        <span className="booking-identity__seal" aria-hidden="true">
          <UserIcon className="ico" />
        </span>
        <div>
          <span className="booking-identity__caption">参与者</span>
          <strong>{person.realName || '暂未获取'}</strong>
        </div>
      </div>
      <DefinitionList
        rows={[
          ['学号', person.studentId || '—'],
          ['邮箱', person.email || '暂未获取'],
          ['所属校区', person.campus || '待完善'],
          ['院系', person.department || '—'],
          ['年级', person.grade || '—'],
        ]}
      />
      <a className="booking-identity__edit" href="/me">
        在会员中心修改资料
      </a>
    </div>
  );
}

/* ------------------------------------------------------- wish collection */

export interface WishItem {
  eventId: string;
  [key: string]: unknown;
}

export function WishCollection({
  events,
  items,
  onCancel,
}: {
  events: readonly WorkflowEvent[];
  items: readonly WishItem[];
  onCancel: (item: WishItem) => ReactNode;
}) {
  return (
    <section className="booking-wishes" aria-label="我的心愿清单">
      <header className="booking-wishes__heading">
        <span className="booking-wishes__stamp" aria-hidden="true">
          <HeartIcon className="ico" />
        </span>
        <div>
          <h2>我的心愿清单</h2>
          <p>空位出现时，让邮件捎来消息。提醒不预留名额。</p>
        </div>
        {items.length ? <span className="booking-wishes__count">{`${items.length} 个心愿`}</span> : null}
      </header>
      {items.length ? (
        <div className="booking-wishes__list">
          {items.map((item) => {
            const event = events.find((e) => e.id === item.eventId);
            return (
              <article className="blood-wish-row" key={item.eventId}>
                <span className="booking-wishes__bookmark" aria-hidden="true">
                  <HeartIcon className="ico ico--sm" />
                </span>
                <div className="booking-wishes__copy">
                  <span className="booking-wishes__caption">
                    <MailIcon className="ico ico--sm" aria-hidden />
                    空位邮件提醒
                  </span>
                  <h3>{event?.name || '已关注班次'}</h3>
                  {event ? (
                    <DefinitionList
                      rows={[
                        ['日期', activitySchedule(event.date, event.slot)],
                        ['地点', event.location || '待公布'],
                      ]}
                    />
                  ) : (
                    <p>班次暂未开放，可取消提醒。</p>
                  )}
                </div>
                <div className="booking-wishes__actions">
                  {event ? (
                    <ButtonLink href={workflowEventPath(event)} size="sm" variant="secondary">
                      查看班次
                    </ButtonLink>
                  ) : null}
                  {onCancel(item)}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="booking-wishes__empty">
          <span className="booking-wishes__letter" aria-hidden="true">
            <MailIcon className="ico" />
          </span>
          <div>
            <h3>留一个心愿，等一次相遇</h3>
            <p>遇到已满的班次，点击“加入心愿清单”，有空位时我们会通过邮件提醒你。</p>
            <Button variant="ghost" icon={CalendarIcon} onClick={focusSessionChoices}>
              返回班次选择
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

/** Native `participationAction` — a disclosure whose body holds one transaction. */
export function ParticipationAction({
  title,
  subtitle,
  symbol,
  children,
}: {
  title: string;
  subtitle: string;
  symbol: string;
  children: ReactNode;
}) {
  // Uncontrolled on purpose: native keeps the disclosure open across a region
  // refresh, and React preserves the same DOM node for a stable key.
  return (
    <details className="participation-action" data-action={symbol}>
      <summary>
        <span className="participation-action__icon">
          {ACTION_ICONS.get(symbol) ?? <InfoIcon className="ico" aria-hidden />}
        </span>
        <span className="participation-action__label">
          <b>{title}</b>
          <span>{subtitle}</span>
        </span>
        <ChevronDownIcon className="ico participation-action__chevron" aria-hidden />
      </summary>
      <div className="stack-3 participation-action__body">{children}</div>
    </details>
  );
}

/** Native `registrationCallout` — the post-submit confirmation inside a shift panel. */
export function RegistrationCallout({ record }: { record: { result?: string; status: string } }) {
  const result = record.result || '已提交报名';
  const pending = record.status === '待筛选' || ['待确认', '名单确认中'].includes(result);
  const Icon = pending ? ClockIcon : CheckIcon;
  return (
    <div className="registration-callout" data-tone={pending ? 'pending' : 'confirmed'}>
      <span className="registration-callout__icon">
        <Icon className="ico" aria-hidden />
      </span>
      <div className="registration-callout__text">
        <b>{result}</b>
        <p>{pending ? '报名已收到。' : '可在下方报名记录中办理请假、签到。'}</p>
      </div>
    </div>
  );
}

/** Native `vacancyCallout` — the full-shift wishlist invitation. */
export function VacancyCallout({
  subscribed,
  authenticated,
  loginHref,
  onToggle,
}: {
  subscribed: boolean;
  authenticated: boolean;
  loginHref: string;
  onToggle: () => void | Promise<void>;
}) {
  return (
    <div className="vacancy-callout">
      <div>
        <b>此班次已报满</b>
        <p>
          {subscribed
            ? '已关注此班次，空位出现时会给你发邮件，可通过邮件返回报名。'
            : '加入心愿清单，收到空位邮件后即可回来报名。'}
        </p>
      </div>
      {authenticated ? (
        <Button variant="secondary" icon={HeartIcon} onClick={() => void onToggle()}>
          {subscribed ? '取消空位提醒' : '加入心愿清单'}
        </Button>
      ) : (
        <ButtonLink href={loginHref} variant="secondary">
          登录后关注
        </ButtonLink>
      )}
    </div>
  );
}
