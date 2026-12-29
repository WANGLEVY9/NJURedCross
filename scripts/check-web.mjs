/**
 * Required gates for the Next.js sibling app under web/ (strangler migration).
 *
 * Anti-false-green contract: the native root checks (check-project,
 * check-esm-links, check-names, check-security, root eslint) filter by
 * .js/.mjs and explicitly EXCLUDE web/. This script is web/'s own gate and is
 * wired into the CI `web` job, which the Quality gate requires. It runs:
 *   1. npm ci in web/ (reproducible install from web/package-lock.json)
 *   2. packages/shared parity tests (the contract both surfaces read)
 *   3. next typegen, then tsc --noEmit (using web/'s own tools)
 *   4. npm run lint (web/'s own eslint config)
 *   5. npm run build (next build) and verifies the standalone release contract
 *
 * The install must precede the parity tests: some parity tests import web/
 * modules that resolve '@njuredcross/shared' through web/node_modules, which
 * only exists after npm ci on a fresh checkout.
 *
 * The shared tests run here rather than in the native `test:node` glob because
 * they import web-facing forwards; without this step a drifted forward would
 * pass every gate.
 *
 * Inert until web/package.json exists. Once web/ exists, missing scripts,
 * missing lockfile or a non-standalone build are HARD failures — never skips.
 *
 * Usage: node scripts/check-web.mjs   (npm run check:web)
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const web = resolve(root, 'web');

if (!existsSync(resolve(web, 'package.json'))) {
  console.log('web/ does not exist yet; Next sibling gates are inert. Native gates remain required.');
  process.exit(0);
}

const manifest = JSON.parse(readFileSync(resolve(web, 'package.json'), 'utf8'));
const problems = [];
for (const script of ['lint', 'build']) {
  if (!manifest.scripts?.[script]) problems.push(`web/package.json must define a "${script}" script (required gate).`);
}
if (!existsSync(resolve(web, 'package-lock.json'))) problems.push('web/package-lock.json is required for reproducible installs.');
const typescriptVersion = manifest.devDependencies?.typescript || manifest.dependencies?.typescript;
if (!typescriptVersion) problems.push('web/ must declare typescript so tsc --noEmit can run.');
if (problems.length) {
  for (const problem of problems) console.error(problem);
  process.exit(1);
}

const env = { ...process.env, NEXT_TELEMETRY_DISABLED: '1' };
function run(command, args, label, cwd = web) {
  console.log(`\n[check:web] ${label}`);
  const options = { cwd, env, stdio: 'inherit' };
  let result;
  if (process.platform === 'win32') {
    // .cmd shims need cmd.exe. Keep the checkout path in cwd, out of the
    // command line, and allow only the gate's fixed tools and simple flags.
    const tool = command === 'npm' ? command : relative(cwd, command);
    if (!/^(?:npm|node_modules\\\.bin\\[\w-]+\.cmd)$/.test(tool) || args.some(arg => !/^[\w-]+$/.test(arg))) {
      throw new Error(`Unsupported Windows web check: ${label}`);
    }
    result = spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/c', tool, ...args], options);
  } else {
    result = spawnSync(command, args, options);
  }
  if (result.status !== 0) {
    console.error(`[check:web] FAILED: ${label}`);
    process.exit(result.status ?? 1);
  }
}

run('npm', ['ci', '--no-audit', '--no-fund'], 'npm ci (web)');
run('npm', ['test'], 'packages/shared parity tests', resolve(root, 'packages', 'shared'));
// A clean checkout has no next-env.d.ts yet. Generate the route and static
// image types before the standalone type check, just as a local build does.
const next = resolve(web, 'node_modules', '.bin', process.platform === 'win32' ? 'next.cmd' : 'next');
run(next, ['typegen'], 'next typegen');
const tsc = resolve(web, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc');
run(tsc, ['--noEmit'], 'tsc --noEmit');
run('npm', ['run', 'lint'], 'web eslint');
run('npm', ['run', 'build'], 'next build');

// Release-packaging contract (scripts/package-release.py): the production
// receiver deploys the standalone server, so a build without it must fail here
// instead of silently producing a native-only release.
if (!existsSync(resolve(web, '.next', 'standalone', 'web', 'server.js'))) {
  console.error("[check:web] next build did not produce web/.next/standalone/web/server.js; set output: 'standalone' in the web next.config (release packaging contract).");
  process.exit(1);
}
if (!existsSync(resolve(web, '.next', 'static'))) {
  console.error('[check:web] next build produced no web/.next/static client assets.');
  process.exit(1);
}
console.log('\n[check:web] Next sibling gates passed: typecheck, lint, standalone build.');
