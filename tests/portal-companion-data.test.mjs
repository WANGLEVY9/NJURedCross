import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const source = readFileSync(new URL('../web/app/(portal)/community/_community/community-data.ts', import.meta.url),'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022 },
});
const member = '/api/portal/me?view=warmth';
const morning = '/api/morning/card';
const sent = '/api/public/warmth/blessings/mine';
const inbox = '/api/public/warmth/blessings/delivered';
class ApiError extends Error {
  constructor(message, { status }) { super(message); this.status = status; }
}
function harness() {
  const calls = [];
  const session = { authenticated:true, user:{ username:'a' } };
  const jobs = Object.fromEntries([member,morning,sent,inbox].map(path => [path,Promise.withResolvers()]));
  const exports = {};
  const api = {
    getSessionRevision: () => 0,
    getSessionState: () => structuredClone(session),
    ApiError,
    request(path) { calls.push(path); return jobs[path].promise; },
  };
  vm.runInNewContext(outputText, { exports, require: name => name === '@/lib/api' ? api : { WARMTH_SUBMISSION_LIMIT:3 } });
  return { calls, session, jobs, load:exports.loadWarmthState };
}
const enrolled = { enrollments:[{program:'birthday', status:'已确认'}] };
const tick = () => new Promise(resolve => setImmediate(resolve));

test('confirmed participants can fetch letters while the independent morning card is still waiting', async () => {
  const { calls, jobs, load } = harness();
  const state = load();
  assert.deepEqual(calls, [member, morning]);
  jobs[member].resolve(enrolled);
  await tick();
  assert.deepEqual(calls, [member, morning, sent, inbox]);
  jobs[sent].resolve({ blessings:[{ id:1 }], stats:{limit:5} });
  jobs[inbox].reject(new Error('read failed'));
  jobs[morning].reject(new Error('card failed'));
  const result = await state;
  assert.equal(result.morningError, true);
  assert.equal(result.stateError, false);
  assert.equal(result.mySubmissionLimit, 5);
  assert.equal(result.myBlessings.length, 1);
  assert.equal(result.deliveredError, true);
});

test('visitors never read private endpoints, other enrolments never request a letter list', async () => {
  const visitor = harness();
  visitor.session.authenticated = false;
  await visitor.load();
  assert.deepEqual(visitor.calls, []);
  for (const status of ['待审核','已退出','已拒绝']) {
    const { calls, jobs, load } = harness();
    jobs[member].resolve({ enrollments:[{program:'birthday',status}] });
    jobs[morning].resolve({});
    await load();
    assert.deepEqual(calls, [member,morning]);
  }
});

test('sign-out or an account swap before or after authorisation never returns the previous account’s data', async () => {
  for (const early of [true, false]) {
    const { calls, jobs, load, session } = harness();
    const request = load();
    jobs[member].resolve(enrolled);
    if (!early) await tick();
    session.user.username = 'b';
    jobs[sent].resolve({blessings:[{id:1}]});
    jobs[inbox].resolve({});
    jobs[morning].resolve({});
    await assert.rejects(request, { status:401 });
    assert.equal(calls.length, early ? 2 : 4);
  }
  const { calls, jobs, load } = harness();
  const request = load();
  jobs[morning].reject(new ApiError('forbidden', { status:403 }));
  await assert.rejects(request, { status:403 });
  jobs[member].resolve(enrolled);
  await tick();
  assert.deepEqual(calls, [member,morning]);
});

test('either letter list rejecting with 401/403 clears the whole private region', async () => {
  for (const path of [sent, inbox]) {
    const { jobs, load } = harness();
    const request = load();
    jobs[member].resolve(enrolled);
    jobs[morning].resolve({});
    await tick();
    jobs[path].reject(new ApiError('access denied', { status:403 }));
    jobs[path===sent?inbox:sent].resolve({blessings:[{id:1}]});
    await assert.rejects(request, { status:403 });
  }
});
