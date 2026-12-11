export type MaterialKind = 'invoice' | 'supporting' | 'legacy';

export declare const MATERIAL_KINDS: Readonly<Record<MaterialKind, string>>;

export declare const MATERIAL_UPLOADS: Readonly<{
  version: number;
  kinds: readonly MaterialKind[];
  automaticNames: boolean;
  supportingFormats: readonly string[];
}>;

export declare const SUPPORTING_MATERIAL_TYPES: readonly string[];

export declare const INVOICE_FIELD_LABELS: Readonly<Record<string, string>>;

export interface RailJourney {
  fromStation?: string;
  toStation?: string;
  journey?: '单程' | '往返' | string;
}

export interface ReimbursementExpenseItem {
  id: string;
  category: string;
  label?: string;
  amountCents?: number;
  /** Per-line 用途, distinct from the request-level purpose. */
  note?: string;
  railJourney?: RailJourney;
}

/** A stored material record; `file` is present only before the upload settles. */
export interface ReimbursementMaterialFile {
  kind: MaterialKind;
  name: string;
  originalName?: string;
  materialType?: string;
  expenseItemId?: string;
  file?: { name?: string };
}

export interface ReimbursementRequestLike {
  name?: string;
  purpose?: string;
  amountCents?: number;
  expenseItems?: ReimbursementExpenseItem[];
}

/** '' when the name carries no extension. */
export declare function materialExtension(name: string | null | undefined): string;
export declare function materialContentType(name: string | null | undefined): string;

export interface MaterialFilenameInput {
  name?: string;
  category?: string;
  label?: string;
  kind: MaterialKind;
  index: number;
  originalName?: string;
  materialType?: string;
  /** Yuan, already formatted to two decimals. */
  amount?: string;
  railJourney?: RailJourney;
  purpose?: string;
}

export declare function materialFilename(input: MaterialFilenameInput): string;

/** Rewrites only legacy generated names; anything else passes through. */
export declare function currentMaterialName(
  name: string,
  kind: MaterialKind,
  index?: number,
): string;

export interface PacketFilenameInput {
  name?: string;
  label?: string;
  amount?: string;
}

export declare function mergedFilename(input: PacketFilenameInput): string;
export declare function supportingPacketFilename(input: PacketFilenameInput): string;

/** Falls back to currentMaterialName when the request cannot price the file. */
export declare function requestMaterialFilename(
  request: ReimbursementRequestLike,
  file: ReimbursementMaterialFile,
  index: number,
  files: readonly ReimbursementMaterialFile[],
): string;

export interface MaterialBundleSource {
  kind?: MaterialKind | string;
  materialType?: string;
  startPage?: number;
  endPage?: number;
}

export interface MaterialBundle {
  pageCount?: number;
  sources?: MaterialBundleSource[];
}

/** Without sources, every page of the bundle is an invoice page. */
export declare function invoicePages(bundle: MaterialBundle): number[];
export declare function analysisPages(
  bundle: MaterialBundle,
  options?: { includeSupporting?: boolean },
): number[];