'use client';

/**
 * 展示墙封面 — port of showcase-board.js:26-38 and :63-74.
 *
 * A cover that fails to load degrades to the icon placeholder, never to a broken
 * glyph, and the card keeps its copy and its action. Posts fall back to `image`,
 * designs to `sparkle`, exactly as native.
 *
 * The src is the API cover route, which answers 302 (no-store) to a managed
 * photo. `next/image` would rewrite that URL and optimise it a second time, and
 * `ManagedImage` resolves variants from the /assets media manifest, which does
 * not describe API routes — so this is a plain <img>, the same exception the
 * community climate card and the morning postmark already carry.
 */
import { useState } from 'react';
import { shellIcon } from '@/components/shell/icons';

const ImageIcon = shellIcon('image');
const SparkleIcon = shellIcon('sparkle');

export interface ShowcaseCoverProps {
  src: string;
  kind: 'post' | 'design';
  /** Measurement and the lightbox need the bytes immediately; lazy offscreen never loads. */
  eager?: boolean;
}

export function ShowcaseCover({ src, kind, eager = false }: ShowcaseCoverProps) {
  const [failed, setFailed] = useState(false);
  const Icon = kind === 'design' ? SparkleIcon : ImageIcon;
  if (!src || failed) {
    return (
      <div className="showcase-card__cover showcase-card__cover--empty" aria-hidden="true">
        <Icon className="ico ico--lg" />
      </div>
    );
  }
  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      className="showcase-card__cover"
      src={src}
      alt=""
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}