'use client';

/**
 * 活动志愿时长 — port of member-workspace.js:68-130 (`memberHours`).
 * Only the hours returned by the account-scoped API are displayed; nothing here
 * derives membership or permissions from them.
 */
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import { ShellLink } from '@/components/shell/shell-link';
import { shellIcon } from '@/components/shell/icons';
import { formatHours } from './me-bits';
import type { WorkflowFeed, WorkflowRegistration } from './me-data';

const RefreshIcon = shellIcon('refresh');
const UserIcon = shellIcon('user');
const SparkleIcon = shellIcon('sparkle');
const HeartIcon = shellIcon('heart');

const QUICK_LINKS = [
  { label: '个人资料', href: '/me?view=profile', Icon: UserIcon, note: '姓名、学号与联系方式' },
  { label: '我的技能', href: '/me?view=skills', Icon: SparkleIcon, note: '技能星级与任务申请' },
  { label: '温暖连接', href: '/me?view=warmth', Icon: HeartIcon, note: '同行名片与好友邀约' },
];

const BADGE_TONES: readonly BadgeTone[] = ['neutral', 'success', 'warning', 'error', 'info', 'accent'];

function badgeTone(value: unknown): BadgeTone {
  return BADGE_TONES.find((tone) => tone === value) ?? 'neutral';
}

function syncTime(value: string | null | undefined): string {
  const stamp = value ? Date.parse(value) : Number.NaN;
  return Number.isFinite(stamp)
    ? new Intl.DateTimeFormat('zh-CN', {
        timeZone: 'Asia/Shanghai',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(stamp)
    : '';
}

function progressOf(record: WorkflowRegistration) {
  return record.hours && record.hours.code !== 'initial_review' ? record.hours : null;
}

function stateOf(record: WorkflowRegistration): string {
  if (record.hours?.summarySynced) return 'done';
  if (record.hours?.hours) return 'active';
  return record.entryStatus === '网站已入账' ? 'done' : 'idle';
}

export function MemberHours({ data }: { data: WorkflowFeed | null }) {
  if (!data) return null;
  const records = data.registrations ?? [];
  const hasHoursProgress = records.some((row) => row.hours);
  const unsynced = records.filter((row) => row.hours?.hours && !row.hours.summarySynced);
  const pending = hasHoursProgress
    ? unsynced.length
    : (data.ledger ?? []).filter((row) => row.status === '待批准' || row.status === '已批准').length;
  const pendingHours = unsynced.reduce((sum, row) => sum + (Number(row.hours?.hours?.serviceHours) || 0), 0);
  const sync = data.sync ?? {};
  const syncText =
    '时长由平台统一核对，个人主页定期更新。' +
    (sync.lastRunAt ? `上次核对 ${syncTime(sync.lastRunAt)}。` : '') +
    (sync.nextAt ? `下次 ${syncTime(sync.nextAt)}。` : '');

  const metrics: [string, unknown][] = [
    ['总志愿时长', data.platformHours?.totalHours],
    ['学年志愿时长', data.platformHours?.academicYearHours],
  ];

  return (
    <Panel
      className="member-hours mc-panel"
      title="活动志愿时长"
      actions={
        <ButtonLink variant="secondary" size="sm" href="/workflow-events?view=records">
          查看活动与报名状态
        </ButtonLink>
      }
    >
      <div className="stack-4">
        <p className="t-caption">时长来自志愿服务平台个人主页，按姓名＋学号匹配。</p>
        <div className="mc-stats">
          <dl className="member-hours__metrics">
            {metrics.map(([label, value]) => (
              <div className="mc-stat" key={label}>
                <dt>{label}</dt>
                <dd>
                  <strong>{formatHours(value)}</strong>
                  <span>小时</span>
                </dd>
              </div>
            ))}
          </dl>
          {/* Native uses a bare div with dt/dd; a dl keeps the markup valid. */}
          <dl className="mc-stat mc-stat--pending">
            <dt>待入汇总表</dt>
            <dd>
              <b>{hasHoursProgress ? formatHours(pendingHours) : String(pending)}</b>
              <span>{hasHoursProgress ? '小时' : '条记录'}</span>
            </dd>
            <dd className="mc-stat__hint">终审通过后由平台自动入账</dd>
          </dl>
        </div>
        <div className="mc-sync" role="note">
          <span className="mc-sync__icon" aria-hidden>
            <RefreshIcon className="ico" />
          </span>
          <p>{syncText}</p>
        </div>
        {!data.platformHours ? <Notice tone="neutral">暂无志愿服务平台的时长记录。</Notice> : null}
        {pending ? <Notice tone="info">{`${pending} 条时长记录正在处理中。`}</Notice> : null}
        <section className="member-hours__records mc-timeline" aria-label="活动报名进度">
          <h3 className="t-h3">活动报名进度</h3>
          {records.map((record) => {
            const progress = progressOf(record);
            const label =
              progress?.label ||
              (record.entryStatus === '网站已入账'
                ? '时长已入账'
                : record.status === '已签到'
                  ? '已签到 · 待核对时长'
                  : record.result || record.status || '待处理');
            return (
              <article className="member-hours__record" data-mc-state={stateOf(record)} key={record.code || record.eventName}>
                <span className="mc-timeline__node" aria-hidden />
                <div className="stack-2">
                  <b>{record.eventName || '活动报名'}</b>
                  <p className="t-caption">{[record.date, record.slot, record.location].filter(Boolean).join(' · ')}</p>
                </div>
                <div className="member-hours__record-actions">
                  {record.hours?.hours ? (
                    <p className="t-caption">
                      {`志愿时长 ${formatHours(record.hours.hours.serviceHours)} 小时（培训 ${formatHours(record.hours.hours.trainingHours)} · 交通 ${formatHours(record.hours.hours.travelHours)} 另列）`}
                    </p>
                  ) : null}
                  <Badge tone={badgeTone(progress?.tone ?? (record.entryStatus === '网站已入账' ? 'success' : 'neutral'))}>{label}</Badge>
                  <ButtonLink
                    variant="ghost"
                    size="sm"
                    href={`/workflow-events?view=records&registration=${encodeURIComponent(record.code ?? '')}`}
                  >
                    查看报名进度
                  </ButtonLink>
                </div>
              </article>
            );
          })}
          {!records.length ? (
            <div className="stack-3">
              <p className="t-secondary">尚无活动报名记录。选择合适的活动，开始积累你的参与记录。</p>
              <ButtonLink variant="secondary" size="sm" href="/events">浏览开放活动</ButtonLink>
            </div>
          ) : null}
        </section>
        <nav className="mc-quick" aria-label="会员中心快捷入口">
          {QUICK_LINKS.map(({ label, href, Icon, note }) => (
            <ShellLink key={href} className="mc-quick__item" href={href}>
              <span className="mc-quick__icon" aria-hidden>
                <Icon className="ico" />
              </span>
              <b>{label}</b>
              <span className="mc-quick__note">{note}</span>
            </ShellLink>
          ))}
        </nav>
      </div>
    </Panel>
  );
}