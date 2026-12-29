import { cn } from '@/lib/cn';
import { PORTAL_BRAND } from '@/lib/navigation';
import { ShellLink } from './shell-link';

/** One official brand lockup shared by the header and the footer. */
export function BrandLockup({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <ShellLink href="/" title={PORTAL_BRAND.ariaLabel} className={cn('brand-lockup', compact && 'brand-lockup--compact', className)}>
      {/* The emblem lives on the native asset origin (nginx serves /assets/*),
          so next/image cannot optimize it. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="brand-lockup__emblem" src={PORTAL_BRAND.emblem} alt="" width={52} height={52} decoding="async" />
      <span className="brand-lockup__text">
        <b className="brand-lockup__cn">南京大学红十字会</b>
        <span className="brand-lockup__en" lang="en">Red Cross Society of Nanjing University</span>
      </span>
      <span className="sr-only">首页</span>
    </ShellLink>
  );
}
