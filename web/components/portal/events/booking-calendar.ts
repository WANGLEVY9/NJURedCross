import type { DetailEvent, DetailSession, RegistrationResult } from './event-detail-model';

const utf8 = new TextEncoder();

function validInstant(value?: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return NaN;
  const day = new Date(value.slice(0, 10));
  if (Number.isNaN(day.valueOf()) || day.toISOString().slice(0, 10) !== value.slice(0, 10)) return NaN;
  return Date.parse(value);
}

function utc(value: number) {
  return new Date(value).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function literal(text: string) {
  return text.replaceAll('\\', '\\\\').replace(/\r\n?|\n/g, '\\n')
    .replaceAll(',', '\\,').replaceAll(';', '\\;')
    .replace(/\p{Cc}/gu, ' ');
}

// RFC 5545 limits each physical line to 75 octets, including the continuation space.
function fold(line: string) {
  const lines: string[] = [];
  let part = '';
  let bytes = 0;
  for (const character of line) {
    const size = utf8.encode(character).length;
    if (bytes + size > 75) {
      lines.push(part);
      part = ' ';
      bytes = 1;
    }
    part += character;
    bytes += size;
  }
  return [...lines, part].join('\r\n');
}

/** A local snapshot of a confirmed time slot. Never use the receipt code,
 * sign-in link, QR payload, account or notes as calendar data. */
export function bookingCalendar(
  event: DetailEvent,
  session: DetailSession | null,
  receipt: Pick<RegistrationResult['registration'], 'status' | 'sessionStartAt'>,
  now = Date.now(),
): string | null {
  if (receipt.status !== '已确认' || !event.eventId || !event.name.trim()) return null;
  if (event.sessions.length && !session) return null;
  const slot = session || event;
  const start = validInstant(slot.startAt);
  const end = validInstant(slot.endAt);
  if (!(end > start) || start !== validInstant(receipt.sessionStartAt)) return null;
  const uid = [event.eventId, session?.sessionId || ''].map(value => encodeURIComponent(value)).join('/');
  const venue = [event.campus, slot.location || event.location].filter(Boolean).join(' · ');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//NJURedCross//Portal//ZH', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT', 'UID:' + uid + '@njuredcross.cn', 'DTSTAMP:' + utc(now),
    'DTSTART:' + utc(start), 'DTEND:' + utc(end),
    'SUMMARY:' + literal(event.name),
    ...(venue ? ['LOCATION:' + literal(venue)] : []),
    'DESCRIPTION:请在出发前查看最新活动通知，签到凭证请另行保存。',
    'STATUS:CONFIRMED', 'END:VEVENT', 'END:VCALENDAR', '',
  ].map(fold).join('\r\n');
}

export function saveBookingCalendar(calendar: string) {
  const url = URL.createObjectURL(new Blob([calendar], { type: 'text/calendar;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = '南大红会活动.ics';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
