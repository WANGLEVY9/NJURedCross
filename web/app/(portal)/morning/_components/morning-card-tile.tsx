'use client';

/**
 * Plaza tile — port of cardNode (public/app/portal/pages/morning-plaza.js:16-62).
 *
 * The tile is a real anchor to the standalone detail route so middle-click and
 * "open in new tab" keep working, but a plain click opens the detail drawer
 * instead of navigating. It deliberately does NOT write `?card=` and the drawer
 * does not clear it on close: the deep link is one-way in the native page and
 * spec §12 D5 keeps that behaviour (a round-trip would change Back semantics).
 */
import type { MouseEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { shellIcon } from '@/components/shell/icons';
import type { PlazaCardView } from '../_lib/morning-api';
import { MorningCardMetadata } from './morning-bits';
import { initials, relative } from './morning-format';

const SendIcon = shellIcon('send');
const UserIcon = shellIcon('user');

export interface MorningCardTileProps {
  card: PlazaCardView;
  canInvite: boolean;
  onOpen: (cardId: string) => void;
}

export function MorningCardTile({ card, canInvite, onOpen }: MorningCardTileProps) {
  const publishedLabel = card.publishedAt ? `发布于 ${relative(card.publishedAt)}` : '已通过管理员审核';

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    // Let modified clicks and non-primary buttons reach the standalone route.
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onOpen(card.id);
  };

  return (
    <a
      className="morning-plaza-card"
      href={`/morning/plaza/${encodeURIComponent(card.id)}`}
      aria-label={`查看 ${card.nickname || '这位同学'} 的名片详情`}
      onClick={handleClick}
    >
      <p className="morning-plaza-card__letterhead">早安晚安 · 同行信笺</p>
      <header className="morning-plaza-card__head">
        <div className="morning-plaza-card__identity">
          <span className="morning-plaza-card__avatar" aria-hidden="true">
            {initials(card.nickname)}
          </span>
          <div className="morning-plaza-card__title">
            <h2 className="t-h3">{card.nickname || '未命名同行'}</h2>
          </div>
        </div>
        {card.campus ? <Badge tone="accent">{card.campus}</Badge> : <Badge tone="neutral">未填写校区</Badge>}
      </header>
      <MorningCardMetadata card={card} />
      <p className="morning-plaza-card__note">{card.notePreview || '这位同学还没有留下留言。'}</p>
      <footer className="morning-plaza-card__foot">
        <div className="row-2 row-wrap">
          <Badge tone={canInvite ? 'accent' : 'warning'} icon={canInvite ? SendIcon : UserIcon}>
            {canInvite ? '可发起好友邀约' : '邀约需先审核名片'}
          </Badge>
          <Badge tone="success">已通过审核</Badge>
        </div>
        <span className="t-caption t-muted">{card.hasMoreNote ? '点击查看完整留言' : publishedLabel}</span>
      </footer>
    </a>
  );
}