/** Derived capacity substate; it never changes the workflow phase. */
import type { CapacityEvent } from './activity-capacity';

export interface RegistrationRow {
  活动ID?: string;
  报名状态?: string;
  请假状态?: string;
  [key: string]: unknown;
}

export interface RegistrationCapacity {
  capacity: number;
  occupied: number;
  full: boolean;
}

export declare const REGISTRATION_STATUS_ITEMS: { value: string; label: string }[];
export declare function blocksRegistrationCutoff(row: RegistrationRow): boolean;

export declare function registrationCapacity(
  event: CapacityEvent | null | undefined,
  registrations?: readonly RegistrationRow[],
): RegistrationCapacity;
