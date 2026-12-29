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
import { CampusSketch, InkStroke, PaperFlight } from '@/app/(portal)/_home/home-art';
import { EditionMark } from '@/components/portal/postcard-art';
import { BadgeCheck, HeartHandshake } from 'lucide-react';
import { useCssVars } from '@/lib/use-css-vars';
import { formatHours } from './me-bits';
import { loadWorkflowHours, type WorkflowHoursPayload } from './me-data';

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
  const name = person.realName || '同学';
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
    <header className="journal-member">
      <div className="journal-identity">
        <h1 className="folio-label">会员中心<span>我的红会</span></h1>
        <p className="journal-name"><em>{name}<InkStroke /></em>，你好</p>
        <PaperFlight />
        <div className="journal-tags">
          {chips.map((chip) => (
            <span key={chip.key} data-verified={chip.verified || undefined}>
              {chip.verified ? <BadgeCheck aria-hidden /> : null}{chip.label}
            </span>
          ))}
        </div>
        <div className="journal-actions">
          <ButtonLink variant="primary" icon={CalendarIcon} href="/events">浏览活动</ButtonLink>
          <ButtonLink variant="ghost" icon={ActivityIcon} href="/me?view=records">参与记录</ButtonLink>
        </div>
      </div>
      <section className="journal-hours" data-failed={failed || undefined} role="group" aria-label="志愿时长档案">
        <CampusSketch />
        <EditionMark edition="member" />
        <h2><HeartHandshake aria-hidden /> 志愿时长档案 <small>VOLUNTEER HOURS</small></h2>
        <dl>
          <div>
            <dt>累计志愿时长</dt>
            <dd><strong>{total}</strong><span>小时</span></dd>
          </div>
          <div>
            <dt>当前学年</dt>
            <dd><strong>{year}</strong><span>小时</span></dd>
          </div>
          <div>
            <dt>志愿时长排名</dt>
            <dd>{hours?.rank == null ? <b>{rank}</b> : <>第 <strong>{formatHours(hours.rank)}</strong> 名</>}</dd>
          </div>
        </dl>
        <div className="journal-target">
          <span>0</span>
          <div ref={scaleRef} className="journal-track" role="progressbar" aria-label="学年时长进度"
            aria-valuemin={0} aria-valuemax={YEAR_TARGET_HOURS}
            aria-valuenow={hours ? Math.min(YEAR_TARGET_HOURS, Math.max(0, value)) : undefined}
            aria-valuetext={hours ? year + ' 小时' : '未读取'}>
            <span />
          </div>
          <span>学年目标 {YEAR_TARGET_HOURS}h</span>
        </div>
        <p role={failed ? 'status' : undefined}>
          {retrying ? '正在重新读取…' : note}
          {failed && !retrying ? (
            <Button variant="ghost" size="sm" onClick={() => { setRetrying(true); void load(true); }}>
              重新读取
            </Button>
          ) : null}
        </p>
      </section>
    </header>
  );
}