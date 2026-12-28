/** Flexible seats and the effective booking limit for an activity. */

export interface CapacityPosition {
  capacity?: string | number;
  flexibleCapacity?: string | number;
  [key: string]: unknown;
}

export interface CapacityConfig {
  flexibleCapacity?: string | number;
  bookingMode?: string;
  registrationLimit?: string | number;
  positionPlan?: { positions?: readonly CapacityPosition[] };
  positionDraft?: { positions?: readonly CapacityPosition[] };
  approval?: { mode?: string };
  [key: string]: unknown;
}

export interface CapacityEvent {
  容量?: string | number;
  报名页配置?: string;
  [key: string]: unknown;
}

/** Missing or empty means 0 (off); anything outside 0–10 throws a 400-coded Error. */
export declare function flexibleCapacity(value: unknown): number;
/** Display demand stays in 容量; only approved flexibility widens new bookings. */
export declare function activityRegistrationLimit(
  event: CapacityEvent | null | undefined,
  config?: CapacityConfig | null,
): number;