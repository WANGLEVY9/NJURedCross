/**
 * warmth-options — the birthday enrolment vocabulary and its lunar calendar
 * naming, forwarded so the community join form and the member-centre edit
 * drawer resolve campus, month and day identically.
 *
 * `bindBirthdayMonthDay` is deliberately left behind: it drives native
 * <select> controls (`.options`, `replaceChildren`, `addEventListener`), which
 * the React port replaces with declarative state. Everything else is pure.
 */
export {
  BIRTHDAY_CAMPUS_OPTIONS,
  BIRTHDAY_CAMPUS_CHOICES,
  BIRTHDAY_MONTH_OPTIONS,
  BIRTHDAY_CALENDAR_OPTIONS,
  BIRTHDAY_CALENDAR_HINT,
  birthdayMonthOptions,
  birthdayDayOptions,
  birthdayLabel,
} from '../../../public/app/portal/warmth-options.js';