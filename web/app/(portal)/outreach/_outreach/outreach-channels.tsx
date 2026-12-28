'use client';

/**
 * 选择板块 — the four channel cards (native outreach.js:33-39).
 *
 * Each card is a single anchor: no nested button, no click interception, and no
 * aria-label of its own, so the accessible name stays the card's own text
 * (title + description + detail + 前往) exactly as native. All four targets are
 * still served by the native shell, so `ShellLink` renders a plain full-page
 * `<a href>` for them.
 */
import { ShellLink } from '@/components/shell/shell-link';
import { shellIcon } from '@/components/shell/icons';
import type { OutreachChannel } from './outreach-model';

const ArrowRightIcon = shellIcon('arrowRight');

export function OutreachChannels({ channels }: { channels: readonly OutreachChannel[] }) {
  return (
    <section className="plaza-section" aria-label="选择板块">
      <div className="plaza-section__head">
        <h2 className="t-h2">你想做什么？</h2>
        <p className="t-caption">四个板块各自独立，点击直达；投稿后可到会员中心查看审核进度。</p>
      </div>
      <div className="outreach-channels">
        {channels.map(({ title, description, detail, href, Icon }) => (
          <ShellLink key={href} href={href} className="outreach-channel">
            <span className={`plaza-art plaza-art--${href.split('/').pop()}`} aria-hidden="true">
              <span className="plaza-art__paper" />
              <span className="plaza-art__seal" />
            </span>
            <span className="outreach-channel__icon">
              <Icon className="ico ico--lg" />
            </span>
            <div className="outreach-channel__body">
              <h3 className="t-h2">{title}</h3>
              <p className="t-secondary">{description}</p>
              <p className="t-caption">{detail}</p>
            </div>
            <span className="outreach-channel__action">
              <span>前往</span>
              <ArrowRightIcon className="ico ico--sm" />
            </span>
          </ShellLink>
        ))}
      </div>
    </section>
  );
}