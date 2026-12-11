/** A workflow row as the server returns it; only the fields the projection reads are named. */
export interface CalendarEvent {
  _id: string;
  活动ID?: string;
  活动名称?: string;
  组织类别?: string;
  活动类别?: string;
  活动地区?: string;
  状态?: string;
  报名日期?: string;
  报名时段?: string;
  地点?: string;
  报名页配置?: string;
  [key: string]: unknown;
}

/** One activity on one day. `time` is `HH:mm–HH:mm`, `全天`, the raw slot, or `时间待定`. */
export interface CalendarEntry {
  id: string;
  date: string;
  name: string;
  category: string;
  region: string;
  status: string;
  time: string;
  location: string;
  positions: number;
}

export interface CalendarRunFields {
  start: string;
  end: string;
  items: CalendarEntry[];
}

export interface CalendarSpanFields extends CalendarRunFields {
  /** The unclipped run, which may reach outside the rendered week. */
  actualStart: string;
  actualEnd: string;
  /** 1 = Monday … 7 = Sunday. */
  column: number;
  length: number;
  continuesBefore: boolean;
  continuesAfter: boolean;
}

/** Shanghai wall date, `YYYY-MM-DD`. */
export declare function calendarToday(): string;

export declare function calendarAddDays(day: string, n: number): string;

/** The Monday of the week containing `day`. */
export declare function calendarMonday(day: string): string;

/** False for blood drives, component donation, recurring duty and long-term programmes. */
export declare function calendarActivityAllowed(event: CalendarEvent): boolean;

/**
 * Flattens positions into per-day entries inside `[from, to]`, sorted by date,
 * time then name. Children of a position-plan parent and non-ordinary
 * long-term rows are dropped.
 */
export declare function calendarEntries(
  events: readonly CalendarEvent[],
  from: string,
  to: string,
): CalendarEntry[];

/** Strips a leading `M月D日` / `YYYY-MM-DD` prefix so a daily series shares one title. */
export declare function calendarActivityName(name: unknown): string;

/**
 * Groups entries into runs. `spans` are multi-day bars clipped to the week and
 * carry the date-free title; `singles` are one-day runs that fall inside it.
 * Caller-added fields survive on both.
 */
export declare function calendarWeekLayout<T extends CalendarEntry>(
  entries: readonly T[],
  monday: string,
): {
  spans: (T & CalendarSpanFields)[];
  singles: (T & CalendarRunFields)[];
};