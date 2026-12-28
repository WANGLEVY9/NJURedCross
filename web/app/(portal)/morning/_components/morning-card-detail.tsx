'use client';

/**
 * The morning letter — port of buildMorningCardDetail
 * (public/app/portal/pages/morning-card-detail.js:34-102).
 *
 * One article, three surfaces: the full detail page, the plaza detail drawer and
 * the invitation preview. `invitationPreview` drops both actions so a recipient
 * can never invite back. The drawer variant is declared with data-surface rather
 * than an ancestor `.drawer` selector, because the overlay host renders outside
 * the page tree (morning.css:490-497 → `.morning-card-detail[data-surface]`).
 *
 * The postmark is the family's only bitmap. It stays on /assets/* (never
 * migrated, served by preview-site in dev), and a failed request falls back to a
 * same-size placeholder instead of native's broken-image glyph — the node itself
 * is never dropped (spec §4.4.1, Owner red line).
 */
import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Skeleton } from '@/components/ui/skeleton';
import { shellIcon } from '@/components/shell/icons';
import type { ErrorLike } from '@/lib/api';
import type { PlazaDetailView } from '../_lib/morning-api';
import { MorningCardMetadata, MorningLiveRegion } from './morning-bits';
import { fullDateTime, initials } from './morning-format';

const HeartIcon = shellIcon('heart');
const SendIcon = shellIcon('send');

export interface MorningCardDetailProps {
  card: PlazaDetailView;
  favorite?: boolean;
  onFavoriteChange?: (shouldFavorite: boolean) => Promise<boolean>;
  onInvite?: (card: PlazaDetailView) => void;
  invitationPreview?: boolean;
  surface?: 'page' | 'drawer';
}

export function MorningCardDetail({
  card,
  favorite = false,
  onFavoriteChange,
  onInvite,
  invitationPreview = false,
  surface = 'page',
}: MorningCardDetailProps) {
  const [isFavorite, setIsFavorite] = useState(favorite);
  const [favoriteError, setFavoriteError] = useState<ErrorLike | null>(null);
  const [stampFailed, setStampFailed] = useState(false);

  useEffect(() => setIsFavorite(favorite), [favorite]);

  const toggleFavorite = async () => {
    if (!onFavoriteChange) return;
    setFavoriteError(null);
    try {
      // The payload's favoriteIds is discarded: the resolved flag is the truth.
      setIsFavorite(await onFavoriteChange(!isFavorite));
    } catch (error) {
      setFavoriteError(error as ErrorLike);
    }
  };

  return (
    <article className="morning-card-detail morning-letter" data-surface={surface}>
      <div className="morning-letter__top">
        <p className="morning-letter__masthead">早安晚安 · 同行信笺</p>
        {stampFailed ? (
          <span className="morning-letter__postmark morning-letter__postmark--fallback" role="img" aria-label="南京大学红十字会 · 已审核">
            <Skeleton variant="block" className="size-10" />
          </span>
        ) : (
          /* The stamp lives on the native asset origin (nginx serves /assets/*,
             preview-site in dev), so next/image cannot optimize it. */
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            className="morning-letter__postmark"
            src="/assets/nju-red-cross-stamp-128.webp"
            alt="南京大学红十字会 · 已审核"
            width={64}
            height={64}
            decoding="async"
            onError={() => setStampFailed(true)}
          />
        )}
      </div>
      <header className="morning-card-detail__head">
        <span className="morning-card-detail__avatar" aria-hidden="true">
          {initials(card.nickname)}
        </span>
        <div className="morning-card-detail__title">
          <h2 className="t-h1 text-ink">{card.nickname || '未命名同行'}</h2>
        </div>
        {card.campus ? <Badge tone="accent">{card.campus}</Badge> : null}
      </header>
      <MorningCardMetadata card={card} />
      <section className="morning-card-detail__note morning-letter__body">
        <p className="t-label">写给愿意认识你的人</p>
        <p>{card.note || '这位同学还没有留下留言。'}</p>
      </section>
      <p className="t-caption t-muted">{card.publishedAt ? `发布于 ${fullDateTime(card.publishedAt)}` : '已通过管理员审核'}</p>
      {invitationPreview ? null : (
        <div className="morning-card-detail__actions">
          <Button variant={isFavorite ? 'secondary' : 'primary'} icon={HeartIcon} onClick={toggleFavorite}>
            {isFavorite ? '已收藏' : '加入收藏夹'}
          </Button>
          {onInvite ? (
            <Button variant="primary" icon={SendIcon} onClick={() => onInvite(card)}>
              发起好友邀约
            </Button>
          ) : null}
        </div>
      )}
      {favoriteError ? (
        <MorningLiveRegion>
          <Notice tone="error" title="收藏操作未完成">
            {favoriteError.message || '请稍后重试。'}
          </Notice>
        </MorningLiveRegion>
      ) : null}
    </article>
  );
}