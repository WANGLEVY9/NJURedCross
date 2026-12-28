import type { ReactNode } from 'react';
import { shellIcon } from '@/components/shell/icons';

const HeartIcon = shellIcon('heart');

/**
 * Port of native `plazaHeader` (portal/plaza-layout.js:6-18). Morning is its only
 * live caller (main.js:154-155); materials.js's copy is unrouted legacy, so the
 * component and its rules stay in the morning domain.
 *
 * `meta` is the D2 badge row: native's plazaHeader drops the caller's `meta`,
 * COMMUNITY_MORNING_SPEC.md §12 D2 renders it in the note slot instead.
 */
export function MorningIntro({
  label,
  title,
  description,
  actions,
  meta,
}: {
  label: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  meta?: ReactNode;
}) {
  return (
    <header className="discovery-intro plaza-intro">
      <div className="plaza-intro__copy">
        <p className="discovery-intro__eyebrow">{label}</p>
        <h1 className="t-h1">{title}</h1>
        {description ? <p className="t-secondary">{description}</p> : null}
      </div>
      <div className="plaza-intro__side">
        <span className="plaza-intro__symbol" aria-hidden="true">
          <HeartIcon />
        </span>
        {actions ? <div className="plaza-intro__actions">{actions}</div> : null}
        {meta ? <div className="plaza-intro__note">{meta}</div> : null}
      </div>
    </header>
  );
}