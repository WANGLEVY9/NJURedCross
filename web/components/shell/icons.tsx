'use client';

import { forwardRef } from 'react';
import type { LucideIcon, LucideProps } from 'lucide-react';
import { ICONS } from '@njuredcross/shared/icon-paths';
import { cn } from '@/lib/cn';

/**
 * The native shell draws its own stroke set (core/dom.js ICONS); this renders the
 * same path data in JSX rather than translating names into a stock library,
 * which would redraw every glyph. The component is shaped like a LucideIcon so
 * it can be handed to the design-system primitives that accept one.
 */
const cache = new Map<string, LucideIcon>();

function glyph(name: string): LucideIcon {
  const paths = ICONS[name] ?? ICONS.info;
  const Glyph = forwardRef<SVGSVGElement, LucideProps>(function Glyph(
    { className, size = 24, strokeWidth = 1.6, color = 'currentColor', children, ...rest },
    ref,
  ) {
    return (
      <svg
        ref={ref}
        viewBox="0 0 24 24"
        width={size}
        height={size}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
        className={cn(className ?? 'ico')}
        {...rest}
      >
        {paths.map((d) => (
          <path key={d} d={d} />
        ))}
        {children}
      </svg>
    );
  });
  Glyph.displayName = `Icon(${name})`;
  return Glyph;
}

export function shellIcon(name: string): LucideIcon {
  // Stable identity per name: a fresh component type on every render would
  // remount the <svg> instead of reconciling it.
  let cached = cache.get(name);
  if (!cached) {
    cached = glyph(name);
    cache.set(name, cached);
  }
  return cached;
}