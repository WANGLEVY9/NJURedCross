'use client';

import * as SwitchPrimitive from '@radix-ui/react-switch';
import * as CheckboxPrimitive from '@radix-ui/react-checkbox';
import * as SeparatorPrimitive from '@radix-ui/react-separator';
import { Check } from 'lucide-react';
import { useId, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** Labelled switch (motion, notifications, feature flags). */
export function Switch({
  label,
  description,
  className,
  ...rest
}: { label: string; description?: string } & ComponentProps<typeof SwitchPrimitive.Root>) {
  const id = useId();
  return (
    <div className={cn('flex items-start justify-between gap-4', className)}>
      <label htmlFor={id} className="flex flex-col gap-0.5">
        <span className="t-secondary text-ink">{label}</span>
        {description ? <span className="t-caption t-muted">{description}</span> : null}
      </label>
      <SwitchPrimitive.Root
        id={id}
        className={cn(
          'relative inline-flex h-6 w-11 flex-none items-center rounded-full border border-line bg-surface-muted transition-colors duration-200 ease-out',
          'data-[state=checked]:border-transparent data-[state=checked]:bg-action-primary',
        )}
        {...rest}
      >
        <SwitchPrimitive.Thumb className="block size-4.5 translate-x-0.5 rounded-full bg-surface-raised shadow-e1 transition-transform duration-200 ease-out data-[state=checked]:translate-x-5.5" />
      </SwitchPrimitive.Root>
    </div>
  );
}

/** Labelled checkbox with an optional description line. */
export function Checkbox({
  label,
  description,
  className,
  ...rest
}: { label: ReactNode; description?: string } & ComponentProps<typeof CheckboxPrimitive.Root>) {
  const id = useId();
  return (
    <div className={cn('flex items-start gap-2.5', className)}>
      <CheckboxPrimitive.Root
        id={id}
        className={cn(
          'mt-0.5 flex size-4.5 flex-none items-center justify-center rounded-xs border border-line-strong bg-surface-raised transition-colors duration-150 ease-out',
          'data-[state=checked]:border-transparent data-[state=checked]:bg-action-primary data-[state=checked]:text-on-accent',
        )}
        {...rest}
      >
        <CheckboxPrimitive.Indicator>
          <Check aria-hidden className="size-3.5" />
        </CheckboxPrimitive.Indicator>
      </CheckboxPrimitive.Root>
      <label htmlFor={id} className="flex flex-col gap-0.5">
        <span className="t-secondary text-ink">{label}</span>
        {description ? <span className="t-caption t-muted">{description}</span> : null}
      </label>
    </div>
  );
}

export function Separator({ className, orientation = 'horizontal', ...rest }: ComponentProps<typeof SeparatorPrimitive.Root>) {
  return (
    <SeparatorPrimitive.Root
      orientation={orientation}
      className={cn('bg-line', orientation === 'horizontal' ? 'h-px w-full' : 'h-full w-px', className)}
      {...rest}
    />
  );
}