import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, stat } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { createStaticHandler, createAssetVersion } from '../lib/http/static.js';
import { createWebAssets } from '../lib/http/web-assets.js';

const style = '.test{color:red}\n'.repeat(128);
async function fixture(t, { missing = false } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'nju-static-snapshot-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, 'app'));
  await mkdir(join(dir, 'styles'));
  const path = file => join(dir, file);
  const quote = "'";
  await writeFile(path('app/main.js'), `export const lazy = () => import(${quote}./pages/uno.js${quote});\n` + '// pad\n'.repeat(256));
  await writeFile(path('logo.png'), 'test');
  await writeFile(path('index.html'), '<html><head><link rel="stylesheet" href="/styles/base.css">'
    + '<script src="/app/main.js"></script></head><body>' + 'padding'.repeat(250) + '</body></html>');
  if (!missing) await writeFile(path('styles/base.css'), style);
  const state = { current: '0000000000000001', scans: 0 };
  const handler = createStaticHandler(dir, { assetVersion: { current() { state.scans++; return state.current; } } });
  const get = async (url, encoding = 'identity', tag = '') => {
    const response = {};
    await handler({ headers: { 'accept-encoding': encoding, 'if-none-match': tag } }, {
      writeHead(status, headers) { Object.assign(response, { status, headers }); },
      end(body) { response.body = body; },
    }, new URL(url, 'http://fixture.invalid'));
    return response;
  };
  return { get, state, path, dir };
}

test('cold shell, bundle and file requests reuse one result per encoding and preserve negotiation', async t => {
  const { get } = await fixture(t);
  for (const path of ['/', '/styles/app.css', '/styles/base.css', '/app/main.js']) {
    const results = await Promise.all(Array.from({ length: 24 }, (_, i) => get(path, ['br', 'gzip', 'identity'][i % 3])));
    const [br, gzip, raw] = results;
    assert.equal(br.headers['Content-Encoding'], 'br');
    assert.equal(gzip.headers['Content-Encoding'], 'gzip');
    assert.equal(raw.headers['Content-Encoding'], undefined);
    assert.deepEqual(brotliDecompressSync(br.body), raw.body);
    assert.deepEqual(gunzipSync(gzip.body), raw.body);
    results.forEach((result, i) => {
      assert.equal(result.status, 200);
      assert.equal(result.headers.Vary, 'Accept-Encoding');
      assert.equal(result.headers['Cache-Control'], path === '/' ? 'no-store' : 'no-cache');
      assert.strictEqual(result.body, results[i % 3].body);
    });
  }
});

test('unversioned images and plain styles bypass release scans and still revalidate', async t => {
  const { state, get } = await fixture(t);
  for (const path of ['/logo.png', '/styles/base.css']) {
    const { headers } = await get(path);
    assert.equal(headers['Cache-Control'], 'no-cache');
    assert.equal((await get(path, 'br', headers.ETag)).status, 304);
  }
  assert.equal(state.scans, 0);
  assert.match((await get('/logo.png?v=' + state.current)).headers['Cache-Control'], /immutable/);
  assert.equal(state.scans, 1);
});

test('a new release revalidates unchanged rewritten JS and replaces the CSS link even inside the signature TTL', async t => {
  const { state, get, path } = await fixture(t);
  const old = await get('/app/main.js');
  const link = html => html.body.toString().match(/href="(\/styles\/app\.css\?v=[a-f0-9]+)"/)?.[1];
  const previous = link(await get('/'));
  assert.ok(previous);
  assert.ok(old.body.toString().includes('uno.js?v=' + state.current));
  assert.equal((await get('/app/main.js', 'br', old.headers.ETag)).status, 304);
  await writeFile(path('styles/base.css'), '.item{color:green}\n' + style);
  state.current = '0000000000000002';
  const next = link(await get('/'));
  assert.ok(next);
  assert.notEqual(next, previous);
  const nextBundle = await get(next);
  assert.match(nextBundle.body.toString(), /color:green/);
  assert.match(nextBundle.headers['Cache-Control'], /immutable/);
  assert.equal((await get(previous)).headers['Cache-Control'], 'no-cache');
  const current = await get('/app/main.js', 'identity', old.headers.ETag);
  assert.equal(current.status, 200);
  assert.notEqual(current.headers.ETag, old.headers.ETag);
  assert.ok(current.body.toString().includes('uno.js?v=' + state.current));
});

