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
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Camera, Expand, Pause, Play, X, ZoomIn, ZoomOut } from 'lucide-react';
import { CampusSketch } from '@/app/(portal)/_home/home-art';
import { EditionMark, FoldedNote, LetterTitle, type Edition } from './postcard-art';
import { framedHeroSizes, mediaFor } from '@njuredcross/shared/image-source';
import { ManagedImage, imageReady, mayPrefetch } from '@/components/media/managed-image';
import { cn } from '@/lib/cn';
import { DUR, useReducedMotion } from '@/lib/motion';

const labels: Record<string, string> = {
  'activity-01': '青春风采展',
  'activity-02': '项目颁奖合影',
  'activity-03': '红会志愿者合影',
  'activity-04': '生命的信任宣讲会',
  'activity-05': '博爱青春服务队',
  'activity-06': '红十字青年交流',
  'outreach-1': '银杏校园 · 原创插画',
  'outreach-2': '校园宣传摊位',
  'outreach-3': '主题桌游设计',
  'community-1': '红会纪念蛋糕',
  'community-2': '博爱青春夏令营',
  'community-3': '学生分会会员大会',
  'materials-1': '红十字会会员证',
  'materials-2': '献血英雄挂件',
  'materials-3': '红会文创周边',
};

const focalPoints: Record<string, string> = {
  'materials-3': '50% 0%',
  'materials-2': '50% 37%',
  'outreach-2': '50% 10%',
  'community-3': '50% 43%',
};
const keyFor = (path = '') => path.split('/').pop()?.split('.')[0] || '';

const AUTOPLAY_MS = 6500;
const READY_BUDGET_MS = 4000;
const pad2 = (value: number) => String(value).padStart(2, '0');

export interface PlazaSlide {
  image?: string;
  alt?: string;
  position?: string;
}

