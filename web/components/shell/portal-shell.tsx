'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { Menu, Palette, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Drawer } from '@/components/ui/overlay';
import { getOverlaySnapshot, requestClose } from '@/components/ui/overlay/store';
import { ThemePicker } from '@/components/ui/theme-picker';
import { getSessionState, onSessionChange, type SessionState } from '@/lib/api';
import { readPortalRouteSession } from '@/components/portal/route-session';
import { DUR, EASE, prefersReducedMotion } from '@/lib/motion';
import { observePageResources, timeBrowserPhase } from '@/lib/telemetry';
import { BrandLockup } from './brand-lockup';
import { FeedbackDrawer, type FeedbackResult } from './feedback-drawer';
import { MobileDock } from './mobile-dock';
import { PortalAuth, PortalNav } from './portal-nav';
import { PortalFooter } from './portal-footer';
import { ProfileReminder } from './profile-reminder';
import './shell.css';

const STUCK_OFFSET = 12;

export function PortalShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const previousPath = useRef(pathname);
  const [session, setSession] = useState<SessionState>(() => getSessionState());
  const [menuOpen, setMenuOpen] = useState(false);
  const [stuck, setStuck] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [flash, setFlash] = useState<FeedbackResult | null>(null);
  const headerRef = useRef<HTMLElement | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const outletRef = useRef<HTMLElement | null>(null);

  // Route swaps otherwise pop instantly; a short opacity settle reads as a
  // transition. Opacity only — a transform here would re-anchor sticky descendants.
  useLayoutEffect(() => {
    if (previousPath.current !== pathname) {
      previousPath.current = pathname;
      // A confirmation belongs to the route that started it. On Back, cancel
      // unguarded prompts so their action cannot be applied from the next page.
      for (const item of getOverlaySnapshot()) {
        if (item.dismissible && !item.closed && !item.closing && !item.closeGuard && !item.beforeClose) {
          void requestClose(item.id);
        }
      }
    }
    const outlet = outletRef.current;
    if (!outlet || prefersReducedMotion()) return;
    for (const animation of outlet.getAnimations()) animation.cancel();
    outlet.animate([{ opacity: 0.78 }, { opacity: 1 }], { duration: DUR.base, easing: EASE.out });
  }, [pathname]);

  useEffect(() => {
    const off = onSessionChange(setSession);
    void timeBrowserPhase(pathname, 'session', () => readPortalRouteSession()).catch(() => {});
    return off;
  }, [pathname]);

  useEffect(() => observePageResources(), []);

  useEffect(() => {
    const onScroll = () => setStuck(window.scrollY > STUCK_OFFSET);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const closeMenu = useCallback((restoreFocus = false) => {
    setMenuOpen(false);
    if (restoreFocus) menuButtonRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      closeMenu(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen, closeMenu]);

  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(null), flash.tone === 'warning' ? 7000 : 5000);
    return () => clearTimeout(timer);
  }, [flash]);

  const openFeedback = useCallback(() => {
    setMenuOpen(false);
    setFeedbackOpen(true);
  }, []);

  return (
    <div
      className="portal"
      data-edition="postcard"
      onPointerDown={(event) => {
        if (menuOpen && !headerRef.current?.contains(event.target as Node)) setMenuOpen(false);
      }}
      onBlur={(event) => {
        if (menuOpen && event.relatedTarget && !headerRef.current?.contains(event.relatedTarget as Node)) setMenuOpen(false);
      }}
    >
      <a className="park-skip" href="#main">跳到主要内容</a>
      <header className="phead" ref={headerRef} data-stuck={stuck ? 'true' : undefined}>
        <div className="phead__inner shell-container">
          <div className="phead__brand">
            <BrandLockup className="plogo" />
          </div>
          <span className="spacer" />
          <button
            type="button"
            className="icon-btn pmenu-btn"
            ref={menuButtonRef}
            aria-label={menuOpen ? '收起导航' : '展开导航'}
            aria-expanded={menuOpen}
            aria-controls="portal-navigation"
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <X aria-hidden className="ico ico--sm" /> : <Menu aria-hidden className="ico ico--sm" />}
          </button>
          <PortalNav
            pathname={pathname}
            open={menuOpen}
            session={session}
            onFeedback={openFeedback}
            onNavigate={() => setMenuOpen(false)}
          />
          <PortalAuth session={session} onFeedback={openFeedback} />
          <Button
            variant="ghost"
            size="icon"
            className="theme-trigger"
            aria-label="外观主题"
            title="外观主题"
            icon={Palette}
            onClick={() => setThemeOpen(true)}
          >
            <span className="theme-trigger__label">主题</span>
          </Button>
        </div>
      </header>

      <ProfileReminder />

      <main className="portal__outlet" id="main" role="main" tabIndex={-1} ref={outletRef}>
        {children}
      </main>

      <PortalFooter pathname={pathname} />
      <MobileDock pathname={pathname} />

      <Drawer
        open={themeOpen}
        onOpenChange={setThemeOpen}
        title="活动平台外观"
        description="选择即刻预览，下次打开时保留。两个平台可分别设置。"
        width={540}
        footer={
          <>
            <span className="spacer" />
            <Button variant="primary" onClick={() => setThemeOpen(false)}>
              完成
            </Button>
          </>
        }
      >
        <ThemePicker />
      </Drawer>

      <FeedbackDrawer open={feedbackOpen} onOpenChange={setFeedbackOpen} onSaved={setFlash} />

      <div className="portal-flash" role="status" aria-live="polite">
        {flash ? (
          <Notice tone={flash.tone} title={flash.title}>
            {flash.message}
          </Notice>
        ) : null}
      </div>
    </div>
  );
}
