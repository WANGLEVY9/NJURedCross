export type LedgerColumnKey =
  | 'code' | 'applicant' | 'activity' | 'purpose' | 'amount' | 'status' | 'expenseDate'
  | 'submittedAt' | 'initialReviewer' | 'finalReviewer' | 'paidDate' | 'paidAmount' | 'paymentReference';

export type ItemLedgerColumnKey = LedgerColumnKey
  | 'itemActivity' | 'activityCategory' | 'approvedAmount' | 'payableAmount' | 'itemPaidAmount' | 'differenceReason'
  | 'expenseCategory' | 'expenseLabel' | 'expenseAmount' | 'expenseNote'
  | 'invoiceFiles' | 'buyerName' | 'buyerTaxId' | 'sellerName' | 'invoiceNumber' | 'invoiceDate' | 'invoiceAmount';

export interface LedgerColumn<K extends string = string> {
  key: K;
  label: string;
}

export declare const REQUEST_DEFAULT_COLUMNS: readonly LedgerColumnKey[];
export declare const ITEM_DEFAULT_COLUMNS: readonly ItemLedgerColumnKey[];
export declare const LEDGER_ARCHIVE_HINT: string;

export declare const LEDGER_COLUMNS: readonly LedgerColumn<LedgerColumnKey>[];

/** The request columns first, so item rows keep the same leading order. */
export declare const ITEM_LEDGER_COLUMNS: readonly LedgerColumn<ItemLedgerColumnKey>[];