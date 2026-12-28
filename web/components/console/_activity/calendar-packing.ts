'use client';

/**
 * Calendar row packing — port of activity-calendar.js:10.
 *
 * The events grid is a 1px-row / 4px-gap grid, so an item's height is expressed
 * as a row span: `rows = min(32, ceil((height + 4) / 5))`. Native mutates
 * `classList` from a ResizeObserver; here the measured spans live in React state
 * and are rendered as `calendar-rows-N` classes, so a re-render can never wipe
 * the measurement (and no inline `style` attribute is ever produced — CSP).
 *
 * One observer per board watches every `[data-pack-key]` descendant. Cards have
 * a fixed intrinsic height, so applying the span cannot re-trigger the observer.
 */
import { useEffect, useRef, useState, type RefObject } from 'react';

const MAX_ROWS = 32;
const ROW_UNIT_PX = 5; // 1px implicit row + 4px row gap, see console-activity.css
const ROW_GAP_PX = 4;

export interface CalendarPacking {
  gridRef: RefObject<HTMLDivElement | null>;
  rows: Readonly<Record<string, number>>;
}

export function useCalendarPacking(model: unknown): CalendarPacking {
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [rows, setRows] = useState<Record<string, number>>({});

  useEffect(() => {
    const root = gridRef.current;
    if (!root || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      setRows((current) => {
        let next = current;
        for (const entry of entries) {
          const target = entry.target as HTMLElement;
          const key = target.dataset.packKey;
          if (!key) continue;
          const height = target.getBoundingClientRect().height;
          if (!height) continue;
          const value = Math.min(MAX_ROWS, Math.ceil((height + ROW_GAP_PX) / ROW_UNIT_PX));
          if (next[key] === value) continue;
          if (next === current) next = { ...current };
          next[key] = value;
        }
        return next;
      });
    });
    for (const node of root.querySelectorAll<HTMLElement>('[data-pack-key]')) observer.observe(node);
    return () => observer.disconnect();
    // `model` is the rendered week projection: a new one means new DOM nodes.
  }, [model]);

  return { gridRef, rows };
}

/** The class native adds once an item has been measured. */
export function rowsClass(rows: number | undefined): string | null {
  return rows ? `calendar-rows-${rows}` : null;
}