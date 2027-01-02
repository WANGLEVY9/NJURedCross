/** Pure inventory/borrowing logic. No DOM, no fetch, no timers. */

/** Minimal shape the helpers read; the console's richer row types extend it. */
export interface MaterialApplicationLike {
  quantity?: number | string | null;
  checkoutQuantity?: number | string | null;
  returnedQuantity?: number | string | null;
  lossQuantity?: number | string | null;
  /** Server-computed string, not the numeric returnProgress() result. */
  returnProgress?: string | null;
  returned?: boolean | null;
  syncPending?: boolean | null;
  status?: string | null;
  approval?: string | null;
  actualBorrowDate?: string | null;
  assetCode?: string | null;
  requestedAssetCode?: string | null;
  needsVerification?: boolean;
}

export interface ReturnTotals {
  borrowed: number;
  returned: number;
  loss: number;
  outstanding: number;
}

export interface ReturnTotalsPreview extends ReturnTotals {
  exceeds: boolean;
}

export interface MaterialApplicationActions {
  canApprove: boolean;
  canCheckout: boolean;
  needsCheckoutVerification: boolean;
  canReturn: boolean;
}

export interface InventoryLifecyclePayload {
  capabilities?: {
    inventoryLifecycle?: {
      mode?: string;
      create?: boolean;
      availability?: boolean;
    };
  } | null;
}

export interface MaterialFlowLike {
  id?: unknown;
  applicationId?: unknown;
  operation?: unknown;
  material?: unknown;
  assetCode?: unknown;
  quantity?: unknown;
  loss?: unknown;
  before?: unknown;
  after?: unknown;
  operator?: unknown;
  date?: unknown;
  destination?: unknown;
  note?: unknown;
  syncPending?: unknown;
  resolution?: unknown;
}

/** Digits only, safe-integer, and >= 1 unless allowZero. '0' is null by default. */
export declare function integerInput(value: unknown, opts?: { allowZero?: boolean }): number | null;

export declare function inventoryLifecycleEnabled(
  payload: InventoryLifecyclePayload | null | undefined,
  capability: 'create' | 'availability',
): boolean;

/** A disabled item blocks 入库/出库 only; 盘点 and 报损 stay allowed. */
export declare function inventoryOperationAllowed(
  item: { availability?: string | null } | null | undefined,
  operation: string,
): boolean;

export declare function returnProgress(application: MaterialApplicationLike): ReturnTotals;

export declare function returnPreview(
  application: MaterialApplicationLike,
  quantity: number,
  loss: number,
): ReturnTotalsPreview;

/** Quotes and doubles inner quotes, and prefixes formula-looking cells with '. */
export declare function csvCell(value: unknown): string;

export declare function applicationActions(application: MaterialApplicationLike): MaterialApplicationActions;

export declare const MOVEMENT_REASONS: Readonly<{
  in: readonly ['采购', '捐赠', '调拨', '其他', '借用归还'];
  out: readonly ['借用备货', '领用', '消耗'];
}>;

/** Only 借用归还 and 借用备货 select applications; every other reason yields []. */
export declare function movementApplications(
  applications: readonly MaterialApplicationLike[],
  item: { code: string } | null,
  reason: string,
): MaterialApplicationLike[];

/** BOM + CRLF, fixed 15-column header and order. The export must not re-implement it. */
export declare function flowsCsv(rows: readonly MaterialFlowLike[]): string;