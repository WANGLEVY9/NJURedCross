'use client';

import type { ReactNode } from 'react';
import { HomePhoto, type PhotoItem } from '@/components/media/home-photo';
import { articleLink, storyDate, type HomeStory } from './showcase';

/** http/ javascript: links degrade to a plain div — only https survives. */
function Linked({ item, className, children }: { item: { link?: string }; className: string; children: ReactNode }) {
  const link = articleLink(item.link);
  if (!link) return <div className={className}>{children}</div>;
  return (
    <a className={className} href={link} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

export function HomeStories({ photos, stories }: { photos: PhotoItem[]; stories: HomeStory[] }) {
  // An empty photo set still renders two placeholder blocks: the section is never hidden.
  const shown: PhotoItem[] = photos.length ? photos.slice(0, 4) : [{}, {}];
  const ordered = [...stories].sort((a, b) => storyDate(b).localeCompare(storyDate(a)));

  return (
    <div className="home-stories">
      <section className="home-volunteers" aria-labelledby="home-volunteers-title">
        <h2 id="home-volunteers-title">志愿者风采</h2>
        <div className="home-volunteers__photos">
          {shown.map((item, index) => (
            <Linked key={item.image ?? `placeholder-${index}`} item={item} className="home-volunteers__photo">
              <figure>
                {/* The 2x2 grid paints ~320px-415px wide cards on desktop; the
                    shared 300px photoSizes hint selected the blurry 320w variant. */}
                <HomePhoto item={item} sizes="(max-width: 640px) 48vw, (max-width: 1280px) 32vw, 600px" />
                {item.title ? <figcaption>{item.title}</figcaption> : null}
              </figure>
            </Linked>
          ))}
        </div>
      </section>
      <section className="home-footprints" aria-labelledby="home-footprints-title">
        <h2 id="home-footprints-title">红会足迹</h2>
        <ol className="home-footprints__list" tabIndex={0} aria-label="红会足迹时间轴，可上下滚动查看更多">
          {ordered.length ? (
            ordered.map((item, index) => (
              <li key={`${item.title ?? 'story'}-${index}`}>
                <Linked item={item} className="home-footprints__story">
                  <div>
                    {item.date ? (
                      <time dateTime={item.dateTime || item.date.replaceAll('.', '-')}>
                        <span>{item.date}</span>
                        {item.dateLabel ? <small>{item.dateLabel}</small> : null}
                      </time>
                    ) : null}
                    <h3>{item.title}</h3>
                    {item.detail ? <p>{item.detail}</p> : null}
                  </div>
                </Linked>
              </li>
            ))
          ) : (
            <li className="home-footprints__empty">新的红会足迹，正在记录。</li>
          )}
        </ol>
      </section>
    </div>
  );
}