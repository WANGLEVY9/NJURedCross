/** Public event row as returned by `/api/public/events`. */
export interface PublicEvent {
  id?: string;
  name?: string;
  type?: string;
  campus?: string;
  location?: string;
  startAt?: string;
  endAt?: string;
  remaining?: number;
  blood?: boolean;
  status?: string;
  [key: string]: unknown;
}

export interface BloodSummary {
  shifts: number;
  points: number;
  remaining: number;
  dates: string[];
}

export interface ActivityPresentation {
  ordinary: PublicEvent[];
  blood: PublicEvent[];
  summary: BloodSummary;
}

export interface DateRange {
  start: string;
  end: string;
}

export declare function activityPresentation(events: PublicEvent[]): ActivityPresentation;
/** The advertised blood week is the full week after next, Beijing time. */
export declare function bloodRegistrationWeek(now?: number): DateRange;