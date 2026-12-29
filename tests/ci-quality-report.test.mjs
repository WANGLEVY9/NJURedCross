import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { collectFailures, commitRange, failureSummary, isInfrastructureError, renderDeploymentReceipt, renderQualitySummary, summarizeNeeds } from '../scripts/ci-quality-report.mjs';

const report = {
  suites: [{
    file: 'example.spec.mjs',
    specs: [{
      title: 'scrolls an internal table',
      line: 42,
      tests: [{ projectName: 'mobile-chromium', results: [
        { status: 'unexpected', error: { message: 'expect(locator).toBeInViewport() failed' } },
        { status: 'timedOut', error: { message: 'Timeout 30000ms exceeded' } },
        { status: 'passed', error: { message: 'ignored' } },
      ] }],
    }],
  }],
  errors: [],
};

test('collectFailures includes timed out and interrupted results', () => {
  const failures = collectFailures(report);
  assert.equal(failures.length, 2);
  assert.deepEqual(failures.map(failure => failure.message), [
    'expect(locator).toBeInViewport() failed',
    'Timeout 30000ms exceeded',
  ]);
  assert.equal(failures[0].infrastructure, false);
  assert.equal(failures[1].infrastructure, true);
});

test('collectFailures reads compact browser shard summaries', () => {
  const summary = { failures: [{ file: 'a.spec.mjs', line: 7, title: 'case', project: 'chromium', message: 'ECONNRESET', infrastructure: true }] };
  assert.deepEqual(collectFailures(summary), summary.failures);
});

test('infrastructure errors are distinguished from deterministic assertions', () => {
  assert.equal(isInfrastructureError('socket hang up'), true);
  assert.equal(isInfrastructureError('Expected 1 but received 0'), false);
});

