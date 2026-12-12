import type { ReactNode } from 'react';
import type { IndicatorTone } from '@njuredcross/shared';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Panel } from '@/components/ui/panel';
import { Queue, QueueRow, type QueuePriority } from '@/components/ui/queue';
import { StatusIndicator } from '@/components/ui/status-indicator';

/**
 * Display atoms shared by both `/me` branches — ports of me-birthday.js:25-120,
 * me-legacy.js:20-68 and member-workspace.js:120-138.
 */

export const PROGRAM_LABELS: Record<string, string> = { birthday: '生日祝福', morning: '早安晚安同行' };

const ENROLLMENT_DISPLAY: Record<string, string> = { 待人工确认: '正常', 已确认: '正常', 已踢出: '已拉黑' };

/** 参加登记对外只呈现三态：正常 / 已退出 / 已拉黑（birthday branch only）。 */
export function displayEnrollmentStatus(status: unknown): string {
  const value = String(status ?? '');
  return ENROLLMENT_DISPLAY[value] || (value === '已退出' ? '已退出' : '正常');
}

/** me-birthday.js:35-47 — the extended palette, including the report states. */
export function toneFor(status: unknown): IndicatorTone {
  if (status === '正常') return 'success';
  if (status === '已拉黑') return 'error';
  if (status === '已退出') return 'neutral';
  const value = String(status ?? '');
  if (value.includes('已举报')) {
    if (value.includes('已处理')) return 'success';
    if (value.includes('已驳回')) return 'neutral';
    return 'warning';
  }
  if (['已确认', '已通过', '已签到'].includes(value)) return 'success';
  if (['已取消', '需修改', '已退出', '已拒绝'].includes(value)) return 'error';
  return 'warning';
}

/** me-legacy.js:22-27 — the short palette: no 正常 / 已拉黑 / 已举报 branches. */
export function legacyToneFor(status: unknown): IndicatorTone {
  const value = String(status ?? '');
  if (['已确认', '已通过', '已签到'].includes(value)) return 'success';
  if (['已取消', '需修改', '已退出'].includes(value)) return 'error';
  return 'warning';
}

export function priorityFor(status: unknown, tone: IndicatorTone = toneFor(status)): QueuePriority {
  if (tone === 'success') return 'low';
  if (tone === 'error') return 'high';
  return 'medium';
}

/** member-hero.js:8 — an em dash for anything that is not a finite number. */
export function formatHours(value: unknown): string {
  return Number.isFinite(Number(value)) && value !== null && value !== undefined
    ? new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 }).format(Number(value))
    : '—';
}

export interface RecordRowProps {
  type: string;
  title: ReactNode;
  status?: string;
  detail?: string;
  href?: string;
  action?: ReactNode;
  onClick?: () => void;
  /** The legacy branch maps tones through its shorter palette. */
  legacy?: boolean;
}

export function RecordRow({ type, title, status, detail, href, action, onClick, legacy = false }: RecordRowProps) {
  const tone = legacy ? legacyToneFor(status) : toneFor(status);
  return (
    <QueueRow
      type={type}
      title={title}
      detail={detail || ''}
      priority={priorityFor(status, tone)}
      meta={<StatusIndicator label={status || '未知'} tone={tone} />}
      action={action ?? (href ? <ButtonLink variant="ghost" size="sm" href={href}>查看</ButtonLink> : null)}
      onClick={onClick}
    />
  );
}

export interface RecordPanelProps {
  title: string;
  description: string;
  rows: ReactNode[];
  emptyTitle: string;
  emptyDescription: string;
  emptyAction?: ReactNode;
  className?: string;
  id?: string;
}

export function RecordPanel({ title, description, rows, emptyTitle, emptyDescription, emptyAction, className, id }: RecordPanelProps) {
  return (
    <Panel
      id={id}
      className={className}
      title={title}
      description={description}
      actions={<Badge tone={rows.length ? 'accent' : 'neutral'}>{`${rows.length} 条`}</Badge>}
    >
      {rows.length ? (
        <Queue>{rows}</Queue>
      ) : (
        <EmptyState title={emptyTitle} description={emptyDescription} actions={emptyAction} />
      )}
    </Panel>
  );
}