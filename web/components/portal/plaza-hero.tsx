'use client';

/**
 * React port of public/app/portal/plaza-hero.js — the framed hero shared by the
 * activity, outreach, community and materials plazas.
 *
 * This is NOT the home banner. The homepage uses home-carousel.js, which keeps
 * every frame in the DOM and links its caption; the plaza hero keeps one frame,
 * gates the swap on the bytes arriving, and crossfades over 420ms. The two are
 * not interchangeable.
 *
 * Only the framed path is ported: the native module also carries a `banner`
 * variant and a non-framed plaza variant, and neither has a caller anywhere in
 * the repository.
 *
 * A failed or slow load leaves the current photograph on screen and adds a
 * visible notice, so the frame never blanks.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { framedHeroSizes, mediaFor } from '@njuredcross/shared/image-source';
import { ManagedImage, imageReady, mayPrefetch } from '@/components/media/managed-image';
import { shellIcon } from '@/components/shell/icons';
import { cn } from '@/lib/cn';
import { DUR, useReducedMotion } from '@/lib/motion';

const AUTOPLAY_MS = 6500;
const READY_BUDGET_MS = 4000;
const PreviousIcon = shellIcon('chevronLeft');
const NextIcon = shellIcon('chevronRight');
const pad2 = (value: number) => String(value).padStart(2, '0');

export interface PlazaSlide {
  image?: string;
  alt?: string;
  position?: string;
}

export interface PlazaHeroProps {
  slides: readonly PlazaSlide[];
  eyebrow?: string;
  title: ReactNode;
  motto?: string;
  description?: string;
  actions?: ReactNode;
  ariaLabel?: string;
  placeholderTitle?: string;
  className?: string;
}

interface Pending {
  index: number;
  ticket: number;
}

export function PlazaHero({
  slides,
  eyebrow = '',
  title,
  motto,
  description,
  actions,
  ariaLabel,
  placeholderTitle = '校园里的每一份善意',
  className,
}: PlazaHeroProps) {
  const items = useMemo(() => (slides.length ? slides : [{ alt: '' }]), [slides]);
  const reduced = useReducedMotion();
  const sectionRef = useRef<HTMLElement | null>(null);
  const prefetched = useRef(new Map<number, HTMLImageElement>());
  const request = useRef(0);
  const loadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [active, setActive] = useState(0);
  const [pending, setPending] = useState<Pending | null>(null);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [cycle, setCycle] = useState(0);
  const [retry, setRetry] = useState(0);
  // Only the very first frame is eager/high; every later frame is already warm
  // from the prefetch or the incoming mount, so it must not compete for bandwidth.
  const [swapped, setSwapped] = useState(false);

  const generation = items.map((item) => item.image ?? '').join('|');
  const [lastGeneration, setLastGeneration] = useState(generation);
  if (lastGeneration !== generation) {
    setLastGeneration(generation);
    setActive(0);
    setPending(null);
    setVisible(false);
    setBusy(false);
    setMissing(false);
    setAnnouncement('');
  }

  useEffect(() => {
    request.current += 1;
    setSwapped(false);
    prefetched.current.clear();
    if (loadTimer.current) clearTimeout(loadTimer.current);
  }, [generation]);

  useEffect(() => {
    const sync = () => setHidden(document.hidden);
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      document.removeEventListener('visibilitychange', sync);
      if (loadTimer.current) clearTimeout(loadTimer.current);
    };
  }, []);

  const abandon = useCallback((ticket: number) => {
    if (ticket !== request.current) return;
    if (loadTimer.current) clearTimeout(loadTimer.current);
    setBusy(false);
    setPending(null);
    setVisible(false);
    setMissing(true);
  }, []);

  const settle = useCallback(
    (ticket: number, index: number) => {
      if (ticket !== request.current) return;
      if (loadTimer.current) clearTimeout(loadTimer.current);
      setBusy(false);
      if (reduced) {
        setSwapped(true);
        setActive(index);
        setPending(null);
        setVisible(false);
        return;
      }
      // A cached image can settle in the same commit that mounted it at opacity
      // 0; give the browser one frame to paint that state or the fade is skipped.
      requestAnimationFrame(() => {
        if (ticket === request.current) setVisible(true);
      });
    },
    [reduced],
  );

  // The incoming frame overlaps the outgoing one for exactly one crossfade, then
  // becomes the current frame. Both stay inside the art container throughout.
  useEffect(() => {
    if (!visible || !pending) return;
    const timer = setTimeout(() => {
      setSwapped(true);
      setActive(pending.index);
      setPending(null);
      setVisible(false);
      setMissing(false);
    }, DUR.crossfade);
    return () => clearTimeout(timer);
  }, [visible, pending]);

  useEffect(() => {
    if (missing) setAnnouncement('这张影像暂未加载');
  }, [missing]);

  const prefetchNext = useCallback(
    (from: number) => {
      if (items.length < 2 || !mayPrefetch()) return;
      const index = (from + 1) % items.length;
      const source = items[index].image;
      if (!source || prefetched.current.has(index)) return;
      const media = mediaFor(source);
      const warm = new Image();
      let fellBack = false;
      warm.addEventListener('error', () => {
        if (media && !fellBack) {
          fellBack = true;
          warm.dataset.fallback = 'pending';
          warm.removeAttribute('srcset');
          warm.removeAttribute('sizes');
          warm.src = source;
          return;
        }
        warm.dataset.fallback = 'failed';
      });
      warm.referrerPolicy = 'no-referrer';
      warm.decoding = 'async';
      warm.fetchPriority = 'low';
      if (media) {
        warm.sizes = framedHeroSizes;
        warm.srcset = media.srcset;
      }
      warm.src = media?.src || source;
      prefetched.current.set(index, warm);
      void imageReady(warm).catch(() => prefetched.current.delete(index));
    },
    [items],
  );

  const show = useCallback(
    (index: number, manual = false) => {
      const total = items.length;
      const next = ((index % total) + total) % total;
      const slide = items[next];
      const ticket = ++request.current;
      if (loadTimer.current) clearTimeout(loadTimer.current);
      if (!slide.image || next === active) {
        setSwapped(true);
        setActive(next);
        setPending(null);
        setVisible(false);
        setBusy(false);
        setMissing(false);
      } else {
        setMissing(false);
        setBusy(true);
        setVisible(false);
        setPending({ index: next, ticket });
        loadTimer.current = setTimeout(() => abandon(ticket), READY_BUDGET_MS);
      }
      if (manual) {
        setAnnouncement(`第 ${next + 1} 张，共 ${total} 张${slide.alt ? `：${slide.alt}` : ''}`);
        setCycle((value) => value + 1);
      }
      prefetchNext(next);
    },
    [items, active, abandon, prefetchNext],
  );

  useEffect(() => {
    if (paused || hovered || focused || hidden || reduced || items.length < 2 || pending) return;
    const timer = setInterval(() => show(active + 1), AUTOPLAY_MS);
    return () => clearInterval(timer);
  }, [paused, hovered, focused, hidden, reduced, items.length, pending, active, cycle, show]);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    show(active + (event.key === 'ArrowLeft' ? -1 : 1), true);
  };

  const caption = items[active]?.alt || placeholderTitle || '活动影像';

  const frame = (index: number, entering: boolean) => {
    const slide = items[index];
    if (!slide?.image) {
      return (
        <div key="placeholder" className="events-hero__placeholder">
          <img src="/assets/nju-red-cross-emblem-128.webp" alt="" width={96} height={96} />
          <span className="events-hero__placeholder-title">{placeholderTitle}</span>
          <small>活动影像 · 客照待传</small>
        </div>
      );
    }
    const ticket = pending?.ticket;
    return (
      <ManagedImage
        key={`${index}:${retry}`}
        source={slide.image}
        alt={slide.alt ?? ''}
        sizes={framedHeroSizes}
        priority={!entering && !swapped}
        loading={entering ? 'eager' : undefined}
        fetchPriority={entering ? 'low' : undefined}
        className={entering ? cn('is-entering', visible && 'is-visible') : undefined}
        cssVars={{ 'hero-position': slide.position || 'center' }}
        onLoad={entering ? (ticket === undefined ? undefined : () => settle(ticket, index)) : () => setMissing(false)}
        onFailure={entering ? (ticket === undefined ? undefined : () => abandon(ticket)) : () => setMissing(true)}
      />
    );
  };

  return (
    <section
      ref={sectionRef}
      className={cn('events-hero plaza-hero events-hero--framed', className)}
      aria-label={ariaLabel || (eyebrow ? `${eyebrow}精选` : '工作区影像')}
      aria-roledescription="轮播"
      data-plaza-hero=""
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!sectionRef.current?.contains(event.relatedTarget as Node | null)) setFocused(false);
      }}
      onKeyDown={onKeyDown}
    >
      <div className="events-hero__art" aria-busy={busy || undefined}>
        {frame(active, false)}
        {pending ? frame(pending.index, true) : null}
        {missing ? (
          <button
            type="button"
            className="events-hero__missing"
            title="重新加载这张影像"
            onClick={() => {
              setMissing(false);
              setRetry((value) => value + 1);
            }}
          >
            这张影像暂未加载
          </button>
        ) : null}
      </div>
      <div className="events-hero__copy">
        {eyebrow ? <p className="events-hero__eyebrow">{eyebrow}</p> : null}
        <h1>{title}</h1>
        {motto ? <p className="events-hero__motto">{motto}</p> : null}
      </div>
      <div className="events-hero__copy-footer">
        {description ? <p className="events-hero__description">{description}</p> : null}
        {actions ? <div className="events-hero__actions">{actions}</div> : null}
      </div>
      <div className="events-hero__caption-bar">
        <p className="events-hero__caption" title={caption}>
          <span className="events-hero__caption-text">{caption}</span>
        </p>
        <div className="events-hero__controls">
          <button
            type="button"
            className="events-hero__arrow events-hero__arrow--prev"
            aria-label="上一张"
            onClick={() => show(active - 1, true)}
          >
            <PreviousIcon className="ico" aria-hidden="true" />
          </button>
          <span className="events-hero__counter" aria-label={`第 ${active + 1} 张，共 ${items.length} 张`}>
            {pad2(active + 1)} / {pad2(items.length)}
          </span>
          <button
            type="button"
            className="events-hero__arrow events-hero__arrow--next"
            aria-label="下一张"
            onClick={() => show(active + 1, true)}
          >
            <NextIcon className="ico" aria-hidden="true" />
          </button>
          <span className="events-hero__control-divider" aria-hidden="true" />
          <button
            type="button"
            className="events-hero__pause"
            aria-pressed={paused}
            onClick={() => setPaused((value) => !value)}
          >
            {paused ? '播放轮播' : '暂停轮播'}
          </button>
        </div>
      </div>
      <span className="sr-only" role="status" aria-live="polite">
        {announcement}
      </span>
    </section>
  );
}