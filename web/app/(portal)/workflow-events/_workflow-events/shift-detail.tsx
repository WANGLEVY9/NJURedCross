'use client';

/**
 * The selected-shift panel — port of `renderEvent` in
 * `public/app/portal/pages/workflow-events.js:71-82`.
 *
 * The signup branch chain is kept in native's exact order (:81):
 *   existing registration → 报名已截止 → 推荐录取已满 → 名额为 0（心愿清单）
 *   → 资料未就绪 → 资料未补全 → 匿名登录
 * and every sentence is verbatim. The consent checkbox, its live hint and the
 * submit feedback strip (:72-80) keep their two-stage wording: the hint starts
 * at `请先确认参与须知。` and only becomes `已确认参与须知，可以提交报名。`
 * once the visitor actually toggles it.
 *
 * `PositionRoster` stays behind `canViewPositionRoster` (:82) — the server
 * authorises the read independently, the gate only decides visibility.
 */
import { useState, type ReactNode } from 'react';
import { timeSlot } from '@njuredcross/shared/format';
import { Button, ButtonLink } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Notice } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import { SkeletonBlock } from '@/components/ui/skeleton';
import type { ErrorLike, SessionState } from '@/lib/api';
import {
  ParticipantIdentity,
  RegistrationCallout,
  SelectedSession,
  VacancyCallout,
  type Notify,
  type Participant,
} from '@/components/portal/events/activity-bits';
import { BloodParticipationSummary, ParticipationNotice } from '@/components/portal/events/participation-guide';
import { PersonalActivityCard } from '@/components/portal/events/personal-activity';
import { PositionRoster } from '@/components/portal/events/position-roster';
import { canViewPositionRoster, type WorkflowEvent, type WorkflowRegistration } from '@/components/portal/events/activity-semantics';

const GENERIC_WORK = /^按所选.*参与.*服务[。.]?$/;
const QUALIFICATION_STATES = ['duplicate_profile', 'profile_missing', 'identity_conflict', 'identity_unverified'];

export interface SubmitFeedback {
  state: '' | 'pending' | 'success' | 'uncertain' | 'error';
  text: string;
}

