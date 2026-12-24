'use client';

/**
 * The two static game entries. They depend on no data at all, so they are
 * rendered identically in the skeleton and in both hydrated branches, at fixed
 * positions 3 and 4 of `.community-programs`. React reconciles them instead of
 * remounting (§10.2: no remove+add between skeleton and hydrated).
 *
 * Native injects `uno-entry.css` / `climate-entry.css` through a runtime <link>;
 * under `style-src 'self'` that is forbidden, so community.css @imports both
 * (§12 Q19). Native's modulepreload / requestIdleCallback prefetch is dropped
 * (§12 Q9): the primary action is a full document load to the native game.
 */
import { useState } from 'react';
import { ButtonLink } from '@/components/ui/button';
import { shellIcon } from '@/components/shell/icons';
import { CLIMATE_CARD, CLIMATE_LOGO, UNO_CARD, AVALON_CARD } from './community-copy';

const SparkleIcon = shellIcon('sparkle');
const ArrowRightIcon = shellIcon('arrowRight');

export function UnoCard() {
  return (
    <article className="community-program community-program--uno" id={UNO_CARD.id}>
      <div className="program__cover" aria-hidden="true">
        <div className="community-art community-art--uno">
          <span className="community-art__mat" />
          <span className="community-art__paper" />
          <span className="community-art__pip" />
          <span className="community-art__seal" />
        </div>
      </div>
      <div className="community-program__top">
        <span>{UNO_CARD.top}</span>
        <SparkleIcon className="ico" />
      </div>
      <div className="community-program__copy">
        <h2>{UNO_CARD.name}</h2>
        <p>{UNO_CARD.copy}</p>
        <p className="community-program__description">{UNO_CARD.description}</p>
      </div>
      <div className="community-program__participation">
        <span className="community-program__status">{UNO_CARD.status}</span>
        <div className="community-program__actions">
          <ButtonLink href={UNO_CARD.href} variant="primary" iconAfter={ArrowRightIcon}>
            {UNO_CARD.action}
          </ButtonLink>
        </div>
      </div>
      <details className="community-program__privacy">
        <summary>{UNO_CARD.detailsSummary}</summary>
        <p>{UNO_CARD.detailsBody}</p>
        <ul>
          {UNO_CARD.detailsItems.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </details>
    </article>
  );
}

export function ClimateCard() {
  // Owner red line: a 404 on the logo must not remove the card. The decoration
  // swaps to a visible placeholder block and the card keeps its copy + action.
  const [failed, setFailed] = useState(false);
  return (
    <article className="community-program community-program--climate" id={CLIMATE_CARD.id}>
      <div className="program__cover" aria-hidden="true">
        <div className="community-art community-art--climate" data-failed={failed ? 'true' : undefined}>
          <span className="community-art__sky" />
          <span className="community-art__horizon" />
          {/* Q18: the bare path, no fingerprint and no assetSuffix, so SSR and
              hydration agree byte for byte. next/image would rewrite the URL. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={CLIMATE_LOGO} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} onLoad={() => setFailed(false)} />
          {failed ? <span className="community-art__missing">博爱之城</span> : null}
        </div>
      </div>
      <div className="community-program__top">
        <span>{CLIMATE_CARD.top}</span>
        <SparkleIcon className="ico" />
      </div>
      <div className="community-program__copy">
        <h2>{CLIMATE_CARD.name}</h2>
        <p>{CLIMATE_CARD.copy}</p>
        <p className="community-program__description">{CLIMATE_CARD.description}</p>
      </div>
      <div className="community-program__participation">
        <span className="community-program__status">{CLIMATE_CARD.status}</span>
        <div className="community-program__actions">
          <ButtonLink href={CLIMATE_CARD.href} variant="primary" iconAfter={ArrowRightIcon}>
            {CLIMATE_CARD.action}
          </ButtonLink>
        </div>
      </div>
      <details className="community-program__privacy">
        <summary>{CLIMATE_CARD.detailsSummary}</summary>
        <p>{CLIMATE_CARD.detailsBody}</p>
        <ul>
          {CLIMATE_CARD.detailsItems.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </details>
    </article>
  );
}

export function AvalonCard() {
  return (
    <article className="community-program community-program--avalon" id={AVALON_CARD.id}>
      <div className="program__cover" aria-hidden="true">
        <div className="community-art community-art--avalon">
          <span className="community-art__mat" />
          <span className="community-art__paper" />
          <span className="community-art__pip" />
          <span className="community-art__seal" />
        </div>
      </div>
      <div className="community-program__top">
        <span>{AVALON_CARD.top}</span>
        <SparkleIcon className="ico" />
      </div>
      <div className="community-program__copy">
        <h2>{AVALON_CARD.name}</h2>
        <p>{AVALON_CARD.copy}</p>
        <p className="community-program__description">{AVALON_CARD.description}</p>
      </div>
      <div className="community-program__participation">
        <span className="community-program__status">{AVALON_CARD.status}</span>
        <div className="community-program__actions">
          <ButtonLink href={AVALON_CARD.href} variant="primary" iconAfter={ArrowRightIcon}>
            {AVALON_CARD.action}
          </ButtonLink>
        </div>
      </div>
      <details className="community-program__privacy">
        <summary>{AVALON_CARD.detailsSummary}</summary>
        <p>{AVALON_CARD.detailsBody}</p>
        <ul>
          {AVALON_CARD.detailsItems.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </details>
    </article>
  );
}