/** The compact roster decision format and its published snapshot. */

export interface RosterRow {
  _id: string;
  报名ID?: string;
  报名状态?: string;
  处理说明?: string;
  是否报名成功?: string;
  [key: string]: unknown;
}

export interface RosterEvent {
  rosterState?: RosterReview | null;
  报名页配置?: string;
  [key: string]: unknown;
}

export interface RosterDraft {
  decision: 'confirm' | 'reject' | 'reset';
  reason?: string;
}

export interface RosterReview {
  phase?: string;
  confirmedAt?: string;
  closed?: boolean;
  immediate?: boolean;
  immediateCommit?: boolean;
  results?: string;
  revision?: number;
  drafts?: Record<string, RosterDraft>;
  published?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface RosterResult {
  status: string;
  reason: string;
  version: string;
}

export interface ReviewTokenDigest {
  phase: string;
  confirmedAt: string;
  closed: boolean;
  immediate: boolean;
  immediateCommit: boolean;
  results: string;
  revision: number;
}

/** Server-attached state wins; older activities keep it inside 报名页配置. */
export declare function rosterReview(event: RosterEvent | null | undefined): RosterReview | null;
/** Phase + revision only: hashing every result would turn a list read into a scan. */
export declare function reviewTokenDigest(review: RosterReview | null | undefined): ReviewTokenDigest | null;
/** Accepts both the legacy `{status,reason,version}` object and the short string. */
export declare function decodeRosterResult(entry: unknown, row?: RosterRow): RosterResult | null;
export declare function encodeRosterResult(
  result?: Partial<RosterResult>,
  options?: { withReason?: boolean },
): string;
/** Overlay the unsent draft decision without mutating the server row. */
export declare function rosterRow(event: RosterEvent | null | undefined, row: RosterRow): RosterRow;
/** During a recoverable commit, expose only the preceding published snapshot. */
export declare function publishedRosterRow(event: RosterEvent | null | undefined, row: RosterRow): RosterRow;
export declare function rosterMailKey(row: RosterRow, published: unknown): string;