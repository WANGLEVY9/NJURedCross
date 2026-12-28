import { ShellLink } from '@/components/shell/shell-link';
import type { ServiceCard } from './services';

/**
 * `section.plaza-section[aria-label="物资服务"]` > `.square-grid` > four cards
 * (native materials-preview.js:32-43). The section is named for assistive tech
 * only — native has no visible heading here, and adding one would change the
 * layout the Owner accepted.
 *
 * Every card renders unconditionally. The fourth is a `div[aria-disabled]`, not
 * a disabled button and not an empty anchor: it stays out of the tab order and
 * carries no arrow glyph, exactly as the native disabled branch.
 */
export function ServiceCards({ cards }: { cards: readonly ServiceCard[] }) {
  return (
    <section className="plaza-section" aria-label="物资服务">
      <div className="square-grid">
        {cards.map((card) => {
          const { Icon, Arrow } = card;
          const body = (
            <>
              <span className={`plaza-art plaza-art--${card.href.split('/').pop()}`} aria-hidden="true">
                <span className="plaza-art__paper" />
                <span className="plaza-art__seal" />
              </span>
              <span className="square-card__icon">
                <Icon className="ico ico--lg" aria-hidden="true" />
              </span>
              <h2 className="t-h2">{card.title}</h2>
              <p className="t-secondary">{card.description}</p>
              <p className="t-caption">{card.detail}</p>
              <span className="square-card__action">
                <span>{card.action}</span>
                {card.disabled ? null : <Arrow className="ico ico--sm" aria-hidden="true" />}
              </span>
            </>
          );
          return card.disabled ? (
            <div key={card.title} className="square-card square-card--disabled" aria-disabled="true">
              {body}
            </div>
          ) : (
            <ShellLink key={card.title} href={card.href} className="square-card">
              {body}
            </ShellLink>
          );
        })}
      </div>
    </section>
  );
}