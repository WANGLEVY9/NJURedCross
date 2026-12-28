/** Chinese-keyed event row; only the fields the matrix reads are named. */
export interface ScheduleEvent {
  报名日期?: string;
  地点?: string;
  报名时段?: string;
  报名页配置?: string;
  [key: string]: unknown;
}

export interface ScheduleBoard {
  /** Five days for recurring duty, seven otherwise, starting at the blood week's Monday. */
  days: string[];
  locations: string[];
  periods: (location: string) => string[];
  label: (period: string) => '上午' | '下午' | '晚间';
  time: (period: string) => string;
  weekday: (day: string) => string;
}

export declare function scheduledSession(event: ScheduleEvent): boolean;

/** Null when no event is a scheduled session, or the first date has no blood week. */
export declare function scheduleBoardLayout(events: ScheduleEvent[]): ScheduleBoard | null;