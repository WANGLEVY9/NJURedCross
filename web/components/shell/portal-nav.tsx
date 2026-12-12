'use client';

import { useEffect, useRef } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import type { SessionState } from '@/lib/api';
import { cn } from '@/lib/cn';
import { DUR, EASE, prefersReducedMotion } from '@/lib/motion';
import { PORTAL_HEADER_LINKS, isNavActive } from '@/lib/navigation';
import { shellIcon } from './icons';
import { ShellLink } from './shell-link';
import { warmRoute } from './warm';

const Quote = shellIcon('quote');
const Lock = shellIcon('lock');
const User = shellIcon('user');

const DESKTOP_NAV = '(min-width: 1181px)';

export function PortalNav({
  pathname,
  open,
  session,
  onFeedback,
  onNavigate,
}: {
  pathname: string;
  open: boolean;
  session: SessionState;
  onFeedback: () => void;
  onNavigate: () => void;
}) {
  const consoleAccess = Boolean(session.user?.consoleAccess);
  const utilityHref = consoleAccess ? '/console/overview' : '/console/login';
  const navRef = useRef<HTMLElement | null>(null);
  const gliderRef = useRef<HTMLSpanElement | null>(null);
  const settledRef = useRef<{ left: number; width: number } | null>(null);

  // The active marker is one shared bar that springs between tabs instead of
  // each link re-drawing its own underline, so switching reads as one motion.
  useEffect(() => {
    const nav = navRef.current;
    const glider = gliderRef.current;
    if (!nav || !glider) return;

    const place = (animate: boolean) => {
      const active =
        window.matchMedia(DESKTOP_NAV).matches && !open
          ? nav.querySelector<HTMLElement>("[aria-current='page']")
          : null;
      if (!active) {
        glider.style.opacity = '0';
        settledRef.current = null;
        return;
      }
      const style = getComputedStyle(active);
      const padLeft = parseFloat(style.paddingLeft) || 0;
      const padRight = parseFloat(style.paddingRight) || 0;
      const left = active.offsetLeft + padLeft;
      const width = Math.max(0, active.offsetWidth - padLeft - padRight);
      const previous = settledRef.current;
      glider.style.left = `${left}px`;
      glider.style.width = `${width}px`;
      glider.style.opacity = '1';
      settledRef.current = { left, width };
      if (!animate || prefersReducedMotion()) return;
      if (previous) {
        glider.animate(
          [
            { left: `${previous.left}px`, width: `${previous.width}px` },
            { left: `${left}px`, width: `${width}px` },
          ],
          { duration: DUR.slow, easing: EASE.spring },
        );
      } else {
        glider.animate(
          [
            { opacity: 0, transform: 'scaleX(0.3)' },
            { opacity: 1, transform: 'scaleX(1)' },
          ],
          { duration: DUR.base, easing: EASE.out },
        );
      }
    };

    place(true);
    const onResize = () => place(false);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [pathname, open, consoleAccess]);

  return (
    <nav
      className="pnav"
      id="portal-navigation"
      aria-label="主导航"
      data-open={open ? 'true' : undefined}
      ref={navRef}
    >
      <span className="pnav__glider" aria-hidden ref={gliderRef} />
      {PORTAL_HEADER_LINKS.map((item) => {
        const Icon = shellIcon(item.iconName);
        return (
          <ShellLink
            key={item.path}
            href={item.path}
            className="pnav__link"
            aria-current={isNavActive(item.path, pathname) ? 'page' : undefined}
            onClick={onNavigate}
            onPointerEnter={() => warmRoute(item.path)}
            onFocus={() => warmRoute(item.path)}
          >
            <Icon aria-hidden className="ico ico--sm pnav__icon" />
            <span>{item.label}</span>
          </ShellLink>
        );
      })}
      <button
        type="button"
        className="pnav__link pnav__utility"
        onClick={() => {
          onNavigate();
          onFeedback();
        }}
      >
        <Quote aria-hidden className="ico ico--sm pnav__icon" />
        <span>问题反馈</span>
      </button>
      <ShellLink
        href={utilityHref}
        className="pnav__link pnav__utility"
        hidden={session.authenticated && !consoleAccess}
        onClick={onNavigate}
      >
        <Lock aria-hidden className="ico ico--sm pnav__icon" />
        <span>{consoleAccess ? '管理平台' : '管理端登录'}</span>
      </ShellLink>
    </nav>
  );
}

/**
 * Auth affordances mirror the session. The console link is never shown to a
 * plain member: the console would refuse them anyway.
 */
export function PortalAuth({ session, onFeedback }: { session: SessionState; onFeedback: () => void }) {
  const ghost = buttonVariants({ variant: 'ghost', size: 'sm' });
  const consoleAccess = Boolean(session.user?.consoleAccess);

  return (
    <span className="row-2 phead__auth">
      <Button variant="ghost" size="sm" icon={Quote} onClick={onFeedback} data-hide-sm="true" data-feedback-entry="true">
        问题反馈
      </Button>
      {!session.authenticated ? (
        <>
          <ShellLink href="/console/login" className={cn(ghost)} data-hide-sm="true">
            <Lock aria-hidden className="size-4" />
            <span>管理端</span>
          </ShellLink>
          <ShellLink href="/login" className={cn(ghost)} data-account="true">
            <User aria-hidden className="size-4" />
            <span>登录</span>
          </ShellLink>
        </>
      ) : consoleAccess ? (
        <ShellLink href="/console/overview" className={cn(ghost)} data-hide-sm="true">
          <Lock aria-hidden className="size-4" />
          <span>管理平台</span>
        </ShellLink>
      ) : null}
    </span>
  );
}