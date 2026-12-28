import type {
  MaterialKind,
  ReimbursementExpenseItem,
  ReimbursementMaterialFile,
} from './reimbursement-files';

export declare function isOrderPayment(file: {
  kind: MaterialKind | string;
  materialType?: string;
}): boolean;

/** `index` is the position in bundle.originalUrls, the only stable file handle. */
export interface MaterialGroupFile extends ReimbursementMaterialFile {
  index: number;
}

export interface MaterialGroup {
  kind: 'expense' | 'common' | 'unassigned';
  expenseItemId: string;
  label?: string;
  category?: string;
  amountCents?: number;
  files: MaterialGroupFile[];
}

export interface MaterialGroupInput {
  amountCents?: number;
  expenseItems?: ReimbursementExpenseItem[];
  bundle?: { originalUrls?: ReimbursementMaterialFile[] };
}

/** Expense groups first, then common and unassigned, each only when non-empty. */
export declare function reimbursementMaterialGroups(item: MaterialGroupInput): MaterialGroup[];