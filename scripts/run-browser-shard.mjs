// Run one Playwright shard and retry only infrastructure failures.
// Deterministic assertion failures are reported immediately with a JSON report
// so Quality gate can summarize the exact spec and error.
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { collectFailures, failureSummary, isInfrastructureError } from './ci-quality-report.mjs';

const args = process.argv.slice(2);
if (!args.length) {
  console.error('Usage: node scripts/run-browser-shard.mjs <playwright args...>');
  process.exit(2);
}

const directory = mkdtempSync(join(tmpdir(), 'njurc-browser-shard-'));
// Playwright clears its output directory before each run. Keep first-run traces
// in the existing artifact tree and respect an explicit caller-owned directory.
const retryOutput = args.some(arg => arg === '--output' || arg.startsWith('--output='))
  ? [] : ['--output=test-results/retry-2'];

function run(attempt) {
  // A launch failure on retry must not read the previous run's report.
  const reportPath = join(directory, `report-${attempt}.json`);
  const env = { ...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: reportPath };
  const output = attempt === 1 ? [] : retryOutput;
  const result = spawnSync('npx', ['playwright', 'test', ...args, ...output, '--reporter=json'], {
    stdio: 'inherit',
    env,
  });
  let report = null;
  let reportIssue;
  try {
    report = JSON.parse(readFileSync(reportPath, 'utf8'));
    if (!report) reportIssue = 'unreadable';
  } catch (error) {
    reportIssue = error.code === 'ENOENT' ? 'missing' : 'unreadable';
  }
  const failures = collectFailures(report);
  const infrastructure = result.status !== 0 && (
    !report ||
    Boolean(result.error) ||
    !failures.length ||
    failures.every(failure => failure.infrastructure) ||
    isInfrastructureError(report.errors)
  );
  console.log(`[browser-shard] attempt ${attempt}: status=${result.status}, failures=${failures.length}, infrastructure=${infrastructure ? 'yes' : 'no'}`);
  for (const line of failureSummary(failures)) console.log(`[browser-shard] ${line}`);
  return { attempt, status: result.status, failures, infrastructure, reportIssue };
}

let outcome = run(1);
let firstAttempt;
if (outcome.status !== 0 && outcome.infrastructure) {
  console.log('[browser-shard] infrastructure failure; retrying the shard once');
  firstAttempt = { failureCount: outcome.failures.length, infrastructure: outcome.infrastructure, reportIssue: outcome.reportIssue };
  outcome = run(2);
}

// Persist a compact machine-readable summary for the Quality gate job.
const evidencePath = resolve(process.env.BROWSER_SHARD_SUMMARY || 'test-results/browser-shard-summary.json');
mkdirSync(resolve(evidencePath, '..'), { recursive: true });
writeFileSync(evidencePath, JSON.stringify({
  attempt: outcome.attempt,
  firstAttempt,
  failed: outcome.status !== 0,
  infrastructure: outcome.infrastructure,
  reportIssue: outcome.reportIssue,
  failures: outcome.failures,
}, null, 2));
console.log(`[browser-shard] evidence: ${evidencePath}`);

if (process.env.GITHUB_STEP_SUMMARY && outcome.status !== 0) {
  const lines = ['### Browser shard failure', ...failureSummary(outcome.failures)];
  if (!outcome.failures.length) lines.push(outcome.reportIssue
    ? '- No JSON test result; check browser launch and runner logs.'
    : '- No failed test cases in the JSON report; check Playwright setup and runner logs.');
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`);
}

rmSync(directory, { recursive: true, force: true });
process.exitCode = outcome.status === 0 ? 0 : 1;
