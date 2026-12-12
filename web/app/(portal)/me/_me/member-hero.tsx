'use client';

/**
 * 会员中心 hero — port of public/app/portal/member-hero.js:31-109.
 * Identity copy on the left, the printed-style hours instrument as the second
 * column of the framed band (me.css `.member-band`). The failure
 * state is deliberately distinct from "0 小时": the numbers stay on screen and
 * the note offers 重新读取, which bypasses every read cache with ?fresh=.
 */
import { useCallback, useEffect, useState } from 'react';
import { shellIcon } from '@/components/shell/icons';
import { Button, ButtonLink } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { useCssVars } from '@/lib/use-css-vars';
import { formatHours } from './me-bits';
import { loadWorkflowHours, type WorkflowHoursPayload } from './me-data';

const UserIcon = shellIcon('user');
const TargetIcon = shellIcon('target');
const CalendarIcon = shellIcon('calendar');
const ActivityIcon = shellIcon('activity');

const YEAR_TARGET_HOURS = 100;

export function MemberHero() {
  const [data, setData] = useState<WorkflowHoursPayload | null>(null);
  const [failed, setFailed] = useState(false);
  const [retrying, setRetrying] = useState(false);

  const load = useCallback(async (fresh = false) => {
    try {
      const payload = await loadWorkflowHours(fresh);
      // Native keeps the previous figures when the response is empty.
      if (payload) setData(payload);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setRetrying(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const person = data?.participant ?? {};
  const hours = data?.platformHours ?? null;
  const name = person.realName ? `${person.realName}，你好` : '同学，你好';
  const chips: { key: string; label: string; verified?: boolean }[] = [];
  for (const [label, value] of [
    ['学号', person.studentId],
    ['院系', person.department],
    ['年级', person.grade],
  ] as const) {
    if (value) chips.push({ key: label, label: `${label} ${value}` });
  }
  if (data?.platformHours) chips.push({ key: 'verified', label: '已关联志愿服务平台', verified: true });

  const total = formatHours(hours?.totalHours);
  const year = hours ? formatHours(hours.academicYearHours) : '—';
  const rank = hours?.rank != null ? `第 ${formatHours(hours.rank)} 名` : '暂未排名';
  const value = Number(hours?.academicYearHours) || 0;
  const progress = Math.min(100, Math.max(0, Number(((value / YEAR_TARGET_HOURS) * 100).toFixed(2))));
  const scaleRef = useCssVars<HTMLDivElement>({ '--mc-progress': `${progress}%` });

  const note = failed
    ? '时长暂时无法读取，数据未丢失。'
    : hours
      ? '数据来自志愿服务平台个人主页'
      : '尚未在志愿服务平台匹配到时长记录（按姓名＋学号）';

  return (
    <header className="mc-hero">
      <span className="mc-hero__glow" aria-hidden />
      {/* Framed band copy column (me.css): identity first, actions at the foot.
          The hours instrument is the second column; the caption bar that closes
          the frame is the sibling .member-toolbar in me-view.tsx. */}
      <div className="mc-hero__copy">
        <div className="mc-hero__identity">
          <span className="mc-hero__avatar" aria-hidden>
            <UserIcon className="ico" />
          </span>
          <div className="mc-hero__identity-text">
            {/* Native uses a <p> here; the page needs exactly one h1. */}
            <h1 className="mc-hero__eyebrow">MEMBER CENTER · 会员中心</h1>
            <b className="mc-hero__name">{name}</b>
            <div className="mc-hero__chips">
              {chips.map((chip) => (
                <span key={chip.key} className={cn('mc-chip', chip.verified && 'mc-chip--verified')}>
                  {chip.label}
                </span>
              ))}
            </div>
          </div>
        </div>
        <div className="mc-hero__actions">
          <ButtonLink variant="primary" icon={CalendarIcon} href="/events">浏览活动</ButtonLink>
          <ButtonLink variant="ghost" icon={ActivityIcon} href="/me?view=records">参与记录</ButtonLink>
        </div>
      </div>

      <section className={cn('mc-dashboard', failed && 'mc-dashboard--failed')} role="group" aria-label="志愿时长档案">
        <div className="mc-dashboard__head">
          <span className="mc-dashboard__seal" aria-hidden>
            <TargetIcon className="ico" />
          </span>
          <span className="mc-dashboard__eyebrow">志愿时长档案</span>
          <span className="mc-dashboard__code">VOLUNTEER HOURS</span>
        </div>
        <div className="mc-dashboard__cards">
          <div className="mc-hcard mc-hcard--lead">
            <p className="mc-hcard__label">累计志愿时长</p>
            <p className="mc-hcard__value">
              <b className="mc-dashboard__total">{total}</b>
              <span className="mc-hcard__unit">h</span>
            </p>
          </div>
          <div className="mc-hcard">
            <p className="mc-hcard__label">当前学年</p>
            <p className="mc-hcard__value">
              <b className="mc-dashboard__figure">{year}</b>
              <span className="mc-hcard__unit">h</span>
            </p>
            <div className="mc-dashboard__gauge">
              <div className="mc-dashboard__scale" ref={scaleRef}>
                <span className="mc-dashboard__scale-fill" />
              </div>
              <div className="mc-dashboard__gauge-legend">
                <span>0</span>
                <span>{`学年目标 ${YEAR_TARGET_HOURS}h`}</span>
              </div>
            </div>
          </div>
          <div className="mc-hcard">
            <p className="mc-hcard__label">志愿时长排名</p>
            <p className="mc-hcard__value">
              <b className="mc-dashboard__figure">{rank}</b>
            </p>
          </div>
        </div>
        <p className="mc-dashboard__note" role={failed ? 'status' : undefined}>
          {retrying ? '正在重新读取…' : note}
          {failed && !retrying ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setRetrying(true);
                void load(true);
              }}
            >
              重新读取
            </Button>
          ) : null}
        </p>
      </section>
    </header>
  );
}