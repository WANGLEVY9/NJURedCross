'use client';

import { House } from 'lucide-react';
import { PORTAL_NAV, PORTAL_HOME, isNavActive } from '@/lib/navigation';
import { shellIcon } from './icons';
import { ShellLink } from './shell-link';
import { warmRoute } from './warm';

const sections = [{ ...PORTAL_HOME, shortLabel: '主页' }, ...PORTAL_NAV];

export function MobileDock({ pathname }: { pathname: string }) {
  return (
    <nav className="mobile-dock" aria-label="广场导航">
      {sections.map((item) => {
        const Icon = item.path === '/' ? House : shellIcon(item.iconName);
        const active = isNavActive(item.path, pathname);
        return (
          <ShellLink
            key={item.path}
            href={item.path}
            className="mobile-dock__item"
            aria-label={item.path === '/me' ? '我的会员中心' : item.label}
            aria-current={active ? 'page' : undefined}
            onPointerEnter={() => warmRoute(item.path)}
            onFocus={() => warmRoute(item.path)}
          >
            <Icon aria-hidden className="ico" />
            <span>{item.path === '/outreach' ? '宣传' : item.path === '/community' ? '内建' : item.shortLabel}</span>
          </ShellLink>
        );
      })}
    </nav>
  );
}
