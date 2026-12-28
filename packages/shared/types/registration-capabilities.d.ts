/** Chinese-keyed server event row; only the field these helpers read is named. */
export interface RegistrationEvent {
  报名页配置?: string;
  [key: string]: unknown;
}

export interface RegistrationActions {
  readonly batchAdmission: boolean;
  readonly batchLeave: boolean;
  readonly rangeSelection: boolean;
  readonly exportRegistration: boolean;
}

/** Presentation capabilities only; every mutation retains server authorization. */
export declare const REGISTRATION_ENTRY_FLAGS: Readonly<{ unifiedWorkspace: boolean }>;

export declare const REGISTRATION_CAPABILITIES: Readonly<{
  workspace: RegistrationActions;
  legacy: RegistrationActions;
}>;

/** Unparseable or absent configuration falls back to the legacy experience. */
export declare function registrationExperience(event: RegistrationEvent): 'workspace' | 'legacy';

export declare function registrationCapabilities(event: RegistrationEvent): RegistrationActions;