/** Exercise controlled close requests using real React effects and the
 * production overlay store. All modules are from this local checkout. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import ts from 'typescript';

function bundle() {
  const require = createRequire(new URL('../../web/package.json', import.meta.url));
  const runtime = (name, file) => readFileSync(
    join(dirname(require.resolve(name + '/package.json')), 'cjs', file + '.production.js'), 'utf8',
  );
  const compile = file => ts.transpileModule(
    readFileSync(new URL('../../web/components/ui/overlay/' + file, import.meta.url), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
  ).outputText;
  const modules = {
    react: runtime('react', 'react'),
    scheduler: runtime('scheduler', 'scheduler'),
    'react-dom': runtime('react-dom', 'react-dom'),
    'react-dom/client': runtime('react-dom', 'react-dom-client'),
    '@/lib/motion': 'exports.prefersReducedMotion = () => true;',
    './store': compile('store.ts'),
    './bridge': compile('declarative.tsx'),
  };
  return 'const modules = globalThis.overlayFixture = {};' + Object.entries(modules).map(([id, code]) =>
    '((exports, require) => {' + code + '\n})(modules[' + JSON.stringify(id) + '] = {}, key => modules[key]);',
  ).join('\n');
}

export async function exerciseOverlayBridge(page, origin) {
  assert.equal(new URL(origin).hostname, '127.0.0.1');
  const url = origin + '/synthetic-overlay';
  await page.route(url, route => route.fulfill({ contentType: 'text/html', body: '<div id="root"></div>' }));
  await page.goto(url);
  await page.addScriptTag({ content: bundle() });
  const cases = await page.evaluate(async () => {
    const { react, 'react-dom/client': dom, './store': store, './bridge': components } = globalThis.overlayFixture;
    // Finish the actual passive effects, regardless of the engine's frame cadence.
    function Host({ kind, ready, props }) {
      react.useEffect(() => { ready(); }, [ready]);
      return react.createElement(components[kind], props);
    }
    const results = [];
    for (const name of ['Drawer', 'Sheet', 'Modal']) {
      const root = dom.createRoot(globalThis.document.getElementById('root'));
      const changes = [];
      let open = true;
      let allowed = false;
      let handle = null;
      let rendered;
      const render = () => new Promise(ready => {
        const permission = allowed;
        const props = {
          open, title: open ? '编辑' : '', children: open ? '未保存内容' : null, footer: open ? '保存' : null,
          beforeClose: open ? () => permission : null,
          onController: current => { handle = current; },
          onOpenChange: next => {
            changes.push(next);
            if (next !== open) { open = next; rendered = render(); }
          },
        };
        root.render(react.createElement(Host, { kind: name, props, ready }));
      });
      await render();
      const first = handle;
      open = false;
      await render();
      for (let i = 0; !changes.length && i < 60; i++) {
        await new Promise(resolve => globalThis.requestAnimationFrame(resolve));
      }
      await rendered;
      const entries = store.getOverlaySnapshot();
      const state = [open, first === handle, entries.length, entries[0]?.title, entries[0]?.body, entries[0]?.footer];
      allowed = true;
      await render();
      const closed = await handle?.close();
      await rendered;
      results.push({ name, state, closed, changes, remaining: store.getOverlaySnapshot().length });
      root.unmount();
    }
    return results;
  });
  for (const row of cases) {
    assert.deepEqual(row.state, [true, true, 1, '编辑', '未保存内容', '保存'], row.name);
    assert.equal(row.closed, true, row.name);
    assert.deepEqual(row.changes, [true, false], row.name);
    assert.equal(row.remaining, 0, row.name);
  }
}