export function ShiftDetail({
  event,
  registrations,
  participant,
  participantReady,
  participantError,
  authenticated,
  session,
  subscribed,
  acknowledged,
  outcome,
  feedback,
  submitting,
  loginHref,
  onAcknowledge,
  onRegister,
  onRetryMine,
  onRecheck,
  onToggleWishlist,
  onFeedback,
  onRefresh,
  onViewRecords,
}: {
  event: WorkflowEvent;
  registrations: readonly WorkflowRegistration[];
  participant: Participant;
  participantReady: boolean;
  participantError: ErrorLike | null;
  authenticated: boolean;
  session: SessionState;
  subscribed: boolean;
  acknowledged: boolean;
  outcome: string;
  feedback: SubmitFeedback;
  submitting: boolean;
  loginHref: string;
  onAcknowledge: (checked: boolean) => void;
  onRegister: () => void;
  onRetryMine: () => void;
  onRecheck: () => void;
  onToggleWishlist: () => Promise<void>;
  onFeedback: Notify;
  onRefresh: () => void | Promise<void>;
  onViewRecords: () => void;
}) {
  // Native rebuilds the hint with its initial wording on every panel redraw
  // (:73); a fresh panel per shift reproduces that, while `acknowledged` itself
  // lives in the page so the tick survives moving between shifts.
  const [touched, setTouched] = useState(false);

  const existing = registrations.find(
    (record) => record.eventId === event.id && ['待筛选', '已确认', '已签到'].includes(record.status),
  );
  const work = event.work?.trim() ?? '';
  const ownRecords = registrations.filter((record) => record.eventId === event.id);

  let signup: ReactNode;
  if (existing) {
    signup = <RegistrationCallout record={existing} />;
  } else if (event.registrationOpen === false || (event.ordinary && !event.registrationOpen)) {
    signup = <Notice tone="neutral">报名已截止。</Notice>;
  } else if (event.quotaMode === 'review' && event.full) {
    signup = <Notice tone="neutral">报名人数已达上限，请关注后续活动。</Notice>;
  } else if ((event.blood || event.ordinary) && event.quotaMode !== 'review' && event.remaining === 0) {
    signup = (
      <VacancyCallout
        subscribed={subscribed}
        authenticated={authenticated}
        loginHref={loginHref}
        onToggle={onToggleWishlist}
      />
    );
  } else if (authenticated && !participantReady) {
    signup = participantError ? (
      <div className="stack-3">
        <Notice tone="warning">个人资料暂未读取成功，请重试后报名。</Notice>
        <Button variant="secondary" onClick={onRetryMine}>
          重新读取资料
        </Button>
      </div>
    ) : (
      <p className="t-caption" role="status">
        正在读取我的报名信息…
      </p>
    );
  } else if (authenticated) {
    signup =
      participant.campus && !participant.missing?.length ? (
        <div className="blood-signup-controls">
          <Checkbox
            name="participation-notice"
            label="我已阅读参与须知"
            checked={acknowledged}
            onCheckedChange={(checked) => {
              setTouched(true);
              onAcknowledge(checked === true);
            }}
          />
          <p className="booking-consent-hint" role="status">
            {touched
              ? acknowledged
                ? '已确认参与须知，可以提交报名。'
                : '请先勾选参与须知，再提交报名。'
              : acknowledged
                ? '已确认参与须知。'
                : '请先确认参与须知。'}
          </p>
          <Button
            variant="primary"
            disabled={!acknowledged || Boolean(outcome) || submitting}
            onClick={onRegister}
          >
            确认报名此班次
          </Button>
        </div>
      ) : (
        <div className="stack-3">
          <Notice tone="warning">
            {QUALIFICATION_STATES.includes(participant.qualificationState ?? '')
              ? '急救证资料尚未正确关联，请进入会员中心核对；已填写仍出现此提示时，请联系管理员检查资料关联记录。'
              : `请先在会员中心补全：${participant.missing?.length ? participant.missing.join('、') : '校区'}，再回来报名。`}
          </Notice>
          <ButtonLink href="/me" variant="secondary">
            完善个人资料
          </ButtonLink>
          <Button variant="secondary" onClick={onRecheck}>
            重新核对资料
          </Button>
        </div>
      );
  } else {
    signup = (
      <ButtonLink href={loginHref} variant="primary">
        登录后报名
      </ButtonLink>
    );
  }

  return (
    <Panel title={event.name} className="workflow-event-detail">
      <div className="stack-4">
        <div className="blood-detail-grid">
          <section className="blood-detail-information">
            <SelectedSession event={event} />
            <h3 className="blood-section-label">参与安排</h3>
            {work && !GENERIC_WORK.test(work) ? <p className="t-secondary workflow-copy">{event.work}</p> : null}
            {!event.blood && !event.ordinary && event.notice ? (
              <section className="workflow-published-notice" aria-label="报名通知">
                <h3 className="blood-section-label">报名通知</h3>
                <div className="workflow-published-notice__body">{timeSlot(event.notice)}</div>
              </section>
            ) : null}
            {event.blood ? <BloodParticipationSummary onFeedback={onFeedback} /> : <ParticipationNotice />}
          </section>
          <section className="blood-detail-personal">
            <h3 className="blood-section-label">我的报名信息</h3>
            {authenticated ? (
              <ParticipantIdentity person={participant} />
            ) : (
              <p className="t-secondary">登录后自动使用账号中的姓名与邮箱。</p>
            )}
            {authenticated ? (
              participantReady ? (
                <PersonalActivityCard records={ownRecords} onRefresh={onRefresh} onFeedback={onFeedback} />
              ) : (
                <SkeletonBlock className="booking-personal-skeleton" />
              )
            ) : null}
            <div className="blood-detail-submit">
              {signup}
              <div
                className="workflow-submit-feedback"
                role="status"
                aria-live="polite"
                aria-atomic="true"
                data-state={feedback.state}
              >
                {feedback.text}
              </div>
              {outcome || existing ? (
                <Button variant="ghost" onClick={onViewRecords}>
                  查看我的报名记录
                </Button>
              ) : null}
            </div>
          </section>
        </div>
        {event.blood && canViewPositionRoster(session) ? <PositionRoster eventId={event.id} /> : null}
      </div>
    </Panel>
  );
}