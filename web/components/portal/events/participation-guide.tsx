'use client';

/**
 * Port of `public/app/portal/participation-guide.js` (42 lines).
 *
 * The 30s module cache, the four section titles, the paragraph split, the image
 * URL allowlist and the local WebP variants are kept verbatim: the allowlist is
 * a security boundary (only `https:` or `/assets/blood-guide/<safe-name>`), and
 * the WebP `<picture>` is what keeps the published reference photos at 331KB
 * instead of 1.8MB. Images stay bare `<img>` — `/assets/*` is served by the
 * native host, so `next/image` has nothing to optimise.
 *
 * Missing media never hides a section: the figure simply fails to load while
 * the text and the rest of the guide stay on screen.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { request } from '@/lib/api';
import { openDrawer } from '@/components/ui/overlay';
import { shellIcon } from '@/components/shell/icons';
import type { Notify } from './activity-bits';
import type { WorkflowRegistration } from './activity-semantics';

const CalendarIcon = shellIcon('calendar');

export const GUIDE_TITLES: Record<string, string> = {
  training: '前期培训',
  location: '服务点位',
  hours: '时长查询',
  checkin: '签到示例',
};

const GUIDE_KEYS = ['training', 'location', 'hours', 'checkin'] as const;
export type GuideKey = (typeof GUIDE_KEYS)[number];

export type ParticipationGuide = Record<string, string>;

const WEBP_VARIANTS = new Set([
  '/assets/blood-guide/location-reference.png',
  '/assets/blood-guide/training-reference.png',
  '/assets/blood-guide/checkin-reference.png',
]);

function GuideFigure({ url, index, title }: { url: string; index: number; title: string }) {
  /* eslint-disable-next-line @next/next/no-img-element -- 原生 public 资产（/assets/blood-guide/*），不经 Next 资产管线 */
  const image = <img src={url} alt={`${title}参考图 ${index + 1}`} loading="lazy" decoding="async" />;
  const webp = WEBP_VARIANTS.has(url) ? url.replace(/\.png$/, '.webp') : null;
  return (
    <figure>
      <a href={url} target="_blank" rel="noopener noreferrer">
        {webp ? (
          <picture>
            <source srcSet={webp} type="image/webp" />
            {image}
          </picture>
        ) : (
          image
        )}
      </a>
      <figcaption>点击图片可查看大图</figcaption>
    </figure>
  );
}

export function GuideSection({ guide, section }: { guide: ParticipationGuide; section: GuideKey }) {
  const paragraphs = String(guide[section] || '说明待补充').split(/\n\s*\n/);
  const images = String(guide[`${section}Image`] || '')
    .split('\n')
    .filter((url) => /^https:\/\//.test(url) || /^\/assets\/blood-guide\/[A-Za-z0-9_.-]+$/.test(url));
  return (
    <section className="blood-participation-guide">
      {paragraphs.map((text, index) => {
        const [title, ...rest] = text.split('\n');
        return (
          <div className="blood-guide-block" key={`${section}-${index}`}>
            {rest.length ? (
              <>
                <h3>{title}</h3>
                <p>{rest.join('\n')}</p>
              </>
            ) : (
              <p>{title}</p>
            )}
          </div>
        );
      })}
      {images.map((url, index) => (
        <GuideFigure key={url} url={url} index={index} title={GUIDE_TITLES[section]} />
      ))}
    </section>
  );
}

let cached: Promise<ParticipationGuide> | null = null;
let loadedAt = 0;

function loadGuide(): Promise<ParticipationGuide> {
  if (!cached || Date.now() - loadedAt > 30000) {
    loadedAt = Date.now();
    cached = request<{ guide: ParticipationGuide }>('/api/public/participation-guide')
      .then((data) => data.guide)
      .catch((error: unknown) => {
        cached = null;
        throw error;
      });
  }
  return cached;
}

function GuideLink({ section, onFeedback }: { section: GuideKey; onFeedback?: Notify }) {
  const open = useCallback(async () => {
    try {
      const guide = await loadGuide();
      openDrawer({
        title: GUIDE_TITLES[section],
        width: 880,
        body: <GuideSection guide={guide} section={section} />,
        footer: null,
      });
    } catch (error) {
      onFeedback?.({
        tone: 'error',
        title: '参与说明暂时无法加载',
        message: (error as Error)?.message || '请稍后重试。',
      });
    }
  }, [section, onFeedback]);
  return (
    <a
      href={`#blood-guide-${section}`}
      onClick={(event) => {
        event.preventDefault();
        void open();
      }}
    >
      {GUIDE_TITLES[section]}
    </a>
  );
}

export function BloodParticipationSummary({ onFeedback }: { onFeedback?: Notify }) {
  const [overview, setOverview] = useState('献血车活动报名');
  useEffect(() => {
    let active = true;
    void loadGuide()
      .then((guide) => {
        if (active && guide.overview) setOverview(guide.overview);
      })
      .catch(() => {
        /* Native keeps the default sentence when the guide is unavailable. */
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <div className="blood-participation-summary">
      <p>{overview}</p>
      <ul className="blood-participation-links">
        {GUIDE_KEYS.map((key) => (
          <li key={key}>
            <GuideLink section={key} onFeedback={onFeedback} />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function BloodCheckinGuide({ onFeedback }: { onFeedback?: Notify }) {
  const [state, setState] = useState<{ guide: ParticipationGuide | null; failed: boolean }>({
    guide: null,
    failed: false,
  });
  useEffect(() => {
    let active = true;
    void loadGuide()
      .then((guide) => {
        if (active) setState({ guide, failed: false });
      })
      .catch(() => {
        if (active) setState({ guide: null, failed: true });
      });
    return () => {
      active = false;
    };
  }, []);
  if (state.guide) {
    return (
      <div className="blood-participation-guide">
        <GuideSection guide={state.guide} section="checkin" />
      </div>
    );
  }
  if (state.failed) {
    return (
      <div className="blood-participation-guide">
        <p>
          签到说明暂时无法加载。
          <GuideLink section="checkin" onFeedback={onFeedback} />
        </p>
      </div>
    );
  }
  return (
    <div className="blood-participation-guide">
      <p>正在加载签到示例…</p>
    </div>
  );
}

export function BloodRecordDetails({
  record,
  onFeedback,
}: {
  record: WorkflowRegistration;
  onFeedback?: Notify;
}) {
  return (
    <div className="blood-participation-summary">
      <p>{`${record.eventName} · ${record.date} ${record.slot} · ${record.location || '指定点位'} · 报名编号 ${record.code}`}</p>
      <BloodParticipationSummary onFeedback={onFeedback} />
      <p>{`时长录入：${record.entryStatus || '待核对'}。`}</p>
    </div>
  );
}

/** Native `participationGuide()` in workflow-events.js:21-28 — the non-blood notice. */
export function ParticipationNotice(): ReactNode {
  return (
    <section className="participation-notice" aria-label="参与须知">
      <h3>
        <CalendarIcon className="ico" aria-hidden />
        <span>报名与签到</span>
      </h3>
      <ol>
        <li>
          <b>服务信息</b>
          <p>地点与时间以班次信息为准。</p>
        </li>
        <li>
          <b>报名结果</b>
          <p>提交后可在报名记录中查看结果。</p>
        </li>
        <li>
          <b>现场签到</b>
          <p>到场后上传现场照片完成签到。</p>
        </li>
      </ol>
    </section>
  );
}