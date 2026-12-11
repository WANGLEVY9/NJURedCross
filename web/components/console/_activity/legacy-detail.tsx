'use client';

// CONTRACT STUB — slice D replaces this file (CONSOLE_ACTIVITY_SPEC §6.4).
// Exists so slice B's detail.tsx can import branch 7 and typecheck from turn one.
// /console/events and /console/workflow stay out of CONSOLE_MIGRATED_ROUTES until
// the real workspace lands, so this placeholder can never reach a user.
import { Notice } from '@/components/ui/notice';
import type { ActivityDetailProps } from './workspace-model';

export function ActivityLegacyDetail(_props: ActivityDetailProps) {
  return <Notice tone="neutral">正在加载历史活动工作区…</Notice>;
}