import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { posix } from 'node:path';

const read = file => readFileSync(file, 'utf8');
const sources = /\.(?:[mc]?[jt]sx?|css)$/;
const native = JSON.parse(read('web/native-inputs.json'));

// Cover static imports, re-exports, literal import() and CSS @imports. Follow
// native dependencies too: the shared entry may only re-export an entry point.
test('Next native build inputs cover application imports and their dependencies', () => {
  const files = new Set();
  function walk(directory) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const name = posix.join(directory, entry.name);
      if (entry.isDirectory()) {
        if (!entry.name.startsWith('.') && !['node_modules', 'release'].includes(entry.name)) walk(name);
      } else if (sources.test(entry.name)) files.add(name);
    }
  }
  walk('web');
  walk('packages/shared/src');
  for (const dir of native.directories) assert.ok(statSync(dir).isDirectory(), dir);
  for (const file of native.files) assert.ok(statSync(file).isFile(), file);
  const missing = new Set();
  for (const file of files) {
    const paths = read(file).matchAll(/(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|@import\s*)['"](\.{1,2}\/[^'"]+)['"]/g);
    for (const [, specifier] of paths) {
      const target = posix.join(posix.dirname(file), specifier);
      if (!target.startsWith('public/')) continue;
      if (!native.files.includes(target) && !native.directories.some(dir => target.startsWith(dir + '/'))) {
        missing.add(target);
      }
      if (sources.test(target)) files.add(target);
    }
  }
  assert.deepEqual([...missing], [], 'Update web/native-inputs.json when adding native imports');
});
