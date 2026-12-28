export declare const DUTY_CAPACITY: number;
export declare const DUTY_NAME: string;

export interface DutySession {
  capacity?: number;
  registrationOpen?: boolean;
  full?: boolean;
  [key: string]: unknown;
}

export interface DutyActivity {
  sessions?: DutySession[];
  capacity?: number;
  recurringDuty?: boolean;
  [key: string]: unknown;
}

/** Capacity of a shift a visitor can still register for, else DUTY_CAPACITY. */
export declare function dutyPerSessionCapacity(event: DutyActivity | null | undefined): number;
export declare function registryOpenStatus(status: string | undefined): boolean;

export interface RegistryHours {
  travelHours: number;
  trainingHours: number;
  serviceHours: number;
}

/** Default hour split per registry type; a configured override wins. */
export declare const REGISTRY_HOURS: Readonly<Record<string, Readonly<RegistryHours>>>;

/** Null when the row is neither a registry type nor carries an override. */
export declare function registryHours(
  event: { 报名页配置?: string; [key: string]: unknown } | null | undefined,
): RegistryHours | null;
