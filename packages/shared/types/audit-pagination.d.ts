export interface AuditCursor {
  before: string;
  beforeId?: string;
}

export interface AuditFilters {
  range: string;
  actor: string;
  board: string;
  result: string;
  history: AuditCursor[];
}

export interface AuditPage {
  entries?: { at?: string }[];
  scanned?: number;
  hasMore?: boolean;
  nextCursor?: AuditCursor | null;
}

export function auditLogQuery(filters: AuditFilters, now?: number): string;
export function auditNavigation(payload: AuditPage, history: AuditCursor[]): {
  page: number;
  previous: AuditCursor[] | null;
  next: AuditCursor[] | null;
  summary: string;
  emptyTitle: string;
  emptyHint: string;
};
