'use client';

import { useEffect, useState } from 'react';
import { ButtonLink } from '@/components/ui/button';
import { useAsyncRegion } from '@/components/ui/async-region';
import { ArrowUpRight } from 'lucide-react';
import { CampusGuide } from '@/components/portal/campus-guide';
import { ShellLink } from '@/components/shell/shell-link';
import { CampusSketch, GameIcon, InkStroke, KitIcon, LetterIcon, PaperFlight, PhotosIcon, RegistrationIcon } from './home-art';
import { HomeAlbum } from './home-album';
import { HomeBanner } from './home-banner';
import { shellIcon } from '@/components/shell/icons';
import { request } from '@/lib/api';
import { timeBrowserPhase } from '@/lib/telemetry';
import { HomeCranes } from './home-cranes';
import { HomeImpact } from './home-impact';
import { HomeStories } from './home-stories';
import { deriveHomeModel, flattenShowcase, type ShowcaseItem, type ShowcasePayload } from './showcase';

const ArrowRightIcon = shellIcon('arrowRight');

const services = [
  { title: '查询报名', note: '查看报名进度', href: '/status', Icon: RegistrationIcon },
  { title: '借用物资', note: '查库存与借用', href: '/materials/borrow', Icon: KitIcon },
  { title: '我要投稿', note: '提交活动稿件', href: '/submit', Icon: LetterIcon },
  { title: '照片归档', note: '上传活动照片', href: '/photos', Icon: PhotosIcon },
  { title: '校园桌游', note: '练习或约好友', href: '/community#games', Icon: GameIcon },
] as const;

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
    <div className="view home-page home-redesign shell-container">
      <div className="home-lead">
        <div className="home-spread">
          <CampusSketch />
          <div className="home-banner__copy">
            <div className="home-banner__copy-main">
              <p className="home-banner__eyebrow">人道<span>·</span>博爱<span>·</span>奉献</p>
              <h1>让<em>善意<InkStroke /></em>，<br />在南大发生</h1>
              <PaperFlight />
            </div>
            <div className="home-banner__copy-footer">
              <CampusGuide>
                <p className="home-banner__description">
                  从应急救护到无偿献血，<br />和南大红会一起，<span className="whitespace-nowrap">把关心变成行动。</span>
                </p>
              </CampusGuide>
              <div className="home-banner__actions">
                <ButtonLink href="/events" variant="primary" iconAfter={ArrowRightIcon}>
                  参与活动
                </ButtonLink>
                <ButtonLink href="/about" variant="secondary" iconAfter={ArrowRightIcon} className="home-banner__action--quiet">
                  了解红会
                </ButtonLink>
              </div>
            </div>
          </div>
          <HomeAlbum />
        </div>
        <div className="home-desk">
          <nav className="home-services" aria-label="常用服务入口">
            <div className="home-services__grid">
              {services.map(({ title, href, note, Icon }) => (
                <ShellLink key={href} href={href}>
                  <Icon />
                  <strong>{title}</strong>
                  <span>{note}</span>
                  <ArrowRightIcon aria-hidden />
                </ShellLink>
              ))}
            </div>
          </nav>
        </div>
      </div>
      <HomeStories photos={model.photos} stories={model.stories}>
        <section className="home-news" aria-labelledby="home-news-title">
          <div className="home-desk__heading">
            <h2 id="home-news-title">红会动态</h2>
            <ShellLink href="/showcase">更多推送 <ArrowUpRight aria-hidden /></ShellLink>
          </div>
          <HomeBanner slides={model.slides} captionLabel="公众号精选" />
        </section>
      </HomeStories>
      <HomeImpact />
      <HomeCranes />
    </div>
  );
}
