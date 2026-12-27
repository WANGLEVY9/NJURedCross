import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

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
  assert.match(deploy, /git ls-remote origin refs\/heads\/main/);
  assert.match(deploy, /name: Deploy and verify production\n {8}if: steps\.current\.outputs\.deploy == 'true'/);
});

test('the independent release workflow remains manual and shares the production lock', async () => {
  const manual = await workflow('deploy.yml');
  assert.equal(manual.match(/^on:\n((?: +.*\n)+)/m)?.[1].trim(), 'workflow_dispatch:');
  assert.match(manual, /^ {4}if: github\.event_name == 'workflow_dispatch'$/m);
  assert.match(manual, /^concurrency:\n {2}group: njuredcross-production\n {2}cancel-in-progress: false$/m);
  assert.doesNotMatch(manual, /steps\.current\.outputs\.deploy/);
  assert.match(manual, /name: Deploy and verify production\n {8}id: publish/);
  assert.match(manual, /steps\.publish\.outcome == 'success' \|\| steps\.publish\.outcome == 'failure'/);
  assert.match(manual, /node scripts\/ci-quality-report\.mjs receipt/);
  assert.match(manual, /name: production-deployment-receipt/);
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
