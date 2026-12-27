/** Portable syntax/import/documentation checks; never loads .env or application modules. */
import { readdir, readFile, stat } from 'node:fs/promises';
import { resolve, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile, spawnSync } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { promisify } from 'node:util';
const root = fileURLToPath(new URL('../', import.meta.url));
// Explicit, documented exclusion (not a silent filter gap): the Next sibling
// app under web/ is .ts/.tsx, which the .js/.mjs filter below cannot check.
// web/ is covered by its OWN required gates — scripts/check-web.mjs runs
// tsc --noEmit, the web eslint config and next build in the CI `web` job.
const EXCLUDED_DIRS = new Set(['web']);
async function files(directory) {
  const entries = await readdir(resolve(root, directory), { withFileTypes: true });
  const result = [];
  for (const entry of entries) {
    const path = `${directory}/${entry.name}`;
    // 发布期生成的游戏挂载自带独立模块图，由各自包测试与浏览器契约验证。
    if (path.startsWith('public/games/')) continue;
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name)) continue;
      result.push(...await files(path));
    } else result.push(path);
  }
  return result;
}
const sources = ['server.js', 'eslint.config.js', ...await files('lib'), ...await files('public'), ...await files('scripts'), ...await files('tests')]
  .filter(path => ['.js', '.mjs'].includes(extname(path)) && !path.startsWith('web/'));
// Keep Node's own syntax checker and never import application code. A small
// worker pool bounds child processes even on machines with many cores.
const checkSyntax = promisify(execFile);
async function checkSource(path) {
  const messages = [];
  try { await checkSyntax(process.execPath, ['--check', resolve(root, path)], { windowsHide: true }); }
  catch (error) { messages.push(`${path} ${error.stderr || error.message}`); }
  const source = await readFile(resolve(root, path), 'utf8');
  for (const match of source.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)['"](\.[^'"]+)['"]/g)) {
    try { await stat(resolve(dirname(resolve(root, path)), match[1])); }
    catch { messages.push(`${path}: unresolved relative import ${match[1]}`); }
  }
  return messages;
}
const results = new Array(sources.length);
let next = 0;
async function checkWorker() {
  while (next < sources.length) {
    const index = next++;
    results[index] = await checkSource(sources[index]);
  }
}
await Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, checkWorker));
// Emit in original source order so diagnostics stay reproducible.
let errors = 0;
for (const messages of results) {
  for (const message of messages) { console.error(message); errors++; }
}
const docs = [...(await readdir(root)).filter(path => path.endsWith('.md')), ...await files('docs'), ...await files('.github'), ...await files('lib'), ...await files('public'), ...await files('scripts'), ...await files('tests'), ...await files('reports')].filter(path => path.endsWith('.md') && !path.startsWith('web/'));
for (const path of docs) {
  const source = await readFile(resolve(root, path), 'utf8');
  for (const match of source.matchAll(/\]\(([^\s)]+)(?:\s+"[^"]*")?\)/g)) {
    const target = match[1].split('#')[0];
    if (!target || /^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
    try { await stat(resolve(dirname(resolve(root, path)), decodeURIComponent(target))); }
    catch { console.error(`${path}: broken local link ${target}`); errors++; }
  }
}
console.log(`Checked ${sources.length} JavaScript modules and ${docs.length} Markdown documents; ${errors} errors.`);
// Visibility, not silence: when the Next sibling exists, point at its own gates.
try {
  await stat(resolve(root, 'web/package.json'));
  console.log('web/ is excluded from native checks by design; its required gates run via npm run check:web (tsc --noEmit + web eslint + next build).');
} catch { /* web/ does not exist yet; native checks are the whole scope. */ }
const naming = spawnSync(process.execPath, [resolve(root, 'scripts/check-names.mjs')], { cwd: root, encoding: 'utf8' });
if (naming.status !== 0) {
  process.stderr.write(naming.stderr || naming.stdout || '');
  errors++;
}
process.exitCode = errors ? 1 : 0;
