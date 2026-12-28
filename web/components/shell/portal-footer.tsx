'use client';

import { ShieldCheck } from 'lucide-react';
import { PORTAL_BRAND, PORTAL_FOOTER_BAR, PORTAL_FOOTER_GROUPS, isFooterActive } from '@/lib/navigation';
import { BrandLockup } from './brand-lockup';
import { ShellLink } from './shell-link';

export function PortalFooter({ pathname }: { pathname: string }) {
  return (
    <footer className="pfoot">
      <div className="pfoot__inner shell-container">
        <div className="pfoot__brand">
          <BrandLockup className="plogo" />
          <p className="pfoot__motto">{PORTAL_BRAND.motto}</p>
          <p className="pfoot__description">{PORTAL_BRAND.description}</p>
        </div>
        {PORTAL_FOOTER_GROUPS.map((group) => (
          <nav key={group.title} className="pfoot__col" aria-label={`页脚 · ${group.title}`}>
            <h2 className="t-label">{group.title}</h2>
            {group.links.map((link) => (
              <ShellLink
                key={link.path}
                href={link.path}
                className="pfoot__link"
                aria-current={isFooterActive(link.path, pathname) ? 'page' : undefined}
              >
                <span>{link.label}</span>
                {/^https?:\/\//.test(link.path) ? (
                  <span className="pfoot__arrow" aria-hidden>
                    ↗
                  </span>
                ) : null}
              </ShellLink>
            ))}
          </nav>
        ))}
      </div>
      <div className="pfoot__bar shell-container">
        <p className="pfoot__org t-caption">{PORTAL_FOOTER_BAR.organisation}</p>
        <a className="pfoot__icp" href={PORTAL_FOOTER_BAR.icpHref} target="_blank" rel="noopener noreferrer">
          <ShieldCheck aria-hidden className="pfoot__icp-ico" />
          <span>{PORTAL_FOOTER_BAR.icp}</span>
        </a>
        <p className="pfoot__values t-caption">{PORTAL_FOOTER_BAR.values}</p>
      </div>
    </footer>
  );
}