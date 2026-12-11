'use client';

// CONTRACT STUB — slice B replaces this file (CONSOLE_ACTIVITY_SPEC §6.4).
// Exists so slice A's workspace.tsx can mount the detail pane and typecheck from
// turn one. /console/events and /console/workflow stay out of
// CONSOLE_MIGRATED_ROUTES until the real dispatch lands.
import { Notice } from '@/components/ui/notice';
import type { ActivityDetailProps } from './workspace-model';

export function ActivityDetail(_props: ActivityDetailProps) {
  return <Notice tone="neutral">正在加载活动信息…</Notice>;
}