import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const notify = createRequire(import.meta.url)('../.github/scripts/notify.cjs');

function fixture(comments = [], runOverrides = {}) {
  const calls = [];
  const listComments = () => {};
  const listJobsForWorkflowRun = () => {};
  return {
    calls,
    github: {
      paginate: async method => method === listComments ? comments : [{name:'Quality gate',conclusion:'success'}, {name:'Deploy main to production',conclusion:'failure'}],
      rest: { issues: { listComments, createComment: async value => calls.push(value) }, actions: { listJobsForWorkflowRun } },
    },
    context: { repo: { owner:'synthetic',repo:'fixture' }, payload: { workflow_run: { id:42,run_attempt:1,head_sha:'a'.repeat(40),head_branch:'branch @someone [fake](url)',conclusion:'failure',html_url:'https://github.com/synthetic/fixture/actions/runs/42',actor:{login:'developer-one'}, ...runOverrides } } },
    core: { info() {}, warning() {} }, collaborators:'developer-one,developer-two,developer-one',issueNumber:'1',
  };
}
test('main runs broadcast to all recipients and include deployment failure', async () => {
  for (const event of ['push', 'schedule', 'workflow_dispatch']) {
    const f = fixture([], { event, head_branch:'main' }); await notify(f);
    const body = f.calls[0].body;
    assert.match(body, /Deploy main to production \| failure/);
    assert.match(body, /@developer-one @developer-two/);
  }
});
test('a pull request from a branch named main still notifies only its actor', async () => {
  const f = fixture([], { event:'pull_request', head_branch:'main', pull_requests:[] });
  await notify(f);
  assert.equal(f.calls.length, 1);
  assert.match(f.calls[0].body, /@developer-one/);
  assert.doesNotMatch(f.calls[0].body, /@developer-two/);
  assert.match(f.calls[0].body, /仅推送给提交作者/);
});
test('a missing or unfamiliar event cannot turn a branch result into a broadcast', async () => {
  for (const event of [undefined, 'other']) {
    const f = fixture([], { event, head_branch:'main', actor:null });
    await notify(f);
    assert.equal(f.calls.length, 0);
  }
});
test('branch result notifies only the triggering author and escapes branch metadata', async () => {
  const f = fixture([], { event:'workflow_dispatch' }); await notify(f);
  const body = f.calls[0].body;
  assert.match(body, /@developer-one/);
  assert.equal(body.includes('@developer-two'), false);
  assert.equal(body.includes('@someone'), false);
  assert.equal(body.includes('[fake]'), false);
  assert.match(body, /仅推送给提交作者/);
});
test('branch result without a valid actor is skipped rather than broadcast', async () => {
  const f = fixture([], { actor:null }); await notify(f);
  assert.equal(f.calls.length, 0);
});
test('repeated result delivery is idempotent but a new attempt is delivered', async () => {
  const f = fixture([{user:{login:'github-actions[bot]'},body:'<!-- ci-run:42:1 -->'}]);
  await notify(f); assert.equal(f.calls.length,0);
  f.context.payload.workflow_run.run_attempt=2; await notify(f); assert.equal(f.calls.length,1);
});
test('invalid recipient configuration fails before posting', async () => {
  const f = fixture(); f.collaborators='@all';
  await assert.rejects(notify(f), /must be configured/); assert.equal(f.calls.length,0);
});
