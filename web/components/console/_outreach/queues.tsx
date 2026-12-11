'use client';

/**
 * queues 切片接缝（SPEC §3）：wishlist / skills / claims / media / schema。
 *
 * 为什么五个 tab 共用**一个**组件身份：dispatcher 只渲染 `OUTREACH_REGIONS[tab]`
 * （dispatcher.tsx:208/229），五个不同的函数身份会让 React 在切 tab 时卸载重挂，
 * 于是 D19 的「wishlist 与 claims 共用一次读取」失效、心愿清单草稿也会丢。
 * 这里把四个 lazy region 与草稿状态都提在本组件里，五个导出名全部指向同一个
 * 函数，切 tab 只是换渲染分支，实例与已加载数据都保留。
 *
 * `AsyncRegion` 自己不会调 `ensureLoaded()`，所以 lazy region 必须由 effect 驱动
 * （`useAsyncRegion` 的 loadRef 在 effect 里更新，reload 也从 effect 触发）。
 */
import { useEffect, useState } from 'react';
import { useAsyncRegion } from '@/components/ui/async-region';
import { outreachApi, skillQueueApi, taskQueueApi } from './api';
import type { OutreachRegion, OutreachRegionProps } from './dispatcher';
import type { ClaimsPayload, SchemaPreviewPayload, SkillsPayload } from './model';
import { ClaimsView } from './queues/claims';
import { MediaView, loadMediaQueues, type MediaQueuesPayload } from './queues/media';
import { SchemaView } from './queues/schema';
import { SkillsView } from './queues/skills';
import { WishlistView, initialWishlistDraft, type WishlistDraft } from './queues/wishlist';

function QueuesRegion({ tab, registerReload }: OutreachRegionProps) {
  /* D19：wishlist 与 claims 是同一个 GET /api/console/tasks/claims，只建一个 region。 */
  const claims = useAsyncRegion<ClaimsPayload>({ load: () => taskQueueApi.claims(), lazy: true });
  const skills = useAsyncRegion<SkillsPayload>({ load: () => skillQueueApi.queue(), lazy: true });
  const media = useAsyncRegion<MediaQueuesPayload>({ load: loadMediaQueues, lazy: true });
  const schema = useAsyncRegion<SchemaPreviewPayload>({ load: () => outreachApi.schemaPreview(), lazy: true });

  /* §3.1：表单不在 Drawer 内，不加 draft guard；草稿提升到这里，切 tab 不丢。 */
  const [draft, setDraft] = useState<WishlistDraft>(initialWishlistDraft);

  const { ensureLoaded: ensureClaims } = claims;
  const { ensureLoaded: ensureSkills } = skills;
  const { ensureLoaded: ensureMedia } = media;
  const { ensureLoaded: ensureSchema } = schema;

  useEffect(() => {
    if (tab === 'wishlist' || tab === 'claims') ensureClaims();
    else if (tab === 'skills') ensureSkills();
    else if (tab === 'media') ensureMedia();
    else if (tab === 'schema') ensureSchema();
  }, [tab, ensureClaims, ensureSkills, ensureMedia, ensureSchema]);

  if (tab === 'wishlist') {
    return <WishlistView region={claims} draft={draft} onDraftChange={setDraft} registerReload={registerReload} />;
  }
  if (tab === 'skills') return <SkillsView region={skills} registerReload={registerReload} />;
  if (tab === 'claims') return <ClaimsView region={claims} registerReload={registerReload} />;
  if (tab === 'media') return <MediaView region={media} registerReload={registerReload} />;
  if (tab === 'schema') return <SchemaView region={schema} registerReload={registerReload} />;
  return null;
}

/** 五个注册名 = 同一个函数身份（见文件头）。registry 直接换这五行即可。 */
export const WishlistRegion: OutreachRegion = QueuesRegion;
export const SkillsRegion: OutreachRegion = QueuesRegion;
export const ClaimsRegion: OutreachRegion = QueuesRegion;
export const MediaRegion: OutreachRegion = QueuesRegion;
export const SchemaRegion: OutreachRegion = QueuesRegion;