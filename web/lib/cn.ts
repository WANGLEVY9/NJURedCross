import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * The type scale in tokens.css `@theme` (`--text-display` … `--text-data`) is
 * unknown to tailwind-merge, which then reads `text-secondary` as a *colour*
 * and drops the colour class it collides with — every Button variant lost its
 * `text-ink` / `text-on-accent` and inherited the ambient colour instead.
 * Keep this list in sync with the `--text-*` font-size tokens.
 */
const FONT_SIZE_SCALE = ['display', 'h1', 'h2', 'h3', 'title', 'body', 'secondary', 'caption', 'label', 'data'];

const merge = extendTailwindMerge({
  extend: { classGroups: { 'font-size': [{ text: FONT_SIZE_SCALE }] } },
});

/** shadcn/ui class combiner: conditional classes + Tailwind conflict resolution. */
export function cn(...inputs: ClassValue[]) {
  return merge(clsx(inputs));
}