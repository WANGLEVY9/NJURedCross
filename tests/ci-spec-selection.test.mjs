import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/ci-select-specs.mjs', import.meta.url));

function select(files) {
  return new Promise((resolve, reject) => {
    const child = execFile(process.execPath, [script], (error, stdout) => {
      if (error) reject(error);
      else resolve(stdout.split('\n').map(line => line.trim()).filter(Boolean));
    });
    child.stdin.end(files.join('\n'));
  });
}

test('materials changes select the materials specs only', async () => {
  const specs = await select(['public/app/portal/pages/materials-borrow.js', 'lib/materials/production-workflow.js']);
  assert.ok(specs.length > 0);
  assert.ok(specs.every(spec => /tests\/browser\/(materials|reimbursement)/.test(spec)), specs.join(' '));
});

test('activity workflow changes select activity, workflow and events specs', async () => {
  const specs = await select(['lib/events/workflow.js', 'public/app/console/pages/activity-workspace-page.js']);
  assert.ok(specs.length > 0);
  assert.ok(specs.every(spec => /tests\/browser\/(activity|workflow|events|ordinary)/.test(spec)), specs.join(' '));
});

test('shared layers fall back to the full suite', async () => {
  for (const file of ['server.js', 'public/app/core/api.js', 'public/styles/tokens.css', 'public/index.html', '.github/workflows/ci.yml', 'scripts/run-browser-shard.mjs', 'scripts/ci-quality-report.mjs', 'scripts/check-browser-contracts.mjs']) {
    assert.deepEqual(await select([file]), [], `expected full suite for ${file}`);
  }
});

test('unmapped or oversized changes fall back to the full suite', async () => {
  assert.deepEqual(await select(['docs/OPERATIONS.md']), []);
  assert.deepEqual(await select(Array.from({ length: 60 }, (_, i) => `public/app/portal/pages/materials-${i}.js`)), []);
});

test('web shared foundations fall back to the full suite', async () => {
  for (const file of ['web/package.json', 'web/package-lock.json', 'web/next.config.ts', 'web/src/middleware.ts', 'web/src/app/layout.tsx', 'web/src/components/ui/button.tsx', 'web/src/lib/telemetry.ts', 'web/app/styles/tokens.css', 'web/public/robots.txt', 'packages/shared/src/index.js', 'scripts/check-web.mjs']) {
    assert.deepEqual(await select([file]), [], `expected full suite for ${file}`);
  }
  assert.deepEqual(await select(['web/src/lib/utils.ts', 'web/src/app/(portal)/materials/page.tsx']), [], 'shared foundation plus route must not prune');
});

test('web route changes select the matching native spec families', async () => {
  const materials = await select(['web/src/app/(portal)/materials/page.tsx']);
  assert.ok(materials.length > 0);
  assert.ok(materials.every(spec => /tests\/browser\/(materials|reimbursement)/.test(spec)), materials.join(' '));
  const events = await select(['web/src/app/(portal)/events/[id]/page.tsx']);
  assert.ok(events.length > 0);
  assert.ok(events.every(spec => /tests\/browser\/(activity|workflow|events|ordinary)/.test(spec)), events.join(' '));
  // 与原生 lib/identity 映射一致：login/session/auth 家族没有同名前缀的 spec，
  // 选择结果为空 = 调用方按全量处理（保守回退，而不是漏跑）。
  const auth = await select(['web/app/(auth)/login/page.tsx']);
  assert.deepEqual(auth, []);
  const home = await select(['web/app/(portal)/page.tsx']);
  assert.ok(home.length > 0);
  assert.ok(home.every(spec => /tests\/browser\/(home|plaza|experience)/.test(spec)), home.join(' '));
});
