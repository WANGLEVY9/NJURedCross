import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { readPublicRegistrationRows } from '../lib/events/public-registration-rows.js';
import { withRequestBudget } from '../lib/http/request-budget.js';

const failure = { code: 'public_registration_read_unavailable', statusCode: 503 };
const throttled = () => Object.assign(new Error('synthetic'), { response: { status: 429 } });
const data = Array.from({ length: 12_345 }, (_, i) => ({
  _id: String(i).padStart(6, '0'), 活动ID: 'a' + i, 报名状态: '已确认',
}));

function source(onPage = () => undefined) {
  const calls = [], finished = [];
  let pending = 0, peak = 0;
  const base = {
    listRows: assert.fail,
    async query(sql) {
      const [, limit, start] = /LIMIT (\d+) OFFSET (\d+)$/.exec(sql);
      const offset = Number(start);
      calls.push({ offset, sql });
      peak = Math.max(peak, ++pending);
      try {
        await nextTurn();
        const rows = data.slice(offset, offset + Number(limit));
        return (await onPage({ offset, rows, calls })) ?? rows;
      } finally {
        pending--;
        finished.push(offset);
      }
    },
  };
  return { calls, finished, peak: () => peak, read: () => readPublicRegistrationRows(base, 0) };
}

function configure(t, limit = '8') {
  const old = process.env.PLATFORM_PAGED_READ_CONCURRENCY;
  process.env.PLATFORM_PAGED_READ_CONCURRENCY = limit;
  t.after(() => {
    if (old === undefined) delete process.env.PLATFORM_PAGED_READ_CONCURRENCY;
    else process.env.PLATFORM_PAGED_READ_CONCURRENCY = old;
  });
}

test('large public reads assemble by stable offset even if pages finish out of order', async t => {
  configure(t);
  const service = source(async ({ offset }) => { if (offset === 1_998) await nextTurn(); });
  const rows = await service.read();
  assert.deepEqual(rows.map(r => r.活动ID), data.map(r => r.活动ID));
  assert.equal(service.peak(), 4);
  assert.ok(service.finished.indexOf(2_997) < service.finished.indexOf(1_998));
  assert.ok(service.calls.every(({ sql }) => sql.includes('ORDER BY `_id` LIMIT ')));
  assert.ok(service.calls.length <= Math.ceil(data.length / 1000) + 3);
  assert.equal(new Set(service.calls.map(c => c.offset)).size, service.calls.length);
});

test('small reads avoid speculation and the existing single-page setting disables parallel reads', async t => {
  configure(t);
  for (const n of [12, 1_001]) {
    const service = source(({ offset }) => data.slice(offset, Math.min(n, offset + 1_000)));
    assert.equal((await service.read()).length, n);
    assert.equal(service.calls.length, Math.ceil(n / 1000));
  }
  process.env.PLATFORM_PAGED_READ_CONCURRENCY = '1';
  const serial = source();
  assert.equal((await serial.read()).length, data.length);
  assert.equal(serial.peak(), 1);
  assert.equal(serial.calls.length, 13);
});

test('a short page followed by more rows, duplicates, or truncated data cannot be cached as complete', async t => {
  configure(t);
  for (const bad of [
    ({ offset, rows }) => offset === 1_998 ? rows.slice(0, 1) : rows,
    ({ offset, rows }) => offset === 2_997 ? [data[2_001]] : rows,
    ({ offset, rows }) => offset === 2_997 ? Object.assign(rows, { readMeta: { truncated: true } }) : rows,
    ({ offset, rows }) => {
      if (offset === 1_998) return rows.slice(0, 3);
      if (offset === 2_997) return Object.assign(rows, { readMeta: { truncated: true } });
      return rows;
    },
  ]) await assert.rejects(source(bad).read(), failure);
});

test('transport errors beyond a proven short page do not invalidate the complete result', async t => {
  configure(t);
  for (const error of [throttled(), new Error('outside the table')]) {
    const service = source(({ offset, rows }) => {
      if (offset === 1_998) return rows.slice(0, 3);
      if (offset === 2_997) throw error;
    });
    assert.equal((await service.read()).length, 2_001);
    assert.deepEqual(service.calls.map(c => c.offset), [0, 1, 2, 3].map(page => page * 999));
  }
});

