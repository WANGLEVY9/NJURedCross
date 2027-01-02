export declare function financeAccessNotice(config: {
  available?: boolean;
  message?: string;
  workflow?: { ledger?: boolean; financeWorkspace?: boolean; permissions?: readonly string[] };
}, area?: 'review' | 'ledger' | 'summary'): string;

export interface ReimbursementFailure {
  status?: number;
  code?: string;
}

export declare function reimbursementWriteState(error?: ReimbursementFailure): 'not-started' | 'rejected' | 'uncertain';
export declare function reimbursementReviewFailureTitle(error?: ReimbursementFailure): string;

export type FinanceTabValue = 'items' | 'activities' | 'payments' | 'records';

export interface FinanceTab {
  value: FinanceTabValue;
  label: string;
}

export declare const FINANCE_TABS: readonly FinanceTab[];

export interface FinanceRowIdentity {
  requestId: string;
  itemId: string;
}

export interface FinanceRow extends FinanceRowIdentity {
  revision: number;
  stateVersion?: number;
}

export interface FinanceSelection extends FinanceRowIdentity {
  revision: number;
  stateVersion?: number;
}

/** The optimistic-concurrency pair a review call must echo back. */
export declare function financeSelection(row: FinanceRow): FinanceSelection;

/** Stable across revisions, so selection survives a reload. */
export declare function financeRowKey(row: FinanceRowIdentity): string;