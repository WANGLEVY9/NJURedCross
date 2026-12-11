'use client';

/**
 * OverlayHost — renders the overlay stack.
 *
 * Radix Dialog owns the hard accessibility mechanics: focus trap, aria-modal,
 * inert/aria-hidden background, scroll lock (react-remove-scroll) and a
 * DismissableLayer stack so Escape only reaches the topmost overlay. The store
 * owns the close guards; this component only translates them into Radix events.
 *
 * Mount once in the root layout.
 */
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { AlertTriangle, Info, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { setCssVars } from '@/lib/use-css-vars';
import { IconButton } from '../button';
import {
  closeMenu,
  getOverlaySnapshot,
  getServerOverlaySnapshot,
  requestClose,
  restoreOverlayFocus,
  subscribeOverlays,
  type MenuItem,
  type OverlayEntry,
} from './store';

export function OverlayHost() {
  const entries = useSyncExternalStore(subscribeOverlays, getOverlaySnapshot, getServerOverlaySnapshot);
  return (
    <>
      {entries.map((entry) =>
        entry.kind === 'menu' ? <MenuSurface key={entry.id} entry={entry} /> : <DialogSurface key={entry.id} entry={entry} />,
      )}
    </>
  );
}

function DialogSurface({ entry }: { entry: OverlayEntry }) {
  const modal = entry.kind === 'modal';
  const sheet = entry.kind === 'sheet';
  const align = modal ? 'center' : sheet ? 'bottom' : 'end';
  const surface = modal ? 'overlay-modal' : sheet ? 'overlay-sheet' : 'overlay-drawer';
  const locked = !entry.dismissible || entry.closing;
  const ToneIcon = entry.tone === 'danger' ? AlertTriangle : Info;

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) void requestClose(entry.id);
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay-scrim" data-align={align} data-closing={entry.closing ? 'true' : undefined} />
        <Dialog.Content
          id={entry.id}
          ref={(node) => {
            setCssVars(node, { '--drawer-w': `${entry.width}px`, '--modal-w': `${entry.width}px` });
          }}
          className={cn(surface, entry.workspace && 'form-workspace', entry.className)}
          data-closing={entry.closing ? 'true' : undefined}
          data-tone={entry.tone}
          inert={entry.closing || undefined}
          aria-labelledby={entry.titleId}
          aria-describedby={entry.description ? `${entry.titleId}-desc` : undefined}
          aria-modal="true"
          onCloseAutoFocus={(event) => {
            // Radix would restore to a Dialog.Trigger; these overlays have none.
            event.preventDefault();
            restoreOverlayFocus(entry);
          }}
          onEscapeKeyDown={(event) => {
            if (locked) event.preventDefault();
          }}
          onPointerDownOutside={(event) => {
            if (locked) event.preventDefault();
          }}
          onInteractOutside={(event) => {
            if (locked) event.preventDefault();
          }}
        >
          <header className="flex items-start gap-3 border-b border-line px-5 py-4">
            {modal && entry.tone !== 'neutral' ? (
              <span
                aria-hidden
                className={cn(
                  'mt-0.5 flex size-8 flex-none items-center justify-center rounded-full',
                  entry.tone === 'danger' ? 'bg-error-soft text-error' : 'bg-info-soft text-info',
                )}
              >
                <ToneIcon className="size-4" />
              </span>
            ) : null}
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              {entry.eyebrow ? <p className="t-label text-accent">{entry.eyebrow}</p> : null}
              <Dialog.Title asChild>
                <h2 id={entry.titleId} className={modal ? 't-h3 text-ink' : 't-h2 text-ink'}>
                  {entry.title}
                </h2>
              </Dialog.Title>
              {entry.description ? (
                <Dialog.Description asChild>
                  <p id={`${entry.titleId}-desc`} className="t-caption t-muted">
                    {entry.description}
                  </p>
                </Dialog.Description>
              ) : null}
            </div>
            <Dialog.Close asChild>
              <IconButton label="关闭" icon={X} variant="ghost" />
            </Dialog.Close>
          </header>
          <div className="flex-1 overflow-y-auto px-5 py-4">{entry.body}</div>
          {entry.footer ? <footer className="flex items-center gap-2 border-t border-line px-5 py-3">{entry.footer}</footer> : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function MenuSurface({ entry }: { entry: OverlayEntry }) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const itemsRef = useRef<(HTMLButtonElement | null)[]>([]);
  const items = entry.items ?? [];

  useLayoutEffect(() => {
    const node = rootRef.current;
    const position = entry.position;
    if (!node || !position) return;
    // Layout dimensions exclude the opening animation transform.
    const left = Math.min(position.x, document.documentElement.clientWidth - node.offsetWidth - 8);
    const top = Math.min(position.y, window.innerHeight - node.offsetHeight - 8);
    node.style.left = `${Math.max(8, left)}px`;
    node.style.top = `${Math.max(8, top)}px`;
    node.style.setProperty('--origin', `${top < position.y ? 'bottom' : 'top'} left`);
  }, [entry.position]);

  useEffect(() => {
    const actionable = itemsRef.current.filter((node): node is HTMLButtonElement => Boolean(node) && !node?.disabled);
    let index = 0;
    const focusItem = (next: number) => {
      if (!actionable.length) return;
      index = (next + actionable.length) % actionable.length;
      actionable.forEach((node, position) => {
        if (position === index) node.dataset.active = 'true';
        else delete node.dataset.active;
      });
      actionable[index].focus({ preventScroll: true });
      actionable[index].scrollIntoView({ block: 'nearest' });
    };

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopImmediatePropagation();
        closeMenu();
        return;
      }
      if (event.key === 'Tab') {
        closeMenu({ restoreFocus: false });
        return;
      }
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        const focused = actionable.indexOf(document.activeElement as HTMLButtonElement);
        if (focused >= 0) index = focused;
        focusItem(event.key === 'Home' ? 0 : event.key === 'End' ? actionable.length - 1 : index + (event.key === 'ArrowDown' ? 1 : -1));
      }
      // Enter and Space activate the focused button natively.
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) closeMenu({ restoreFocus: false });
    };
    const dismiss = () => closeMenu({ restoreFocus: false });

    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('blur', dismiss);
    window.addEventListener('resize', dismiss);
    focusItem(0);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('blur', dismiss);
      window.removeEventListener('resize', dismiss);
    };
  }, [entry.id]);

  const actionablePositions = items
    .map((item, position) => ({ item, position }))
    .filter(({ item }) => !item.separator && !item.heading)
    .map(({ position }) => position);

  return (
    <div ref={rootRef} role="menu" aria-label={entry.title || '操作菜单'} className="overlay-menu fixed" data-slot="menu">
      {items.map((item, position) => {
        if (item.separator) return <div key={`sep-${position}`} role="separator" className="my-1 h-px bg-line" />;
        if (item.heading) {
          return (
            <p key={`head-${position}`} className="t-label px-2.5 py-1 text-faint">
              {item.label}
            </p>
          );
        }
        const slot = actionablePositions.indexOf(position);
        return (
          <MenuRow
            key={`${item.label}-${position}`}
            item={item}
            ref={(node) => {
              itemsRef.current[slot] = node;
            }}
            onSelect={() => {
              closeMenu();
              item.onSelect?.();
            }}
          />
        );
      })}
    </div>
  );
}