test('a successful short retry also ends the wave without retrying an unnecessary tail', async t => {
  configure(t);
  const service = source(({ offset, rows, calls }) => {
    if (offset < 1_998) return rows;
    if (offset === 1_998 && calls.filter(c => c.offset === offset).length === 2) return rows.slice(0, 2);
    throw throttled();
  });
  assert.equal((await service.read()).length, 2_000);
  assert.deepEqual(service.calls.map(c => c.offset), [0, 1, 2, 3, 2].map(page => page * 999));
});

test('after a throttle, never splice a stale suffix onto a newer page', async t => {
  configure(t);
  const table = data.slice(0, 3_501);
  const service = source(({ offset, calls }) => {
    if (offset === 1_998) {
      if (calls.filter(c => c.offset === offset).length === 1) throw throttled();
      table.splice(2_050, 0, { ...data[2_049], _id: '002049a', 活动ID: 'inserted' });
    }
    return table.slice(offset, offset + 1_000);
  });
  const rows = await service.read();
  assert.deepEqual(service.calls.map(c => c.offset), [0, 1, 2, 3, 2, 3].map(page => page * 999));
  assert.deepEqual(rows.map(r => r.活动ID), table.map(r => r.活动ID));
});

test('a concurrent insertion that silently shifts a boundary aborts the projection', async t => {
  configure(t);
  const table = data.slice(0, 3_501);
  const service = source(async ({ offset }) => {
    if (offset > 1_900 && offset < 2_100) {
      await nextTurn(); // The next page has already returned the old suffix.
      table.splice(2_050, 0, { ...data[2_049], _id: '002049a', 活动ID: 'inserted' });
    }
    return table.slice(offset, offset + 1_000);
  });
  await assert.rejects(service.read(), failure);
});

test('429 retries from the first throttled offset once, then stays serial for this read', async t => {
  configure(t);
  const service = source(({ offset, calls }) => {
    if ([1_998, 2_997].includes(offset) && calls.filter(page => page.offset === offset).length === 1) throw throttled();
  });
  assert.equal((await service.read()).length, data.length);
  assert.equal(service.peak(), 2);
  assert.deepEqual(service.calls.map(c => c.offset), [0, 1, 2, 3, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(page => page * 999));
  const busy = source(({ offset }) => { if (offset === 1_998) throw throttled(); });
  await assert.rejects(busy.read(), failure);
  assert.deepEqual(busy.calls.map(c => c.offset), [0, 1, 2, 3, 2].map(page => page * 999));
});

test('an ordinary failure or cancellation stops new work without retrying throttled siblings', async t => {
  configure(t);
  const controller = new AbortController();
  const interrupted = source(({ offset }) => {
    if (offset === 1_998) controller.abort();
    if (offset === 2_997) throw throttled();
  });
  await assert.rejects(withRequestBudget(interrupted.read, { signal: controller.signal }), { code: 'external_request_cancelled' });
  assert.deepEqual(interrupted.calls.map(c => c.offset), [0, 1, 2, 3].map(page => page * 999));
  const failed = source(({ offset }) => {
    if (offset === 1_998) throw throttled();
    if (offset === 2_997) throw new Error('unavailable');
  });
  await assert.rejects(failed.read(), failure);
  assert.deepEqual(failed.calls.map(c => c.offset), [0, 1, 2, 3].map(page => page * 999));
});

test('request cancellation interrupts backoff before its timer fires', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const controller = new AbortController();
  const service = source(() => { throw throttled(); });
  const pending = withRequestBudget(service.read, { signal: controller.signal });
  let finished = false;
  const stopped = assert.rejects(pending, { code: 'external_request_cancelled' }).then(() => { finished = true; });
  await nextTurn();
  await nextTurn();
  controller.abort();
  await nextTurn();
  const beforeTimer = finished;
  t.mock.timers.tick(1_000);
  await stopped;
  assert.equal(beforeTimer, true);
  assert.equal(service.calls.length, 1);
});
