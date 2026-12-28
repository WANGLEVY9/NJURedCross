import type {
  MaterialBundleSource,
  MaterialKind,
  ReimbursementExpenseItem,
  ReimbursementMaterialFile,
} from './reimbursement-files';
import type { MaterialGroup } from './reimbursement-groups';
import type { PageAnalysis, RecognizedField } from './invoice-checks';

/** Yuan text to cents; null when the text is not a plain amount. */
export declare function evidenceAmountCents(value: string | number | null | undefined): number | null;

export interface CrossCheckRequest {
  amountCents?: number;
  expenseItems?: ReimbursementExpenseItem[];
  materialRulesVersion?: number;
  singleOrderConfirmed?: boolean;
  meetingRelated?: boolean;
  sharedPaymentCents?: number;
}

export interface CrossCheckBundle {
  sources: MaterialBundleSource[];
  originalUrls?: ReimbursementMaterialFile[];
}

export type CrossCheckState = 'matched' | 'different' | 'unknown' | 'not-applicable';

export interface CrossCheckVerdict {
  state: CrossCheckState;
  message: string;
}

export interface CrossCheckEvidence {
  name: string;
  kind: MaterialKind;
  materialType?: string;
  pages: number[];
  complete: boolean;
  fields: RecognizedField[];
}

export interface CrossCheckGroup extends MaterialGroup {
  amount: CrossCheckVerdict;
  name: CrossCheckVerdict;
  /** `order` when one confirmed order covers several lines: shares need a human. */
  amountScope: 'order' | 'item';
  invoiceCents: number | null;
  paymentCents: number | null;
  referenceCents: number | null;
  names: string[];
  sharedPaymentTotalCents?: number | null;
  shareExceedsTotal?: boolean;
  evidence: CrossCheckEvidence[];
}

/** Expense groups only; common and unassigned attachments are not cross-checked. */
export declare function reimbursementCrossChecks(
  request: CrossCheckRequest,
  bundle: CrossCheckBundle,
  analyses: readonly PageAnalysis[],
): CrossCheckGroup[];