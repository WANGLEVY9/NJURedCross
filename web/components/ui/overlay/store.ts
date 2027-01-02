/**
 * Overlay store — the imperative half of the frozen overlay contract.
 *
 * Selection rules (unchanged from public/app/ui/overlay.js):
 *   Drawer → contextual create/edit flows that keep the list in view
 *   Sheet  → the same flows on narrow screens
 *   Modal  → irreversible confirmations only
 *   Menu   → object-scoped actions (right click or overflow button)
 *
 * Close semantics are the load-bearing part: `beforeClose()` and the installed
 * `closeGuard()` must each resolve **exactly true** or the overlay stays open.
 * A thrown error also keeps it open. Closing is idempotent and re-entrancy
 * guarded, so a double click cannot tear down twice.
 *
 * Stacking, inert background, scroll lock, focus trap and top-only Escape are
 * owned by Radix DismissableLayer/FocusScope in <OverlayHost>; this module owns
 * the guard pipeline, the exit choreography and the menu behaviour.
 */
import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { prefersReducedMotion } from '@/lib/motion';

export type OverlayKind = 'drawer' | 'sheet' | 'modal' | 'menu';
export type OverlayTone = 'neutral' | 'danger' | 'info' | 'success' | 'warning';
export type CloseGuard = () => boolean | Promise<boolean>;

export interface MenuItem {
  label?: string;
  icon?: LucideIcon;
  keys?: string[];
  onSelect?: () => void;
  variant?: 'danger';
  disabled?: boolean;
  separator?: boolean;
  heading?: boolean;
}

export interface OverlayConfig {
  title: string;
  eyebrow?: string;
  description?: string;
  body?: ReactNode;
  footer?: ReactNode;
  width?: number;
  dismissible?: boolean;
  tone?: OverlayTone;
  workspace?: boolean;
  className?: string;
  beforeClose?: CloseGuard | null;
  onClose?: (() => void) | null;
}

export interface OverlayEntry {
  id: string;
  kind: OverlayKind;
  title: string;
  titleId: string;
  eyebrow: string;
  description: string;
  body: ReactNode;
  footer: ReactNode;
  width: number;
  dismissible: boolean;
  tone: OverlayTone;
  workspace: boolean;
  className: string;
  beforeClose: CloseGuard | null;
  onClose: (() => void) | null;
  closeGuard: CloseGuard | null;
  closed: boolean;
  closing: boolean;
  closePending: boolean;
  position?: { x: number; y: number };
  items?: MenuItem[];
  trigger?: HTMLElement | null;
}

export interface OverlayController {
  readonly id: string;
  close: () => Promise<boolean>;
  setCloseGuard: (guard: CloseGuard | null) => void;
  setHeader: (header: { title: string; eyebrow?: string; description?: string }) => void;
  setBody: (body: ReactNode) => void;
  setFooter: (footer: ReactNode) => void;
}

export const OVERLAY_EXIT_MS = 240;

let entries: OverlayEntry[] = [];
const listeners = new Set<() => void>();

function notify() {
  entries = [...entries];
  for (const listener of [...listeners]) listener();
}