function MenuRow({ item, onSelect, ref }: { item: MenuItem; onSelect: () => void; ref: (node: HTMLButtonElement | null) => void }) {
  const Icon = item.icon;
  return (
    <button
      ref={ref}
      type="button"
      role="menuitem"
      tabIndex={-1}
      disabled={item.disabled}
      data-variant={item.variant ?? undefined}
      onClick={onSelect}
      onPointerEnter={(event) => {
        const root = event.currentTarget.parentElement;
        root?.querySelectorAll('[data-active]').forEach((node) => delete (node as HTMLElement).dataset.active);
        event.currentTarget.dataset.active = 'true';
      }}
      className={cn(
        'flex w-full items-center gap-2 rounded-sm px-2.5 py-1.5 text-left font-ui text-secondary text-ink-secondary transition-colors duration-100',
        'data-[active=true]:bg-surface-muted data-[active=true]:text-ink disabled:opacity-50',
        item.variant === 'danger' && 'text-error data-[active=true]:bg-error-soft data-[active=true]:text-error',
      )}
    >
      {Icon ? <Icon aria-hidden className="size-4 flex-none" /> : null}
      <span className="flex-1 truncate">{item.label}</span>
      {item.keys?.length ? <span className="font-mono text-caption text-faint">{item.keys.join(' ')}</span> : null}
    </button>
  );
}