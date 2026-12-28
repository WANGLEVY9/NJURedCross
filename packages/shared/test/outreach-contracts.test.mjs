/**
 * Outreach dictionary parity (CONSOLE_OUTREACH_SPEC §7.4).
 *
 * `public/app/shared/` has no outreach module, so `_outreach/model.ts` cannot be
 * a forward — it is a hand-written copy. This test is the only thing standing
 * between that copy and silent drift, so it compares against the module that
 * actually owns each dictionary:
 *
 *   · server-authoritative  → lib/attachment/{store,tasks,review}.js, by value;
 *   · frontend-only         → the native page literal, extracted and evaluated
 *                             so the board's `match` predicates are compared
 *                             behaviourally, not just by label text.
 *
 * The native page modules touch `window` at import time and cannot be loaded in
 * Node, which is why the frontend-only dictionaries are read as source literals.
 * `model.ts` is loaded through Node's type stripping (>=22.18); the CI `web` job
 * runs these tests on Node 24.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as model from '../../../web/components/console/_outreach/model.ts';
import {
  ARTICLE_CATEGORIES,
  PUBLISH_FORMS,
  REVIEW_CHAINS,
  SHOWCASE_GROUPS,
  SKILL_LEVELS,
  SKILL_NAMES,
  SKILL_OTHER,
  finalReviewLevel,
  reviewChainFor,
} from '../../../lib/attachment/store.js';
import { TASK_TYPES, starLabel } from '../../../lib/attachment/tasks.js';
import { deliverySummary } from '../../../lib/attachment/review.js';
import * as thumb from '../src/image-thumb.js';

const nativeOutreach = readFileSync(new URL('../../../public/app/console/pages/outreach.js', import.meta.url), 'utf8');
const nativeShowcase = readFileSync(new URL('../../../public/app/console/pages/showcase.js', import.meta.url), 'utf8');

/**
 * Slice out the literal that follows a native `const NAME = ` declaration by
 * walking bracket depth, so indentation and multi-line predicates do not matter.
 * Fails loudly if the declaration moves or disappears: a stale anchor must not
 * silently turn this guard into a no-op.
 */
