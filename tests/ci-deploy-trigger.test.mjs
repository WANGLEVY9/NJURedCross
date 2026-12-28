import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const directory = new URL('../.github/workflows/', import.meta.url);
const workflow = async name => (await readFile(new URL(name, directory), 'utf8'))
  .replaceAll('\r\n', '\n').replace(/^ *#.*\n/gm, '');

test('main pushes deploy only in the job gated by Project verification', async () => {
  const publishers = [];
  for (const name of (await readdir(directory)).filter(file => /\.ya?ml$/.test(file))) {
    const source = await workflow(name);
    if (source.includes('secrets.DEPLOY_SSH_KEY')) publishers.push(name);
  }
  assert.deepEqual(publishers.sort(), ['ci.yml', 'deploy.yml']);
  const ci = await workflow('ci.yml');
  assert.match(ci, /^ {2}push:\n {4}branches: \[main\]$/m);
  const deploy = ci.match(/^ {2}deploy:\n([\s\S]*?)(?=^ {2}[\w-]+:\n|(?![\s\S]))/m)?.[1];
  assert.ok(deploy);
  assert.match(deploy, /^ {4}needs: quality$/m);
  assert.match(deploy, /^ {4}if: github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'$/m);
  assert.match(deploy, /group: njuredcross-production/);
  assert.match(deploy, /group: njuredcross-production\n {6}cancel-in-progress: false\n {6}queue: max/);
  assert.match(deploy, /id: current\n {8}run: node scripts\/check-deploy-head\.mjs/);
  const packageIndex = deploy.indexOf('name: Package verified runtime source');
  const finalIndex = deploy.indexOf('id: final-check');
  assert.ok(packageIndex > 0 && packageIndex < finalIndex && finalIndex < deploy.indexOf('name: Deploy and verify production'));
  assert.match(deploy, /id: final-check\n {8}if: steps\.current\.outputs\.deploy == 'true'\n {8}run: node scripts\/check-deploy-head\.mjs/);
  assert.match(deploy, /name: Deploy and verify production\n {8}if: steps\.final-check\.outputs\.deploy == 'true'/);
  assert.match(deploy, /deployed: \$\{\{ steps\.final-check\.outputs\.deploy \}\}/);
  assert.doesNotMatch(deploy.slice(deploy.indexOf('name: Deploy and verify production')), /steps\.current\./);
});

test('schedule, diagnostics and an old push retry cannot evict a pending main push', async () => {
  const source = await workflow('ci.yml');
  const group = source.match(/^concurrency:\n {2}group: (.+)$/m)?.[1];
  assert.ok(group);
  function key(event, attempt = 1, id = 1, number = undefined) {
    const github = { workflow: 'CI', event_name: event, event: { pull_request: { number } },
      run_id: String(id), run_attempt: String(attempt), ref: 'refs/heads/main' };
    return group.replace(/\$\{\{ (.*?) \}\}/g, (_, expression) => runInNewContext(expression, { github }));
  }
  const pending = key('push');
  assert.equal(key('push', 1, 2), pending);
  for (const other of [key('schedule'), key('workflow_dispatch'), key('push', 2, 3), key('pull_request', 1, 3, 27)]) {
    assert.notEqual(other, pending);
  }
  assert.equal(key('pull_request', 2, 5, 27), key('pull_request', 1, 3, 27));
  assert.notEqual(key('pull_request', 1, 3, 27), key('pull_request', 1, 3, 28));
});

test('an unavailable or malformed main ref fails the deployment check instead of reporting a newer commit', async () => {
  const { isCurrentMain } = await import('../scripts/check-deploy-head.mjs');
  const sha = 'a'.repeat(40);
  const line = sha + '\trefs/heads/main\n';
  assert.equal(isCurrentMain(sha, () => line), true);
  assert.equal(isCurrentMain(sha, () => line.replace('\n', '\r\n')), true);
  assert.equal(isCurrentMain('b'.repeat(40), () => line), false);
  for (const value of ['', 'broken', line + line, line.replace('main', 'other'), line.slice(1)]) {
    assert.throws(() => isCurrentMain(sha, () => value), /main/);
  }
  assert.throws(() => isCurrentMain('', () => line), /SHA/);
  assert.throws(() => isCurrentMain(sha, () => { throw new Error('offline'); }), /offline/);
});

test('the independent release workflow remains manual and shares the production lock', async () => {
  const manual = await workflow('deploy.yml');
  assert.equal(manual.match(/^on:\n((?: +.*\n)+)/m)?.[1].trim(), 'workflow_dispatch:');
  assert.match(manual, /^ {4}if: github\.event_name == 'workflow_dispatch'$/m);
  assert.match(manual, /^concurrency:\n {2}group: njuredcross-production\n {2}cancel-in-progress: false\n {2}queue: max$/m);
  assert.doesNotMatch(manual, /steps\.current\.outputs\.deploy/);
  assert.match(manual, /name: Deploy and verify production\n {8}id: publish/);
  assert.match(manual, /steps\.publish\.outcome == 'success' \|\| steps\.publish\.outcome == 'failure'/);
  assert.match(manual, /node scripts\/ci-quality-report\.mjs receipt/);
  assert.match(manual, /name: production-deployment-receipt/);
});

test('one receipt follows the guarded deployment, never a PR, a skipped job or a superseded push', async () => {
  const ci = await workflow('ci.yml');
  const manual = await workflow('deploy.yml');
  assert.doesNotMatch(manual, /^ {2}notify:|CI_STATUS_ISSUE|issues: write/m);
  const job = ci.match(/^ {2}notify:\n([\s\S]*?)(?=^ {2}[\w-]+:\n|(?![\s\S]))/m)?.[1];
  assert.ok(job, 'the automatic deployment must keep its receipt job');
  assert.match(job, /^ {4}needs: \[deploy\]$/m);
  assert.match(job, /^ {6}issues: write$/m);
  assert.doesNotMatch(job, /actions\/checkout|secrets\.|contents: write/);
  const condition = job.match(/^ {4}if: (.+)$/m)?.[1];
  assert.match(condition, /^always\(\) && /);
  // The condition only uses booleans and comparisons of non-empty strings.
  const sends = (result, deployed = '', event = 'push', ref = 'refs/heads/main') =>
    runInNewContext(condition, {
      always: () => true,
      github: { event_name: event, ref },
      needs: { deploy: { result, outputs: { deployed } } },
    });
  assert.equal(sends('success', 'true'), true);
  for (const flag of ['', 'false']) assert.equal(sends('success', flag), false);
  for (const flag of ['', 'true']) {
    assert.equal(sends('failure', flag), true);
    assert.equal(sends('cancelled', flag), true);
    assert.equal(sends('skipped', flag), false);
  }
  for (const event of ['workflow_dispatch', 'schedule', 'pull_request', 'pull_request_target']) {
    assert.equal(sends('success', 'true', event), false);
    assert.equal(sends('failure', '', event), false);
  }
  assert.equal(sends('success', 'true', 'push', 'refs/heads/topic'), false);
});

test('browser diagnostics are optional but the final quality check is unconditional', async () => {
  const ci = await workflow('ci.yml');
  const quality = ci.match(/^ {2}quality:\n([\s\S]*?)(?=^ {2}[\w-]+:\n)/m)?.[1];
  assert.ok(quality);
  assert.match(quality, /^ {4}if: always\(\)$/m);
  const steps = quality.split(/^ {6}- /m);
  const download = steps.find(step => step.startsWith('uses: actions/download-artifact@'));
  assert.match(download, /if: always\(\) && \(needs\.browser\.result == 'failure' \|\| needs\.browser\.result == 'cancelled'\)/);
  assert.match(download, /continue-on-error: true/);
  assert.match(download, /pattern: browser-\*-chromium-\*-evidence/);
  const gate = steps.find(step => step.includes('node scripts/ci-quality-report.mjs quality'));
  assert.ok(gate);
  assert.doesNotMatch(gate, /^\s*(?:if|continue-on-error):/m);
});
