'use client';

/**
 * Thumbnail backfill — port of outreach.js:1785-1923, owned by the pipeline
 * slice and consumed by the media queue through `_outreach/bits.tsx`.
 *
 * Photos uploaded before the thumbnail feature shipped have no
 * `_thumbnails/<id>.jpg` in Box, so the <img> 404s and the row shows only a
 * placeholder. The repair: fetch the raw image through the same-origin proxy →
 * compress to 480px in the browser → store it back, after which everyone gets
 * a few-dozen-KB preview.
 *
 * Two traps that made people think "the photo is gone" are both closed here:
 *   1. concurrency — three at a time (native :1799), not one-by-one;
 *   2. waiting — the raw objectURL is painted as soon as it arrives (:1844-45)
 *      while compression/upload continue in the background, then the official
 *      URL is preloaded and swapped in on `load` (:1851-58).
 *
 * D16: every queue/set/objectURL is per-mount `useRef` state and src updates go
 * through keyed React state — no module-level Maps, no `document.querySelectorAll`.
 * A `refreshToken` remount therefore backfills again from scratch.
 * D9: the raw read is `requestBlob`, never a bare `fetch`.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, Image as ImageIcon, Package } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { makeThumbnail } from '@njuredcross/shared/image-thumb';
import { isArchiveRow, mediaApi } from '../api';
import { notifyOutreach } from '../bits';
import { THUMB_BACKFILL_CONCURRENCY, type MediaPhoto } from '../model';

/** Same-frame revoke flashes blank; native waits 1000ms (:1819). */
const REVOKE_DELAY_MS = 1000;

export interface ThumbBackfill {
  /** Current best src for a row: local preview, official thumbnail, or proxy. */
  thumbSrc: (photo: MediaPhoto) => string;
  /** Called from an <img> onError; archives and already-handled ids are ignored. */
  onThumbError: (photo: MediaPhoto) => void;
  /** Revoke every objectURL and stop the queue (native `dispose`). */
  dispose: () => void;
}

export function useThumbBackfill(): ThumbBackfill {
  const [sources, setSources] = useState<Record<string, string>>({});
  const queue = useRef(new Map<string, MediaPhoto>());
  const objectUrls = useRef(new Map<string, string>());
  const handled = useRef(new Set<string>());
  const running = useRef(0);
  const disposed = useRef(false);
  const timers = useRef(new Set<number>());

  const paint = useCallback((id: string, src: string) => {
    if (disposed.current) return;
    setSources((previous) => (previous[id] === src ? previous : { ...previous, [id]: src }));
  }, []);

  const release = useCallback((id: string) => {
    const url = objectUrls.current.get(id);
    if (!url) return;
    objectUrls.current.delete(id);
    const timer = window.setTimeout(() => {
      URL.revokeObjectURL(url);
      timers.current.delete(timer);
    }, REVOKE_DELAY_MS);
    timers.current.add(timer);
  }, []);

  const backfill = useCallback(
    async (id: string) => {
      try {
        const { blob } = await mediaApi.raw(id);
        if (disposed.current) return;
        release(id);
        const previewUrl = URL.createObjectURL(blob);
        objectUrls.current.set(id, previewUrl);
        // Paint the raw image immediately: no waiting for compress + upload.
        paint(id, previewUrl);

        const thumb = await makeThumbnail(blob);
        if (!thumb) return; // Cannot compress: keep the raw preview, retry next visit.
        await mediaApi.saveThumbnail(id, thumb);
        if (disposed.current) return;
        handled.current.add(id);
        // Preload the official thumbnail before swapping, or the row flashes blank.
        const official = `${mediaApi.thumbUrl(id)}?v=${Date.now()}`;
        const probe = new Image();
        probe.onload = () => {
          paint(id, official);
          release(id);
        };
        probe.src = official;
      } catch (error) {
        // 413 (raw over the 8MB relay ceiling) or 404 (just deleted): keep the
        // placeholder and never queue this id again (:1834-38).
        const status = (error as { status?: number })?.status ?? 0;
        if (status > 0) handled.current.add(id);
        // Backfill is a bonus: any other failure keeps the placeholder silently.
      }
    },
    [paint, release],
  );

  // A completed backfill re-drains the queue, so the recursion goes through a ref:
  // naming `drain` inside its own useCallback would read it before declaration.
  const drainRef = useRef<() => void>(() => {});
  const drain = useCallback(() => {
    while (!disposed.current && queue.current.size && running.current < THUMB_BACKFILL_CONCURRENCY) {
      const next = queue.current.entries().next().value;
      if (!next) return;
      const [id] = next;
      queue.current.delete(id);
      running.current += 1;
      void backfill(id).finally(() => {
        running.current -= 1;
        if (!disposed.current && queue.current.size) drainRef.current();
      });
    }
  }, [backfill]);
  useEffect(() => {
    drainRef.current = drain;
  }, [drain]);

  const onThumbError = useCallback(
    (photo: MediaPhoto) => {
      const id = photo?.id;
      if (!id || disposed.current) return;
      // Already showing a local preview, or already handled: not a missing thumb.
      if (objectUrls.current.has(id) || handled.current.has(id) || queue.current.has(id)) return;
      if (isArchiveRow(photo)) return;
      queue.current.set(id, photo);
      drain();
    },
    [drain],
  );

  const dispose = useCallback(() => {
    disposed.current = true;
    queue.current.clear();
    for (const url of objectUrls.current.values()) URL.revokeObjectURL(url);
    objectUrls.current.clear();
    for (const timer of timers.current) window.clearTimeout(timer);
    timers.current.clear();
  }, []);

  useEffect(() => {
    disposed.current = false;
    return dispose;
  }, [dispose]);

  const thumbSrc = useCallback(
    (photo: MediaPhoto) => sources[photo.id] || objectUrls.current.get(photo.id) || mediaApi.thumbUrl(photo.id),
    [sources],
  );

  return { thumbSrc, onThumbError, dispose };
}

