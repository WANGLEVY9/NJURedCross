import type { LucideIcon } from 'lucide-react';
import { fullDateTime } from '@njuredcross/shared/format';
import { shellIcon } from '@/components/shell/icons';
import type { RegistrationLookup } from './lookup-data';

const CheckIcon = shellIcon('check');
const CloseIcon = shellIcon('close');
const ClockIcon = shellIcon('clock');
const QrIcon = shellIcon('qr');

const NODE_ICONS: Record<string, LucideIcon> = {
  check: CheckIcon,
  close: CloseIcon,
  clock: ClockIcon,
  qr: QrIcon,
};

type ItemState = 'done' | 'active' | 'blocked' | 'pending';

interface TimelineItem {
  title: string;
  description: string;
  state: ItemState;
  iconName: string;
}

/**
 * statusTimeline (status.js:15-43) rendered through the timeline primitive's
 * markup (primitives.js:644-672): node + title row + caption description, with
 * the connector rail and done/active/blocked node tints from
 * components.css:891-925.
 *
 * Own class names (`.status-timeline*`): the only other web timeline is scoped
 * `.community-view .timeline*` in community.css — a different domain's sheet.
 * Geometry and colours are ported 1:1 into site.css with theme tokens.
 */
export function StatusTimeline({ registration }: { registration: RegistrationLookup }) {
  const cancelled = Boolean(registration.cancelledAt);
  const checkedIn = Boolean(registration.checkedInAt);
  const confirmed = registration.status === '已确认' || checkedIn;

  const items: TimelineItem[] = [
    {
      title: '报名已提交',
      description: `提交时间 ${fullDateTime(registration.submittedAt)}`,
      state: 'done',
      iconName: 'check',
    },
    {
      title: cancelled ? '报名已取消' : confirmed ? '名额已确认' : `候补第 ${registration.waitlist || '—'} 位`,
      description: cancelled
        ? `取消时间 ${fullDateTime(registration.cancelledAt)}`
        : confirmed
          ? '你可以按活动时间到场，现场出示报名二维码或报名编号完成签到。'
          : '前面的同学取消时会按顺序递补，递补结果会发送到你的报名邮箱。',
      state: cancelled ? 'blocked' : confirmed ? 'done' : 'active',
      iconName: cancelled ? 'close' : confirmed ? 'check' : 'clock',
    },
    {
      title: checkedIn ? '现场签到完成' : '现场签到',
      description: checkedIn
        ? `签到时间 ${fullDateTime(registration.checkedInAt)}`
        : '活动当天由工作人员扫描你的报名二维码完成核验。',
      state: checkedIn ? 'done' : cancelled ? 'blocked' : 'pending',
      iconName: 'qr',
    },
  ];

  return (
    <div className="status-timeline">
      {items.map((item) => {
        const Icon = NODE_ICONS[item.iconName] ?? ClockIcon;
        return (
          <div className="status-timeline__item" data-state={item.state} key={item.title}>
            <span className="status-timeline__node">
              <Icon aria-hidden className="ico" />
            </span>
            <div className="status-timeline__body">
              <div className="status-timeline__titlerow">
                <b className="t-secondary t-strong status-timeline__title">{item.title}</b>
              </div>
              <p className="t-caption">{item.description}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}