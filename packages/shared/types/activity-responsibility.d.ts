/** Persisted activity ownership; callers still validate current role evidence. */

export interface OwnedEvent {
  负责人账号ID?: string;
  报名页配置?: string;
  approvalAccess?: { canManageRegistration?: boolean };
  [key: string]: unknown;
}

export interface ResponsibilityUser {
  role?: string;
  accountId?: string;
  username?: string;
}

export declare function eventResponsibleIds(event: OwnedEvent): string[];
/** Server-supplied registration authority also governs leave review controls. */
export declare function canReviewActivityLeave(
  event: OwnedEvent | null | undefined,
  user?: ResponsibilityUser,
): boolean;