'use client';

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type TouchEvent } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, Camera, Expand, X, ZoomIn, ZoomOut } from 'lucide-react';
import { Postmark } from './home-art';
import { articleLink } from './showcase';
import { HomePhoto, type PhotoItem } from '@/components/media/home-photo';

// Published campus photographs. Order is editorial, independent of article covers.
// A single active image keeps the others off the critical rendering path.
const MOMENTS = [
  { file: '01', label: '博爱同行', title: '校园红十字项目展', alt: '穿红白志愿马甲的同学们在南京大学红十字会项目展台前合影' },
  { file: '04', label: '生命的信任', title: '志愿者宣讲会', alt: '志愿者与嘉宾在“生命的信任”宣讲会舞台上展开南大红会会旗' },
  { file: '06', label: '携手同行', title: '青年交流活动', alt: '青年志愿者们在红十字活动展板前一起比心' },
  { file: '02', label: '青春同行', title: '项目团队合影', alt: '同学们在教室展示活动奖牌和南大红会会旗' },
  { file: '03', label: '志愿伙伴', title: '我们的红会', alt: '红会志愿者身着红白马甲在教室手持会旗合影' },
] as const;

interface Moment {
  file: string;
  item: PhotoItem;
  label: string;
  title?: string;
}

const field: Moment[] = MOMENTS.map(({ file, label, title, alt }) => ({
  file, label, title, item: { image: `/assets/events-carousel/activity-${file}.webp`, title: alt },
}));
const two = (n: number) => String(n).padStart(2, '0');

/** The two collections share one viewer implementation. Only the opened
 * viewer creates a dialog. Photos with an editorial link keep that link. */
