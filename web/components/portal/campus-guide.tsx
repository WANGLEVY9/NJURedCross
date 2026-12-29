'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, ChevronRight, Compass } from 'lucide-react';
import { DUR, EASE, prefersReducedMotion } from '@/lib/motion';
import { ShellLink } from '@/components/shell/shell-link';
import { Modal } from '@/components/ui/overlay';
import wave from './illustrations/guide-welcome.webp';
import flag from './illustrations/guide-events.webp';
import check from './illustrations/guide-status.webp';
import parcel from './illustrations/guide-borrow.webp';
import dice from './illustrations/guide-games.webp';
import './campus-guide.css';

const stops = {
  events: {
    key: 'events', label: '参加活动', heading: '第一次来红会？',
    tip: '选好校区与时间，点开活动查看报名条件。报名成功后，记得保存编号和签到凭证。',
    action: '去活动广场', href: '/events',
  },
  status: {
    key: 'status', label: '查报名', heading: '报名后，来这里查进度',
    tip: '登录后输入报名编号，就能查看确认状态、候补顺序和签到记录。由他人代报时，还需填写报名邮箱。',
    action: '查询报名', href: '/status',
  },
  borrow: {
    key: 'borrow', label: '借物资', heading: '活动还缺点什么？',
    tip: '先查可借数量，再填用途和归还日期。申请提交后，可到会员中心查看进度。',
    action: '查看可借物资', href: '/materials/borrow',
  },
  games: {
    key: 'games', label: '玩桌游', heading: '一个人也能开一局',
    tip: '选「单人练习」和电脑玩，也可以和同学试试「同屏聚会」或「好友联机」。',
    action: '去选桌游', href: '/community#games',
  },
} as const;

type Stop = (typeof stops)[keyof typeof stops];
export type GuideTopic = keyof typeof stops;

// Leave the previous portrait on stage until the next image has been decoded.
// Each visit adds at most one of the five original assets. No speculative downloads.
const poses = { welcome: wave, events: flag, status: check, borrow: parcel, games: dice };
type Pose = keyof typeof poses;

function syncPortrait(image: HTMLImageElement | null) {
  if (!image?.complete) return;
  if (image.naturalWidth) image.dataset.ready = 'true';
  else image.hidden = true;
}

// Reversing one CSS transition shortens its duration while the other layers
// keep fading. Take a single snapshot and restart all weights on the same clock.
function blendPortrait(stack: HTMLSpanElement, next: HTMLImageElement) {
  if (!next.animate || !next.getAnimations) return;
  const reduced = prefersReducedMotion();
  const layers = Array.from(stack.querySelectorAll('img'), image => ({
    image, from: reduced ? 0 : Number(getComputedStyle(image).opacity),
    to: image === next ? 1 : 0,
  }));
  for (const { image, from, to } of layers) {
    for (const animation of image.getAnimations()) animation.cancel();
    if (reduced || from === to) continue;
    image.animate([{ opacity: from }, { opacity: to }], {
      duration: DUR.base, easing: EASE.inOut, fill: 'backwards',
    });
  }
}

function Portrait({ pose, home = false }: { pose: Pose; home?: boolean }) {
  const stack = useRef<HTMLSpanElement>(null);
  const [current, setCurrent] = useState(pose);
  const [seen, setSeen] = useState<Pose[]>([pose]);
  const layers = seen.includes(pose) ? seen : [...seen, pose];

  useEffect(() => {
    if (pose === current) return;
    const next = stack.current?.querySelector<HTMLImageElement>('img[data-pose="' + pose + '"]');
    if (!next) return;

    // Allow the pointer to cross the space between signs without flashing the welcome pose.
    const pause = home ? (pose === 'welcome' ? 270 : 68) : 0;
    let cancelled = false;
    let timer: number | undefined;
    const started = performance.now();
    void next.decode().then(() => {
      if (cancelled) return;
      timer = window.setTimeout(() => {
        if (stack.current) blendPortrait(stack.current, next);
        setSeen(items => items.includes(pose) ? items : [...items, pose]);
        setCurrent(pose);
      }, Math.max(0, pause - (performance.now() - started)));
    }).catch(() => { /* Keep the last good pose on a failed or interrupted request. */ });
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [current, home, pose]);

  return (
    <span aria-hidden="true" className="campus-portrait">
      <span ref={stack} className="campus-portrait__layers" data-showing={current}>
        {layers.map(key => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={key} ref={syncPortrait} data-pose={key} data-active={current === key}
            src={poses[key].src} width={poses[key].width} height={poses[key].height}
            alt="" decoding="async" draggable={false} fetchPriority={home && key === 'welcome' ? 'high' : 'auto'}
            onLoad={event => syncPortrait(event.currentTarget)}
            onError={event => { event.currentTarget.hidden = true; }} />
        ))}
      </span>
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
        <Portrait home={!community} pose={topic ?? (community ? 'games' : 'welcome')} />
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
          <div className="campus-handbook__page" data-stop={stop.key}>
            <Portrait pose={stop.key} />
            <div className="campus-handbook__copy">
              <div role="status" aria-atomic="true">
                <h3>{stop.heading}</h3>
                <p className="campus-handbook__tips">
                  <span>{stop.tip}</span>
                  {/* Reserve the tallest wrap at this width without repeating the live announcement. */}
                  {Object.values(stops).map(item => (
                    <span key={item.key} aria-hidden="true" data-measure={item.tip} />
                  ))}
                </p>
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
