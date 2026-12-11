'use client';

/**
 * The Owner-approved home banner: a quiet single-cover carousel with static
 * brand copy and a caption bar carrying `01 / 03`, prev / pause / next.
 * There are no dot indicators.
 *
 * Ported from public/app/portal/home-carousel.js. This is NOT the plaza hero
 * (components/portal/plaza-hero.tsx): the banner keeps every frame mounted and
 * links its caption, while the plaza hero keeps one frame and gates the swap on
 * the bytes arriving. The two are not interchangeable.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { heroSizes, mediaFor } from '@njuredcross/shared/image-source';
import { HomePhoto } from '@/components/media/home-photo';
import { imageReady, mayPrefetch } from '@/components/media/managed-image';
import { shellIcon } from '@/components/shell/icons';
import { useReducedMotion } from '@/lib/motion';
import { articleLink, type HomeBannerSlide } from './showcase';

const AUTOPLAY_MS = 6500;
const ExternalIcon = shellIcon('external');
const PreviousIcon = shellIcon('chevronLeft');
const NextIcon = shellIcon('chevronRight');
const pad2 = (value: number) => String(value).padStart(2, '0');

export interface HomeBannerProps {
  slides: readonly HomeBannerSlide[];
  eyebrow: string;
  /** The page's single h1 content. */
  title: ReactNode;
  motto: string;
  description: string;
  actions: ReactNode;
  ariaLabel?: string;
  roleDescription?: string;
  captionLabel?: string;
  className?: string;
}

function FrameContent({ item, priority }: { item: HomeBannerSlide; priority: boolean }) {
  const link = articleLink(item.link);
  const image = <HomePhoto item={item} priority={priority} sizes={heroSizes} />;
  if (!link) return image;
  return (
    <a href={link} target="_blank" rel="noopener noreferrer" aria-label={`${item.title}（在新窗口打开）`}>
      {image}
    </a>
  );
}

