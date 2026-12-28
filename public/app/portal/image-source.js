import { h } from '../core/dom.js';
import { MEDIA } from './media-manifest.js';

export const heroSizes = '(max-width: 900px) calc(100vw - 34px), (max-width: 1699px) 65vw, 1040px';
// The framed plaza hero gives 65% of the capped frame to the photograph, so its
// breakpoints differ from the home banner's: both must pick the same variant the
// track actually displays, or a 4K original gets downloaded for a 884px slot.
export const framedHeroSizes = '(max-width: 640px) calc(100vw - 34px), (max-width: 1199px) 62vw, (max-width: 1699px) 884px, 1040px';
export const photoSizes = '(max-width: 640px) 45vw, (max-width: 1280px) 23vw, 300px';
export const mediaFor = source => MEDIA[source];

export function managedImage(source, { priority = false, sizes = heroSizes, onFailure = () => {}, onFallback = () => {}, loading, fetchpriority, ...attributes } = {}) {
  const media = MEDIA[source];
  const image = h('img', {
    ...attributes,
    loading: loading || (priority ? 'eager' : 'lazy'), decoding: 'async',
    fetchpriority: fetchpriority || (priority ? 'high' : 'low'),
    width: media?.width, height: media?.height,
    referrerpolicy: 'no-referrer',
    on: {
      load: () => { delete image.dataset.fallback; },
      error: () => {
        if (media && !image.dataset.fallback) {
          image.dataset.fallback = 'pending';
          onFallback();
          image.removeAttribute('srcset');
          image.removeAttribute('sizes');
          image.src = source;
        } else {
          image.dataset.fallback = 'failed';
          onFailure();
        }
      },
    },
    sizes: media ? sizes : null, srcset: media?.srcset, src: media?.src || source,
  });
  return image;
}

// Resolve as soon as the image bytes arrive. Decoding is left to the browser's
// own pipeline: awaiting decode() here used to hold a slide swap for seconds
// (and up to 15s before the old timeout fired) on slow connections.
export function imageReady(image) {
  if (!image) return Promise.resolve();
  if (image.complete && image.naturalWidth) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const finish = error => {
      clearTimeout(timeout);
      image.removeEventListener('load', loaded);
      image.removeEventListener('error', failed);
      if (error) reject(error);
      else resolve();
    };
    const loaded = () => finish();
    const failed = () => { if (image.dataset.fallback !== 'pending') finish(new Error('Image unavailable')); };
    const timeout = setTimeout(() => finish(new Error('Image timed out')), 4000);
    image.addEventListener('load', loaded);
    image.addEventListener('error', failed);
    if (image.complete && !image.naturalWidth) failed();
  });
}

export function mayPrefetch() {
  const connection = navigator.connection;
  return !document.hidden && !connection?.saveData && !/^(slow-)?2g$/.test(connection?.effectiveType || '');
}
