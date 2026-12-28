'use client';

/** Port of morning-card-detail.js:104-151; the title is data-dependent, so metadata cannot express it. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Notice } from '@/components/ui/notice';
import { PageHead } from '@/components/ui/panel';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { useAsyncRegion } from '@/components/ui/async-region';
import { shellIcon } from '@/components/shell/icons';
import type { ApiError } from '@/lib/api';
import {
  addMorningFavorite,
  getMorningPlazaCard,
  removeMorningFavorite,
  type MorningCardDetailPayload,
  type MorningPlazaViewer,
  type PlazaDetailView,
} from '../_lib/morning-api';
import { MorningLiveRegion, useMorningPaint } from './morning-bits';
import { MorningCardDetail } from './morning-card-detail';
import { PortalLoginPanel, usePortalSession } from '@/components/portal/session-gate';
import { MorningInviteBlocked, MorningInviteDrawer } from './morning-invite-drawer';

const ChevronLeftIcon = shellIcon('chevronLeft');
const InboxIcon = shellIcon('inbox');

const TITLE_SUFFIX = ' · 南京大学红十字会';

export function MorningCardDetailView({ cardId }: { cardId: string }) {
  const { authenticated, ready } = usePortalSession();
  const [inviteCard, setInviteCard] = useState<PlazaDetailView | null>(null);
  const [blocked, setBlocked] = useState<MorningPlazaViewer | null>(null);

  // matchRoute decodes the segment (router.js:110); a malformed escape falls back
  // to native's missing-id empty state instead of throwing during render.
  const resolvedId = useMemo(() => {
    try {
      return decodeURIComponent(cardId);
    } catch {
      return '';
    }
  }, [cardId]);

  const load = useCallback(() => getMorningPlazaCard(resolvedId), [resolvedId]);
  const {
    data: payload,
    error: loadError,
    refreshError: refreshFailure,
    loading: isLoading,
    loaded,
    reload,
  } = useAsyncRegion<MorningCardDetailPayload>({ load, lazy: true });

  useMorningPaint();

  useEffect(() => {
    if (ready && authenticated && resolvedId) void reload();
  }, [ready, authenticated, resolvedId, reload]);

  useEffect(() => {
    document.title = payload
      ? `${payload.card.nickname || '同行'} · 早安晚安名片${TITLE_SUFFIX}`
      : `早安晚安名片详情${TITLE_SUFFIX}`;
  }, [payload]);

  const favoriteChange = async (shouldFavorite: boolean) => {
    if (shouldFavorite) await addMorningFavorite(resolvedId);
    else await removeMorningFavorite(resolvedId);
    return shouldFavorite;
  };

  const invite = (card: PlazaDetailView) => {
    if (payload?.viewer.canInvite === false) setBlocked(payload.viewer);
    else setInviteCard(card);
  };

  const loading = isLoading && !loaded;
  const notFound = (loadError as ApiError | null)?.code === 'card_not_found';

  return (
    <div className="view morning-view morning-card-detail-view shell-container">
      <PageHead
        label="早安晚安"
        title="名片详情"
        description="这里展示对方公开的同行名片信息和完整留言。"
        actions={
          <div className="morning-head-actions">
            <ButtonLink href="/morning/plaza" variant="secondary" icon={ChevronLeftIcon}>
              返回广场
            </ButtonLink>
          </div>
        }
        meta={
          <>
            <Badge tone="neutral">注册用户可浏览</Badge>
            <Badge tone="info">邀约需名片已发布</Badge>
          </>
        }
      />
      {!ready ? (
        <SkeletonBlock className="h-40" />
      ) : !authenticated ? (
        <PortalLoginPanel what="查看名片详情" hint="登录平台账号后即可查看已审核的广场名片。" />
      ) : (
        <div className="morning-content stack-6">
          {blocked ? (
            <MorningLiveRegion>
              <MorningInviteBlocked viewer={blocked} />
            </MorningLiveRegion>
          ) : null}
          {!resolvedId ? (
            <EmptyState icon={InboxIcon} title="名片不存在" description="请返回广场重新选择一张名片。" />
          ) : loading ? (
            <SkeletonBlock className="h-96" />
          ) : loadError ? (
            <>
              <ErrorState title={notFound ? '名片不可用' : '加载失败'} error={loadError} onRetry={() => void reload()} />
              <div className="row-3 row-wrap">
                <ButtonLink href="/morning/plaza" variant="secondary" icon={ChevronLeftIcon}>
                  返回广场
                </ButtonLink>
              </div>
            </>
          ) : payload ? (
            <>
              <Notice tone="info">详情页仍不会展示真实姓名、学号、邮箱或联系方式。</Notice>
              <MorningCardDetail
                card={payload.card}
                favorite={payload.favorite}
                onFavoriteChange={favoriteChange}
                onInvite={invite}
              />
            </>
          ) : null}
          {refreshFailure ? (
            <ErrorState title="名片更新暂未完成" error={refreshFailure} onRetry={() => void reload()} />
          ) : null}
        </div>
      )}
      <MorningInviteDrawer
        card={inviteCard}
        onOpenChange={(open) => {
          if (!open) setInviteCard(null);
        }}
        onCardRequired={() => setBlocked(payload?.viewer ?? null)}
      />
    </div>
  );
}