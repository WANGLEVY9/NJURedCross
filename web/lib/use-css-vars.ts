'use client';

/**
 * CSP-safe dynamic styling.
 *
 * React `style={{ … }}` props become HTML style attributes during SSR, which the
 * platform CSP (`style-src 'self'`, no 'unsafe-inline') blocks. Dynamic values
 * therefore go through CSSOM after mount: `el.style.setProperty('--x', …)` is
 * not an inline style attribute and is allowed.
 *
 * Use Tailwind classes for everything static; use these helpers for the few
 * genuinely dynamic values (drawer width, progress ratios, thumb offsets).
 */
import { useEffect, useRef, type RefObject } from 'react';

export type CssVars = Record<string, string | number | null | undefined>;

/** Apply CSS custom properties to a node through CSSOM (no SSR style attribute). */
export function setCssVars(node: HTMLElement | null, vars: CssVars): void {
  if (!node) return;
  for (const [name, value] of Object.entries(vars)) {
    const key = name.startsWith('--') ? name : `--${name}`;
    if (value === null || value === undefined) node.style.removeProperty(key);
    else node.style.setProperty(key, String(value));
  }
}

/**
 * Bind CSS variables to a ref. The variables are applied on mount and whenever
 * `vars` changes; nothing is rendered into the HTML, so SSR stays CSP-clean.
 */
export function useCssVars<T extends HTMLElement>(vars: CssVars): RefObject<T | null> {
  const ref = useRef<T | null>(null);
  const serialized = JSON.stringify(vars);
  useEffect(() => {
    setCssVars(ref.current, JSON.parse(serialized) as CssVars);
  }, [serialized]);
  return ref;
}