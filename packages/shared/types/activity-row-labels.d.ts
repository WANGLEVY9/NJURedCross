export interface RowEvent {
  status?: string;
  statusLabel?: string;
  registryType?: string;
  full?: boolean;
  workflowId?: string;
  flexibleRegistration?: boolean;
  capacity?: number;
  remaining?: number;
  longTerm?: boolean;
  recurringDuty?: boolean;
  startAt?: string;
  endAt?: string;
  registrationEnd?: string;
  campus?: string;
  location?: string;
  sessions?: unknown[];
  [key: string]: unknown;
}

export interface StatusView {
  label: string;
  tone: 'success' | 'warning' | 'info' | 'idle';
  live: boolean;
}

/** '未分类' is shown to visitors as '公益活动'. */
export declare function activityBadgeLabel(event: RowEvent): string;
export declare function activityStatusView(event: RowEvent): StatusView;
export declare function activityActionLabel(event: RowEvent, actionLabel?: string): string;
export declare function activityDateTile(event: RowEvent): { day: string; month: string };
export declare function activityFactText(
  event: RowEvent,
  sessionLabel?: string,
): { date: string; location: string; sessions: string };