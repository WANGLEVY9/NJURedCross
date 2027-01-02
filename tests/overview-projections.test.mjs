import test from 'node:test';
import { flowsByApplication, materialInventoryItem, inventorySummaries } from '../lib/materials/service.js';
import assert from 'node:assert/strict';
import { assertCompleteRows } from '../lib/events/safety.js';
import { serverFunctions } from './helpers/server-functions.mjs';

const methods = [
  'getEventsOverview', 'eventSummary', 'dailySeries', 'recentDays', 'shanghaiDay', 'toFiniteNumber',
  'readMeta', 'maskedApplicant', 'getMaterialsOverview', 'inventorySummary', 'materialCode',
];
class Clock extends Date {
  static now() { return Date.parse('2026-12-27T16:01:00Z'); }
}
const load = (tables = {}, bindings = {}) => serverFunctions(methods, {
  eventProjectTable: 'projects', eventSessionTable: 'sessions', eventRegistrationTable: 'registrations',
  flowsByApplication, materialInventoryItem, today: () => '2027-01-02',
  inventoryTable: 'inventory', materialsTable: 'applications', applicationSummary: () => ({
    status: '', returnStatus: '', overdueDays: 0,
  }),
  Date: Clock, assertCompleteRows, listAllRows: async (_client, table) => tables[table] || [], ...bindings,
});
const data = value => JSON.parse(JSON.stringify(value));

test('Shanghai day boundaries, amounts and invalid dates keep their meaning with a single formatter per chart', () => {
  let builds = 0;
  const { dailySeries } = load({}, {
    Intl: { DateTimeFormat: class extends Intl.DateTimeFormat {
      constructor(...args) { super(...args); builds++; }
    } },
  });
  const result = dailySeries(['2026-12-27T15:59:59Z', '2026-12-27T16:00:00Z', null,
    'bad', '2026-12-10T00:00:00Z'], { count: x => x, weight: x => [x, 4] }, 2);
  assert.deepEqual(data(result), { labels: ['2026-12-27', '2026-12-28'], count: [1, 1], weight: [4, 4] });
  assert.equal(builds, 1);
});

test('overview groups registrations and sessions once without changing totals, duplicate IDs or cancellation rules', async () => {
  const projects = ['a', 'b', 'a', '', 'no-record'].map(活动ID => ({ 活动ID }));
  let registrationIds = 0, sessionIds = 0;
  const registrations = ['已确认', '候补', '已取消', '已取消（本人）', '已签到'].map(报名状态 => ({
    get 活动ID() { registrationIds++; return 'a'; }, 报名状态, 签到时间: 报名状态.startsWith('已取消') ? ' ' : 'checked',
  }));
  registrations.push({ 活动ID: 'missing', 报名状态: '候补' }, { 报名状态: '已确认' });
  const sessions = ['a', 'b', 'a'].map((id, i) => ({
    get 活动ID() { sessionIds++; return id; }, 场次ID: 's' + i,
  }));
  const result = await load({ projects, registrations, sessions }).getEventsOverview({});
  assert.deepEqual(data(result.stats), { projects: 5, sessions: 3, registrations: 7, confirmed: 2, waitlisted: 2, checkedIn: 3 });
  const perProject = data(result.events).map(e => [e.registrations, e.confirmed, e.waitlisted, e.checkedIn, e.sessions.map(s => s.sessionId)]);
  assert.deepEqual(perProject, [
    [3, 1, 1, 3, ['s0', 's2']], [0, 0, 0, 0, ['s1']], [3, 1, 1, 3, ['s0', 's2']],
    [1, 1, 0, 0, []], [0, 0, 0, 0, []],
  ]);
  assert.deepEqual([registrationIds, sessionIds], [5, 3]);
});

test('material overview and scan honor the same zero, disabled and above-initial thresholds', async () => {
  const inventory = [{ _id: 'x', 初始数量: 5, 现有数量: 2 }];
  const flows = [{ _id: 'out', 操作类型: '出库', 数量: 1, 资产编码: 'NJU-RC-x' }];
  for (const [threshold, enabled, expected, status] of [
    [0, true, 0, null], [10, true, 10, 'critical'], [2, false, null, null], ['', true, 1, 'critical'],
  ]) {
    const config = [{ 资产编码: 'NJU-RC-x', 预警阈值: threshold, 阈值启用: enabled }];
    const [scan] = inventorySummaries(inventory, config, flows);
    const snapshot = await load({ inventory, 物资配置表: config, 物资流水表: flows }).getMaterialsOverview({});
    const [item] = snapshot.inventory;
    assert.deepEqual([item.threshold, item.thresholdEnabled, item.thresholdStatus], [expected, enabled, status]);
    for (const key of ['quantity', 'threshold', 'thresholdStatus', 'thresholdEnabled', 'lowStock', 'untrackedDifference']) {
      assert.equal(item[key], scan[key], key);
    }
  }
});

test('destinations keep the first matching application per asset and never leak their internal index', async () => {
  const inventory = [{ _id: 'x' }, { _id: 'y' }];
  const applications = [{ _id: 'a', 借用用途: '演练' }, { _id: 'b', 借用用途: '演练' }];
  const ledger = ['a', 'a', '', 'b', '', 'b'].map((申请单ID, i) => ({
    申请单ID, 资产编码: 'NJU-RC-' + (i < 5 ? 'x' : 'y'), 操作类型: '出库', 流转去向: 'place' + i, 数量: 1,
  }));
  const result = await load({ applications, inventory, 物资流水表: ledger }).getMaterialsOverview({});
  assert.deepEqual(data(result.inventory).map(item => item.destinations.map(d => d.label)), [['place0', 'place2', 'place3'], ['place5']]);
  assert.doesNotMatch(JSON.stringify(result), /destinationIds/);
  assert.equal(result.inventory[0].outbound, 5);
});
