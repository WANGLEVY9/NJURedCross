import type { ReactNode } from 'react';

export type AboutRow = [string, ReactNode] | null | undefined | false;

/**
 * definitionList (ui/primitives.js:854-873) — label/value pairs, falsy rows
 * dropped exactly as native `.filter(Boolean)` does.
 *
 * Own class names on purpose: `.dl` / `.dl__row` are owned unlayered by
 * console-activity.css:291-293 for the console domain; reusing them here would
 * couple two domains' geometry. The rules live in site.css and mirror
 * components.css:1482-1484 (92px term column, s3/s4 gaps).
 */
export function AboutDefinitionList({ rows }: { rows: AboutRow[] }) {
  return (
    <dl className="about-dl">
      {rows
        .filter((row): row is [string, ReactNode] => Boolean(row))
        .map(([term, description]) => (
          <div className="about-dl__row" key={term}>
            <dt className="t-caption t-muted">{term}</dt>
            <dd className="t-secondary">{description}</dd>
          </div>
        ))}
    </dl>
  );
}