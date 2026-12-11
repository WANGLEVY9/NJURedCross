'use client';

import Link from 'next/link';
import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { isMigrated } from '@/lib/navigation';

export interface ShellLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  href: string;
  children?: ReactNode;
}

/**
 * The single strangler boundary for links: a migrated target gets Next's client
 * router (and its module prefetch), everything else stays a plain anchor so the
 * browser performs a full document load into the native shell.
 */
export function ShellLink({ href, children, ...rest }: ShellLinkProps) {
  if (isMigrated(href)) {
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