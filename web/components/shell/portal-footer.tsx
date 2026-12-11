'use client';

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
        <p className="t-caption">{PORTAL_FOOTER_BAR.organisation}</p>
        <a className="pfoot__link t-caption" href={PORTAL_FOOTER_BAR.icpHref} target="_blank" rel="noopener noreferrer">
          {PORTAL_FOOTER_BAR.icp}
        </a>
        <span className="spacer" />
        <p className="t-caption pfoot__values">{PORTAL_FOOTER_BAR.values}</p>
      </div>
    </footer>
  );
}