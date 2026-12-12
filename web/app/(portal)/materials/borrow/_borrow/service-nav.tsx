'use client';

/**
 * materialServices(active) — port of public/app/shared/material-services.js:6-24,
 * portal branch. All four services keep their href (the disabled `待开放` /
 * `管理端` branch is console-only and never reached from a portal page), and the
 * module returns null only when fewer than two services are available, which
 * cannot happen here.
 *
 * There is no `@njuredcross/shared/material-services` forward: the native module
 * closes over core/api's permission singleton and core/dom, so it cannot be
 * forwarded as pure data. The portal reimbursements view already re-implements
 * the same four entries (`_reimbursements/view.tsx:62-86`); this is the shared
 * copy for the three materials subpages that own their markup.
 *
 * Icons come from shellIcon so the glyphs are the native ICONS paths, not
 * look-alike Lucide shapes.
 */
import { ShellLink } from '@/components/shell/shell-link';
import { shellIcon } from '@/components/shell/icons';

const BoxIcon = shellIcon('box');
const InboxIcon = shellIcon('inbox');
const FileIcon = shellIcon('file');
const PinIcon = shellIcon('pin');

export type MaterialServiceId = 'loan' | 'return' | 'finance' | 'venue';

const SERVICES: readonly { id: MaterialServiceId; label: string; href: string; Icon: typeof BoxIcon }[] = [
  { id: 'loan', label: '物资借用', href: '/materials/borrow', Icon: BoxIcon },
  { id: 'return', label: '物资归还', href: '/materials/return', Icon: InboxIcon },
  { id: 'finance', label: '财务报销', href: '/materials/reimburse', Icon: FileIcon },
  { id: 'venue', label: '场地借用', href: '/materials/rooms', Icon: PinIcon },
];

export function MaterialServiceNav({ active }: { active: MaterialServiceId }) {
  return (
    <nav className="msub-services" aria-label="物资服务">
      {SERVICES.map(({ id, label, href, Icon }) => (
        <ShellLink
          key={id}
          href={href}
          className="msub-services__item"
          data-active={id === active ? 'true' : undefined}
          aria-current={id === active ? 'page' : undefined}
        >
          <Icon aria-hidden className="ico ico--sm" />
          <span>{label}</span>
        </ShellLink>
      ))}
    </nav>
  );
}