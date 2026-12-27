import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const notify = createRequire(import.meta.url)('../.github/scripts/notify.cjs');

const BRANCH = 'branch @someone [fake](url)';
function fixture(comments = [], runOverrides = {}, pulls = [{ number: 99, head: { ref: BRANCH } }]) {
  const calls = [];
  const listComments = () => {};
  const listJobsForWorkflowRun = () => {};
  const listPulls = () => {};
  return {
    calls,
    github: {
      paginate: async method => method === listComments ? comments : method === listPulls ? pulls : [{name:'Quality gate',conclusion:'success'}, {name:'Deploy main to production',conclusion:'failure'}],
      rest: {
        issues: { listComments, createComment: async value => calls.push(value) },
        actions: { listJobsForWorkflowRun },
        pulls: { list: listPulls },
      },
    },
    context: { repo: { owner:'synthetic',repo:'fixture' }, payload: { workflow_run: { id:42,run_attempt:1,head_sha:'a'.repeat(40),head_branch:BRANCH,conclusion:'failure',html_url:'https://github.com/synthetic/fixture/actions/runs/42',actor:{login:'developer-one'}, ...runOverrides } } },
    core: { info() {}, warning() {} }, collaborators:'developer-one,developer-two,developer-one',issueNumber:'1',
  };
}
test('main result broadcasts to all recipients on the status issue and includes deployment failure', async () => {
  const f = fixture([], { head_branch:'main' }); await notify(f);
  assert.equal(f.calls[0].issue_number, 1);
  const body = f.calls[0].body;
  assert.match(body, /Deploy main to production \| failure/);
  assert.match(body, /@developer-one @developer-two/);
});
test('branch result comments on the PR, notifies only the author and escapes branch metadata', async () => {
  const f = fixture(); await notify(f);
  assert.equal(f.calls[0].issue_number, 99);
  const body = f.calls[0].body;
  assert.match(body, /@developer-one/);
  assert.equal(body.includes('@developer-two'), false);
  assert.equal(body.includes('@someone'), false);
  assert.equal(body.includes('[fake]'), false);
  assert.match(body, /仅推送给提交作者/);
});
test('branch result without an open PR is skipped rather than posted to the status issue', async () => {
  const f = fixture([], {}, []); await notify(f);
  assert.equal(f.calls.length, 0);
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
test('non-workflow_run event exits silently without posting or throwing', async () => {
  const f = fixture(); f.context.payload = {};
  await notify(f);
  assert.equal(f.calls.length, 0);
});
test('invalid recipient configuration fails before posting', async () => {
  const f = fixture(); f.collaborators='@all';
  await assert.rejects(notify(f), /must be configured/); assert.equal(f.calls.length,0);
});