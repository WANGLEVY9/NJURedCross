'use client';

/**
 * React port of public/app/portal/image-source.js.
 *
 * `managedImage` mutates a detached DOM node; here the same attribute set and
 * the same two-level fallback are expressed as state. The fallback level is
 * sticky (a successful load clears `data-fallback` but never re-points the img
 * at the variant that already failed), which is what keeps the original from
 * being requested in a loop.
 */
import { useEffect, useRef, useState } from 'react';
import { heroSizes, mediaFor } from '@njuredcross/shared/image-source';
import { cn } from '@/lib/cn';
import { setCssVars, type CssVars } from '@/lib/use-css-vars';

export interface ManagedImageProps {
  source: string;
  alt: string;
  priority?: boolean;
  sizes?: string;
  loading?: 'eager' | 'lazy';
  fetchPriority?: 'high' | 'low' | 'auto';
  className?: string;
  /** Written through CSSOM after mount: an SSR style attribute would break the nonce CSP. */
  cssVars?: CssVars;
  onFailure?: () => void;
  onFallback?: () => void;
  onLoad?: () => void;
}

export function ManagedImage({
  source,
  alt,
  priority = false,
  sizes = heroSizes,
  loading,
  fetchPriority,
  className,
  cssVars,
  onFailure,
  onFallback,
  onLoad,
}: ManagedImageProps) {
  const media = mediaFor(source);
  const [original, setOriginal] = useState(false);
  const [fallback, setFallback] = useState<'pending' | 'failed' | null>(null);
  const originalRef = useRef(false);
  const imageRef = useRef<HTMLImageElement | null>(null);

  const handleLoad = () => {
    setFallback(null);
    onLoad?.();
  };
  const handleError = () => {
    const image = imageRef.current;
    const expected = originalRef.current ? source : media?.src || source;
    // An error event can still be in flight for the variant we already left
    // behind; only the source currently on the element may decide the fallback.
    if (image && image.getAttribute('src') !== expected) return;
    if (media && !originalRef.current) {
      originalRef.current = true;
      setOriginal(true);
      setFallback('pending');
      onFallback?.();
      return;
    }
    setFallback('failed');
    onFailure?.();
  };

  // The server HTML already carries `src`, so a fast 404 can fire before React
  // attaches onError during hydration. Settle that case from the element itself.
  useEffect(() => {
    const image = imageRef.current;
    if (!image || !image.complete) return;
    if (image.naturalWidth) handleLoad();
    else handleError();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const serializedVars = JSON.stringify(cssVars ?? {});
  useEffect(() => {
    setCssVars(imageRef.current, JSON.parse(serializedVars) as CssVars);
  }, [serializedVars]);

  return (
    <img
      ref={imageRef}
      className={cn(className)}
      alt={alt}
      src={original ? source : media?.src || source}
      srcSet={original ? undefined : media?.srcset}
      sizes={original ? undefined : media ? sizes : undefined}
      width={media?.width}
      height={media?.height}
      loading={loading ?? (priority ? 'eager' : 'lazy')}
      decoding="async"
      fetchPriority={fetchPriority ?? (priority ? 'high' : 'low')}
      referrerPolicy="no-referrer"
      data-fallback={fallback ?? undefined}
      onLoad={handleLoad}
      onError={handleError}
    />
  );
}

/**
 * Resolve as soon as the bytes arrive, within a 4000ms budget. Decoding stays
 * with the browser: awaiting decode() used to hold a slide swap for seconds.
 * An error while the fallback is still pending is not a failure.
 */
export function imageReady(image: HTMLImageElement | null): Promise<void> {
  if (!image) return Promise.resolve();
  if (image.complete && image.naturalWidth) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const finish = (error?: Error) => {
      clearTimeout(timeout);
      image.removeEventListener('load', loaded);
      image.removeEventListener('error', failed);
      if (error) reject(error);
      else resolve();
    };
    const loaded = () => finish();
    const failed = () => {
      if (image.dataset.fallback !== 'pending') finish(new Error('Image unavailable'));
    };
    const timeout = setTimeout(() => finish(new Error('Image timed out')), 4000);
    image.addEventListener('load', loaded);
    image.addEventListener('error', failed);
    if (image.complete && !image.naturalWidth) failed();
  });
}

interface NetworkInformation {
  saveData?: boolean;
  effectiveType?: string;
}

export function mayPrefetch(): boolean {
  const connection = (navigator as Navigator & { connection?: NetworkInformation }).connection;
  return !document.hidden && !connection?.saveData && !/^(slow-)?2g$/.test(connection?.effectiveType || '');
}