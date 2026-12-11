'use client';

/**
 * 物资服务导航（S1 独占）
 *
 * public/app/shared/material-services.js:5-21 的 React 等价。原生模块依赖
 * core/api 的权限单例与 core/dom 的 h/icon，不能整体转发；这里在域内重写，
 * 权限读 web/lib/console-access.ts，链接一律走 ConsoleLink（strangler 边界）。
 */
import { useEffect, useState, type ReactElement } from 'react';
import type { LucideIcon } from 'lucide-react';
import { ConsoleLink } from '@/components/console/console-link';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { hasPermission } from '@/lib/console-access';
import { onSessionChange } from '@/lib/api';
import { cn } from '@/lib/cn';

export type MaterialsService = 'loan' | 'intake' | 'finance' | 'venue';

interface ServiceItem {
  id: MaterialsService;
  label: string;
  href: string;
  icon: LucideIcon;
}

const BoxIcon = CONSOLE_ICONS.box ?? FALLBACK_ICON;
const ScanIcon = CONSOLE_ICONS.scan ?? FALLBACK_ICON;
const FileIcon = CONSOLE_ICONS.file ?? FALLBACK_ICON;
const PinIcon = CONSOLE_ICONS.pin ?? FALLBACK_ICON;

/** material-services.js:6-12（console 分支） */
const ITEMS: readonly ServiceItem[] = [
  { id: 'loan', label: '物资借用', href: '/console/materials', icon: BoxIcon },
  { id: 'intake', label: '出入库登记', href: '/console/materials/intake', icon: ScanIcon },
  { id: 'finance', label: '财务报销', href: '/console/reimbursements', icon: FileIcon },
  { id: 'venue', label: '场地借用', href: '/console/materials/rooms', icon: PinIcon },
];

function permissionKey(): string {
  return ITEMS.map((item) => {
    const allowed = item.id === 'finance'
      ? hasPermission('finance') || hasPermission('materials')
      : hasPermission('materials');
    return allowed ? item.id : '';
  }).join('|');
}

export function ServicesNav({ active, className }: { active: MaterialsService; className?: string }): ReactElement | null {
  const [key, setKey] = useState(permissionKey);

  useEffect(() => {
    setKey(permissionKey());
    return onSessionChange(() => setKey(permissionKey()));
  }, []);

  const available = ITEMS.filter((item, index) => item.id === active || key.split('|')[index] === item.id);
  // material-services.js:14 —— 可用项不足两个时整条导航不渲染。
  if (available.length < 2) return null;

  return (
    <nav className={cn('mt-services', className)} aria-label="物资服务">
      {available.map((item) => {
        const Icon = item.icon;
        const current = item.id === active;
        return item.href ? (
          <ConsoleLink
            key={item.id}
            href={item.href}
            className={cn('mt-services__item', current && 'is-active')}
            aria-current={current ? 'page' : undefined}
          >
            <Icon aria-hidden className="size-3.5" />
            <span>{item.label}</span>
          </ConsoleLink>
        ) : (
          <span
            key={item.id}
            className="mt-services__item is-disabled"
            title={item.id === 'venue' ? '暂未开放' : '由管理人员操作'}
          >
            <Icon aria-hidden className="size-3.5" />
            <span>{item.label}</span>
            <small className="mt-services__hint">{item.id === 'venue' ? '待开放' : '管理端'}</small>
          </span>
        );
      })}
    </nav>
  );
}