'use client';

import { PORTAL_NAV, isNavActive } from '@/lib/navigation';
import { shellIcon } from './icons';
import { ShellLink } from './shell-link';
import { warmRoute } from './warm';

export function MobileDock({ pathname }: { pathname: string }) {
  return (
    <nav className="mobile-dock" aria-label="广场导航">
      {PORTAL_NAV.map((item) => {
        const Icon = shellIcon(item.iconName);
        const active = isNavActive(item.path, pathname);
        return (
          <ShellLink
            key={item.path}
            href={item.path}
            className="mobile-dock__item"
            aria-label={item.label}
            aria-current={active ? 'page' : undefined}
            onPointerEnter={() => warmRoute(item.path)}
            onFocus={() => warmRoute(item.path)}
          >
            <Icon aria-hidden className="ico" />
            <span>{item.shortLabel}</span>
          </ShellLink>
        );
      })}
    </nav>
  );
}