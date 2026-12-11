'use client';

/**
 * Plaza detail drawer — port of openMorningCardDetailModal
 * (public/app/portal/pages/morning-plaza.js:64-102).
 *
 * Native passes `placement:'center'` + `surfaceClass:'morning-detail-modal'`;
 * openDrawer never destructures either, so both are dead (§12 D8). The frozen
 * Drawer primitive already becomes a bottom sheet at ≤720px, so no placement or
 * surface prop is carried over.
 *
 * A failed load keeps the drawer open with an inline error and no retry button —
 * native has none, and the tile behind it is still the way to try another card.
 * 发起好友邀约 closes this drawer first and only then opens the invite drawer, so
 * the two never nest and focus never falls to <body> (§10 item 8).
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Drawer } from '@/components/ui/overlay';
import type { ErrorLike } from '@/lib/api';
import {
  addMorningFavorite,
  getMorningPlazaCard,
  removeMorningFavorite,
  type MorningCardDetailPayload,
  type MorningPlazaViewer,
  type PlazaDetailView,
} from '../_lib/morning-api';
import { MorningCardDetail } from './morning-card-detail';

export interface MorningDetailDrawerProps {
  cardId: string | null;
  onOpenChange: (open: boolean) => void;
  onInvite: (card: PlazaDetailView, viewer: MorningPlazaViewer) => void;
}

export function MorningDetailDrawer({ cardId, onOpenChange, onInvite }: MorningDetailDrawerProps) {
  const [payload, setPayload] = useState<MorningCardDetailPayload | null>(null);
  const [error, setError] = useState<ErrorLike | null>(null);

  useEffect(() => {
    if (!cardId) return;
    setPayload(null);
    setError(null);
    let alive = true;
    void (async () => {
      try {
        const result = await getMorningPlazaCard(cardId);
        if (alive) setPayload(result);
      } catch (failure) {
        if (alive) setError(failure as ErrorLike);
      }
    })();
    return () => {
      alive = false;
    };
  }, [cardId]);

  const favoriteChange = async (shouldFavorite: boolean) => {
    if (!cardId) return shouldFavorite;
    if (shouldFavorite) await addMorningFavorite(cardId);
    else await removeMorningFavorite(cardId);
    return shouldFavorite;
  };

  let body: ReactNode;
  if (error) {
    body = (
      <Notice tone="error" title="加载失败">
        {error.message || '暂时无法读取这张名片。'}
      </Notice>
    );
  } else if (payload) {
    body = (
      <>
        <Notice tone="info">详情弹窗仍不会展示真实姓名、学号、邮箱或联系方式。</Notice>
        <MorningCardDetail
          card={payload.card}
          favorite={payload.favorite}
          onFavoriteChange={favoriteChange}
          onInvite={(card) => {
            // Close first; the parent opens the invite drawer once this one is gone.
            onOpenChange(false);
            onInvite(card, payload.viewer);
          }}
          surface="drawer"
        />
      </>
    );
  } else {
    body = <Notice tone="neutral">正在读取名片详情…</Notice>;
  }

  return (
    <Drawer
      open={Boolean(cardId)}
      onOpenChange={onOpenChange}
      eyebrow="早安晚安 · 同行广场"
      title="名片详情"
      description="这里展示对方公开的同行名片信息和完整留言。"
      width={720}
      className="morning-overlay"
      footer={
        <>
          <span className="flex-1" />
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            关闭
          </Button>
        </>
      }
    >
      <div className="stack-4">{body}</div>
    </Drawer>
  );
}