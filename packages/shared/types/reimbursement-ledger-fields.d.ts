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

export declare const LEDGER_COLUMNS: readonly LedgerColumn<LedgerColumnKey>[];

/** The request columns first, so item rows keep the same leading order. */
export declare const ITEM_LEDGER_COLUMNS: readonly LedgerColumn<ItemLedgerColumnKey>[];