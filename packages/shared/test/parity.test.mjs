/**
 * Parity proof: the shared package is plain ESM that Node can import directly
 * (no build step, no DOM), and its derived data agrees with the native single
 * source of truth. Run with `npm test` inside packages/shared.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGE_IDS, STAGE_META, stageIsLive, stageLabel, stageProgress, stageStatus, stageTone } from '../src/activity-stage.js';
import { CLIENT_INGEST_PATH, CLIENT_LIMITS, sanitizeClientTiming, shouldReportTiming, telemetryRoute } from '../src/telemetry.js';
import { DEFAULT_THEME, THEMES, THEME_IDS, isThemeId, resolveTheme } from '../src/themes.js';
import { statusFor, statusTone } from '../src/status-tone.js';
import * as barrel from '../src/index.js';

test('STAGE_META is derived from the native stage helpers', () => {
  assert.equal(STAGE_IDS.length, 9);
  for (const id of STAGE_IDS) {
    assert.equal(STAGE_META[id].label, stageLabel(id));
    assert.equal(STAGE_META[id].tone, stageTone(id));
    const current = stageProgress(id).findIndex((step) => step.current);
    assert.equal(STAGE_META[id].step, current < 0 ? 0 : current + 1);
  }
  assert.deepEqual(STAGE_META.registering, { label: '报名中', tone: 'success', step: 3 });
  assert.deepEqual(STAGE_META.archived, { label: '已归档', tone: 'neutral', step: 0 });
});

test('stageStatus marks only live stages as live', () => {
  assert.equal(stageIsLive('registering'), true);
  assert.equal(stageIsLive('running'), true);
  assert.equal(stageIsLive('ended'), false);
  assert.deepEqual(stageStatus('running'), { label: '进行中', tone: 'success', live: true, stage: 'running' });
  assert.equal(stageStatus('nonsense').stage, 'draft');
});

test('telemetryRoute masks identifiers and drops query strings', () => {
  assert.equal(telemetryRoute('/api/volunteer/workflow/events/abc123/detail?x=1'), '/api/volunteer/workflow/events/:id/detail');
  assert.equal(telemetryRoute('/api/public/events'), '/api/public/events');
});

test('sanitizeClientTiming whitelists fields and rejects unusable records', () => {
  const body = sanitizeClientTiming({
    phase: 'render',
    route: '/api/public/events',
    method: 'GET',
    status: 200,
    durationMs: 123.456,
    outcome: 'success',
    requestId: '11111111-2222-3333-4444-555555555555',
    clientTrace: 'not-a-uuid',
    headersMs: 12.345,
    message: 'must never leave the browser',
    token: 'secret',
  });
  assert.equal(body.durationMs, 123.46);
  assert.equal(body.headersMs, 12.35);
  assert.equal(body.clientTrace, null);
  assert.equal(body.requestId, '11111111-2222-3333-4444-555555555555');
  assert.equal('message' in body, false);
  assert.equal('token' in body, false);

  assert.equal(sanitizeClientTiming({ outcome: 'nope', durationMs: 10, route: '/x' }), null);
  assert.equal(sanitizeClientTiming({ outcome: 'success', durationMs: -1, route: '/x' }), null);
  assert.equal(sanitizeClientTiming(null), null);

  const coerced = sanitizeClientTiming({ phase: 'made-up', method: 'TRACE', status: 999, durationMs: 5, outcome: 'http', route: '/x' });
  assert.equal(coerced.phase, 'api');
  assert.equal(coerced.method, 'OTHER');
  assert.equal(coerced.status, null);
});

test('shouldReportTiming samples only fast successes and never the ingest route', () => {
  const fast = { route: '/api/public/events', outcome: 'success', durationMs: 200 };
  assert.equal(shouldReportTiming(fast, { random: () => 0.01 }), true);
  assert.equal(shouldReportTiming(fast, { random: () => 0.5 }), false);
  assert.equal(shouldReportTiming({ ...fast, durationMs: CLIENT_LIMITS.fastSuccessMs }, { random: () => 0.9 }), true);
  assert.equal(shouldReportTiming({ ...fast, outcome: 'http' }, { random: () => 0.9 }), true);
  assert.equal(shouldReportTiming({ ...fast, route: CLIENT_INGEST_PATH }, { random: () => 0 }), false);
});

test('five themes per surface, with stable defaults and fallbacks', () => {
  assert.equal(THEMES.portal.length, 5);
  assert.equal(THEMES.console.length, 5);
  assert.deepEqual([...THEME_IDS.portal], ['dawn', 'sail', 'garden', 'iris', 'amber']);
  assert.deepEqual([...THEME_IDS.console], ['porcelain', 'blueprint', 'botanic', 'atelier', 'archive']);
  assert.equal(resolveTheme('portal', DEFAULT_THEME.portal).id, 'dawn');
  assert.equal(resolveTheme('console', 'does-not-exist').id, 'porcelain');
  assert.equal(isThemeId('console', 'blueprint'), true);
  assert.equal(isThemeId('portal', 'blueprint'), false);
});

test('statusFor keeps the generic vocabulary distinct from stage tones', () => {
  assert.equal(statusTone('已通过'), 'success');
  assert.deepEqual(statusFor('待审核', { live: true }), { label: '待审核', tone: 'warning', live: true });
  assert.deepEqual(statusFor('进行中', { live: true }), { label: '进行中', tone: 'info', live: true });
  assert.equal(statusFor('').label, '未标注');
  assert.equal(statusFor('', { live: true }).live, false);
});

test('the barrel re-exports every module surface', () => {
  for (const name of ['STAGE_META', 'stageStatus', 'telemetryRoute', 'sanitizeClientTiming', 'THEMES', 'statusFor']) {
    assert.equal(typeof barrel[name] !== 'undefined', true, `missing export: ${name}`);
  }
});