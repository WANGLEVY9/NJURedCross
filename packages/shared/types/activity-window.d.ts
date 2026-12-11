export interface ShanghaiInstant {
  /** Wall time as `YYYY-MM-DDTHH:mm:ss`, without an offset. */
  local: string;
  /** The same wall time pinned to `+08:00`. */
  canonical: string;
  timestamp: number;
}

/** Null for anything that is not a Shanghai wall-time string, or that does not exist. */
export declare function shanghaiInstant(value: unknown): ShanghaiInstant | null;

export interface ActivityWindow {
  start: string;
  end: string;
  seconds: number;
}

/** Null unless both ends parse and the end is strictly after the start. */
export declare function activityWindow(start: unknown, end: unknown): ActivityWindow | null;

export declare function positionWithinActivity(
  position: { start?: unknown; end?: unknown } | null | undefined,
  activity: { start?: unknown; end?: unknown } | null | undefined,
): boolean;