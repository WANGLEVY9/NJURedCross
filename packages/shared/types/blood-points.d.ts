/** The four supported blood-vehicle sites, in display order. */
export declare const BLOOD_POINTS: readonly string[];

/** Index in BLOOD_POINTS; an unknown site sorts after every known one. */
export declare function bloodPointRank(location: string | null | undefined): number;

export interface BloodSlot {
  location?: string | null;
  slot?: string | null;
}

/** Same-day shifts sort by site rank, then slot text, then site text. */
export declare function bloodSlotCompare(a: BloodSlot, b: BloodSlot): number;