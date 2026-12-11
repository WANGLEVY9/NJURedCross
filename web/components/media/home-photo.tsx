'use client';

/**
 * React port of `photo()` from public/app/portal/home-carousel.js:12-28.
 *
 * The crop is only applied when the served variant does not already carry it;
 * falling back to the uncropped original re-applies it through onFallback.
 * The four crop variables go through CSSOM (useCssVars) because the platform
 * CSP forbids SSR inline style attributes.
 */
import { useState } from 'react';
import type { ArticleCoverCrop } from '@njuredcross/shared/home-content';
import { heroSizes, mediaFor, photoSizes } from '@njuredcross/shared/image-source';
import { cn } from '@/lib/cn';
import { useCssVars, type CssVars } from '@/lib/use-css-vars';
import { ManagedImage } from './managed-image';

export interface PhotoItem {
  image?: string;
  title?: string;
  link?: string;
  crop?: ArticleCoverCrop;
}

export interface HomePhotoProps {
  item?: PhotoItem | null;
  className?: string;
  priority?: boolean;
  crop?: boolean;
  sizes?: string;
}

const NO_CROP: CssVars = {
  '--photo-ratio': null,
  '--photo-width': null,
  '--photo-left': null,
  '--photo-top': null,
};

function cropVars(region: ArticleCoverCrop): CssVars {
  return {
    '--photo-ratio': String(region.width / region.height),
    '--photo-width': `${(region.sourceWidth / region.width) * 100}%`,
    '--photo-left': `${(-region.x / region.width) * 100}%`,
    '--photo-top': `${(-region.y / region.height) * 100}%`,
  };
}

export function HomePhoto({ item, className, priority = false, crop = true, sizes }: HomePhotoProps) {
  const source = item?.image;
  const media = source ? mediaFor(source) : undefined;
  const region = item?.crop;
  const croppable = Boolean(
    crop &&
      region &&
      [region.x, region.y, region.width, region.height, region.sourceWidth].every(Number.isFinite) &&
      region.width > 0 &&
      region.height > 0,
  );
  const [state, setState] = useState({ source, failed: !source, cropped: croppable && !media?.cropped });
  // A different photograph starts a fresh fallback chain.
  if (state.source !== source) setState({ source, failed: !source, cropped: croppable && !media?.cropped });

  const frameRef = useCssVars<HTMLDivElement>(state.cropped && region ? cropVars(region) : NO_CROP);

  return (
    <div
      ref={frameRef}
      className={cn('home-photo', className, state.cropped && 'home-photo--crop')}
      data-image-state={state.failed ? 'failed' : undefined}
    >
      {state.failed || !source ? (
        <span className="home-photo__empty">活动影像待更新</span>
      ) : (
        <ManagedImage
          key={source}
          source={source}
          alt={item?.title || '红会活动影像'}
          priority={priority}
          sizes={sizes || (priority ? heroSizes : photoSizes)}
          onFailure={() => setState((previous) => ({ ...previous, failed: true }))}
          onFallback={() => setState((previous) => ({ ...previous, cropped: croppable }))}
        />
      )}
    </div>
  );
}