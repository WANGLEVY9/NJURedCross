/**
 * Anti-false-green contracts for the strangler migration:
 * - root eslint parses root-level TS/TSX and explicitly ignores web/;
 * - native JS linting keeps its original parser/rules (no TS bleed-over);
 * - scripts/check-web.mjs is inert until web/ exists (then it is a hard gate,
 *   enforced by the CI `web` job and the Quality gate).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';

const root = fileURLToPath(new URL('../', import.meta.url));
const webExists = existsSync(new URL('../web/package.json', import.meta.url));

test('root eslint ignores web/ explicitly (web owns its lint gate)', async () => {
  // ESLint 10 resolves the nearest config per file, so web/eslint.config.mjs
  // would answer for web paths. Pin the ROOT config to assert its own contract:
  // web/** is a global ignore and native files stay lintable.
  const rootConfigFile = fileURLToPath(new URL('../eslint.config.js', import.meta.url));
  const rootConfig = (await import(new URL('../eslint.config.js', import.meta.url))).default;
  const globalIgnores = rootConfig.filter(entry => entry.ignores && !entry.files).flatMap(entry => entry.ignores);
  assert.ok(globalIgnores.includes('web/**'), 'root config must explicitly ignore web/**');
  const eslint = new ESLint({ cwd: root, overrideConfigFile: rootConfigFile });
  assert.equal(await eslint.isPathIgnored('web/src/app/page.tsx'), true);
  assert.equal(await eslint.isPathIgnored('web/next.config.ts'), true);
  assert.equal(await eslint.isPathIgnored('lib/http/response.js'), false);
});

test('root-level TypeScript/TSX is parsed and hook-checked, not silently skipped', async () => {
  const eslint = new ESLint({ cwd: root });
  const ts = await eslint.lintText('export const answer: number = 42;\n', { filePath: 'synthetic-gate-probe.ts' });
  assert.equal(ts[0].errorCount, 0, JSON.stringify(ts[0].messages));
  const tsx = await eslint.lintText(
    'export function Probe({ label }: { label: string }) { return <button type="button">{label}</button>; }\n',
    { filePath: 'synthetic-gate-probe.tsx' },
  );
  assert.equal(tsx[0].errorCount, 0, JSON.stringify(tsx[0].messages));
  const hookViolation = await eslint.lintText(
    'import { useEffect } from "react";\nexport function Probe() { if (Date.now() > 0) { useEffect(() => {}, []); } return null; }\n',
    { filePath: 'synthetic-gate-probe.tsx' },
  );
  assert.ok(hookViolation[0].messages.some(message => message.ruleId === 'react-hooks/rules-of-hooks'), 'rules-of-hooks must fire on root TSX');
});

test('native JavaScript linting keeps its original parser and rules', async () => {
  const eslint = new ESLint({ cwd: root });
  const native = await eslint.calculateConfigForFile('lib/http/response.js');
  assert.notEqual(native.languageOptions?.parser?.meta?.name, 'typescript-eslint/parser', 'native files must not acquire the TS parser');
  assert.ok(!Object.keys(native.rules || {}).some(rule => rule.startsWith('@typescript-eslint/')), 'native files must not acquire TS rules');
  const ts = await eslint.calculateConfigForFile('synthetic-gate-probe.ts');
  assert.equal(ts.languageOptions?.parser?.meta?.name, 'typescript-eslint/parser');
});

test('check-web is inert without web/ and a hard gate once web/ exists', { skip: webExists ? 'web/ exists; the CI web job runs the real gates' : false }, async () => {
  const script = fileURLToPath(new URL('../scripts/check-web.mjs', import.meta.url));
  const stdout = await new Promise((resolve, reject) => {
    execFile(process.execPath, [script], { cwd: root }, (error, out) => error ? reject(error) : resolve(out));
  });
  assert.match(stdout, /inert/);
});