test('a missing sheet serves unbundled HTML temporarily and retries within the same release', async t => {
  const { path, get } = await fixture(t, { missing: true });
  const fallback = await get('/');
  assert.equal(fallback.status, 200);
  assert.match(fallback.body.toString(), /href="\/styles\/base\.css"/);
  await writeFile(path('styles/base.css'), style);
  const success = await get('/');
  assert.match(success.body.toString(), /href="\/styles\/app\.css\?v=/);
  assert.equal(success.headers['Cache-Control'], 'no-store');
});

test('parallel file metadata reads retain the original sorted release fingerprint', async t => {
  const { dir, path } = await fixture(t);
  await writeFile(path('app/a.mjs'), 'export default 1;');
  const rows = [];
  for (const name of ['app/a.mjs', 'app/main.js', 'styles/base.css', 'index.html']) {
    const info = await stat(path(name));
    rows.push(`${relative(dir, path(name))}:${info.size}:${info.mtimeMs}`);
  }
  const expected = createHash('sha256').update(rows.join('|')).digest('hex').slice(0, 16);
  const version = createAssetVersion(dir, { ttlMs: 0 });
  const results = await Promise.all(Array.from({ length: 24 }, () => version.current()));
  assert.deepEqual([...new Set(results)], [expected]);
});

const sharedLink = '<link rel="stylesheet" href="/styles/base.css">';
test('one build preserves repeated links, per-surface order and nested URLs across shared sheets', async t => {
  const { dir, path } = await fixture(t);
  await writeFile(path('styles/base.css'), '@import "part.css"; .shared{color:navy}');
  await writeFile(path('styles/part.css'), '.part{background:url(../image.svg)}');
  for (const name of ['portal', 'admin']) await writeFile(path(`styles/${name}.css`), `.${name}{color:red}`);
  await writeFile(path('index.html'), sharedLink
    + '<link rel="stylesheet" data-surface="portal" href="/styles/portal.css">'
    + '<link rel="stylesheet" data-surface="console" href="/styles/admin.css">' + sharedLink);
  const assets = createWebAssets(dir);
  const [portal, admin] = await Promise.all([assets.bundle('portal'), assets.bundle('console')]);
  assert.match(portal.body, /\.shared[\s\S]+\.portal[\s\S]+\.shared/);
  assert.match(admin.body, /\.shared[\s\S]+\.admin[\s\S]+\.shared/);
  assert.doesNotMatch(portal.body, /\.admin/);
  assert.doesNotMatch(admin.body, /\.portal/);
  for (const bundle of [portal, admin]) assert.equal(bundle.body.match(/url\("\/image\.svg"\)/g)?.length, 2);
});

test('shared sheets charge nested file counts per occurrence and every bundle has its own limit', async t => {
  const { dir, path } = await fixture(t);
  await writeFile(path('styles/base.css'), '@import "part.css";');
  await writeFile(path('styles/part.css'), '.part{color:navy}');
  await writeFile(path('index.html'), sharedLink.repeat(128));
  const assets = createWebAssets(dir, { refreshIntervalMs: 0 });
  for (const surface of ['portal', 'console']) {
    assert.equal((await assets.bundle(surface)).body.match(/\.part/g)?.length, 128);
  }
  await writeFile(path('index.html'), sharedLink.repeat(129));
  await assert.rejects(assets.bundle('portal'), /CSS import limit exceeded/);
  await writeFile(path('index.html'), sharedLink);
  assert.equal((await assets.bundle('console')).body.match(/\.part/g)?.length, 1);
});

test('reusing a top-level sheet cannot discount the bytes of its nested imports', async t => {
  const { dir, path } = await fixture(t);
  await writeFile(path('styles/base.css'), '@import "part.css";');
  await writeFile(path('styles/part.css'), '/*' + 'x'.repeat(100_000) + '*/');
  await writeFile(path('index.html'), sharedLink.repeat(80));
  await assert.rejects(createWebAssets(dir).bundle('portal'), /CSS import size limit exceeded/);
});
