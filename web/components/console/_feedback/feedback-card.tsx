'use client';

import { CONSOLE_ICONS } from '@/components/console/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { fullDateTime } from '@njuredcross/shared/format';
import { CATEGORY_TONES, type FeedbackItem } from './feedback-api';

const CheckIcon = CONSOLE_ICONS.check;
const ClockIcon = CONSOLE_ICONS.clock;
const CalendarIcon = CONSOLE_ICONS.calendar;
const MailIcon = CONSOLE_ICONS.mail;

export interface FeedbackCardProps {
  item: FeedbackItem;
  /** Visual resolved state: native checks optimistically and reverts on cancel. */
  checked: boolean;
  busy: boolean;
  onToggle: (item: FeedbackItem, next: boolean) => void;
}

/** feedback.js:82-133, presented as a compact card with the sender's contact. */
export function FeedbackCard({ item, checked, busy, onToggle }: FeedbackCardProps) {
  const mailFailed = item.resolutionMailStatus === '发送失败';
  const resolved = checked;
  return (
    <article className="feedback-item" data-resolved={String(resolved)}>
      <header className="feedback-item__head">
        <Badge tone={CATEGORY_TONES[item.category] ?? 'neutral'}>{item.category}</Badge>
        <Badge tone={resolved ? 'success' : 'warning'} icon={resolved ? CheckIcon : ClockIcon}>
          {resolved ? '已解决' : '待解决'}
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

      <div className="feedback-item__contact">
        <MailIcon aria-hidden className="size-3.5 flex-none text-faint" />
        <span className="t-caption t-strong">{item.contactName || '未留姓名'}</span>
        <span className="t-caption t-muted feedback-item__email">{item.contactEmail || '未留邮箱'}</span>
      </div>

      {resolved ? (
        <section className="feedback-item__solution">
          <p className="t-label">解决方案</p>
          <p>{item.solution || '未填写解决方案'}</p>
          {mailFailed ? <Badge tone="error">处理结果邮件未送达</Badge> : null}
        </section>
      ) : null}

      <footer className="feedback-item__foot">
        {resolved ? (
          <span className="t-caption t-muted">{mailFailed ? '处理结果邮件未送达' : '解决方案已发送给反馈人'}</span>
        ) : (
          <span className="t-caption t-muted"> </span>
        )}
        <Button
          size="sm"
          variant={resolved ? 'secondary' : 'primary'}
          disabled={busy}
          onClick={() => onToggle(item, !resolved)}
        >
          {resolved ? '恢复待解决' : '标记已解决'}
        </Button>
      </footer>
    </article>
  );
}