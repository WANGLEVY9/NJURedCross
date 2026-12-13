import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CONSOLE_SECTIONS,
  consoleSection,
  visibleConsoleSections,
} from '../src/console-sections.js';
import {
  CONSOLE_SECTIONS as NATIVE_SECTIONS,
  consoleSection as nativeConsoleSection,
  visibleConsoleSections as nativeVisibleSections,
} from '../../../public/app/console/navigation.js';

test('the forward is the native list, not a copy', () => {
  assert.equal(CONSOLE_SECTIONS, NATIVE_SECTIONS);
  assert.equal(CONSOLE_SECTIONS.length, 15);
});

test('sub-pages resolve to their owning section', () => {
  const cases = [
    ['/console/reimbursements/ledger', '/console/reimbursements'],
    ['/console/settings', '/console/admin'],
    ['/console/data', '/console/admin'],
    ['/console/volunteers', '/console/events'],
    ['/console/workflow', '/console/events'],
    ['/console/showcase', '/console/outreach'],
    ['/console/materials/returns', '/console/materials'],
    ['/console/materials/intake', '/console/materials/intake'],
    ['/console/materials/rooms', '/console/materials/rooms'],
    ['/console/overview', '/console/overview'],
  ];
  for (const [pathname, expected] of cases) {
    assert.equal(consoleSection(pathname)?.path, expected, pathname);
    assert.equal(consoleSection(pathname), nativeConsoleSection(pathname), pathname);
  }
  assert.equal(consoleSection('/events'), null);
});

test('scope filtering keeps shared entries and unscoped sections', () => {
  const none = visibleConsoleSections(() => false);
  assert.deepEqual(none, nativeVisibleSections(() => false));
  assert.ok(none.some((s) => s.path === '/console/calendar'));
  assert.ok(none.some((s) => s.path === '/console/events'));
  assert.ok(none.some((s) => s.path === '/console/overview'));
  assert.ok(!none.some((s) => s.path === '/console/materials'));
  assert.ok(!none.some((s) => s.path === '/console/reimbursements'));

  const finance = visibleConsoleSections((scope) => scope === 'finance');
  assert.ok(finance.some((s) => s.path === '/console/reimbursements'));
  assert.ok(!finance.some((s) => s.path === '/console/outreach'));
});

test('every section carries the fields the rail renders', () => {
  for (const section of CONSOLE_SECTIONS) {
    assert.ok(section.label && section.iconName && section.group && section.description);
    assert.ok(section.path.startsWith('/console/'));
  }
});