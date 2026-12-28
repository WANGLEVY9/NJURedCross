'use client';

/**
 * 展示墙卡片 — port of showcase-board.js:25-84.
 *
 * `showcaseCard` keeps both native variants: a linked card is one whole
 * `<a target="_blank" rel="noopener noreferrer">` ending in 「阅读原文」, and a
 * link-only entry (showcase.js:91-93 / showcase-board.js:46-51) is a plain
 * `<article>` ending in 「图片」 — never an `<a href="">`, which would point at the
 * current page. `designCard` keeps the raw `item.group`, the clamped title and
 * `笔名 · …` with the 匿名创作者 projection.
 *
 * Deliberate addition: where native's action row is an inert `<span>`, a card
 * that actually has a cover renders it as a `<button>` that opens the §11.12
 * lightbox. The article, the h3 and the row's copy are unchanged; a coverless
 * card keeps the inert span, so there is nothing to enlarge and nothing to click.
 */
import type { LucideIcon } from 'lucide-react';
import { shellIcon } from '@/components/shell/icons';
import { ShowcaseCover } from './showcase-cover';
import { openShowcaseLightbox } from './showcase-lightbox';
import { coverOf, penNameOf, sourceLabel, type ShowcaseItem } from './showcase-model';

const ImageIcon = shellIcon('image');
const ExternalIcon = shellIcon('external');
const SparkleIcon = shellIcon('sparkle');

function CardAction({ label, icon: Icon, onOpen }: { label: string; icon: LucideIcon; onOpen?: () => void }) {
  const inner = (
    <>
      <span>{label}</span>
      <Icon className="ico ico--sm" />
    </>
  );
  if (!onOpen) return <span className="showcase-card__action">{inner}</span>;
  return (
    <button type="button" className="showcase-card__action" onClick={onOpen}>
      {inner}
    </button>
  );
}

/** 公众号推文卡片：封面 + 标题 + 阅读原文（或「图片」）。 */
export function ShowcaseCard({ item, eager }: { item: ShowcaseItem; eager?: boolean }) {
  const cover = coverOf(item);
  const source = sourceLabel(item.source);
  const body = (
    <div className="showcase-card__body">
      {source ? <p className="showcase-card__source">{source}</p> : null}
      <h3 className="t-h3 line-clamp-2 showcase-card__title">{item.title}</h3>
    </div>
  );

  if (!item.link) {
    return (
      <article className="showcase-card showcase-card--nolink">
        <ShowcaseCover src={cover} kind="post" eager={eager} />
        {body}
        <CardAction label="图片" icon={ImageIcon} onOpen={cover ? () => openShowcaseLightbox(item) : undefined} />
      </article>
    );
  }

  return (
    <a className="showcase-card" href={item.link} target="_blank" rel="noopener noreferrer">
      <ShowcaseCover src={cover} kind="post" eager={eager} />
      {body}
      <CardAction label="阅读原文" icon={ExternalIcon} />
    </a>
  );
}

/** 文创作品卡片：缩略图 + 作品标题 + 笔名（匿名展示）。 */
export function DesignCard({ item, eager }: { item: ShowcaseItem; eager?: boolean }) {
  const cover = coverOf(item);
  return (
    <article className="showcase-card showcase-card--design">
      <ShowcaseCover src={cover} kind="design" eager={eager} />
      <div className="showcase-card__body">
        <p className="showcase-card__source">{item.group || '文创设计'}</p>
        <h3 className="t-h3 line-clamp-2 showcase-card__title">{item.title}</h3>
        <p className="showcase-card__pen">{`笔名 · ${penNameOf(item)}`}</p>
      </div>
      <CardAction label="文创设计" icon={SparkleIcon} onOpen={cover ? () => openShowcaseLightbox(item) : undefined} />
    </article>
  );
}