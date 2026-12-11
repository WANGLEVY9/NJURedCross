/** Booking values override directory supplements; account profiles are never mutated. */

export interface ProfileRow {
  校区?: string;
  院系?: string;
  年级?: string;
  电话?: string;
  性别?: string;
  QQ号?: string;
  急救证?: string;
  [key: string]: unknown;
}

export interface ParticipantProfile {
  campus?: string;
  department?: string;
  grade?: string;
  phone?: string;
  gender?: string;
  qq?: string;
  certificate?: string;
  certificateStatus?: 'yes' | 'no' | 'unknown';
  [key: string]: unknown;
}

export declare function certificateStatus(value: unknown): 'yes' | 'no' | 'unknown';
export declare function registrationParticipant(
  row: ProfileRow,
  profile?: ParticipantProfile,
): ParticipantProfile;