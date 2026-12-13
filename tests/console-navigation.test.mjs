import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONSOLE_SECTIONS,
  consoleSection,
  visibleConsoleSections,
} from '../public/app/console/navigation.js';

test('ordered management sections share stable routes', () => {
  assert.deepEqual(CONSOLE_SECTIONS.map(section => section.label), [
    '总览',
    '问题反馈',
    '管理员中心',
    '活动日历',
    '活动管理',
    '宣传管理',
    '内建管理',
    '财务管理',
    '物资管理',
    '出入库登记',
    '场地借用',
    '红会留言墙',
    '红会照片墙',
    '工作助手',
    '操作日志',
  ]);

  assert.equal(
    new Set(CONSOLE_SECTIONS.map(section => section.path)).size,
    15,
  );

  assert.equal(consoleSection('/console/agent').path, '/console/agent');
  assert.equal(consoleSection('/console/audit').path, '/console/audit');
  assert.equal(consoleSection('/console/feedback').path, '/console/feedback');
  assert.equal(consoleSection('/console/feedback-invalid'), null);
  assert.equal(consoleSection('/console/agent-invalid'), null);
});

test('legacy tools highlight their owning section and do not match unrelated prefixes', () => {
  assert.equal(consoleSection('/console/settings').path, '/console/admin');
  assert.equal(consoleSection('/console/data').path, '/console/admin');
  assert.equal(consoleSection('/console/volunteers').path, '/console/events');
  assert.equal(consoleSection('/console/workflow').path, '/console/events');
  assert.equal(consoleSection('/console/events-invalid'), null);
  for (const path of ['/console/materials/intake', '/console/materials/intake/detail']) {
    assert.equal(consoleSection(path).path, '/console/materials/intake');
  }
  for (const path of ['/console/materials/rooms', '/console/materials/rooms/detail']) {
    assert.equal(consoleSection(path).path, '/console/materials/rooms');
  }
  for (const path of ['/console/materials', '/console/materials/returns', '/console/materials/inbound']) {
    assert.equal(consoleSection(path).path, '/console/materials');
  }
  // 未知 materials 子路径不归入新模块，按「其余归物资管理」回落。
  assert.equal(consoleSection('/console/materials/intake-invalid').path, '/console/materials');
  assert.equal(consoleSection('/console/materials/rooms-invalid').path, '/console/materials');
  for (const path of ['/console/reimbursements', '/console/reimbursements/summary']) {
    assert.equal(consoleSection(path).path, '/console/reimbursements');
  }
  assert.equal(consoleSection('/console/reimbursements-invalid'), null);
});

test('limited administrators see assigned sections and the shared assistant entry', () => {
  assert.deepEqual(
    visibleConsoleSections(scope => scope === 'events')
      .map(section => section.label),
    ['总览', '问题反馈', '管理员中心', '活动日历', '活动管理', '红会照片墙', '工作助手'],
  );

  assert.equal(
    visibleConsoleSections(scope => scope === 'community')
      .some(section => section.path === '/console/messages'),
    true,
  );

  assert.deepEqual(
    visibleConsoleSections(() => false).map(section => section.label),
    ['总览', '问题反馈', '管理员中心', '活动日历', '活动管理', '红会照片墙', '工作助手'],
  );
});

test('finance navigation follows the independent finance assignment', () => {
  const financeOnly = scope => scope === 'finance';
  const sections = visibleConsoleSections(financeOnly).map(section => section.path);
  assert.ok(sections.includes('/console/reimbursements'));
  assert.equal(sections.includes('/console/materials'), false);
  assert.deepEqual(visibleConsoleSections(scope => scope === 'materials').map(section => section.path).includes('/console/reimbursements'), false);
  const materialsPaths = visibleConsoleSections(scope => scope === 'materials').map(section => section.path);
  assert.ok(materialsPaths.includes('/console/materials/intake'));
  assert.ok(materialsPaths.includes('/console/materials/rooms'));
  assert.equal(sections.includes('/console/materials/intake'), false);
  assert.equal(sections.includes('/console/materials/rooms'), false);
});
