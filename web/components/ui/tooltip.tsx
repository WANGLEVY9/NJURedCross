'use client';

import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/cn';

export const TooltipProvider = TooltipPrimitive.Provider;

/** Hover/focus hint. Never the only place a control's meaning lives. */
export function Tooltip({
  content,
  children,
  side = 'bottom',
  keys,
  className,
  ...rest
}: { content: ReactNode; children: ReactNode; keys?: string[] } & ComponentProps<typeof TooltipPrimitive.Content>) {
  return (
    <TooltipPrimitive.Root delayDuration={220}>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          sideOffset={6}
          className={cn(
            'z-toast max-w-64 rounded-md border border-line bg-surface-inverse px-2.5 py-1.5 font-ui text-caption text-on-inverse shadow-e2',
            'data-[state=delayed-open]:animate-overlay-in',
            className,
          )}
          {...rest}
        >
          {content}
          {keys?.length ? (
            <span className="ml-1.5 inline-flex gap-1 opacity-80">
              {keys.map((cap) => (
                <kbd key={cap} className="font-mono">
                  {cap}
                </kbd>
              ))}
            </span>
          ) : null}
          <TooltipPrimitive.Arrow className="fill-surface-inverse" />
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}