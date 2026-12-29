import { ChevronLeft } from 'lucide-react';
import { ShellLink } from '@/components/shell/shell-link';
import { graphics } from './service-art';

type Service = keyof typeof graphics;

/** A miniature of the service illustration keeps the desk and the form together. */
export function Letterhead({ service }: { service: Service }) {
  const Icon = graphics[service];
  return (
    <div className="letterhead" aria-hidden="true">
      <svg viewBox="0 0 172 96" fill="none" focusable="false">
        <path d="M2 76Q48 78 50 49C52 25 25 43 41 58S85 64 106 39" stroke="currentColor" strokeDasharray="4 4" strokeLinecap="round" />
        <path d="M82 15v10m-5-5h10M160 62v8m-4-4h8" stroke="currentColor" strokeWidth="1.6" />
        <circle cx="59" cy="79" r="2" fill="currentColor" />
      </svg>
      <div><Icon /></div>
    </div>
  );
}

export function ServiceBackLink({ materials = false }: { materials?: boolean }) {
  return (
    <ShellLink className="letter-back" href={materials ? '/materials' : '/outreach'}>
      <ChevronLeft aria-hidden="true" />
      <span>{materials ? '返回物资广场' : '返回宣传广场'}</span>
    </ShellLink>
  );
}
