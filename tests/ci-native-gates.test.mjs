import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, copyFile, rm, writeFile } from 'node:fs/promises';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';

test('native CI keeps every static check in a single blocking npm run check step', async () => {
  const { scripts } = JSON.parse(await readFile(new URL('../package.json', import.meta.url)));
  const ci = (await readFile(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8')).replaceAll('\r\n', '\n');
  const verify = ci.match(/^ {2}verify:\n([\s\S]+?)(?=^ {2}[\w-]+:\n)/m)?.[1].replace(/^ *#.*$/gm, '');
  assert.ok(verify);
  assert.doesNotMatch(verify, /^ {4}(?:if|continue-on-error):/m);
  const steps = verify.split(/^ {6}- /m).slice(1);
  for (const command of ['npm run check', 'node --test tests/observability.test.mjs']) {
    const run = steps.filter(step => step.split('\n').some(line => line.trim() === 'run: ' + command));
    assert.equal(run.length, 1, command);
    assert.doesNotMatch(run[0], /^\s*(?:if|continue-on-error):/m, command);
  }
  for (const step of ['node scripts/check-project.mjs', 'npm run check:links', 'npm run check:security', 'node scripts/check-telemetry-boundaries.mjs']) {
    assert.equal(scripts.check.split('&&').filter(command => command.trim() === step).length, 1);
    assert.ok(!verify.includes(step), step);
  }
});

test('the bounded syntax checker reports all failures in order, including links, and still enforces naming', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'native check '));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const name of ['lib', 'public', 'scripts', 'tests', 'docs', 'reports', '.github']) await mkdir(join(dir, name));
  await copyFile(new URL('../scripts/check-project.mjs', import.meta.url), join(dir, 'scripts/check-project.mjs'));
  const put = (name, text) => writeFile(join(dir, name), text);
  await put('scripts/check-names.mjs', '');
  await put('server.js', 'throw new Error("must not be evaluated")');
  await put('eslint.config.js', '');
  for (let i = 0; i < 12; i++) await put('lib/unit-' + i + '.mjs', 'export const ok = true;\n');
  const options = { cwd: dir, encoding: 'utf8', windowsHide: true };
  const args = ['scripts/check-project.mjs'];
  assert.match(execFileSync(process.execPath, args, options), /Checked 16 JavaScript modules and 0 Markdown documents; 0 errors/);
  // Observe real syntax subprocesses only in this fixture. A naming error
  // alone must block the gate, even when every module and link is valid.
  await put('probe.cjs', `
    const cp = require('node:child_process'), run = cp.execFile;
    let active = 0, peak = 0, count = 0;
    cp.execFile = (...args) => {
      const child = run(...args);
      if (args[1].includes('--check')) {
        count++;
        peak = Math.max(peak, ++active);
        child.once('close', () => active--);
      }
      return child;
    };
    require('node:module').syncBuiltinESMExports();
    process.once('beforeExit', () => console.log('syntax pool', count, peak));
  `);
  await put('scripts/check-names.mjs', 'console.error("naming failed");process.exitCode = 1;');
  const naming = spawnSync(process.execPath, ['--require', './probe.cjs', ...args], options);
  assert.equal(naming.status, 1);
  assert.match(naming.stderr, /naming failed/);
  assert.equal(naming.stdout.trimEnd().split('\n').at(-1), 'syntax pool 16 ' + Math.min(4, availableParallelism()));
  await put('server.js', 'const invalid =');
  await put('eslint.config.js', 'const alsoInvalid =');
  await put('lib/unit-0.mjs', 'im' + 'port "./absent.mjs";\n');
  await put('docs/index.md', '[missing](absent.md)');
  await put('scripts/check-names.mjs', '');
  const failed = spawnSync(process.execPath, args, options);
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /server\.js[\s\S]+eslint\.config\.js[\s\S]+unresolved relative import[\s\S]+broken local link/);
  assert.match(failed.stdout, /Checked 16 JavaScript modules and 1 Markdown documents; 4 errors/);
});