export interface PlazaHeroProps {
  edition: Exclude<Edition, 'member'>;
  slides: readonly PlazaSlide[];
  eyebrow?: string;
  title: ReactNode;
  motto?: string;
  description?: ReactNode;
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
  edition,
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
  const lightbox = useRef<HTMLDialogElement | null>(null);
  const touch = useRef<[number, number] | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  useEffect(() => {
    if (!expanded) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = before; };
  }, [expanded]);
  const viewport = useRef<HTMLDivElement | null>(null);
  const suppressClick = useRef(0);
  const [retryTarget, setRetryTarget] = useState(0);
  // Keep the group centred as the viewer zooms and reset the pan for a different image.
  useLayoutEffect(() => {
    const area = viewport.current;
    if (!area || !expanded) return;
    area.scrollLeft = zoomed ? (area.scrollWidth - area.clientWidth) / 2 : 0;
    area.scrollTop = zoomed ? (area.scrollHeight - area.clientHeight) / 2 : 0;
  }, [expanded, zoomed]);
  const loadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [active, setActive] = useState(0);
  const [pending, setPending] = useState<Pending | null>(null);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);
  const [playback, setPlayback] = useState<'play' | 'pause' | null>(null);
  const paused = playback ? playback === 'pause' : reduced;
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
      setRetryTarget(next);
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
    if (expanded || paused || hidden || items.length < 2 || pending || missing) return;
    if ((hovered || focused) && playback !== 'play') return;
    const timer = setInterval(() => show(active + 1), AUTOPLAY_MS);
    return () => clearInterval(timer);
  }, [expanded, paused, hovered, focused, hidden, playback, items.length, pending, missing, active, cycle, show]);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (zoomed || event.altKey || event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    show((pending?.index ?? active) + (event.key === 'ArrowLeft' ? -1 : 1), true);
  };

  const caption = items[active]?.alt || placeholderTitle || '活动影像';
  const label = labels[keyFor(items[active]?.image)] || caption;
  const pageName = eyebrow.split('·').pop()?.trim() || '';
  const controls = (large = false) => (
    <div className="folio-controls">
      <button type="button" aria-label="上一张" onClick={() => { setZoomed(false); show((pending?.index ?? active) - 1, true); }}>
        <ArrowLeft aria-hidden="true" />
      </button>
      <span className="sr-only">第 {active + 1} 张，共 {items.length} 张</span>
      <span className="folio-counter" aria-hidden="true">
        <b>{pad2(active + 1)}</b> / {pad2(items.length)}
      </span>
      <button type="button" aria-label="下一张" onClick={() => { setZoomed(false); show((pending?.index ?? active) + 1, true); }}>
        <ArrowRight aria-hidden="true" />
      </button>
      {!large && (
        <button type="button" className="folio-pause" aria-pressed={paused} aria-label={paused ? '播放轮播' : '暂停轮播'}
          title={paused ? '播放轮播' : '暂停轮播'} onClick={() => setPlayback(paused ? 'play' : 'pause')}>
          {paused ? <Play aria-hidden /> : <Pause aria-hidden />}
        </button>
      )}
    </div>
  );
  const swipe = {
    onTouchStart: (event: React.TouchEvent) => {
      const contact = event.touches[0];
      touch.current = event.touches.length === 1 && contact && !zoomed ? [contact.clientX, contact.clientY] : null;
    },
    onTouchCancel: () => { touch.current = null; },
    onTouchEnd: (event: React.TouchEvent) => {
      const origin = touch.current;
      touch.current = null;
      const contact = event.changedTouches[0];
      if (!origin || !contact || zoomed || event.touches.length) return;
      const dx = contact.clientX - origin[0];
      if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(contact.clientY - origin[1]) * 1.4) {
        suppressClick.current = performance.now() + 320;
        show((pending?.index ?? active) + (dx < 0 ? 1 : -1), true);
      }
    },
  };

  const frame = (index: number, entering: boolean) => {
    const slide = items[index];
    if (!slide?.image) {
      return (
        <div key="placeholder" className="folio-placeholder">
          <img src="/assets/nju-red-cross-emblem-128.webp" alt="" width={96} height={96} />
          <span className="folio-placeholder-title">{placeholderTitle}</span>
          <small>活动影像 · 待更新</small>
        </div>
      );
    }
    const ticket = pending?.ticket;
    const picture = keyFor(slide.image);
    return (
      <ManagedImage
        key={`${index}:${retry}`}
        source={slide.image}
        alt={slide.alt ?? ''}
        sizes={framedHeroSizes}
        priority={!entering && !swapped}
        loading={entering ? 'eager' : undefined}
        fetchPriority={entering ? 'low' : undefined}
        className={cn(entering && 'is-entering', entering && visible && 'is-visible', picture === 'outreach-3' && 'folio-poster')}
        cssVars={{ 'hero-position': focalPoints[picture] || slide.position || 'center' }}
        onLoad={entering ? (ticket === undefined ? undefined : () => settle(ticket, index)) : () => setMissing(false)}
        onFailure={entering ? (ticket === undefined ? undefined : () => abandon(ticket)) : () => {
          if (!pending) { setRetryTarget(index); setMissing(true); }
        }}
      />
    );
  };

  return (
    <section
      ref={sectionRef}
      className={cn('folio', className)}
      data-edition={edition}
      aria-label={ariaLabel || (eyebrow ? eyebrow+'精选' : '工作区影像')}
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
      <CampusSketch />
      <div className="folio-copy">
        <div className="folio-intro">
          <p className="folio-label">{pageName}{motto && <span>{motto}</span>}</p>
          <h1>{typeof title === 'string' ? <LetterTitle edition={edition} text={title} /> : title}</h1>
          <FoldedNote edition={edition} />
        </div>
        {typeof description === 'string' ? <p className="folio-description">{description}</p> : description}
        {actions ? <div className="folio-actions">{actions}</div> : null}
      </div>
      <div className="folio-album">
        <EditionMark edition={edition} />
        <div className="folio-stage" aria-busy={busy || undefined} {...swipe}>
          {frame(active, false)}
          {pending ? frame(pending.index, true) : null}
          {missing ? (
            <button type="button" className="folio-missing" title="重新加载这张影像"
              onClick={() => {
                const target = retryTarget;
                setMissing(false);
                if (target === active) setRetry((value) => value + 1);
                else show(target, true);
              }}>
              这张影像暂未加载 · 重试
            </button>
          ) : (
            <button type="button" aria-label="查看大图" aria-haspopup="dialog" className="folio-open"
              onClick={(e) => {
                if (e.detail && performance.now() < suppressClick.current) return;
                lightbox.current?.showModal();
                setExpanded(true);
              }}>
              <span className="folio-expand"><Expand aria-hidden /></span>
            </button>
          )}
        </div>
        <div className="folio-bar">
          <p title={caption}><Camera aria-hidden /><span>{label}</span></p>
          {controls()}
        </div>
      </div>
      <dialog ref={lightbox} className="folio-dialog" aria-label={pageName+'大图'}
        onClose={() => { setExpanded(false); setZoomed(false); }}
        onClick={(event) => { if (event.target === event.currentTarget) lightbox.current?.close(); }}>
        {expanded && (
          <section>
            <div ref={viewport} className="folio-full" tabIndex={zoomed ? 0 : -1} role="group" aria-label="照片浏览区" data-zoom={zoomed || undefined} {...swipe}>
              <ManagedImage source={items[active]?.image || ''} priority sizes="100vw" alt={caption} />
            </div>
            <div className="folio-full-caption">
              <p aria-live="polite">{caption}</p>
              {controls(true)}
            </div>
            <div className="folio-full-tools">
              <button type="button" aria-label={zoomed ? '还原照片' : '放大至两倍'} onClick={() => setZoomed(value => !value)}>
                {zoomed ? <ZoomOut aria-hidden /> : <ZoomIn aria-hidden />}
              </button>
              <button type="button" aria-label="关闭大图" onClick={() => lightbox.current?.close()}><X aria-hidden /></button>
            </div>
          </section>
        )}
      </dialog>
      <span className="sr-only" role="status" aria-live="polite">{announcement}</span>
    </section>
  );
}