/** The 44×33 list thumbnail (or the large drawer preview) with placeholder. */
export function MediaThumb({
  photo,
  large = false,
  backfill,
  className,
}: {
  photo: MediaPhoto;
  large?: boolean;
  backfill: ThumbBackfill;
  className?: string;
}) {
  const [missing, setMissing] = useState(false);
  const archive = isArchiveRow(photo);
  const src = backfill.thumbSrc(photo);

  // A new src (raw preview → official) must clear the previous missing flag.
  const lastSrc = useRef(src);
  useEffect(() => {
    if (lastSrc.current !== src) {
      lastSrc.current = src;
      setMissing(false);
    }
  }, [src]);

  if (archive) {
    return (
      <span className={cn('media-thumb is-missing', large && 'media-thumb--lg', className)} data-slot="media-thumb">
        <Package aria-hidden className="ico" />
      </span>
    );
  }

  return (
    <span className={cn('media-thumb', large && 'media-thumb--lg', missing && 'is-missing', className)} data-slot="media-thumb">
      {/* eslint-disable-next-line @next/next/no-img-element -- console proxy bytes, not a static asset */}
      <img
        className="media-thumb__img"
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        data-thumb-id={photo.id}
        onLoad={() => setMissing(false)}
        onError={() => {
          setMissing(true);
          backfill.onThumbError(photo);
        }}
      />
      <ImageIcon aria-hidden className="ico" />
    </span>
  );
}

/**
 * Drawer-top preview. D17: the original opens through a real
 * `<a target="_blank" rel="noopener">`, never `window.open`.
 */
export function MediaPreview({ photo, backfill }: { photo: MediaPhoto; backfill: ThumbBackfill }) {
  const archive = isArchiveRow(photo);
  const [link, setLink] = useState<string | null>(null);
  const anchor = useRef<HTMLAnchorElement | null>(null);

  useEffect(() => {
    if (!link) return;
    anchor.current?.click();
    setLink(null);
  }, [link]);

  return (
    <figure className="media-preview" data-slot="media-preview">
      <MediaThumb photo={photo} large backfill={backfill} />
      <figcaption className="media-preview__bar">
        <span className="t-caption t-faint">
          {archive ? '压缩包不支持在线预览，请下载后解压查看。' : '预览为压缩图，确认光影与构图建议看原图。'}
        </span>
        <Button
          variant="ghost"
          size="sm"
          iconAfter={ExternalLink}
          onClick={async () => {
            try {
              const payload = await mediaApi.originalLink(photo.id);
              setLink(payload.link);
            } catch (error) {
              notifyOutreach({
                tone: 'warning',
                title: '原图打开失败',
                message: (error as Error)?.message || '请稍后重试。',
              });
            }
          }}
        >
          {archive ? '下载压缩包' : '查看原图'}
        </Button>
      </figcaption>
      <a ref={anchor} href={link ?? undefined} target="_blank" rel="noopener" className="hidden" tabIndex={-1} />
    </figure>
  );
}