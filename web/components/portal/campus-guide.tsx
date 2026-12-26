'use client';

import { useState, type ReactNode } from 'react';
import { ArrowRight, ChevronRight, Compass } from 'lucide-react';
import { ShellLink } from '@/components/shell/shell-link';
import { Modal } from '@/components/ui/overlay';
import handbook from '../../../packages/uno-campus/public/assets/campus/gege-01.webp';
import flag from '../../../packages/uno-campus/public/assets/campus/gege-03.webp';
import check from '../../../packages/uno-campus/public/assets/campus/gege-04.webp';
import heart from '../../../packages/uno-campus/public/assets/campus/gege-05.webp';
import book from '../../../packages/uno-campus/public/assets/campus/gege-07.webp';
import wave from '../../../packages/uno-campus/public/assets/campus/gege-14.webp';
import './campus-guide.css';

const stops = {
  events: {
    label: '参加活动', pose: handbook, heading: '第一次来红会？',
    tip: '在活动广场挑一场感兴趣的活动，看看时间和校区。报名后，记得保存报名编号。',
    action: '去活动广场', href: '/events',
  },
  status: {
    label: '查报名', pose: check, heading: '报名后，来这里查进度',
    tip: '备好报名编号和报名时填写的邮箱，就能查看确认状态、候补顺序和签到记录。',
    action: '查询报名', href: '/status',
  },
  borrow: {
    label: '借物资', pose: book, heading: '活动还缺点什么？',
    tip: '登录后选一件物资，看看还剩多少。填好用途、借用和归还日期，就可以提交申请了。',
    action: '查看可借物资', href: '/materials/borrow',
  },
  games: {
    label: '玩桌游', pose: flag, heading: '一个人也能开一局',
    tip: '选「单人练习」就能和电脑玩。想跟同学一起玩，可以试试「同屏聚会」或「好友联机」。',
    action: '去选桌游', href: '/community#games',
  },
} as const;

type Stop = (typeof stops)[keyof typeof stops];
export type GuideTopic = keyof typeof stops;

// A cached failure can settle before React attaches the error listener.
function checkPortrait(image: HTMLImageElement | null) {
  if (image?.complete && !image.naturalWidth) image.hidden = true;
}

/** Use the original transparent renders. Only the mounted pose needs an image request. */
function Portrait({ pose }: { pose: typeof wave }) {
  return (
    <span aria-hidden="true" className="campus-portrait">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img key={pose.src} ref={checkPortrait} src={pose.src} width={pose.width} height={pose.height} decoding="async"
        alt="" draggable={false} onError={event => { event.currentTarget.hidden = true; }} />
      <Compass aria-hidden />
    </span>
  );
}

export function CampusGuide({ community = false, children, topic }: { community?: boolean; children?: ReactNode; topic?: GuideTopic }) {
  const [stop, setStop] = useState<Stop | null>(null);

  return (
    <div className="campus-greeting">
      {children}
      <button type="button" className="campus-guide" aria-haspopup="dialog" aria-label="红格格带路，打开校园指南"
        onClick={() => setStop(community ? stops.games : stops.events)}>
        <Portrait pose={topic ? stops[topic].pose : community ? heart : wave} />
        <span className="campus-guide__name">红格格带路<ChevronRight aria-hidden /></span>
      </button>
      {stop && (
        <Modal open tone="neutral" title="红格格的校园指南" className="campus-handbook" width={530}
          onOpenChange={open => { if (!open) setStop(null); }}>
          <div className="campus-handbook__choices" role="group" aria-label="想做什么">
            {Object.values(stops).map(item => (
              <button type="button" key={item.href} aria-pressed={stop === item}
                onClick={() => setStop(item)}>{item.label}</button>
            ))}
          </div>
          <div className="campus-handbook__page">
            <Portrait pose={stop.pose} />
            <div className="campus-handbook__copy">
              <div role="status" aria-atomic="true">
                <h3>{stop.heading}</h3>
                <p>{stop.tip}</p>
              </div>
              <ShellLink href={community && stop === stops.games ? '#games' : stop.href}
                onClick={() => setStop(null)}>
                {stop.action}<ArrowRight aria-hidden />
              </ShellLink>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
