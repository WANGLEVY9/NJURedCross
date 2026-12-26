'use client';

import { useRef, useState, type ReactNode } from 'react';
import { ArrowUpRight, ChevronDown, ChevronUp } from 'lucide-react';
import { HomeAlbum } from './home-album';
import type { PhotoItem } from '@/components/media/home-photo';
import { ShellLink } from '@/components/shell/shell-link';
import { articleLink, storyDate, type HomeStory } from './showcase';

function StoryEntry({ item }: { item: HomeStory }) {
  const href = articleLink(item.link);
  const content = (
    <div>
      {item.date && (
        <time dateTime={item.dateTime || item.date.replaceAll('.', '-')}>
          <span>{item.date}</span>
          {item.dateLabel ? <small>{item.dateLabel}</small> : null}
        </time>
      )}
      <h3>{item.title}</h3>
      {item.detail && <p>{item.detail}</p>}
      {href && <ArrowUpRight aria-hidden />}
    </div>
  );
  return (
    <li>
      {href ? (
        <a className="home-footprints__story" href={href} target="_blank" rel="noopener noreferrer">
          {content}
        </a>
      ) : <div className="home-footprints__story">{content}</div>}
    </li>
  );
}

const RECENT = 3;

export function HomeStories({ photos, stories, children }: { photos: PhotoItem[]; stories: HomeStory[]; children: ReactNode }) {
  const shown: PhotoItem[] = photos.length ? photos.slice(0, 4) : [{}, {}];
  const ordered = [...stories].sort((a, b) => storyDate(b).localeCompare(storyDate(a)));
  const [expanded, setExpanded] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const entries = ordered.map((item, index) => <StoryEntry key={`${item.title ?? 'story'}-${index}`} item={item} />);
  return (
    <div className="home-stories">
      <div className="home-chronicle">
        {children}
        <section className="home-footprints" aria-labelledby="home-footprints-title">
          <div className="home-desk__heading">
            <h2 id="home-footprints-title">红会足迹</h2>
            {entries.length > RECENT && (
              <button type="button" ref={toggle} aria-expanded={expanded} aria-controls="home-history" onClick={() => setExpanded(!expanded)}>
                {expanded ? <>收起足迹<ChevronUp aria-hidden /></> : <>全部 {entries.length} 条<ChevronDown aria-hidden /></>}
              </button>
            )}
          </div>
          <ol className="home-footprints__list">
            {entries.length ? entries.slice(0, RECENT) : <li className="home-footprints__empty">新的红会足迹，正在记录。</li>}
          </ol>
        </section>
        <div className="home-history" id="home-history" hidden={!expanded || entries.length <= RECENT}>
          <ol className="home-footprints__list" aria-label="往期红会足迹" start={RECENT + 1}>{entries.slice(RECENT)}</ol>
          <button type="button" onClick={() => {
            setExpanded(false);
            toggle.current?.focus({ preventScroll: true });
            toggle.current?.scrollIntoView({ block: 'center' });
          }}>收起足迹 <ChevronUp aria-hidden /></button>
        </div>
      </div>
      <section className="home-volunteers" aria-labelledby="home-volunteers-title">
        <div className="home-desk__heading">
          <h2 id="home-volunteers-title">志愿者风采</h2>
          <ShellLink href="/photos">上传活动照片 <ArrowUpRight aria-hidden /></ShellLink>
        </div>
        <HomeAlbum photos={shown} />
      </section>
    </div>
  );
}