export function HomeAlbum({ photos }: { photos?: PhotoItem[] }) {
  const frames: Moment[] = photos
    ? photos.flatMap((item) => item.image ? [{
      file: item.image, label: item.title || '志愿者风采', item,
    }] : [])
    : field;
  const count = frames.length;
  const [turned, setTurned] = useState(false);
  const [active, setActive] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const lightbox = useRef<HTMLDialogElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const touchHandled = useRef(false);
  const index = active < count ? active : 0;
  const moment = frames[index];
  const item = moment?.item;

  useLayoutEffect(() => {
    const dialog = lightbox.current;
    if (expanded && dialog && !dialog.open) dialog.showModal();
  }, [expanded]);

  // The full-size image is mounted only for a deliberate open. Native scrolling
  // handles touch and keyboard panning. Centre on the group at 2x magnification.
  useLayoutEffect(() => {
    const area = viewport.current;
    if (!area || !expanded) return;
    area.scrollLeft = zoomed ? (area.scrollWidth - area.clientWidth) / 2 : 0;
    area.scrollTop = zoomed ? (area.scrollHeight - area.clientHeight) / 2 : 0;
  }, [expanded, zoomed]);

  // A horizontal swipe can start a browser fling and swallow the next tap.
  // Only claim a deliberate horizontal move, leaving vertical scroll, pinch
  // gestures and zoomed-image panning under the browser's control.
  useEffect(() => {
    if (zoomed) return;
    const nodes = [stage.current, viewport.current];
    const guard = (event: globalThis.TouchEvent) => {
      const from = touch.current;
      if (!from || event.touches.length !== 1 || !event.cancelable) return;
      const dx = Math.abs(event.touches[0].clientX - from.x);
      const dy = Math.abs(event.touches[0].clientY - from.y);
      if (dx > 8 && dx > dy * 1.6) event.preventDefault();
    };
    for (const node of nodes) node?.addEventListener('touchmove', guard, { passive: false });
    return () => {
      for (const node of nodes) node?.removeEventListener('touchmove', guard);
    };
  }, [zoomed, expanded]);

  function move(step: number) {
    setTurned(true);
    setZoomed(false);
    if (count > 1) setActive((n) => ((n < count ? n : 0) + count + step) % count);
  }

  function keyDown(event: KeyboardEvent) {
    if ((photos && !expanded) || event.ctrlKey || event.metaKey || event.altKey || (zoomed && event.target === viewport.current)) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    move(event.key === 'ArrowRight' ? 1 : -1);
  }

  function start(event: TouchEvent) {
    touchHandled.current = false;
    const first = event.touches[0];
    touch.current = event.touches.length === 1 ? { x: first.clientX, y: first.clientY } : null;
  }

  function end(event: TouchEvent) {
    const from = touch.current;
    touch.current = null;
    if (!from || event.touches.length || !event.changedTouches.length) return;
    const dx = event.changedTouches[0].clientX - from.x;
    const dy = event.changedTouches[0].clientY - from.y;
    if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.6) {
      touchHandled.current = true;
      move(dx < 0 ? 1 : -1);
    }
  }

  const swipe = { onTouchStart: start, onTouchEnd: end, onTouchCancel: () => { touch.current = null; } };
  const bar = moment && (
    <div className="home-album__bar">
      <p aria-live="polite" aria-atomic="true">
        <span className="sr-only">第 {index + 1} 张，共 {count} 张</span>
        <Camera aria-hidden /><strong>{moment.label}</strong>{moment.title && <><span aria-hidden="true">/</span>{moment.title}</>}
      </p>
      <div className="home-album__controls" hidden={count < 2}>
        <button type="button" aria-label="上一张现场照片" onClick={() => move(-1)}><ArrowLeft aria-hidden /></button>
        <span className="home-album__count" aria-hidden="true"><b>{two(index + 1)}</b> / {two(count)}</span>
        <button type="button" aria-label="下一张现场照片" onClick={() => move(1)}><ArrowRight aria-hidden /></button>
      </div>
    </div>
  );

  const dialog = expanded && moment && (
    <dialog className="home-album__dialog" ref={lightbox} aria-label={photos ? '志愿者风采大图' : '志愿现场大图'} onClose={() => { setExpanded(false); setZoomed(false); }}
      onClick={(event) => { if (event.target === event.currentTarget) lightbox.current?.close(); }}>
      <div className="home-album__inner">
        <button type="button" className="home-album__close" aria-label="关闭大图" onClick={() => lightbox.current?.close()}>
          <X aria-hidden />
        </button>
        <button type="button" className="home-album__zoom" aria-label={zoomed ? '还原照片' : '放大至两倍'}
          onClick={() => setZoomed((value) => !value)}>
          {zoomed ? <ZoomOut aria-hidden /> : <ZoomIn aria-hidden />}
        </button>
        <div
          ref={viewport}
          className="home-album__large"
          data-zoom={zoomed ? 'true' : undefined}
          tabIndex={zoomed ? 0 : undefined}
          role="group"
          aria-label={zoomed ? '已放大两倍，拖动照片或用方向键查看细节' : '完整照片'}
          {...(zoomed ? {} : swipe)}
          onPointerDown={(event) => {
            if (!zoomed || event.pointerType !== 'mouse' || event.button !== 0) return;
            event.preventDefault();
            const area = event.currentTarget;
            area.setPointerCapture(event.pointerId);
            drag.current = { x: event.clientX, y: event.clientY, left: area.scrollLeft, top: area.scrollTop };
          }}
          onPointerMove={(event) => {
            const from = drag.current;
            if (!from || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
            event.currentTarget.scrollLeft = from.left + from.x - event.clientX;
            event.currentTarget.scrollTop = from.top + from.y - event.clientY;
          }}
          onLostPointerCapture={() => { drag.current = null; }}
        >
          <HomePhoto key={moment.file} item={item} priority sizes={zoomed ? '1600px' : '(max-width: 1500px) 96vw, 1500px'} />
        </div>
        {bar}
      </div>
    </dialog>
  );

  if (photos) {
    return (
      <div className="home-volunteers__photos" onKeyDown={keyDown}>
        {photos.map((photo, i) => {
          const href = articleLink(photo.link);
          const key = photo.image ?? `placeholder-${i}`;
          const content = (
            <figure>
              <HomePhoto item={photo} sizes="(max-width: 740px) 48vw, (max-width: 1680px) 25vw, 410px" />
              {photo.title && <figcaption>{photo.title}</figcaption>}
            </figure>
          );
          if (href) return (
            <a key={key} className="home-volunteers__photo" href={href} target="_blank" rel="noopener noreferrer">
              {content}<ArrowUpRight aria-hidden />
            </a>
          );
          return (
            <div key={key} className="home-volunteers__photo">
              {content}
              {photo.image && (
                <button type="button" className="home-volunteers__open" aria-haspopup="dialog"
                  aria-label={`查看大图 · ${photo.title || '志愿者风采'}`}
                  onClick={() => {
                    setActive(frames.findIndex(frame => frame.item === photo));
                    setExpanded(true);
                  }}>
                  <Expand aria-hidden />
                </button>
              )}
            </div>
          );
        })}
        {dialog && <div className="home-album home-gallery-dialog">{dialog}</div>}
      </div>
    );
  }

  return (
    <section className="home-album" data-changed={turned || undefined} aria-label="志愿现场" aria-roledescription="照片集" onKeyDown={keyDown}>
      <Postmark />
      <div ref={stage} className="home-album__stage" {...swipe}>
        <HomePhoto key={moment.file} item={item} priority sizes="(max-width: 740px) 95vw, (max-width: 1680px) 56vw, 930px" />
        <button type="button" className="home-album__open" aria-haspopup="dialog"
          aria-label={`放大照片 · ${moment.label}，${moment.title}`}
          onClick={(event) => {
            if (event.detail && touchHandled.current) { touchHandled.current = false; return; }
            setExpanded(true);
          }}>
          <Expand aria-hidden />
        </button>
      </div>
      {bar}
      {dialog}
    </section>
  );
}
