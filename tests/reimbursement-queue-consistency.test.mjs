import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { runInNewContext } from 'node:vm';
import { Readable } from 'node:stream';
import { apiFailure } from '../lib/http/errors.js';
import { assertRequestActive, withRequestBudget } from '../lib/http/request-budget.js';
import { createWriteCoordinator } from '../lib/materials/write-coordinator.js';
import { createProductionReimbursementApi } from '../lib/reimbursements/production-api.js';
import { reimbursementWriteState, reimbursementReviewFailureTitle } from '../public/app/shared/reimbursement-finance-contract.js';
import { reimbursementTableFixture } from './helpers/reimbursement-table-fixture.js';
import { reimbursementTableServer } from './helpers/reimbursements-table-server.js';

const root = '/api/reimbursements';

test('finance queue rechecks actual reviewer permissions on cache hits', async t => {
  const f = await reimbursementTableServer();
  t.after(() => f.close());
  const read = async (query = '') => {
    const response = await fetch(f.origin + root + query, { headers: { 'x-synthetic-user': 'admin' } });
    await response.arrayBuffer();
    return response.status;
  };
  const account = f.accounts.get('admin');
  assert.equal(await read(), 200);
  account.role = 'member';
  assert.equal(await read(), 403);
  assert.equal(await read('?fresh=true'), 403);
  account.role = 'super_admin';
  assert.equal(await read(), 200);
});

function syntheticQueue() {
  const fixture = reimbursementTableFixture();
  const actor = { id: 'synthetic-test', financePermissions: ['initial'], financeRegion: 'initial-other' };
  const config = { enabled: true, allowWrites: true, table: { token: 'synthetic', uuid: 'synthetic' }, box: fixture.box.config };
  let revision = 1;
  const service = {
    calls: 0,
    async list(viewer) {
      this.calls++;
      const row = { revision, region: viewer.financeRegion, permissions: viewer.financePermissions };
      await this.pending?.();
      return { ok: true, requests: [row] };
    },
    async review() {
      await this.startWrite?.();
      revision++;
      return { ok: true };
    },
  };
  const dispatch = createProductionReimbursementApi({
    config, store: fixture.makeStore(), service,
    requirePortalSession: () => ({}), requirePortalWrite: () => ({}), actorFor: () => ({ ...actor }),
  });
  async function call(write = false, query = '') {
    const url = new URL(root + (write ? '/requests/synthetic/review' : query), 'http://127.0.0.1');
    const req = Readable.from([Buffer.from('{}')]);
    req.method = write ? 'POST' : 'GET';
    let result;
    await dispatch(req, {
      writeHead(status) { assert.equal(status, 200); },
      end(body) { result = JSON.parse(body); },
    }, url);
    return result.requests?.[0] ?? result;
  }
  return { actor, service, call };
}

test('queue cache is scoped to current grants, review region and query', async () => {
  const { actor, service, call } = syntheticQueue();
  assert.equal((await call()).region, 'initial-other');
  await call();
  assert.equal(service.calls, 1);
  actor.financeRegion = 'initial-suzhou';
  assert.equal((await call()).region, 'initial-suzhou');
  actor.financePermissions = ['final', 'view'];
  assert.deepEqual((await call()).permissions, ['final', 'view']);
  await call(false, '?fresh=true');
  await call(false, '?fresh=true');
  assert.equal(service.calls, 5);
});

test('a read finishing after approval cannot restore the previous queue', async () => {
  const { service, call } = syntheticQueue();
  const entered = Promise.withResolvers(), release = Promise.withResolvers();
  service.pending = () => { entered.resolve(); return release.promise; };
  const reading = call();
  await entered.promise;
  try { await call(true); } finally { release.resolve(); }
  assert.equal((await reading).revision, 1);
  assert.equal((await call()).revision, 2);
});

test('a read while approval is in progress is invalidated at completion', async () => {
  const { service, call } = syntheticQueue();
  const entered = Promise.withResolvers(), release = Promise.withResolvers();
  service.startWrite = () => { entered.resolve(); return release.promise; };
  const writing = call(true);
  await entered.promise;
  try { assert.equal((await call()).revision, 1); } finally { release.resolve(); }
  await writing;
  assert.equal((await call()).revision, 2);
});

test('new applications, attachments and decisions share only the finance write lock', async () => {
  const source = readFileSync(new URL('../server.js', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
  const start = source.indexOf('async function api(req, res, url) {');
  assert.ok(start >= 0);
  const dispatch = runInNewContext(source.slice(start, source.indexOf('\n}', start) + 2) + '\napi', {
    withReimbursementWriteLock: () => 'finance', withSharedWriteLock: () => 'shared',
    dispatchApi: () => 'read', withRequestReads: task => task(),
  });
  const target = (path, method = 'POST') => dispatch({ method }, null, new URL(path, 'https://fixture.invalid'));
  for (const suffix of ['', '/bundles', '/requests/r/review', '/requests/r/resubmit']) {
    assert.equal(await target(root + suffix), 'finance');
  }
  assert.equal(await target(root, 'GET'), 'read');
  assert.equal(await target(root + '-other'), 'shared');
  assert.equal(await target('/api/console/feedback'), 'shared');
});

test('only timeout before the write starts can be reported as safe to retry', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'reimbursement-admission-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const lock = await createWriteCoordinator(join(directory, 'lock.sqlite'), { waitMs: 3000, requestEntry: true });
  const entered = Promise.withResolvers(), release = Promise.withResolvers();
  const blocker = lock(() => { entered.resolve(); return release.promise; });
  await entered.promise;
  let writes = 0;
  const write = () => lock(() => ++writes);
  const matches = (code, title) => error => {
    const { status, payload } = apiFailure(error, { method: 'POST' });
    assert.equal(status, 503);
    assert.equal(payload.code, code);
    assert.equal(reimbursementReviewFailureTitle({ status, code }), title);
    return true;
  };
  try {
    await assert.rejects(withRequestBudget(write, { timeoutMs: 50 }), matches('write_lock_timeout', '审核尚未开始'));
    const controller = new AbortController();
    const waiting = withRequestBudget(write, { timeoutMs: 2500, signal: controller.signal });
    controller.abort();
    await assert.rejects(waiting, { code: 'external_request_cancelled' });
    assert.equal(writes, 0);
  } finally {
    release.resolve();
    await blocker;
  }

  await assert.rejects(withRequestBudget(() => lock(async () => {
    writes++;
    await delay(90);
    assertRequestActive();
  }), { timeoutMs: 60 }), matches('external_request_timeout', '审核结果待核对'));
  assert.equal(writes, 1);
  assert.equal(reimbursementWriteState({ status: 503, code: 'write_lock_busy' }), 'not-started');
  assert.equal(reimbursementWriteState({ status: 504, code: 'write_lock_timeout' }), 'uncertain');
  assert.equal(reimbursementWriteState({ status: 409 }), 'rejected');
  assert.equal(reimbursementWriteState(new Error('connection lost')), 'uncertain');
  assert.equal(reimbursementReviewFailureTitle({ status: 400 }), '审核未完成');
});
