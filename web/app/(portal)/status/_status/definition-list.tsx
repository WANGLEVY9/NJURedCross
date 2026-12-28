import type { ReactNode } from 'react';

export type StatusRow = [string, ReactNode] | null | undefined | false;

/**
 * definitionList (ui/primitives.js:854-873) for the lookup result panel.
 * Falsy rows are dropped as native `.filter(Boolean)` does (the 候补顺序 row
 * only exists when status === '候补').
 *
 * Own class names: `.dl` / `.dl__row` belong to console-activity.css:291-293.
 * site.css mirrors components.css:1482-1484 for both portal definition lists.
 */
export function StatusDefinitionList({ rows }: { rows: StatusRow[] }) {
  return (
    <dl className="status-dl">
      {rows
        .filter((row): row is [string, ReactNode] => Boolean(row))
        .map(([term, description]) => (
          <div className="status-dl__row" key={term}>
            <dt className="t-caption t-muted">{term}</dt>
            <dd className="t-secondary">{description}</dd>
          </div>
        ))}
    </dl>
  );
}