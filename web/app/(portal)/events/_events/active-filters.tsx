'use client';

/**
 * Applied-filter chips — port of events.js:112-133.
 *
 * These are clear actions, not toggles, so they are Buttons (aria-pressed would
 * claim a state they do not have). Labels and the 「重置全部」 escape hatch are
 * verbatim; the group stays in the DOM and hidden when nothing is applied.
 */
import { Button } from '@/components/ui/button';
import { shellIcon } from '@/components/shell/icons';
import { FILTER_KEYS, FILTER_LABELS, filterValueLabel, type EventsFilters, type FilterKey } from './events-query';

const CloseIcon = shellIcon('close');

export interface ActiveFiltersProps {
  filters: EventsFilters;
  onClear: (key: FilterKey) => void;
  onClearAll: () => void;
}

export function ActiveFilters({ filters, onClear, onClearAll }: ActiveFiltersProps) {
  const selected = FILTER_KEYS.filter((key) => Boolean(filters[key]));
  return (
    <div className="active-filters" role="group" aria-label="当前筛选" hidden={!selected.length}>
      {selected.map((key) => {
        const label = FILTER_LABELS[key];
        const value = filterValueLabel(key, filters);
        return (
          <Button
            key={key}
            variant="secondary"
            size="sm"
            iconAfter={CloseIcon}
            aria-label={`清除${label}：${value}`}
            onClick={() => onClear(key)}
          >
            {`${label}：${value}`}
          </Button>
        );
      })}
      {selected.length ? (
        <Button variant="ghost" size="sm" onClick={onClearAll}>
          重置全部
        </Button>
      ) : null}
    </div>
  );
}