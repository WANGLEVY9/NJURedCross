'use client';

/**
 * 高清预览 — port of public/app/portal/photo-preview.js.
 *
 * NOTES §11.12: a lightbox is `mountOverlay({ kind: 'modal' })`, never a new
 * OverlayKind and never raw Radix, so the frozen store keeps the focus trap, the
 * Escape stack, the scroll lock and `restoreOverlayFocus`. §3's "Modal only for
 * irreversible confirmations" governs workflow UI; this is a transient read-only
 * surface with no form and no draft.
 *
 * `className` carries the ruled `lightbox` plus a page-scoped modifier: the global
 * `.lightbox` block lives in console-support.css, which globals.css imports after
 * this page's sheet, so every override here is written `.overlay-modal.photo-lightbox`
 * (two classes) to stay independent of that file.
 *
 * The image is fetched as a blob through `requestBlob` (one `binary` telemetry
 * span), decoded off-DOM under a 12s deadline, and only then swapped in for the
 * card's thumbnail. The decode itself is timed as `phase:'image'` on `/photos`,
 * with the same four outcomes native reports.
 */
import { useEffect, useRef, useState } from 'react';
import { mountOverlay, type OverlayController } from '@/components/ui/overlay';
import { Button, IconButton } from '@/components/ui/button';
import { shellIcon } from '@/components/shell/icons';
import { requestBlob, type ErrorLike } from '@/lib/api';
import { reportTiming, type ClientOutcome } from '@/lib/telemetry';
import { mediaPreviewUrl } from './photos-data';
import type { Photo } from './photos-model';

const RefreshIcon = shellIcon('refresh');
const DownloadIcon = shellIcon('download');

const PREVIEW_DEADLINE_MS = 12_000;
const LOADING_TEXT = '正在加载高清预览…';

/** Decoding happens off-DOM so a slow decode never paints a half-loaded frame. */
function decodePreview(url: string, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const cleanup = () => signal.removeEventListener('abort', cancel);
    const cancel = () => {
      cleanup();
      reject(signal.reason);
    };
    signal.addEventListener('abort', cancel, { once: true });
    image.decoding = 'async';
    image.src = url;
    image.decode().then(
      () => {
        cleanup();
        resolve();
      },
      (error: unknown) => {
        cleanup();
        reject(error);
      },
    );
  });
}

function PhotoPreview({ photo, thumbnail, onDownload }: { photo: Photo; thumbnail: string; onDownload: () => void }) {
  const [preview, setPreview] = useState<string | null>(null);
  const [status, setStatus] = useState(LOADING_TEXT);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const urls = useRef(new Set<string>());

  // Closing the overlay is native's `closed`: abort the read, revoke every URL.
  useEffect(() => {
    const pending = urls.current;
    return () => {
      for (const url of pending) URL.revokeObjectURL(url);
      pending.clear();
    };
  }, []);

  useEffect(() => {
    const live = urls.current;
    let closed = false;
    const abort = new AbortController();
    const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(PREVIEW_DEADLINE_MS)]);
    const start = performance.now();
    let objectUrl: string | null = null;
    let outcome: ClientOutcome = 'success';
    setLoading(true);
    setFailed(false);
    setStatus(LOADING_TEXT);

    const load = async () => {
      try {
        const { blob } = await requestBlob(mediaPreviewUrl(photo.id), { method: 'GET', signal });
        if (closed) return;
        objectUrl = URL.createObjectURL(blob);
        signal.throwIfAborted();
        await decodePreview(objectUrl, signal);
        signal.throwIfAborted();
        if (closed) return;
        live.add(objectUrl);
        setPreview(objectUrl);
        setStatus('');
      } catch (error) {
        outcome = signal.aborted ? (closed ? 'aborted' : 'timeout') : (error as ErrorLike)?.status ? 'http' : 'network';
        if (objectUrl) {
          URL.revokeObjectURL(objectUrl);
          objectUrl = null;
        }
        if (closed) return;
        setStatus(outcome === 'timeout' ? '高清预览加载超时' : '高清预览暂时不可用');
        setFailed(true);
      } finally {
        if (!closed) setLoading(false);
        reportTiming({ route: '/photos', phase: 'image', durationMs: performance.now() - start, outcome });
      }
    };
    void load();

    return () => {
      closed = true;
      abort.abort();
      if (objectUrl && !live.has(objectUrl)) URL.revokeObjectURL(objectUrl);
    };
  }, [attempt, photo.id]);

  const source = preview ?? thumbnail;
  return (
    <div className="photo-lightbox__panel">
      <figure className="photo-lightbox__figure" aria-busy={loading || undefined}>
        {source ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img className="photo-lightbox__img" src={source} alt={preview ? photo.filename : ''} decoding="async" />
        ) : null}
      </figure>
      <div className="photo-lightbox__bar">
        <span className="photo-lightbox__name">{`${photo.filename} · ${photo.center || ''} / ${photo.activity}`}</span>
        <span className="photo-lightbox__controls">
          <span className="t-caption" role="status">
            {status}
          </span>
          {failed ? (
            <Button variant="ghost" size="sm" icon={RefreshIcon} onClick={() => setAttempt((value) => value + 1)}>
              重试
            </Button>
          ) : null}
          <IconButton label="下载原图" icon={DownloadIcon} variant="ghost" onClick={onDownload} />
        </span>
      </div>
    </div>
  );
}

/** The card's already-decoded thumbnail paints first; the full frame replaces it. */
export function openPhotoPreview({
  photo,
  thumbnail = '',
  onDownload,
}: {
  photo: Photo;
  thumbnail?: string;
  onDownload: () => void;
}): OverlayController {
  return mountOverlay({
    kind: 'modal',
    title: photo.filename,
    eyebrow: `${photo.center || ''} / ${photo.activity}`,
    className: 'lightbox photo-lightbox',
    body: <PhotoPreview photo={photo} thumbnail={thumbnail} onDownload={onDownload} />,
  });
}