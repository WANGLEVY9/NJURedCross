/**
 * Activity row parity: the category emblems, the two independent filter axes and
 * the advertised duty capacity are business semantics the events plaza renders.
 * They are locked here so the React port cannot quietly re-derive them.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTIVITY_CATEGORY_OPTIONS,
  activityKind,
  activityRegion,
  canonicalActivityCategory,
  categoryFacets,
} from '../src/activity-taxonomy.js';
import { ACTIVITY_EMBLEM_MOTIFS, ACTIVITY_EMBLEM_PATHS } from '../src/activity-emblem.js';
import { EVENT_CATEGORIES } from '../src/event-category.js';
import {
  DUTY_CAPACITY,
  dutyPerSessionCapacity,
  registryOpenStatus,
} from '../src/special-activity.js';
import { isClosedActivity } from '../src/activity-status.js';

test('every organisational category keeps its emblem, and every emblem has geometry', () => {
  assert.equal(ACTIVITY_CATEGORY_OPTIONS.length, 7);
  assert.deepEqual(Object.keys(ACTIVITY_EMBLEM_MOTIFS), [...ACTIVITY_CATEGORY_OPTIONS]);
  for (const category of ACTIVITY_CATEGORY_OPTIONS) {
    const motif = ACTIVITY_EMBLEM_MOTIFS[category];
    assert.ok(motif, `${category} lost its mark`);
    assert.ok(ACTIVITY_EMBLEM_PATHS[motif]?.length, `${motif} has no paths`);
  }
  assert.deepEqual(Object.keys(ACTIVITY_EMBLEM_PATHS).sort(), Object.values(ACTIVITY_EMBLEM_MOTIFS).sort());
});

test('organisational category and region are separate axes', () => {
  // The four-item axis is region + blood programme; the seven-item axis is the
  // organisation. A blood-vehicle activity in Suzhou belongs to both at once.
  assert.deepEqual(EVENT_CATEGORIES.map(item => item.value), ['', 'nanjing', 'suzhou', 'blood']);
  const event = { activityCategory: '献血车专项', location: '苏州校区' };
  assert.equal(activityKind(event), '献血车专项');
  assert.equal(activityRegion(event), 'suzhou');
});

test('historical category keys canonicalise without touching persisted records', () => {
  assert.equal(canonicalActivityCategory('排班类'), '排班专项');
  assert.equal(canonicalActivityCategory('排版类'), '排班专项');
  assert.equal(canonicalActivityCategory('博爱中心'), '博爱中心');
  assert.equal(activityKind({ center: '主席团' }), '主席团专项');
  assert.equal(activityKind({ type: '博爱类' }), '博爱中心');
  assert.equal(activityKind({ activityCategory: '生命中心', type: '博爱类' }), '生命中心');
  assert.equal(activityKind({ type: '急救培训' }), '未分类');
  assert.equal(activityKind({}), '未分类');
});

test('region resolves from explicit keys before inferring from text', () => {
  assert.equal(activityRegion({ region: 'suzhou', location: '南京' }), 'suzhou');
  assert.equal(activityRegion({ region: '苏州活动' }), 'suzhou');
  assert.equal(activityRegion({ region: '南京地区' }), 'nanjing');
  assert.equal(activityRegion({ campus: '苏州校区' }), 'suzhou');
  assert.equal(activityRegion({}), 'nanjing');
});

test('category facets only offer canonical values, deduplicated', () => {
  assert.deepEqual(categoryFacets([], ['博爱中心', '博爱中心', '急救培训']), ['博爱中心']);
  assert.deepEqual(categoryFacets([]).length, 7);
});

test('duty capacity describes a shift a visitor can still register for', () => {
  const closedTail = [{ capacity: 4 }, { capacity: 9, full: true }];
  // A recurring duty card skips the full tail; an ordinary card reads the last.
  assert.equal(dutyPerSessionCapacity({ sessions: closedTail, recurringDuty: true }), 4);
  assert.equal(dutyPerSessionCapacity({ sessions: closedTail }), 9);
  // Every shift closed: the card still describes the historical capacity.
  assert.equal(dutyPerSessionCapacity({ sessions: [{ capacity: 7, full: true }], recurringDuty: true }), 7);
  assert.equal(dutyPerSessionCapacity({ sessions: [{ capacity: 0 }, { capacity: 2.5 }] }), DUTY_CAPACITY);
  assert.equal(dutyPerSessionCapacity({ capacity: 5 }), 5);
  assert.equal(dutyPerSessionCapacity({}), DUTY_CAPACITY);
  assert.equal(dutyPerSessionCapacity(null), DUTY_CAPACITY);
});

test('registration and closure predicates stay on the native vocabulary', () => {
  assert.equal(registryOpenStatus('报名中'), true);
  assert.equal(registryOpenStatus('进行中'), true);
  assert.equal(registryOpenStatus('已结束'), false);
  assert.equal(isClosedActivity({ status: '进行中' }), true);
  assert.equal(isClosedActivity({ status: '已结束' }), true);
  assert.equal(isClosedActivity({ status: '报名中' }), false);
  assert.equal(isClosedActivity(undefined), false);
});