function nativeLiteral(source, name) {
  const declaration = `const ${name} = `;
  const start = source.indexOf(declaration);
  assert.notEqual(start, -1, `native declaration not found: ${name}`);
  let i = start + declaration.length;
  while (/\s/.test(source[i])) i += 1;
  assert.ok(source[i] === '[' || source[i] === '{', `native ${name} is not an array/object literal`);
  let depth = 0;
  let quote = null;
  for (let j = i; j < source.length; j += 1) {
    const ch = source[j];
    if (quote) {
      if (ch === '\\') j += 1;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') quote = ch;
    else if (ch === '[' || ch === '{' || ch === '(') depth += 1;
    else if (ch === ']' || ch === '}' || ch === ')') {
      depth -= 1;
      if (depth === 0) return source.slice(i, j + 1);
    }
  }
  assert.fail(`unterminated native literal: ${name}`);
}

function evaluateNative(source, name) {
  return new Function(`return (${nativeLiteral(source, name)});`)();
}

const nativeChannels = evaluateNative(nativeOutreach, 'CHANNELS');
const nativeBoard = evaluateNative(nativeOutreach, 'BOARD_COLUMNS');
const nativeDelivery = evaluateNative(nativeOutreach, 'DELIVERY_LABELS');
const nativeCategories = evaluateNative(nativeOutreach, 'CATEGORY_OPTIONS');
const nativeShowcaseCategories = evaluateNative(nativeShowcase, 'CATEGORY_FALLBACK');

/** The frozen BadgeTone vocabulary — `danger` is not one of its members. */
const BADGE_TONES = ['neutral', 'info', 'success', 'warning', 'error', 'accent'];

test('the server owns the task, skill and publish vocabularies', () => {
  assert.deepEqual([...model.TASK_TYPES], [...TASK_TYPES]);
  assert.deepEqual(model.PUBLISH_FORMS.map((form) => form.value), [...PUBLISH_FORMS]);
  for (const form of model.PUBLISH_FORMS) assert.equal(form.label, form.value);
  assert.deepEqual([...model.SKILL_NAME_FALLBACK], [...SKILL_NAMES]);
  assert.equal(model.SKILL_OTHER, SKILL_OTHER);
  assert.deepEqual(model.STAR_LEVELS.map((level) => ({ ...level })), SKILL_LEVELS.map((level) => ({ ...level })));
});

test('star labels agree with the server helper that renders them elsewhere', () => {
  for (const { level, label } of model.STAR_LEVELS) {
    assert.equal(starLabel(level), `${level} 星 · ${label}`);
  }
});

test('the showcase wall falls back to the server groups, in the server order', () => {
  assert.deepEqual([...model.SHOWCASE_CATEGORY_FALLBACK], [...SHOWCASE_GROUPS]);
  assert.deepEqual([...SHOWCASE_GROUPS], [...ARTICLE_CATEGORIES]);
  assert.deepEqual([...model.SHOWCASE_CATEGORY_FALLBACK], nativeShowcaseCategories);
});

test('the board category list is the server 11 plus 文创设计, in the native order', () => {
  const values = model.CATEGORY_OPTIONS.map((option) => option.value);
  assert.deepEqual(values, nativeCategories);
  assert.deepEqual([...values].sort(), [...ARTICLE_CATEGORIES, '文创设计'].sort());
  assert.equal(new Set(values).size, values.length, 'a category is listed twice');
  for (const option of model.CATEGORY_OPTIONS) assert.equal(option.label, option.value);
  assert.equal(
    model.CATEGORY_OPTIONS.some((option) => option.value === '文创设计'),
    true,
    '文创设计 is a board-only category and must not be dropped into the server 11',
  );
});

test('publication channels are the native four, in order, with the wire enums intact', () => {
  assert.deepEqual(model.CHANNELS.map((channel) => ({ ...channel })), nativeChannels);
  assert.deepEqual(model.CHANNELS.map((channel) => channel.value), ['site', 'email', 'wechat', 'qq']);
});

test('delivery labels cover exactly the server outcome vocabulary', () => {
  // `deliverySummary` switches over every outcome the server can report; the
  // ninth (`no_recipient`) is its default branch and `deliveryOutcome`'s tail.
  const cases = [...deliverySummary.toString().matchAll(/case '([a-z_]+)':/g)].map((match) => match[1]);
  const serverVocabulary = [...new Set([...cases, 'no_recipient'])].sort();
  assert.deepEqual(Object.keys(model.DELIVERY_LABELS).sort(), serverVocabulary);
  assert.deepEqual(Object.keys(model.DELIVERY_LABELS).sort(), Object.keys(nativeDelivery).sort());
});

test('delivery wording is verbatim and only the tone vocabulary is translated', () => {
  for (const [status, [label, tone]] of Object.entries(nativeDelivery)) {
    const [modelLabel, modelTone] = model.DELIVERY_LABELS[status];
    assert.equal(modelLabel, label, `delivery wording drifted: ${status}`);
    // Native `danger` is the frozen BadgeTone `error`; every other name is shared.
    assert.equal(modelTone, tone === 'danger' ? 'error' : tone, `delivery tone drifted: ${status}`);
    assert.ok(BADGE_TONES.includes(modelTone), `unknown badge tone: ${modelTone}`);
  }
  assert.equal(nativeDelivery.failed[1], 'danger', 'native no longer uses danger; drop the translation');
  assert.deepEqual([...model.DELIVERY_FALLBACK], ['投递未记录', 'neutral']);
});

test('board columns keep the native keys, labels, tones and order', () => {
  assert.deepEqual(
    model.BOARD_COLUMNS.map(({ key, label, tone }) => ({ key, label, tone })),
    nativeBoard.map(({ key, label, tone }) => ({ key, label, tone })),
  );
  for (const column of model.BOARD_COLUMNS) {
    assert.ok(BADGE_TONES.includes(column.tone), `unknown badge tone: ${column.tone}`);
    assert.equal(typeof column.match, 'function');
  }
});

/**
 * Chain rows (v3) and legacy rows (planning:/creative:) take different branches
 * of every predicate, so each fixture is classified by all six columns and the
 * whole boolean vector is compared against native.
 */
const BOARD_FIXTURES = [
  { name: 'chain untouched', chain: { passed: 0, total: 2, done: false, status: '待初审' } },
  { name: 'chain returned at level 1', chain: { passed: 0, total: 2, done: false, status: '已退回' } },
  { name: 'chain mid-review', chain: { passed: 1, total: 2, done: false, status: '审核中' } },
  { name: 'chain returned mid-review', chain: { passed: 1, total: 3, done: false, status: '已退回' } },
  { name: 'chain done, unscheduled', chain: { passed: 2, total: 2, done: true, status: '已通过' } },
  {
    name: 'chain done, scheduled',
    chain: { passed: 2, total: 2, done: true, status: '已通过' },
    publication: { status: '待人工发布' },
  },
  {
    name: 'chain done, published',
    chain: { passed: 2, total: 2, done: true, status: '已通过' },
    publication: { status: '已发布' },
  },
  {
    name: 'chain done, publish failed',
    chain: { passed: 3, total: 3, done: true, status: '已通过' },
    publication: { status: '发布失败待重试' },
  },
  { name: 'chain done flag with zero passes', chain: { passed: 0, total: 2, done: true, status: '已通过' } },
  { name: 'legacy collected', id: 'planning:1', status: '已收集' },
  { name: 'legacy feedback', id: 'creative:1', status: '有反馈' },
  { name: 'legacy awaiting supplement', id: 'planning:2', status: '待补充' },
  { name: 'legacy unknown status', id: 'planning:3', status: '历史遗留' },
  { name: 'legacy returned', id: 'creative:2', status: '有反馈', review: { decision: 'return' } },
  { name: 'legacy approved', id: 'creative:3', status: '已通过', review: { decision: 'approve' } },
  {
    name: 'legacy approved and scheduled',
    id: 'creative:4',
    status: '已通过',
    review: { decision: 'approve' },
    publication: { status: '待人工发布' },
  },
  { name: 'no chain, no review, no status', id: 'submission:preview-0' },
];

test('board predicates classify chain and legacy rows exactly as native does', () => {
  for (const fixture of BOARD_FIXTURES) {
    const { name, ...item } = fixture;
    const actual = model.BOARD_COLUMNS.map((column) => Boolean(column.match(item)));
    const expected = nativeBoard.map((column) => Boolean(column.match(item)));
    assert.deepEqual(actual, expected, `board classification drifted: ${name}`);
    assert.ok(actual.some(Boolean) || name.startsWith('legacy unknown') || name.startsWith('no chain'),
      `fixture landed in no column: ${name}`);
  }
});

test('the chain lengths the board assumes are the server chains', () => {
  assert.deepEqual(Object.keys(REVIEW_CHAINS).sort(), ['article', 'brief', 'design']);
  assert.equal(reviewChainFor('article').length, 2);
  assert.equal(reviewChainFor('design').length, 3);
  assert.equal(reviewChainFor('brief').length, 2, '小绿书 is two levels (N3, 2026-10-10)');
  assert.equal(finalReviewLevel('design'), 3);
  assert.deepEqual(reviewChainFor('unknown-kind'), reviewChainFor('article'));

  const columnsOf = (chain) => model.BOARD_COLUMNS.filter((column) => column.match({ chain })).map((column) => column.key);
  for (const kind of ['article', 'design', 'brief']) {
    const steps = reviewChainFor(kind);
    const last = steps[steps.length - 1].level;
    assert.deepEqual(columnsOf({ passed: 0, done: false, status: '待初审' }), ['collected'], kind);
    assert.deepEqual(columnsOf({ passed: last - 1, done: false, status: '审核中' }), ['reviewing'], kind);
    assert.deepEqual(columnsOf({ passed: last, done: true, status: '已通过' }), ['approved'], kind);
  }
});

test('thumbnail constants are the shared bindings and backfill stays at native concurrency', () => {
  assert.equal(model.THUMB_MAX_EDGE, thumb.THUMB_MAX_EDGE);
  assert.equal(model.THUMB_QUALITY, thumb.THUMB_QUALITY);
  assert.equal(model.THUMB_BACKFILL_CONCURRENCY, 3);
  assert.match(nativeOutreach, /const THUMB_BACKFILL_CONCURRENCY = 3;/);
});