export function subscribeOverlays(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getOverlaySnapshot(): readonly OverlayEntry[] {
  return entries;
}

const SERVER_SNAPSHOT: readonly OverlayEntry[] = Object.freeze([]);

export function getServerOverlaySnapshot(): readonly OverlayEntry[] {
  return SERVER_SNAPSHOT;
}

function find(id: string): OverlayEntry | undefined {
  return entries.find((entry) => entry.id === id);
}

function teardown(entry: OverlayEntry) {
  if (entry.closed) return;
  entry.closed = true;
  entry.closing = true;
  notify();
  entry.onClose?.();
  const remove = () => {
    entries = entries.filter((candidate) => candidate.id !== entry.id);
    notify();
  };
  if (prefersReducedMotion()) remove();
  else setTimeout(remove, OVERLAY_EXIT_MS);
}

/** Runs the guard pipeline. Resolves true only when the overlay really closed. */
export async function requestClose(id: string): Promise<boolean> {
  const entry = find(id);
  if (!entry || entry.closed || entry.closePending) return false;
  entry.closePending = true;
  try {
    if (entry.beforeClose && (await entry.beforeClose()) !== true) return false;
    if (entry.closeGuard && (await entry.closeGuard()) !== true) return false;
    teardown(entry);
    return true;
  } catch {
    return false;
  } finally {
    entry.closePending = false;
  }
}

/** Resize in place so nested confirmations, field focus and the original
 * draft snapshot all keep the same owner and stacking order. */
export function setDrawerLayout(id: string, kind: 'drawer' | 'sheet'): void {
  const entry = find(id);
  if (!entry || entry.closed || entry.kind === kind || (entry.kind !== 'drawer' && entry.kind !== 'sheet')) return;
  entry.kind = kind;
  notify();
}

/** The owner unmounted. Discard its entry without calling back into it. */
export function detachOverlay(id: string): void {
  const entry = find(id);
  if (!entry || entry.closed) return;
  entry.closed = true;
  entries = entries.filter((candidate) => candidate.id !== id);
  notify();
}

/**
 * Native `trapFocus` restores the element that was focused when the overlay
 * mounted (public/app/core/dom.js). Radix restores to a Dialog.Trigger, which
 * imperatively opened overlays do not have — so without this, cancelling a
 * nested confirm drops focus on <body> while its parent drawer is still open.
 */
export function restoreOverlayFocus(entry: OverlayEntry): void {
  if (entry.trigger?.isConnected) {
    entry.trigger.focus({ preventScroll: true });
    return;
  }
  const beneath = [...entries].reverse().find((candidate) => candidate.kind !== 'menu' && !candidate.closing);
  if (!beneath) return;
  document.getElementById(beneath.id)?.focus({ preventScroll: true });
}

export function mountOverlay(config: OverlayConfig & { kind?: OverlayKind }): OverlayController {
  closeMenu();
  const id = crypto.randomUUID();
  const entry: OverlayEntry = {
    id,
    kind: config.kind ?? 'drawer',
    title: config.title,
    titleId: `ov-${id.slice(0, 8)}`,
    eyebrow: config.eyebrow ?? '',
    description: config.description ?? '',
    body: config.body ?? null,
    footer: config.footer ?? null,
    width: config.width ?? (config.kind === 'modal' ? 440 : 480),
    dismissible: config.dismissible ?? true,
    tone: config.tone ?? 'neutral',
    workspace: config.workspace ?? false,
    className: config.className ?? '',
    beforeClose: config.beforeClose ?? null,
    onClose: config.onClose ?? null,
    closeGuard: null,
    closed: false,
    closing: false,
    closePending: false,
    trigger: typeof document !== 'undefined' && document.activeElement instanceof HTMLElement ? document.activeElement : null,
  };
  entries = [...entries, entry];
  notify();

  return {
    id,
    close: () => requestClose(id),
    setCloseGuard(guard) {
      if (guard !== null && typeof guard !== 'function') {
        throw new TypeError('关闭检查必须是函数或 null');
      }
      const target = find(id);
      if (target) target.closeGuard = guard;
    },
    setHeader({ title, eyebrow, description }) {
      const target = find(id);
      if (!target || target.closed) return;
      target.title = title;
      target.eyebrow = eyebrow ?? '';
      target.description = description ?? '';
      notify();
    },
    setBody(body) {
      const target = find(id);
      if (!target || target.closed) return;
      target.body = body;
      notify();
    },
    setFooter(footer) {
      const target = find(id);
      if (!target || target.closed) return;
      target.footer = footer;
      notify();
    },
  };
}

export function openDrawer(config: OverlayConfig): OverlayController {
  return mountOverlay({ ...config, kind: 'drawer', width: config.width ?? 480 });
}

export function openSheet(config: OverlayConfig): OverlayController {
  return mountOverlay({ ...config, kind: 'sheet' });
}

/** Modals are reserved for irreversible confirmations. */
export function openModal(config: OverlayConfig): OverlayController {
  return mountOverlay({ ...config, kind: 'modal', width: config.width ?? 440 });
}

/* --------------------------------------------------------------------------
   Menu — object actions, one implementation for right click and overflow
   -------------------------------------------------------------------------- */

let openMenuId: string | null = null;

export function closeMenu({ restoreFocus = true }: { restoreFocus?: boolean } = {}): void {
  if (!openMenuId) return;
  const entry = find(openMenuId);
  openMenuId = null;
  if (!entry) return;
  entries = entries.filter((candidate) => candidate.id !== entry.id);
  notify();
  if (restoreFocus && entry.trigger?.isConnected) entry.trigger.focus({ preventScroll: true });
}

export function showMenu(position: { x: number; y: number }, items: MenuItem[], trigger: HTMLElement | null = document.activeElement as HTMLElement | null): () => void {
  closeMenu();
  const id = crypto.randomUUID();
  const entry: OverlayEntry = {
    id,
    kind: 'menu',
    title: '',
    titleId: `menu-${id.slice(0, 8)}`,
    eyebrow: '',
    description: '',
    body: null,
    footer: null,
    width: 0,
    dismissible: true,
    tone: 'neutral',
    workspace: false,
    className: '',
    beforeClose: null,
    onClose: null,
    closeGuard: null,
    closed: false,
    closing: false,
    closePending: false,
    position,
    items: items.filter(Boolean),
    trigger,
  };
  entries = [...entries, entry];
  openMenuId = id;
  notify();
  if (trigger?.matches('button, [role="button"]')) {
    trigger.setAttribute('aria-haspopup', 'menu');
    trigger.setAttribute('aria-expanded', 'true');
  }
  return () => closeMenu();
}

/** Attaches a right-click menu to a container using delegation. */
export function attachContextMenu(container: HTMLElement, selector: string, buildItems: (target: Element, event: MouseEvent) => MenuItem[] | null): () => void {
  const handler = (event: MouseEvent) => {
    const target = event.target instanceof Element ? event.target.closest(selector) : null;
    if (!target) return;
    const items = buildItems(target, event);
    if (!items?.length) return;
    event.preventDefault();
    showMenu({ x: event.clientX, y: event.clientY }, items);
  };
  container.addEventListener('contextmenu', handler);
  return () => container.removeEventListener('contextmenu', handler);
}

/** Anchors a menu underneath a trigger button. */
export function menuFromTrigger(trigger: HTMLElement, items: MenuItem[]): () => void {
  const rect = trigger.getBoundingClientRect();
  return showMenu({ x: rect.left, y: rect.bottom + 6 }, items, trigger);
}

/** Marks a menu entry closed without the exit animation (menus dismiss fast). */
export function dismissMenuEntry(id: string): void {
  if (openMenuId === id) openMenuId = null;
  const entry = find(id);
  if (!entry) return;
  entries = entries.filter((candidate) => candidate.id !== id);
  notify();
  if (entry.trigger?.matches('button, [role="button"]')) entry.trigger.setAttribute('aria-expanded', 'false');
}