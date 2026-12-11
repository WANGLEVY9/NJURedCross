import type { MaterialBundle, MaterialKind } from './reimbursement-files';

/** `conflict` means two readings disagreed; such a field is never auto-trusted. */
export interface RecognizedField {
  state: string;
  label?: string;
  value?: string;
  method?: string;
  evidence?: string;
  confidence?: number;
}

export interface PageAnalysis {
  page: number;
  materialKind?: MaterialKind | string;
  materialType?: string;
  sourcePage?: number;
  sourceName?: string;
  at?: string;
  method?: string;
  textSnippet?: string;
  buyer?: { state: string; name?: string; method?: string; message?: string };
  seal?: { state: string; regions?: unknown[]; message?: string };
  invoice?: { complete?: boolean; method?: string; fields?: Record<string, RecognizedField | undefined> };
  supporting?: Record<string, RecognizedField | undefined>;
}

export interface InvoiceCheckBundle extends MaterialBundle {
  id: string;
  analyses?: PageAnalysis[];
}

export interface InvoiceCheckState {
  analyses: PageAnalysis[];
  errors: { page: number; message: string }[];
  pageCount: number;
  invoicePageCount: number;
  runningPage?: number | null;
  complete: boolean;
}

export interface InvoiceChecks {
  /** Undefined once disposed; otherwise the current snapshot, refreshed async. */
  ensure(bundle: InvoiceCheckBundle): InvoiceCheckState | undefined;
  get(id: string): InvoiceCheckState | null;
  subscribe(listener: (id: string, state: InvoiceCheckState) => void): () => void;
  dispose(): void;
}

/** A 401/403 on any page marks every queued page failed, not just that one. */
export declare function createInvoiceChecks(
  analyze: (bundleId: string, page: number) => Promise<{ analysis: PageAnalysis }>,
  options?: { includeSupporting?: boolean },
): InvoiceChecks;

export declare function invoiceCheckSummary(state: InvoiceCheckState | null | undefined): string;