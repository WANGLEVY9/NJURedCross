'use client';

/**
 * 宣传广场 (`/outreach`) — the four-channel entry page.
 *
 * Composition follows public/app/portal/pages/outreach.js:24-45 exactly: framed
 * plaza hero, then 选择板块 (four channel cards), then 流程 (three steps). There is
 * no embedded showcase stream, no form, no upload and no request of any kind, so
 * the page has no skeleton, no empty state and no error state — and no `api`
 * telemetry phase. Session is the shell's business: logged in or out, the content
 * here is identical, and 「我的投稿」 stays visible and keeps its native href so the
 * downstream `/me` guard performs the login redirect itself.
 *
 * The hero is the shared `PlazaHero` (native plaza-hero.js), not the home banner:
 * one frame at a time, a bytes-gated 420ms crossfade, a plain-text caption, and
 * its own cleanup on unmount. Missing photographs never hide a section — the art
 * track falls back to the brand placeholder and a failed swap keeps the current
 * frame plus a retryable notice.
 *
 * The blank band the Owner complained about is gone by construction: the page
 * root is `.shell-container` (one cap and one gutter for the hero and everything
 * below it), the cards compact to 22/14 at ≥1200 and stand four abreast at
 * ≥1500, and outreach.css lifts the outlet's full-viewport reservation so the
 * footer follows the last section instead of a screen of empty paper.
 */
import { useEffect, useState } from 'react';
import { OUTREACH_SLIDES } from '@njuredcross/shared/plaza-slides';
import { PlazaHero } from '@/components/portal/plaza-hero';
import { ButtonLink } from '@/components/ui/button';
import { shellIcon } from '@/components/shell/icons';
import { timeBrowserPhase } from '@/lib/telemetry';
import { deriveOutreachModel } from './outreach-model';
import { OutreachChannels } from './outreach-channels';
import { OutreachFlow } from './outreach-flow';

const PlusIcon = shellIcon('plus');
const FileIcon = shellIcon('file');

export function OutreachView() {
  // The model is static, so the very first paint already carries all four
  // channels and all three steps — nothing may wait for data and no section may
  // disappear. The render phase times the same derivation on mount; it is
  // idempotent and can only replace the model with an identical one.
  const [model, setModel] = useState(deriveOutreachModel);

  useEffect(() => {
    void timeBrowserPhase('/outreach', 'render', () => {
      setModel(deriveOutreachModel());
    });
  }, []);

  useEffect(() => {
    void timeBrowserPhase(
      '/outreach',
      'paint',
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
  }, []);

  return (
    <div className="view plaza-page outreach-page plaza-surface shell-container">
      <PlazaHero
        edition="outreach"
        slides={OUTREACH_SLIDES}
        eyebrow="NJU RED CROSS · 宣传广场"
        ariaLabel="宣传广场精选"
        title="让热心被看见，让故事被记住"
        motto="记录 · 表达 · 分享"
        description={'分享活动记录、影像与创意，\n一起记录红会的校园日常。'}
        actions={
          <>
            <ButtonLink href="/submit" variant="primary" icon={PlusIcon}>
              我要投稿
            </ButtonLink>
            <ButtonLink href="/me?view=records" variant="secondary" icon={FileIcon}>
              我的投稿
            </ButtonLink>
          </>
        }
      />
      <OutreachChannels channels={model.channels} />
      <OutreachFlow steps={model.steps} />
    </div>
  );
}