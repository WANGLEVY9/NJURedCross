/** Public scheduling fields used by the native link helpers. */
interface LinkEvent {
  id: string;
  scheduled?: boolean;
  registrationOpen?: boolean;
  parentEventId?: string | null;
  ordinary?: { groupId?: string };
}

export declare function workflowEventPath(event: { id: string; blood?: unknown }, week?: string | null): string;
export declare function workflowGroupFor(
  events: readonly LinkEvent[], eventId: string | null, selectedId: string | null,
): string | undefined;
export declare function workflowShiftFallback(
  events: readonly LinkEvent[], eventId: string | null, selectedId: string | null, recordsOnly: boolean,
): string | undefined;
