'use client';

import { CONSOLE_ICONS } from '@/components/console/icons';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/controls';
import { fullDateTime } from '@njuredcross/shared/format';
import { CATEGORY_TONES, type FeedbackItem } from './feedback-api';

const CheckIcon = CONSOLE_ICONS.check;
const ClockIcon = CONSOLE_ICONS.clock;
const CalendarIcon = CONSOLE_ICONS.calendar;

export interface FeedbackCardProps {
  item: FeedbackItem;
  /** Visual checkbox state: native checks optimistically and reverts on cancel. */
  checked: boolean;
  busy: boolean;
  onToggle: (item: FeedbackItem, next: boolean) => void;
}

/** feedback.js:82-133. */
export function FeedbackCard({ item, checked, busy, onToggle }: FeedbackCardProps) {
  const mailFailed = item.resolutionMailStatus === '发送失败';
  return (
    <article className="feedback-item" data-resolved={String(item.resolved)}>
      <header className="feedback-item__head">
        <Badge tone={CATEGORY_TONES[item.category] ?? 'neutral'}>{item.category}</Badge>
        <Badge tone={item.resolved ? 'success' : 'warning'} icon={item.resolved ? CheckIcon : ClockIcon}>
          {item.status}
        </Badge>
        <time className="t-caption" dateTime={item.submittedAt || undefined}>
          {item.submittedAt ? fullDateTime(item.submittedAt) : '时间未记录'}
        </time>
      </header>

      <p className="feedback-item__content">{item.content}</p>

      {item.activityName ? (
        <div className="feedback-item__activity">
          <span className="row-2">
            <CalendarIcon aria-hidden className="size-3.5 flex-none text-faint" />
            <span>{item.activityName}</span>
          </span>
          {item.ownerMailStatus && item.ownerMailStatus !== '已发送' ? <Badge tone="error">负责人通知未完成</Badge> : null}
        </div>
      ) : null}

      {item.resolved ? (
        <section className="feedback-item__solution">
          <p className="t-label">解决方案</p>
          <p>{item.solution || '未填写解决方案'}</p>
          {mailFailed ? <Badge tone="error">处理结果邮件未送达</Badge> : null}
        </section>
      ) : null}

      <footer className="feedback-item__foot">
        <span className="t-caption">
          {item.resolved
            ? mailFailed
              ? '处理结果邮件未送达'
              : '解决方案已发送给反馈人'
            : '问题修正后，填写解决方案并标记为已解决'}
        </span>
        <Checkbox
          className="feedback-item__resolve"
          label="已解决"
          checked={checked}
          disabled={busy}
          aria-label={item.resolved ? '恢复为待解决' : '填写解决方案并标记为已解决'}
          onCheckedChange={(next) => onToggle(item, next === true)}
        />
      </footer>
    </article>
  );
}
