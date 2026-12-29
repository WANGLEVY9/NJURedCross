'use client';

import { useState } from 'react';
import {
  CONSOLE_SLIDES,
  EVENTS_SLIDES,
  MATERIALS_SLIDES,
  OUTREACH_SLIDES,
  type PlazaSlideSource,
} from '@njuredcross/shared/plaza-slides';
import { mediaFor, photoSizes } from '@njuredcross/shared/image-source';
import { ManagedImage } from '@/components/media/managed-image';
import { Button } from '@/components/ui/button';
import { PageHead } from '@/components/ui/panel';
import { StatusIndicator } from '@/components/ui/status-indicator';
import { mountOverlay } from '@/components/ui/overlay';
import { CONSOLE_ICONS, FALLBACK_ICON } from '../icons';
import { useSupportPaint } from './support-bits';

const SearchIcon = CONSOLE_ICONS.search ?? FALLBACK_ICON;
const DownloadIcon = CONSOLE_ICONS.download ?? FALLBACK_ICON;
const ImageIcon = CONSOLE_ICONS.image ?? FALLBACK_ICON;

interface GallerySection {
  key: string;
  title: string;
  description: string;
  slides: readonly PlazaSlideSource[];
}

const SECTIONS: readonly GallerySection[] = [
  {
    key: 'leadership',
    title: '管理层风采',
    description: '学生分会与主席团的会议、合影与日常工作影像。',
    slides: CONSOLE_SLIDES,
  },
  {
    key: 'service',
    title: '活动与服务现场',
    description: '志愿服务、宣讲与培训现场的记录。',
    // 首张与「管理层风采」的青春风采展合影同场，避免同一场景连排出现。
    slides: EVENTS_SLIDES.filter((slide) => !slide.image.includes('activity-01')),
  },
  {
    key: 'creative',
    title: '宣传与文创',
    description: '原创插画、宣传摊位与周边物资。',
    slides: [...OUTREACH_SLIDES, ...MATERIALS_SLIDES],
  },
];

const TOTAL = SECTIONS.reduce((sum, section) => sum + section.slides.length, 0);

/** gallery.js:35-43 — the widest srcset candidate, never the thumbnail. */
function largestVariant(srcset: string | undefined, fallback: string): string {
  if (!srcset) return fallback;
  const candidates = srcset
    .split(',')
    .map((part) => part.trim().split(/\s+/))
    .map(([url, width]) => ({ url: url ?? '', width: Number.parseInt(width ?? '', 10) || 0 }))
    .sort((a, b) => b.width - a.width);
  return candidates[0]?.url || fallback;
}

function LightboxFigure({ src, caption }: { src: string; caption: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <figure className="lightbox__figure">
      {failed ? (
        <span className="lightbox__missing">
          <ImageIcon aria-hidden className="lightbox__missing-icon" />
          影像文件缺失，暂时无法放大预览。
        </span>
      ) : (
        <ManagedImage
          className="lightbox__img"
          source={src}
          alt={caption || '附件预览图'}
          loading="eager"
          fetchPriority="high"
          onFailure={() => setFailed(true)}
        />
      )}
    </figure>
  );
}

function GalleryPhoto({ slide }: { slide: PlazaSlideSource }) {
  const [level, setLevel] = useState<'variant' | 'original' | 'failed'>('variant');
  const media = mediaFor(slide.image);
  // Once the variant 404s the live element carries no srcset, so native's
  // largestVariant reads the original straight off `img.src`.
  const full = level === 'variant' ? largestVariant(media?.srcset, media?.src || slide.image) : slide.image;

  const open = () => {
    const controller = mountOverlay({
      kind: 'modal',
      title: slide.alt,
      className: 'lightbox',
      body: (
        <div className="lightbox__stage">
          <button
            type="button"
            className="lightbox__backdrop"
            aria-label="关闭大图"
            onClick={() => void controller.close()}
          />
          <LightboxFigure src={full} caption={slide.alt} />
        </div>
      ),
      footer: (
        <>
          <span className="flex-1" />
          <Button
            variant="secondary"
            icon={DownloadIcon}
            onClick={() => window.open(full, '_blank', 'noopener')}
          >
            打开原图
          </Button>
        </>
      ),
    });
  };

  return (
    <button
      type="button"
      className="gallery-photo"
      aria-label={level === 'failed' ? undefined : `查看大图：${slide.alt}`}
      data-image-state={level === 'failed' ? 'failed' : undefined}
      onClick={level === 'failed' ? () => setLevel('variant') : open}
    >
      <span className="gallery-photo__print">
        {level === 'failed' ? (
          <span className="gallery-photo__missing">
            <ImageIcon aria-hidden className="gallery-photo__missing-icon" />
            影像待更新
            <span className="t-secondary underline underline-offset-4">重新加载</span>
          </span>
        ) : (
          <ManagedImage
            source={slide.image}
            alt={slide.alt}
            sizes={photoSizes}
            onFallback={() => setLevel('original')}
            onFailure={() => setLevel('failed')}
          />
        )}
        {level !== 'failed' ? (
          <span className="gallery-photo__zoom" aria-hidden>
            <SearchIcon className="gallery-photo__zoom-icon" />
          </span>
        ) : null}
      </span>
      <span className="gallery-photo__label">{slide.alt}</span>
    </button>
  );
}

function PhotoSection({ section }: { section: GallerySection }) {
  const id = `gallery-${section.key}`;
  return (
    <section className="gallery-section" aria-labelledby={id}>
      <header className="gallery-section__head">
        <div className="gallery-section__intro">
          <h2 className="gallery-section__title" id={id}>
            {section.title}
          </h2>
          <p className="gallery-section__note">{section.description}</p>
        </div>
        <span className="gallery-section__count">{`${section.slides.length} 张`}</span>
      </header>
      <div className="gallery-wall">
        {section.slides.map((slide) => (
          <GalleryPhoto key={slide.image} slide={slide} />
        ))}
      </div>
    </section>
  );
}

export function GalleryView() {
  useSupportPaint();
  return (
    <div className="wspad console-gallery">
      <PageHead
        title="红会照片墙"
        description="红会管理层与各板块的授权影像，挂在墙上一张张看，点击任意一张放大。"
        meta={<StatusIndicator label={`${TOTAL} 张授权影像`} tone="info" />}
      />
      {SECTIONS.map((section) => (
        <PhotoSection key={section.key} section={section} />
      ))}
    </div>
  );
}
