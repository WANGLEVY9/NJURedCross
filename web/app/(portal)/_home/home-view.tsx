'use client';

import { useEffect, useState } from 'react';
import { useAsyncRegion } from '@/components/ui/async-region';
import { ArrowUpRight } from 'lucide-react';
import { ShellLink } from '@/components/shell/shell-link';
import { HomeBanner } from './home-banner';
import { request } from '@/lib/api';
import { timeBrowserPhase } from '@/lib/telemetry';
import { HomeCranes } from './home-cranes';
import { HomeImpact } from './home-impact';
import { HomeStories } from './home-stories';
import { deriveHomeModel, flattenShowcase, type ShowcaseItem, type ShowcasePayload } from './showcase';
import { HomeAlbum } from './home-album';
import { FindActivity } from './find-activity';
import { HomeLead } from './home-lead';

export function HomeView() {
  // The showcase service is independent of the participation statistics and
  // fails silently: the configured homepage stays usable without it.
  const showcase = useAsyncRegion<ShowcaseItem[]>({
    load: async () => flattenShowcase(await request<ShowcasePayload>('/api/public/showcase')),
  });
  const [model, setModel] = useState(() => deriveHomeModel([]));

  useEffect(() => {
    void timeBrowserPhase('/', 'render', () => {
      setModel(deriveHomeModel(showcase.data ?? []));
    });
  }, [showcase.data]);

  useEffect(() => {
    void timeBrowserPhase(
      '/',
      'paint',
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
  }, []);

  return (
    <div className="view home-page home-redesign">
      <HomeLead />
      <div className="home-journal shell-container">
        <HomeImpact />
        <section className="spotlight-photos" aria-label="找到活动与志愿现场">
          <FindActivity />
          <HomeAlbum />
        </section>
        <HomeStories photos={model.photos} stories={model.stories}>
          <section className="home-news" aria-labelledby="home-news-title">
            <div className="home-desk__heading">
              <h2 id="home-news-title">红会动态</h2>
              <ShellLink href="/showcase">更多推送 <ArrowUpRight aria-hidden /></ShellLink>
            </div>
            <HomeBanner slides={model.slides} captionLabel="公众号精选" />
          </section>
        </HomeStories>
        <HomeCranes />
      </div>
    </div>
  );
}
