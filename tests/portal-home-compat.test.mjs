import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { activityPresentation } from '../public/app/portal/activity-presentation.js';

// Run the real component, JSON transport and public cache. Only fetch and
// React's render boundary are replaced, so error codes travel over the wire.
function compile(file) {
  const source = readFileSync(new URL('../web/' + file, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  return (imports, globals = {}) => {
    const exports = {};
    vm.runInNewContext(outputText, { exports, require: id => imports[id], ...globals });
    return exports;
  };
}
const loadReads = compile('lib/public-reads.ts');
const loadApi = compile('lib/api.ts');
const loadImpact = compile('app/(portal)/_home/home-impact.tsx');
const statsPath = '/api/public/overview?view=stats';
const eventsPath = '/api/public/events';
const catalogue = { ok: true, events: [
  { status: '报名中' }, { status: '报名中', blood: true }, { status: '报名中', blood: true }, { status: '已结束' },
] };
const incomplete = { ok: false, code: 'incomplete_operational_data' };

function home(...responses) {
  const calls = [];
  const reads = loadReads({}, { window: {}, performance, structuredClone });
  const api = loadApi({
    './public-reads': reads,
    './telemetry': { reportTiming() {} },
    '@njuredcross/shared/abort-signals': { combineSignals: signals => AbortSignal.any(signals) },
  }, {
    AbortController, DOMException, TextDecoder, setTimeout, clearTimeout, performance, crypto: globalThis.crypto,
    async fetch(path) {
      calls.push(path);
      const [status, body] = responses.shift();
      return Response.json(body, { status });
    },
  });
  let load, data, retry;
  const jsx = type => { if (type === 'button') retry = true; };
  const { HomeImpact } = loadImpact({
    'react/jsx-runtime': { jsx, jsxs: jsx }, 'lucide-react': {}, './impact-stamps': {},
    '@/lib/api': api, '@/lib/public-reads': reads, '@njuredcross/shared/activity-presentation': { activityPresentation },
    '@/components/ui/async-region': { useAsyncRegion(options) { load = options.load; return { started: true, data }; } },
  });
  HomeImpact();
  return {
    calls,
    async read(fresh = false) {
      data = await load({ fresh });
      retry = false;
      HomeImpact();
      return { data: structuredClone(data), retry };
    },
  };
}

test('a truncated legacy overview recovers just the open programme count and offers a fresh retry', async () => {
  const stats = { openPrograms: 0, openSeats: 0, totalRegistrations: 0, inventoryCategories: 0 };
  const page = home([503, incomplete], [200, catalogue], [200, { ok: true, partial: false, stats }]);
  assert.deepEqual(await page.read(), { data: { openPrograms: 2 }, retry: true });
  assert.deepEqual(await page.read(true), { data: stats, retry: false });
  assert.deepEqual(page.calls, [statsPath, eventsPath, statsPath]);
});

test('legacy overview totals survive an unavailable catalogue, but two failures never yield a zero', async () => {
  const stats = { openEvents: 3, openSeats: 8, totalRegistrations: 2, inventoryCategories: 1 };
  const page = home([200, { ok: true, stats }], [503, incomplete], [200, { ok: true, stats }], [200, catalogue]);
  assert.deepEqual(await page.read(), { data: stats, retry: true });
  assert.deepEqual(await page.read(true), { data: { ...stats, openPrograms: 2 }, retry: false });
  const failed = home([503, incomplete], [503, incomplete]);
  await assert.rejects(failed.read(), { status: 503 });
  assert.deepEqual(failed.calls, [statsPath, eventsPath]);
});

test('modern partial results, other failures and throttling never trigger a catalogue read', async () => {
  for (const stats of [{ inventoryCategories: 6 }, { openPrograms: 3, openSeats: 1, totalRegistrations: 20 }]) {
    const page = home([200, { ok: true, partial: true, stats }]);
    assert.deepEqual(await page.read(), { data: stats, retry: true });
    assert.deepEqual(page.calls, [statsPath]);
  }
  for (const status of [502, 504]) {
    const failure = [status, { ok: false, code: 'gateway_error' }];
    const page = home(failure, failure);
    await assert.rejects(page.read(), { status });
    assert.deepEqual(page.calls, [statsPath, statsPath]);
  }
  for (const [status, code] of [[503, 'paged_read_unavailable'], [503, 'overview_unavailable'], [503, 'other'],
    [503, 'external_request_timeout'], [408, 'read_timeout'], [429, 'rate_limited'], [500, incomplete.code]]) {
    const page = home([status, { ok: false, code }]);
    await assert.rejects(page.read(), { status, code });
    assert.deepEqual(page.calls, [statsPath]);
  }
});
