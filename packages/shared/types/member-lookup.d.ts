/** Roster lookup semantics shared by the outreach designer picker. Pure. */

export interface MemberLookupHint {
  tone: 'warning';
  title: string;
  text: string;
}

/**
 * null means "no explanation needed": either the query is empty or it matched.
 * A digits-only query shorter than 6 is reported as an incomplete student ID
 * rather than an unknown member, because the roster keys on 6–20 digits.
 */
export declare function memberLookupHint(
  query: string | null | undefined,
  payload?: { members?: readonly unknown[] } | null,
): MemberLookupHint | null;

export interface MemberRow {
  id?: string;
  name?: string;
  studentId?: string;
  faculty?: string;
  email?: string;
}

export interface MemberCard {
  id: string;
  name: string;
  studentId: string;
  faculty: string;
  email: string;
  /** How many roster rows share this name; 1 means the name is unambiguous. */
  sameName: number;
  /** `name · studentId` plus faculty when present. */
  label: string;
}

/** Drops rows without both name and student ID, dedupes by student ID, keeps first-seen order. */
export declare function memberCards(members?: readonly MemberRow[] | null): MemberCard[];