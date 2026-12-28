'use client';

/**
 * ObjectMenu — object-scoped actions behind an overflow trigger.
 * Radix owns keyboard navigation, Escape, focus restore and aria-expanded;
 * the item vocabulary matches the imperative showMenu() contract.
 */
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { MoreHorizontal } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { IconButton } from './button';
import type { MenuItem } from './overlay/store';

export function ObjectMenu({
  items,
  trigger,
  label = '操作',
  align = 'end',
  sideOffset = 6,
  onOpenChange,
}: {
  items: MenuItem[];
  trigger?: ReactNode;
  label?: string;
  align?: 'start' | 'center' | 'end';
  sideOffset?: number;
  /** Lets a caller defer an authority read until the menu is actually opened. */
  onOpenChange?: (open: boolean) => void;
}) {
  return (
    <DropdownMenu.Root onOpenChange={onOpenChange}>
      <DropdownMenu.Trigger asChild>{trigger ?? <IconButton label={label} icon={MoreHorizontal} size="sm" variant="ghost" />}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align={align} sideOffset={sideOffset} className="overlay-menu" data-slot="menu">
          {items.map((item, index) => {
            if (item.separator) return <DropdownMenu.Separator key={`sep-${index}`} className="my-1 h-px bg-line" />;
            if (item.heading) {
              return (
                <DropdownMenu.Label key={`head-${index}`} className="t-label px-2.5 py-1 text-faint">
                  {item.label}
                </DropdownMenu.Label>
              );
            }
            const Icon = item.icon;
            return (
              <DropdownMenu.Item
                key={`${item.label}-${index}`}
                disabled={item.disabled}
                onSelect={() => item.onSelect?.()}
                className={cn(
                  'flex cursor-default items-center gap-2 rounded-sm px-2.5 py-1.5 font-ui text-secondary text-ink-secondary outline-none',
                  'data-[highlighted]:bg-surface-muted data-[highlighted]:text-ink data-[disabled]:opacity-50',
                  item.variant === 'danger' && 'text-error data-[highlighted]:bg-error-soft data-[highlighted]:text-error',
                )}
              >
                {Icon ? <Icon aria-hidden className="size-4 flex-none" /> : null}
                <span className="flex-1 truncate">{item.label}</span>
                {item.keys?.length ? <span className="font-mono text-caption text-faint">{item.keys.join(' ')}</span> : null}
              </DropdownMenu.Item>
            );
          })}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}