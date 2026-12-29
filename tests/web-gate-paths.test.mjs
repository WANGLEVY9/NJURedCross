import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

test('web checks run local tools in a checkout with spaces and stop on a failed typecheck', t => {
  const root = mkdtempSync(join(tmpdir(), 'web gate '));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const web = join(root, 'web');
  const bin = join(web, 'node_modules', '.bin');
  for (const dir of [bin, join(root, 'scripts'), join(root, 'packages', 'shared'),
    join(web, '.next', 'standalone', 'web'), join(web, '.next', 'static')]) {
    mkdirSync(dir, { recursive: true });
  }
  const script = join(root, 'scripts', 'check-web.mjs');
  copyFileSync(new URL('../scripts/check-web.mjs', import.meta.url), script);
  writeFileSync(join(web, 'package.json'), JSON.stringify({ scripts: { lint: 'stub', build: 'stub' }, devDependencies: { typescript: 'stub' } }));
  writeFileSync(join(web, 'package-lock.json'), '{}');
  writeFileSync(join(web, '.next', 'standalone', 'web', 'server.js'), '');

  // Keep the test offline. Only these shims can be found on PATH.
  const windows = process.platform === 'win32';
  for (const name of ['npm', 'tsc', 'next']) {
    const code = name === 'tsc' ? (windows ? '%TYPECHECK_EXIT%' : '$TYPECHECK_EXIT') : '0';
    const text = windows
      ? `@echo stub-${name} %*\r\n@exit /b ${code}\r\n`
      : `#!/bin/sh\necho "stub-${name} $*"\nexit ${code}\n`;
    writeFileSync(join(bin, name + (windows ? '.cmd' : '')), text, { mode: 0o755 });
  }
  const run = exit => spawnSync(process.execPath, ['--throw-deprecation', script], {
    cwd: root, encoding: 'utf8',
    env: { PATH: bin, TYPECHECK_EXIT: String(exit), ...(windows ? {
      SystemRoot: process.env.SystemRoot, ComSpec: process.env.ComSpec, PATHEXT: '.CMD',
    } : {}) },
  });
  const ok = run(0);
  assert.equal(ok.status, 0, ok.stderr);
  for (const step of ['npm ci --no-audit --no-fund', 'npm test', 'tsc --noEmit', 'npm run lint', 'npm run build']) {
    assert.ok(ok.stdout.includes('stub-' + step), ok.stdout);
  }
  const failed = run(7);
  assert.equal(failed.status, 7, failed.stderr);
  assert.match(failed.stderr, /FAILED: tsc --noEmit/);
  assert.doesNotMatch(failed.stdout, /stub-npm run (lint|build)/);
});
