'use client';

/**
 * 展示墙灯箱 — NOTES §11.12.
 *
 * The ruling is explicit: the lightbox is `mountOverlay({ kind: 'modal', … })`,
 * image in the body, 「打开原图」 in the footer. §3's "Modal only for irreversible
 * confirmations" governs workflow UI; a transient viewing surface with no form
 * and no draft is exempt. No new OverlayKind, no raw Radix dialog — the frozen
 * store keeps the focus trap, the Escape stack, the scroll lock and
 * `restoreOverlayFocus`, so closing hands focus back to the card action that
 * opened it.
 *
 * `className` carries the ruled `lightbox` plus a page-scoped modifier: the
 * console support surface already owns a global `.lightbox` block and its
 * stylesheet is imported after this one, so `.overlay-modal.showcase-lightbox`
 * (two classes) is what keeps this page's geometry independent of that file.
 */
import { useState } from 'react';
import { mountOverlay } from '@/components/ui/overlay';
import { ButtonLink } from '@/components/ui/button';
import { shellIcon } from '@/components/shell/icons';
import { coverOf, sourceLabel, type ShowcaseItem } from './showcase-model';

const ExternalIcon = shellIcon('external');
const ImageIcon = shellIcon('image');

function LightboxImage({ src, title }: { src: string; title: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className="lightbox__missing" role="status">
        <ImageIcon className="lightbox__missing-icon" />
        <span>这张图片暂时无法加载，可以用「打开原图」再试一次。</span>
      </div>
    );
  }
  return (
    /* The cover route 302s to a managed photo; next/image would rewrite and
       re-optimise that URL. Eager: the lightbox is on screen the moment it opens. */
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      className="lightbox__img"
      src={src}
      alt={title}
      loading="eager"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

/** Only entries with a cover can open it — a coverless design stays inert, as native. */
export function openShowcaseLightbox(item: ShowcaseItem): void {
  const src = coverOf(item);
  if (!src) return;
  mountOverlay({
    kind: 'modal',
    title: item.title,
    eyebrow: sourceLabel(item.source) || item.group || '文创设计',
    className: 'lightbox showcase-lightbox',
    body: (
      <div className="lightbox__stage">
        <LightboxImage src={src} title={item.title} />
      </div>
    ),
    footer: (
      <ButtonLink href={src} target="_blank" rel="noopener noreferrer" variant="secondary" icon={ExternalIcon}>
        打开原图
      </ButtonLink>
    ),
  });
}