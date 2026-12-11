export type BirthdayCalendar = 'solar' | 'lunar';

export interface BirthdayChoice {
  value: string;
  label: string;
}

export interface BirthdayCalendarChoice {
  value: BirthdayCalendar;
  label: string;
}

/** The campus whitelist the server also enforces (server.js WARMTH_CAMPUS_OPTIONS). */
export declare const BIRTHDAY_CAMPUS_OPTIONS: readonly string[];
export declare const BIRTHDAY_CAMPUS_CHOICES: readonly BirthdayChoice[];
export declare const BIRTHDAY_MONTH_OPTIONS: readonly BirthdayChoice[];
export declare const BIRTHDAY_CALENDAR_OPTIONS: readonly BirthdayCalendarChoice[];
export declare const BIRTHDAY_CALENDAR_HINT: string;

export declare function birthdayMonthOptions(calendar?: string, traditional?: boolean): BirthdayChoice[];
export declare function birthdayDayOptions(
  month: string | number,
  calendar?: string,
  traditional?: boolean,
): BirthdayChoice[];

export interface BirthdayLabelInput {
  birthdayCalendar?: string;
  birthdayMonthDay?: string;
}

export declare function birthdayLabel(item: BirthdayLabelInput, traditional?: boolean): string;