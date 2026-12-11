'use client';

/**
 * 流程 — the three-step service flow (native plaza-layout.js:20-25, called with
 * the explicit label 流程 rather than the default 参与流程).
 *
 * Two native quirks are kept on purpose:
 *   - the step headings are `h2.t-h3`, not `h3`, so the document outline stays
 *     1 h1 / 4 h2 / 4 h3 (`.service-flow__item h3` is a dead native rule);
 *   - the number belongs to the heading text (`1. `), which is why the icon
 *     badge is aria-hidden.
 */
import type { OutreachStep } from './outreach-model';

export function OutreachFlow({ steps }: { steps: readonly OutreachStep[] }) {
  return (
    <section className="service-flow" aria-label="流程">
      {steps.map(({ title, description, Icon }, index) => (
        <div className="service-flow__item" key={title}>
          <span className="service-flow__step" aria-hidden="true">
            <Icon className="ico ico--sm" />
          </span>
          <div>
            <h2 className="t-h3">{`${index + 1}. ${title}`}</h2>
            <p>{description}</p>
          </div>
        </div>
      ))}
    </section>
  );
}