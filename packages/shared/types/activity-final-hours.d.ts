/** Final hours ledger columns, per-column instructions and the training rounding rule. */

/** `[key, header]` pairs in export order. */
export declare const FINAL_HOURS_COLUMNS: readonly (readonly [string, string])[];
/** Positionally aligned with FINAL_HOURS_COLUMNS; '' means no instruction. */
export declare const FINAL_HOURS_INSTRUCTIONS: readonly string[];
/** Under half an hour counts as 0; otherwise round to whole hours. */
export declare function finalTrainingHours(value: unknown): number;