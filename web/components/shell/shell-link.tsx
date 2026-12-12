'use client';

import Link from 'next/link';
import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { useClientRoutable } from '@/lib/link-target';

export interface ShellLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  href: string;
  children?: ReactNode;
}

/**
 * The single strangler boundary for links: a migrated target on the current
 * surface gets Next's client router (and its module prefetch), everything else
 * stays a plain anchor so the browser performs a full document load into the
 * other shell.
 */
export function ShellLink({ href, children, ...rest }: ShellLinkProps) {
  if (useClientRoutable(href)) {
    return (
      <Link href={href} {...rest}>
        {children}
      </Link>
    );
  }
  return (
    <a href={href} {...rest}>
      {children}
    </a>
  );
}