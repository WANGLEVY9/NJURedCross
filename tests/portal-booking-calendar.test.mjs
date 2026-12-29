import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const source = readFileSync(new URL('../web/components/portal/events/booking-calendar.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const api = {};
vm.runInNewContext(outputText, { exports: api, TextEncoder });
const event = {
  name: '校园服务', eventId: 'ev-1', campus: '鼓楼', location: '签到处', sessions: [],
  startAt: '2027-02-01T07:00:00+08:00', endAt: '2027-02-01T10:00:00+08:00',
};
const registration = {
  status: '已确认', sessionStartAt: '2027-01-31T23:00:00Z', code: 'REG-PRIVATE',
  email: 'hidden@example.invalid', note: 'PRIVATE', qrDataUrl: 'secret-qr',
};
const build = (e = event, session = null, r = registration) => api.bookingCalendar(e, session, r, 0);

test('calendar converts explicit local times to UTC without exporting any credential', () => {
  const file = build();
  assert.match(file, /DTSTAMP:19700101T000000Z\r\nDTSTART:20270131T230000Z\r\nDTEND:20270201T020000Z\r\n/);
  assert.match(file, /LOCATION:鼓楼 · 签到处\r\n/);
  assert.ok(file.endsWith('END:VCALENDAR\r\n'));
  assert.doesNotMatch(file, /PRIVATE|REG-|hidden@|secret-qr|ATTENDEE|[^\r]\n/);
});

test('no export for unconfirmed, missing, invalid, stale or timezone-ambiguous slots', () => {
  for (const status of ['候补', '待审核', '已取消', '']) assert.equal(build(event, null, { ...registration, status }), null);
  for (const change of [
    { startAt: '2027-02-01T07:00:00' }, { startAt: '2027-03-21T08:00:00+08:00' },
    { endAt: '2027-02-29T09:00:00Z' }, { endAt: undefined }, { endAt: event.startAt },
    { endAt: '2027-02-01T05:59:59+08:00' }, { sessions: [{}] }, { eventId: '' },
  ]) assert.equal(build({ ...event, ...change }), null);
});

test('calendar takes time and venue from the chosen session only', () => {
  const slot = { sessionId: 'a/b', startAt: '2027-03-01T00:00Z', endAt: '2027-03-01T01:00Z', location: '报告厅' };
  const file = build({ ...event, sessions: [slot] }, slot, { ...registration, sessionStartAt: slot.startAt });
  assert.match(file, /UID:ev-1\/a%2Fb@njuredcross.cn/);
  assert.match(file, /DTSTART:20270301T000000Z/);
  assert.match(file, /LOCATION:鼓楼 · 报告厅/);
  assert.doesNotMatch(file, /签到处/);
});

test('long CJK titles fold safely, and punctuation and newlines stay literal', () => {
  const title = '南大🕊️'.repeat(25) + ',;\\\r\nBEGIN:VALARM';
  const file = build({ ...event, name: title });
  assert.ok(file.split('\r\n').every(line => Buffer.byteLength(line, 'utf8') <= 75));
  assert.doesNotMatch(file, /\r\nBEGIN:VALARM|\uFFFD/);
  const plain = file.replaceAll('\r\n ', '');
  assert.ok(plain.includes('SUMMARY:' + '南大🕊️'.repeat(25) + '\\,\\;\\\\\\nBEGIN:VALARM\r\n'));
});