function temporaryDirectory(t) {
  const directory = mkdtempSync(join(tmpdir(), 'njurc-quality-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

test('quality summary names failed stages and exact failing cases', t => {
  const directory = temporaryDirectory(t);
  const path = join(directory, 'summary.json');
  writeFileSync(path, JSON.stringify({ failures: collectFailures(report) }));
  const summary = renderQualitySummary({ browser: { result: 'failure' }, verify: { result: 'success' }, timezones: { result: 'cancelled' } }, [path]);
  assert.match(summary, /browser/);
  assert.match(summary, /timezones/);
  assert.match(summary, /example\.spec\.mjs:42/);
  assert.match(summary, /assertion/);
  assert.match(summary, /infrastructure/);
  assert.equal(summarizeNeeds({ browser: { result: 'failure' } }).failed.length, 1);
});

// Exercise the real CLI and evidence files. Only replace npx in the child, so
// tests need neither a browser nor a platform-specific shell executable.
function runShard(t, attempts, outputArgs = []) {
  const directory = temporaryDirectory(t);
  const script = fileURLToPath(new URL('../scripts/run-browser-shard.mjs', import.meta.url));
  // Exercise both the fallback path and the name CI collects after merging shards.
  const supplied = outputArgs.length === 0 ? 'test-results/browser-mobile-chromium-3-summary.json' : '';
  const evidence = join(directory, supplied || 'test-results/browser-shard-summary.json');
  const step = join(directory, 'step.md');
  const stub = join(directory, 'playwright.cjs');
  writeFileSync(stub, `
    const { mkdirSync, writeFileSync } = require('node:fs');
    const { join } = require('node:path');
    const attempts = ${JSON.stringify(attempts)};
    const calls = [];
    require('node:child_process').spawnSync = (command, args, { env }) => {
      const { status, report, raw } = attempts.shift();
      const path = env.PLAYWRIGHT_JSON_OUTPUT_FILE;
      calls.push({ command, args, path });
      writeFileSync('calls.json', JSON.stringify(calls));
      const output = args.includes('--output') ? args[args.indexOf('--output') + 1]
        : args.find(arg => arg.startsWith('--output='))?.slice('--output='.length) || 'test-results';
      mkdirSync(output, { recursive: true });
      writeFileSync(join(output, 'trace.zip'), 'attempt ' + calls.length);
      if (report || raw) writeFileSync(path, raw || JSON.stringify(report));
      return { status };
    };
    require('node:module').syncBuiltinESMExports();
  `);
  const args = ['--project=mobile-chromium', '--shard=3/3', ...outputArgs];
  const result = spawnSync(process.execPath, ['--require', stub, script, ...args], {
    cwd: directory, encoding: 'utf8', windowsHide: true,
    env: { ...process.env, BROWSER_SHARD_SUMMARY: supplied, GITHUB_STEP_SUMMARY: step,
      TMPDIR: directory, TMP: directory, TEMP: directory },
  });
  assert.equal(result.status, attempts.at(-1).status === 0 ? 0 : 1, result.stderr);
  const calls = JSON.parse(readFileSync(join(directory, 'calls.json'), 'utf8'));
  assert.equal(calls.length, attempts.length);
  assert.equal(new Set(calls.map(call => call.path)).size, attempts.length);
  for (const [index, call] of calls.entries()) {
    const extra = index && !outputArgs.length ? ['--output=test-results/retry-2'] : [];
    assert.deepEqual([call.command, ...call.args], ['npx', 'playwright', 'test', ...args, ...extra, '--reporter=json']);
  }
  if (!outputArgs.length && calls.length === 2) {
    assert.equal(readFileSync(join(directory, 'test-results/trace.zip'), 'utf8'), 'attempt 1');
    assert.equal(readFileSync(join(directory, 'test-results/retry-2/trace.zip'), 'utf8'), 'attempt 2');
  }
  return { summary: JSON.parse(readFileSync(evidence, 'utf8')), step: existsSync(step) ? readFileSync(step, 'utf8') : '' };
}

function failedAttempt(status) {
  const fixture = structuredClone(report);
  const spec = fixture.suites[0].specs[0].tests[0];
  spec.results = spec.results.filter(result => result.status === status);
  return { status: 1, report: fixture };
}
const assertion = failedAttempt('unexpected'), timeout = failedAttempt('timedOut');
const passed = { status: 0, report: { suites: [] } };
const noReport = { status: null };
for (const [name, attempts] of [
  ['first pass', [passed]], ['first assertion', [assertion]],
  ['timeout then pass', [timeout, passed]], ['timeout then assertion', [timeout, assertion]],
  ['timeout then no report', [timeout, noReport]], ['two timeouts', [timeout, timeout]],
  ['no report then pass', [noReport, passed]], ['mixed assertion and timeout', [{ status: 1, report }]],
]) {
  test('browser shard evidence: ' + name, t => {
    const { summary, step } = runShard(t, attempts);
    const last = attempts.at(-1);
    assert.deepEqual(summary, {
      attempt: attempts.length, failed: last !== passed, infrastructure: last === timeout || last === noReport,
      failures: collectFailures(last.report),
      ...(last === noReport ? { reportIssue: 'missing' } : {}),
      ...(attempts.length === 2 ? { firstAttempt: {
        failureCount: attempts[0] === timeout ? 1 : 0, infrastructure: true,
        ...(attempts[0] === noReport ? { reportIssue: 'missing' } : {}),
      } } : {}),
    });
    if (last === passed) assert.equal(step, '');
    if (last === noReport) assert.match(step, /No JSON test result/);
    if (last === assertion) assert.match(step, /toBeInViewport/);
    if (attempts[0] === timeout && last !== timeout) assert.doesNotMatch(step, /Timeout 30000ms/);
  });
}

test('an explicit Playwright output directory is preserved in both CLI forms', t => {
  for (const args of [['--output', 'custom output'], ['--output=custom output']]) {
    const { summary } = runShard(t, [timeout, passed], args);
    assert.equal(summary.attempt, 2);
    assert.equal(summary.failed, false);
  }
});

test('unreadable retry evidence and runner-only errors never repeat first-run details', t => {
  const privateMessage = '/tmp/synthetic-user/private.json';
  const first = structuredClone(timeout);
  first.report.suites[0].specs[0].tests[0].results[0].error.message = privateMessage;
  const corrupt = runShard(t, [first, { status: 1, raw: '{"suites":[' }]);
  assert.equal(corrupt.summary.reportIssue, 'unreadable');
  assert.deepEqual(corrupt.summary.failures, []);
  assert.match(corrupt.step, /No JSON test result/);
  const runner = runShard(t, [first, { status: 1, report: { suites: [], errors: [{ message: privateMessage }] } }]);
  assert.equal(runner.summary.reportIssue, undefined);
  assert.match(runner.step, /No failed test cases/);
  assert.doesNotMatch(JSON.stringify([corrupt, runner]), /synthetic-user/);
});

test('failureSummary de-duplicates repeated failures and stays bounded', () => {
  const failures = Array.from({ length: 30 }, (_, index) => ({ file: 'a.spec.mjs', line: 1, title: `case ${index % 2}`, project: 'chromium', message: `failure ${index % 2}`, infrastructure: false }));
  assert.equal(failureSummary(failures).length, 2);
});

test('commitRange tolerates a shallow checkout and honors the injected git command', () => {
  assert.deepEqual(commitRange('', 'abc'), []);
  assert.deepEqual(commitRange('abc', 'abc'), []);
  assert.deepEqual(commitRange('abc', 'def', () => ({ status: 128, stdout: '' })), []);
  assert.deepEqual(commitRange('abc', 'def', () => ({ status: 0, stdout: '1234567 fix CI\n7654321 improve tests\n' })), ['1234567 fix CI', '7654321 improve tests']);
});

test('deployment receipt keeps its verification layers', () => {
  const summary = renderDeploymentReceipt({ deployedCommit: 'def', verifiedFiles: 1000, changedFiles: 3, removedFiles: 0, restarted: true, bridgeReady: false, publicHealth: false }, 'abc', () => ({ status: 128, stdout: '' }));
  assert.match(summary, /校验 1000 个运行文件/);
  assert.match(summary, /重启后端：是/);
  assert.match(summary, /后端就绪慢/);
  assert.match(summary, /公网健康检查未过/);
  assert.doesNotMatch(summary, /累计包含/);
});
