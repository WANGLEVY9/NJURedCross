'use client';

/**
 * Button — frozen contract: an async onClick enters the busy state immediately
 * (feedback on press + duplicate-submit protection), exposes aria-busy, and
 * clears it in `finally`. Focus is preserved: busy is aria-disabled, not
 * `disabled`, so a keyboard user does not lose their place mid-submit.
 */
import { forwardRef, useRef, useState, type AnchorHTMLAttributes, type ButtonHTMLAttributes, type MouseEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useClientRoutable } from '@/lib/link-target';

export const buttonVariants = cva(
  'relative inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-control border font-ui font-medium transition-[background-color,border-color,color,box-shadow] duration-150 ease-out disabled:pointer-events-none disabled:opacity-55 data-[busy=true]:pointer-events-none data-[busy=true]:cursor-progress',
  {
    variants: {
      variant: {
        primary: 'border-transparent bg-action-primary text-on-accent shadow-e1 hover:bg-action-primary-hover',
        secondary: 'border-line bg-surface-raised text-ink hover:border-line-hover hover:bg-surface',
        ghost: 'border-transparent bg-transparent text-ink-secondary hover:bg-surface-muted hover:text-ink',
        danger: 'border-transparent bg-danger text-on-accent shadow-e1 hover:brightness-95',
        accent: 'border-line-accent bg-accent-soft text-accent hover:bg-accent-soft/80',
      },
      size: {
        sm: 'h-8 px-3 text-caption',
        md: 'h-10 px-4 text-secondary',
        lg: 'h-11 px-5 text-body',
        icon: 'h-9 w-9 p-0',
      },
      block: { true: 'w-full', false: '' },
    },
    defaultVariants: { variant: 'secondary', size: 'md', block: false },
  },
);

export type ButtonVariantProps = VariantProps<typeof buttonVariants>;

type CommonProps = ButtonVariantProps & {
  icon?: LucideIcon;
  iconAfter?: LucideIcon;
  /** External busy flag; an async onClick manages its own busy state too. */
  loading?: boolean;
  keys?: string[];
  children?: ReactNode;
};

export type ButtonProps = CommonProps & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & { href?: never };
export type ButtonLinkProps = CommonProps & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'children'> & { href: string };

function Inner({ icon: Icon, iconAfter: IconAfter, busy, keys, children }: { icon?: LucideIcon; iconAfter?: LucideIcon; busy: boolean; keys?: string[]; children?: ReactNode }) {
  return (
    <>
      {busy ? <Loader2 aria-hidden className="size-4" data-slot="button-spinner" /> : Icon ? <Icon aria-hidden className="size-4" /> : null}
      {children ? <span>{children}</span> : null}
      {IconAfter && !busy ? <IconAfter aria-hidden className="size-4" /> : null}
      {keys?.length ? (
        <span aria-hidden className="ml-1 inline-flex gap-1">
          {keys.map((cap) => (
            <kbd key={cap} className="rounded-xs border border-line bg-surface px-1 font-mono text-caption text-muted">
              {cap}
            </kbd>
          ))}
        </span>
      ) : null}
    </>
  );
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant, size, block, icon, iconAfter, loading = false, keys, className, children, onClick, disabled, type = 'button', ...rest },
  ref,
) {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (disabled || loading || busyRef.current) {
      event.preventDefault();
      return;
    }
    const result = onClick?.(event) as unknown;
    if (result && typeof (result as Promise<unknown>).then === 'function' && !busyRef.current) {
      busyRef.current = true;
      setBusy(true);
      Promise.resolve(result)
        .catch(() => {
          /* the caller owns error reporting; the button only owns busy state */
        })
        .finally(() => {
          busyRef.current = false;
          setBusy(false);
        });
    }
  };

  const active = busy || loading;
  return (
    <button
      ref={ref}
      type={type}
      className={cn(buttonVariants({ variant, size, block }), className)}
      data-slot="button"
      data-busy={active ? 'true' : undefined}
      aria-busy={active || undefined}
      aria-disabled={active || disabled || undefined}
      disabled={disabled}
      onClick={handleClick}
      {...rest}
    >
      <Inner icon={icon} iconAfter={iconAfter} busy={active} keys={keys}>
        {children}
      </Inner>
    </button>
  );
});

/**
 * Link-shaped button: same vocabulary, navigates instead of submitting.
 * Only migrated routes on the current surface use the client router; everything
 * else stays a plain anchor so nginx hands the request to the native shell.
 */
export const ButtonLink = forwardRef<HTMLAnchorElement, ButtonLinkProps>(function ButtonLink(
  { variant, size, block, icon, iconAfter, loading = false, keys, className, children, href, ...rest },
  ref,
) {
  const classes = cn(buttonVariants({ variant, size, block }), className);
  const clientRoutable = useClientRoutable(href);
  const inner = (
    <Inner icon={icon} iconAfter={iconAfter} busy={loading} keys={keys}>
      {children}
    </Inner>
  );
  if (clientRoutable) {
    return (
      <Link ref={ref} href={href} className={classes} data-slot="button" data-busy={loading ? 'true' : undefined} {...rest}>
        {inner}
      </Link>
    );
  }
  return (
    <a ref={ref} href={href} className={classes} data-slot="button" data-busy={loading ? 'true' : undefined} {...rest}>
      {inner}
    </a>
  );
});

/** Icon-only button; `label` is mandatory so the control is never unlabelled. */
export const IconButton = forwardRef<HTMLButtonElement, Omit<ButtonProps, 'children'> & { label: string }>(function IconButton(
  { label, size = 'icon', className, ...rest },
  ref,
) {
  return <Button ref={ref} size={size} className={className} aria-label={label} title={label} {...rest} />;
});