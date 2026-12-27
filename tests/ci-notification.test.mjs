import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const notify = createRequire(import.meta.url)('../.github/scripts/notify.cjs');

test('notification workflow declares the GitHub Actions pull-requests permission once', () => {
  const workflow = readFileSync(new URL('../.github/workflows/ci-notify.yml', import.meta.url), 'utf8');
  const permissions = workflow.split(/\r?\n(?=\S)/).find(block => block.startsWith('permissions:')) ?? '';
  assert.doesNotMatch(permissions, /^\s*pull_requests\s*:/m);
  assert.equal(permissions.match(/^\s*pull-requests\s*:/gm)?.length, 1);
  assert.match(permissions, /^\s*pull-requests:\s*(?:read|write)\s*(?:#.*)?$/m);
});

const BRANCH = 'branch @someone [fake](url)';
const SHA = 'a'.repeat(40);
const pull = (number, ref = BRANCH, repoId = 7, sha = SHA) => ({
  number, created_at:'2026-01-01T08:00:00Z', head: { ref, sha, repo: { id: repoId } },
});
function fixture(comments = [], runOverrides = {}, pulls = [pull(99)]) {
  const calls = [];
  const listComments = () => {};
  const listJobsForWorkflowRunAttempt = () => {};
  const listPulls = () => {};
  return {
    calls,
    github: {
      paginate: async method => method === listComments ? comments : method === listPulls ? pulls : [{name:'Quality gate',conclusion:'success'}, {name:'Deploy main to production',conclusion:'failure'}],
      rest: {
        issues: { listComments, createComment: async value => calls.push(value) },
        actions: { listJobsForWorkflowRunAttempt },
        pulls: { list: listPulls },
      },
    },
    context: { repo: { owner:'synthetic',repo:'fixture' }, payload: { workflow_run: {
      id:42,run_attempt:1,created_at:'2026-01-01T08:01:00Z',head_sha:SHA,head_branch:BRANCH,head_repository:{id:7},event:'pull_request',
      conclusion:'failure',html_url:'https://github.com/synthetic/fixture/actions/runs/42',actor:{login:'developer-one'}, ...runOverrides,
    } } },
    core: { info() {}, warning() {} }, collaborators:'developer-one,developer-two,developer-one',issueNumber:'1',
  };
}
test('main result broadcasts to all recipients on the status issue and includes deployment failure', async () => {
  for (const event of ['push', 'schedule', 'workflow_dispatch']) {
    const f = fixture([], { event, head_branch:'main' }); await notify(f);
    assert.equal(f.calls[0].issue_number, 1);
    const body = f.calls[0].body;
    assert.match(body, /Deploy main to production \| failure/);
    assert.match(body, /@developer-one @developer-two/);
  }
});
test('a fork PR named main only mentions its actor on the matching PR', async () => {
  const f = fixture([], { head_branch:'main', pull_requests:[] }, [pull(20, 'main', 8), pull(99, 'main')]);
  await notify(f);
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].issue_number, 99);
  assert.match(f.calls[0].body, /@developer-one/);
  assert.doesNotMatch(f.calls[0].body, /@developer-two/);
  assert.match(f.calls[0].body, /仅推送给提交作者/);
});
test('linked PR numbers disambiguate branches, even when the same head has multiple open PRs', async () => {
  const f = fixture([], { pull_requests:[{number:99}] }, [pull(20),pull(99)]);
  await notify(f);
  assert.deepEqual(f.calls.map(call => call.issue_number), [99]);
});
test('a stale, missing or ambiguous PR is never replaced with a same-name branch', async () => {
  for (const [run, pulls] of [
    [{ pull_requests:[{number:20}] }, [pull(99)]],
    [{}, [pull(99, BRANCH, 7, 'b'.repeat(40))]],
    [{}, [pull(99, BRANCH, 8)]],
    [{ head_repository:null }, [pull(99)]],
    [{}, [pull(20),pull(99)]],
    [{ head_branch:'main', event:undefined, actor:null }, []],
    [{ head_branch:'main', event:'other', actor:null }, []],
  ]) {
    const f = fixture([], run, pulls); await notify(f);
    assert.equal(f.calls.length, 0);
  }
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
test('a delayed fork result cannot land on a later PR for the same branch and commit', async () => {
  const newer = { ...pull(100), created_at:'2026-01-01T08:01:01Z' };
  const f = fixture([], { pull_requests:[] }, [newer]);
  await notify(f);
  assert.equal(f.calls.length, 0);
});
test('a delayed notification lists jobs from its own attempt, even when a rerun succeeded', async () => {
  const f = fixture([], { run_attempt:2 });
  const paginate = f.github.paginate;
  const attempts = [];
  f.github.paginate = async (method, params) => {
    if (method === f.github.rest.actions.listJobsForWorkflowRunAttempt) {
      attempts.push([params.run_id, params.attempt_number]);
      return [{name:'Browser',conclusion:'failure'}];
    }
    if (params.run_id) return [{name:'Browser',conclusion:'success'}];
    return paginate(method, params);
  };
  await notify(f);
  assert.deepEqual(attempts, [[42, 2]]);
  assert.match(f.calls[0].body, /Browser \| failure/);
  assert.match(f.calls[0].body, /ci-run:42:2/);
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