export function HomeBanner({
  slides: nextSlides,
  eyebrow,
  title,
  motto,
  description,
  actions,
  ariaLabel = '红会活动影像轮播',
  roleDescription = '轮播图',
  captionLabel = '红会影像',
  className,
}: HomeBannerProps) {
  const slides = useMemo(() => nextSlides.filter((item) => item.image).slice(0, 8), [nextSlides]);
  const multiple = slides.length > 1;
  const reduced = useReducedMotion();
  const sectionRef = useRef<HTMLElement | null>(null);
  const warmed = useRef(new Map<number, HTMLImageElement>());

  const [current, setCurrent] = useState(0);
  const [stopped, setStopped] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [announce, setAnnounce] = useState('');

  const generation = slides.map((item) => item.image).join('|');
  const [lastGeneration, setLastGeneration] = useState(generation);
  if (lastGeneration !== generation) {
    setLastGeneration(generation);
    setCurrent(0);
    setAnnounce('');
  }

  useEffect(() => {
    const sync = () => setHidden(document.hidden);
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);

  useEffect(() => () => warmed.current.clear(), []);

  const mayPlay = multiple && !stopped && !hovered && !focused && !hidden && !reduced;
  useEffect(() => {
    if (!mayPlay) return;
    const timer = window.setTimeout(() => setCurrent((value) => (value + 1) % slides.length), AUTOPLAY_MS);
    return () => window.clearTimeout(timer);
  }, [mayPlay, current, slides.length]);

  // Warm the next cover at low priority; never on save-data or 2g links.
  useEffect(() => {
    if (slides.length < 2 || !mayPrefetch()) return;
    const index = (current + 1) % slides.length;
    const source = slides[index]?.image;
    if (!source || warmed.current.has(index)) return;
    const media = mediaFor(source);
    const warm = new Image();
    let fellBack = false;
    warm.addEventListener('error', () => {
      if (!media || fellBack) return;
      fellBack = true;
      warm.removeAttribute('srcset');
      warm.removeAttribute('sizes');
      warm.src = source;
    });
    warm.referrerPolicy = 'no-referrer';
    warm.decoding = 'async';
    warm.loading = 'eager';
    warm.fetchPriority = 'low';
    if (media) {
      warm.width = media.width;
      warm.height = media.height;
      warm.sizes = heroSizes;
      warm.srcset = media.srcset;
    }
    warm.src = media?.src || source;
    warmed.current.set(index, warm);
    void imageReady(warm).catch(() => warmed.current.delete(index));
  }, [current, slides]);

  const show = useCallback(
    (index: number) => {
      if (!slides.length) return;
      const next = (index + slides.length) % slides.length;
      setCurrent(next);
      setAnnounce(`第 ${next + 1} 张，共 ${slides.length} 张：${slides[next]?.title}`);
    },
    [slides],
  );

  const move = useCallback(
    (step: number) => {
      if (slides.length < 2) return;
      show(current + step);
    },
    [current, show, slides.length],
  );

  const item = slides[current];
  const captionText = item?.title || '红会活动影像';
  const captionLink = articleLink(item?.link);
  const frames = slides.length ? slides : [null];

  return (
    <section
      ref={sectionRef}
      className={className ? `home-banner home-banner--framed ${className}` : 'home-banner home-banner--framed'}
      aria-label={ariaLabel}
      aria-roledescription={roleDescription}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event) => setFocused(sectionRef.current?.contains(event.relatedTarget) ?? false)}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        move(event.key === 'ArrowLeft' ? -1 : 1);
      }}
    >
      <div className="home-banner__copy">
        <div className="home-banner__copy-main">
          <p className="home-banner__eyebrow">{eyebrow}</p>
          <h1>{title}</h1>
          <p className="home-banner__motto">{motto}</p>
        </div>
        <div className="home-banner__copy-footer">
          <p className="home-banner__description">{description}</p>
          <div className="home-banner__actions">{actions}</div>
        </div>
      </div>

      <div className="home-banner__stage">
        {frames.map((frame, index) => {
          const active = index === current;
          return (
            <div
              key={`${index}-${frame?.image ?? 'placeholder'}`}
              className="home-banner__frame"
              data-offset={active ? '0' : index < current ? '-1' : '1'}
              aria-hidden={!active}
              inert={!active}
            >
              {frame ? <FrameContent item={frame} priority={index === 0} /> : <HomePhoto item={null} />}
            </div>
          );
        })}
      </div>

      <div className="home-banner__caption-bar">
        <a
          className="home-banner__caption"
          target="_blank"
          rel="noopener noreferrer"
          href={captionLink ?? undefined}
          aria-label={captionLink ? `${captionText}（在新窗口打开）` : undefined}
          title={captionText}
        >
          <span className="home-banner__caption-label">{captionLabel}</span>
          <span className="home-banner__caption-text">{captionText}</span>
          <ExternalIcon aria-hidden className="ico" />
        </a>
        <div className="home-banner__controls">
          <button
            type="button"
            className="home-banner__arrow home-banner__arrow--prev"
            aria-label="上一张图片"
            hidden={!multiple}
            onClick={() => move(-1)}
          >
            <PreviousIcon aria-hidden className="ico" />
          </button>
          <span
            className="home-banner__counter"
            aria-label={slides.length ? `第 ${current + 1} 张，共 ${slides.length} 张` : ''}
          >
            {slides.length ? `${pad2(current + 1)} / ${pad2(slides.length)}` : ''}
          </span>
          <button
            type="button"
            className="home-banner__arrow home-banner__arrow--next"
            aria-label="下一张图片"
            hidden={!multiple}
            onClick={() => move(1)}
          >
            <NextIcon aria-hidden className="ico" />
          </button>
          <span className="home-banner__control-divider" aria-hidden="true" />
          <button
            type="button"
            className="home-banner__pause"
            hidden={!multiple}
            aria-pressed={stopped}
            onClick={() => setStopped((value) => !value)}
          >
            {stopped ? '播放轮播' : '暂停轮播'}
          </button>
        </div>
      </div>

      <span className="sr-only" role="status" aria-live="polite">
        {announce}
      </span>
    </section>
  );
}