import type {
  ReimbursementExpenseItem,
  ReimbursementMaterialFile,
} from './reimbursement-files';

export declare const SCHOOL_TAX_ID: string;
export declare const REIMBURSEMENT_CATEGORIES: readonly string[];

/** Meeting attendance adds 会议邀请函 on top of the category's own evidence. */
export declare function requiredReimbursementMaterials(
  category: string,
  meeting?: boolean,
): string[];

export declare function reimbursementMaterialHint(type: string): string;

export interface ReimbursementRulesRequest {
  materialRulesVersion?: number;
  singleOrderConfirmed?: boolean;
  meetingRelated?: boolean;
  sharedPaymentCents?: number;
  voucherNote?: string;
  expenseItems?: ReimbursementExpenseItem[];
  [key: string]: unknown;
}

/** Empty for claims predating materialRulesVersion 1; deduplicated otherwise. */
export declare function reimbursementMaterialIssues(
  request: ReimbursementRulesRequest,
  files: readonly ReimbursementMaterialFile[],
): string[];