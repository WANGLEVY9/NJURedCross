'use client';

// CONTRACT STUB — slice E replaces this file (CONSOLE_ACTIVITY_SPEC §6.4).
// Exists so slice B's detail.tsx can import branch 1 and typecheck from turn one.
// /console/events and /console/workflow stay out of CONSOLE_MIGRATED_ROUTES until
// the real registry lands, so this placeholder can never reach a user.
import { Notice } from '@/components/ui/notice';
import type { ActivityDetailProps } from './workspace-model';

export function ActivityRegistryDetail(_props: ActivityDetailProps) {
  return <Notice tone="neutral">正在加载登记总表…</Notice>;
}