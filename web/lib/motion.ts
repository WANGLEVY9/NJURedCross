'use client';

/**
 * Motion helpers — the shared choreography contract.
 *
 * Every animation goes through CSSOM (Element.animate / style.setProperty) or an
 * external stylesheet, never an SSR `style` attribute: the platform CSP is
 * `style-src 'self'` plus a per-request nonce for Next's own bootstrap.
 *
 * Reduced motion is honoured twice: the OS preference and the app-level
 * `data-motion="reduced"` switch owned by the theme provider.
 */
import { useEffect, useState } from 'react';

export const DUR = {
  instant: 90,
  fast: 140,
  base: 200,
  slow: 280,
  slower: 380,
  crossfade: 420,
} as const;

export const EASE = {
  out: 'cubic-bezier(0.16, 1, 0.3, 1)',
  inOut: 'cubic-bezier(0.45, 0, 0.25, 1)',
  spring: 'cubic-bezier(0.34, 1.42, 0.52, 1)',
  snap: 'cubic-bezier(0.2, 0.9, 0.2, 1)',
} as const;

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  if (document.documentElement.dataset.motion === 'reduced') return true;
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/** React binding for the same rule, re-evaluated when the app switch changes. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(media.matches || document.documentElement.dataset.motion === 'reduced');
    sync();
    media.addEventListener('change', sync);
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });
    return () => {
      media.removeEventListener('change', sync);
      observer.disconnect();
    };
  }, []);
  return reduced;
}

/** FLIP: capture layout before a keyed update, replay the delta after it. */
export function captureRects(nodes: Iterable<HTMLElement>): Map<string, DOMRect> {
  const map = new Map<string, DOMRect>();
  for (const node of nodes) {
    const key = node.dataset.flipKey;
    if (key) map.set(key, node.getBoundingClientRect());
  }
  return map;
}

export function playFlip(nodes: Iterable<HTMLElement>, previous: Map<string, DOMRect>, { duration = DUR.slower }: { duration?: number } = {}): void {
  if (prefersReducedMotion()) return;
  for (const node of nodes) {
    const key = node.dataset.flipKey;
    const before = key ? previous.get(key) : undefined;
    const after = node.getBoundingClientRect();
    if (!before) {
      node.animate(
        [
          { opacity: 0, transform: 'translateY(8px) scale(0.99)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration, easing: EASE.out },
      );
      continue;
    }
    const dx = before.left - after.left;
    const dy = before.top - after.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
    node.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration, easing: EASE.out });
  }
}

/** Rejection feedback for a typed confirmation phrase. */
export function shake(node: HTMLElement | null): void {
  if (!node || prefersReducedMotion()) return;
  node.animate(
    [
      { transform: 'translateX(0)' },
      { transform: 'translateX(-5px)' },
      { transform: 'translateX(4px)' },
      { transform: 'translateX(-2px)' },
      { transform: 'translateX(0)' },
    ],
    { duration: 260, easing: EASE.inOut },
  );
}

/**
 * GSAP is loaded on demand so the foundation bundle stays small; ScrollTrigger
 * is registered once. Page agents call this inside an effect and clean up with
 * the returned context helper.
 */
let gsapPromise: ReturnType<typeof importGsap> | null = null;

async function importGsap() {
  const [{ gsap }, { ScrollTrigger }] = await Promise.all([import('gsap'), import('gsap/ScrollTrigger')]);
  gsap.registerPlugin(ScrollTrigger);
  if (prefersReducedMotion()) gsap.globalTimeline.timeScale(0);
  return { gsap, ScrollTrigger };
}

export function loadGsap() {
  if (!gsapPromise) gsapPromise = importGsap();
  return gsapPromise;
}