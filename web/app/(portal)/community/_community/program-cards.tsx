'use client';

/**
 * The art-card shell shared by the birthday and morning programmes, plus the
 * first-paint skeleton. Copy comes from community-copy.ts so the skeleton and
 * the hydrated card can never drift (warmth.js:18-29 keeps the real copy in the
 * skeleton on purpose — the frame is already the page).
 */
import type { ReactNode } from 'react';
import { shellIcon } from '@/components/shell/icons';
import {
  BIRTHDAY_PROGRAMS,
  COLLECTS_PREFIX,
  LEGACY_PROGRAMS,
  PRIVACY_SUMMARY,
  type ProgramCopy,
} from './community-copy';

const ArrowRightIcon = shellIcon('arrowRight');

export { ArrowRightIcon };

/* Resolved once at module scope: `react-hooks/static-components` forbids creating
   a component during render. These are immutable element descriptors built from
   the same static copy the cards render, so reusing them reconciles the <svg>
   instead of remounting it. */
const PROGRAM_ICONS = new Map<string, ReactNode>(
  [...BIRTHDAY_PROGRAMS, ...LEGACY_PROGRAMS].map((program) => {
    const Icon = shellIcon(program.iconName);
    return [program.id, <Icon key={program.id} className="ico" />];
  }),
);

export interface ProgramArtCardProps {
  program: ProgramCopy;
  /** `warmth-write-entry` on the birthday card only (§1.4). */
  id?: string;
  status: string;
  actions: ReactNode;
}

export function ProgramArtCard({ program, id, status, actions }: ProgramArtCardProps) {
  return (
    <article className={`community-program community-program--${program.id}`} id={id}>
      <div className="community-program__top">
        <span>{program.top}</span>
        {PROGRAM_ICONS.get(program.id)}
      </div>
      <div className={`community-art community-art--${program.id}`} aria-hidden="true">
        <span className="community-art__paper" />
        <span className="community-art__seal" />
      </div>
      <div className="community-program__copy">
        <h2>{program.name}</h2>
        <p>{program.copy}</p>
        <p className="community-program__description">{program.description}</p>
      </div>
      <div className="community-program__participation">
        <span className="community-program__status">{status}</span>
        <div className="community-program__actions">{actions}</div>
      </div>
      <details className="community-program__privacy">
        <summary>{PRIVACY_SUMMARY}</summary>
        <p>{program.summary}</p>
        <p>{`${COLLECTS_PREFIX}${program.collects.join('；')}。`}</p>
        <ul>
          {program.never.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </details>
    </article>
  );
}

/**
 * Q3 / Q24: four skeleton cards in the hydrated order. The two programme cards
 * are `aria-hidden` and self-drawn — `SkeletonList` is explicitly forbidden —
 * and the only thing assistive tech hears is the page-level role="status".
 * Morning reserves two button lines, birthday one (warmth.js:28).
 */
export function ProgramSkeleton({ program }: { program: ProgramCopy }) {
  return (
    <article className={`community-program community-program--${program.id}`} aria-hidden="true">
      <div className="community-program__top">
        <span>{program.top}</span>
        {PROGRAM_ICONS.get(program.id)}
      </div>
      <div className={`community-art community-art--${program.id}`}>
        <span className="community-art__paper" />
        <span className="community-art__seal" />
      </div>
      <div className="community-program__copy">
        <h2>{program.name}</h2>
        <p>{program.copy}</p>
        <p className="community-program__description">{program.description}</p>
      </div>
      <div className="community-program__participation">
        <span className="community-loading-line community-loading-line--status" />
        <div className="community-program__actions">
          {program.id === 'morning' ? <span className="community-loading-line community-loading-line--button" /> : null}
          <span className="community-loading-line community-loading-line--button" />
        </div>
      </div>
      <div className="community-program__privacy">
        <span className="community-loading-line community-loading-line--privacy" />
      </div>
    </article>
  );
}