'use client';

import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { ButtonLink } from '@/components/ui/button';
import { useAsyncRegion } from '@/components/ui/async-region';
import { HomeBanner } from './home-banner';
import { shellIcon } from '@/components/shell/icons';
import { request } from '@/lib/api';
import { timeBrowserPhase } from '@/lib/telemetry';
import { HomeCranes } from './home-cranes';
import { HomeImpact } from './home-impact';
import { HomeStories } from './home-stories';
import { LightField } from './light-field';
import { deriveHomeModel, flattenShowcase, type ShowcaseItem, type ShowcasePayload } from './showcase';

const ArrowRightIcon = shellIcon('arrowRight');
const MegaphoneIcon = shellIcon('megaphone');
const CalendarIcon = shellIcon('calendar');

export function HomeView() {
  // The showcase service is independent of the participation statistics and
  // fails silently: the configured homepage stays usable without it.
  const showcase = useAsyncRegion<ShowcaseItem[]>({
    load: () =>
      timeBrowserPhase('/', 'api', async () => flattenShowcase(await request<ShowcasePayload>('/api/public/showcase'))),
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
    <div className="view home-page home-redesign shell-container">
      <LightField className="home-light-field" />
      <HomeBanner
        slides={model.slides}
        eyebrow="NJU RED CROSS · 校园人道行动"
        title={
          <>
            让善意，
            <br />
            在南大发生
          </>
        }
        motto="人道 · 博爱 · 奉献"
        description="从一次报名、一次陪伴开始，让每一份青年热情都有回应。"
        actions={
          <>
            <ButtonLink href="/events" variant="primary" iconAfter={ArrowRightIcon}>
              参与活动
            </ButtonLink>
            <ButtonLink href="/community" variant="secondary" iconAfter={ArrowRightIcon} className="home-banner__action--quiet">
              了解红会
            </ButtonLink>
          </>
        }
      />
      <HomeImpact />
      <HomeCranes />
      <nav className="home-service-links" aria-label="常用服务入口">
        <ButtonLink href="/submit" variant="primary" icon={Plus}>
          我要投稿
        </ButtonLink>
        <ButtonLink href="/outreach" variant="secondary" icon={MegaphoneIcon}>
          宣传广场
        </ButtonLink>
        <ButtonLink href="/events" variant="secondary" icon={CalendarIcon}>
          活动广场
        </ButtonLink>
      </nav>
      <HomeStories photos={model.photos} stories={model.stories} />
    </div>
  );
}