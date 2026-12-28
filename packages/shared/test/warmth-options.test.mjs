/**
 * Birthday enrolment parity: the community join form and the member-centre edit
 * drawer must offer the same campus whitelist and the same lunar day names as
 * the native single source, including the 29-day solar February and the flat
 * 30-day lunar month.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as forwarded from '../src/warmth-options.js';
import * as native from '../../../public/app/portal/warmth-options.js';

test('the forward re-exports the native values, not a re-implementation', () => {
  for (const [name, value] of Object.entries(forwarded)) {
    assert.equal(value, native[name], `${name} is not the native binding`);
  }
  // The month/day binder drives native <select> controls; React replaces it with
  // state, so it must not leak into the framework-neutral surface.
  assert.equal('bindBirthdayMonthDay' in forwarded, false);
});

test('the campus whitelist is the closed four, and the picker leads with a prompt', () => {
  assert.deepEqual([...forwarded.BIRTHDAY_CAMPUS_OPTIONS], ['鼓楼', '仙林', '苏州', '浦口']);
  assert.deepEqual(forwarded.BIRTHDAY_CAMPUS_CHOICES[0], { value: '', label: '请选择校区' });
  assert.equal(forwarded.BIRTHDAY_CAMPUS_CHOICES.length, 5);
});

test('solar February keeps 29 days and the lunar month is always 30', () => {
  assert.equal(forwarded.birthdayDayOptions('02', 'solar').length, 29);
  assert.equal(forwarded.birthdayDayOptions('02', 'lunar').length, 30);
  assert.equal(forwarded.birthdayDayOptions('01', 'solar').length, 31);
  assert.equal(forwarded.birthdayDayOptions('04', 'solar').length, 30);
  assert.deepEqual(forwarded.birthdayDayOptions('02', 'solar').at(-1), { value: '29', label: '29 日' });
});

test('traditional lunar naming covers the month names and the day decades', () => {
  const months = forwarded.birthdayMonthOptions('lunar');
  assert.equal(months[0].label, '正月');
  assert.equal(months[10].label, '冬月');
  assert.equal(months[11].label, '腊月');
  assert.equal(months[0].value, '01');
  const days = forwarded.birthdayDayOptions('01', 'lunar');
  assert.deepEqual(
    [days[0], days[9], days[10], days[19], days[20], days[28], days[29]].map((d) => d.label),
    ['初一', '初十', '十一', '二十', '廿一', '廿九', '三十'],
  );
  // Turning the switch off falls back to numeric labels on both tracks.
  assert.equal(forwarded.birthdayMonthOptions('lunar', false)[0].label, '1 月');
  assert.equal(forwarded.birthdayDayOptions('01', 'lunar', false)[0].label, '1 日');
  assert.equal(forwarded.birthdayMonthOptions('solar')[0].label, '1 月');
});

test('birthdayLabel names a lunar date only when the month-day is well formed', () => {
  assert.equal(forwarded.birthdayLabel({ birthdayCalendar: 'lunar', birthdayMonthDay: '01-01' }), '阴历 正月初一');
  assert.equal(forwarded.birthdayLabel({ birthdayCalendar: 'lunar', birthdayMonthDay: '12-30' }), '阴历 腊月三十');
  assert.equal(forwarded.birthdayLabel({ birthdayCalendar: 'solar', birthdayMonthDay: '03-05' }), '阳历 03-05');
  assert.equal(forwarded.birthdayLabel({ birthdayCalendar: 'lunar', birthdayMonthDay: '01-01' }, false), '阴历 01-01');
  assert.equal(forwarded.birthdayLabel({ birthdayCalendar: 'lunar', birthdayMonthDay: '13-01' }), '阴历 13-01');
  assert.equal(forwarded.birthdayLabel({}), '阳历 —');
});