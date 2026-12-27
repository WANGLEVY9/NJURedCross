import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const dir = new URL('../.github/workflows/', import.meta.url);
const workflows = await Promise.all((await readdir(dir)).filter(name => /\.ya?ml$/.test(name)).map(async name =>
  (await readFile(new URL(name, dir), 'utf8')).replaceAll('\r\n', '\n').replace(/^ *#.*\n/gm, '')));
const broadcasters = workflows.filter(source => source.includes('vars.CI_STATUS_ISSUE'));
assert.equal(broadcasters.length, 1);
const [source] = broadcasters;
const job = source.match(/^ {2}notify:\n([\s\S]*?)(?=^ {2}[\w-]+:\n|(?![\s\S]))/m)?.[1];
assert.ok(job);

test('only a main push can broadcast deployment results to collaborators', () => {
  assert.match(source, /^ {2}push:\n {4}branches: \[main\]$/m);
  assert.match(job, /^ {4}needs: \[deploy\]$/m);
  assert.match(job, /^ {4}if: (?:always\(\) && )?github\.event_name == 'push'(?: && .+)?$/m);
  assert.match(job, /^ {6}issues: write$/m);
  assert.doesNotMatch(job, /pull-requests: write|secrets\.|download-artifact|github\.event\.pull_request/);
  assert.match(job, /DEPLOY_RESULT: \$\{\{ needs\.deploy\.result \}\}/);
  for (const workflow of workflows) {
    if (workflow.includes('vars.CI_COLLABORATORS')) assert.equal(workflow, source);
  }
});

// Run the actual inline script against an in-memory issue. No workflow token or network.
async function distribute({ comments = [], attempt = 1, issue = '7', handles = 'alex, sam, alex', result = 'success' } = {}) {
  const script = job.match(/^ {10}script: \|\n((?: {12}.*\n?)+)/m)?.[1];
  assert.ok(script);
  const sent = [], failures = [], reads = [];
  const listComments = () => assert.fail('use pagination');
  const github = {
    rest: { issues: { listComments, createComment: async item => sent.push(item) } },
    paginate: async (endpoint, args) => {
      assert.equal(endpoint, listComments);
      reads.push(args.issue_number);
      return comments;
    },
  };
  await runInNewContext(`(async () => {${script}})()`, {
    github, core: { info() {}, setFailed: message => failures.push(message) },
    context: {
      repo: { owner: 'owner', repo: 'site' }, runId: 123, runAttempt: attempt,
      serverUrl: 'https://github.example', sha: '1234567890abcdef',
    },
    process: { env: { CI_STATUS_ISSUE: issue, CI_COLLABORATORS: handles, DEPLOY_RESULT: result } },
  });
  return { sent, failures, reads };
}

test('deploy receipts reach one configured issue, mention each collaborator once and link to the run', async () => {
  for (const result of ['success', 'failure']) {
    const { sent, failures, reads } = await distribute({ result });
    assert.deepEqual(failures, []);
    assert.deepEqual(reads, [7]);
    assert.equal(sent.length, 1);
    const { owner, repo, issue_number: number, body } = sent[0];
    assert.deepEqual([owner, repo, number], ['owner', 'site', 7]);
    assert.deepEqual([...body.matchAll(/@\w+/g)].map(m => m[0]), ['@alex', '@sam']);
    assert.ok(body.includes(result));
    assert.ok(body.includes('1234567890ab'));
    assert.ok(body.includes('https://github.example/owner/site/actions/runs/123'));
  }
});

test('only a bot receipt for this run and attempt suppresses another delivery', async () => {
  const receipt = { user: { login: 'github-actions[bot]' }, body: (await distribute()).sent[0].body };
  assert.equal((await distribute({ comments: [receipt] })).sent.length, 0);
  assert.equal((await distribute({ comments: [receipt], attempt: 2 })).sent.length, 1);
  assert.equal((await distribute({ comments: [{ ...receipt, user: { login: 'reader' } }] })).sent.length, 1);
});

test('invalid configuration stops before reading or writing issue comments', async () => {
  for (const options of [{ issue: '0' }, { issue: 'no' }, { handles: ' , ' }]) {
    const { sent, failures, reads } = await distribute(options);
    assert.equal(failures.length, 1);
    assert.deepEqual([reads, sent], [[], []]);
  }
});
