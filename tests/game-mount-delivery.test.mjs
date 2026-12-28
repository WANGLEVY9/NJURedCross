import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { mkdtemp, mkdir, writeFile, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliCompressSync, gzipSync, constants as zlibConstants } from 'node:zlib';
import { createStaticHandler, createAssetVersion } from '../lib/http/static.js';

const PLAIN_JS = `const AVALON = '${'x'.repeat(600_000)}';\n`;
const META = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\'; style-src \'self\'; img-src data: blob:; font-src data:; connect-src \'none\'">';

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'nju-game-delivery-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, 'app'));
  await mkdir(join(dir, 'games', 'avalon'), { recursive: true });
  await mkdir(join(dir, 'games', 'boai'), { recursive: true });
  await writeFile(join(dir, 'index.html'), '<!doctype html><html lang="zh"><head></head><body></body></html>');
  await writeFile(join(dir, 'app', 'main.js'), 'export const value = 1;\n');
  await writeFile(join(dir, 'games', 'avalon', 'index.html'), `<!doctype html><html><head>${META}</head><body><script src="app.js"></script></body></html>`);
  await writeFile(join(dir, 'games', 'avalon', 'app.js'), PLAIN_JS);
  await writeFile(join(dir, 'games', 'avalon', 'app.js.br'), brotliCompressSync(PLAIN_JS, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 4 } }));
  await writeFile(join(dir, 'games', 'avalon', 'app.js.gz'), gzipSync(PLAIN_JS, { level: 4 }));
  // No sidecars: small files and missing sidecars must keep on-demand encoding.
  const css = '.hall{color:red}\n'.repeat(200);
  await writeFile(join(dir, 'games', 'avalon', 'app.css'), css);
  await writeFile(join(dir, 'games', 'boai', 'room.js'), 'export const room = 1;\n');
  const handler = createStaticHandler(dir, { assetVersion: createAssetVersion(dir, { ttlMs: 0 }) });
  const server = http.createServer((req, res) => handler(req, res, new URL(req.url, 'http://fixture')).catch(() => { res.statusCode = 500; res.end(); }));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  return { dir, base: `http://127.0.0.1:${server.address().port}` };
}

test('large game bundles serve publish-time sidecars with the avalon CSP scope', async t => {
  const { dir, base } = await fixture(t);
  for (const [encoding, suffix] of [['br', '.br'], ['gzip', '.gz']]) {
    const response = await fetch(base + '/games/avalon/app.js', { headers: { 'accept-encoding': encoding } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-encoding'), encoding);
    assert.equal(response.headers.get('vary'), 'Accept-Encoding');
    assert.equal(response.headers.get('cache-control'), 'no-cache');
    const csp = response.headers.get('content-security-policy');
    assert.match(csp, /frame-ancestors 'self'/);
    assert.match(csp, /font-src data:/);
    // fetch decodes transparently: the wire size must be the sidecar, the body the plain bundle.
    const sidecar = await readFile(join(dir, 'games', 'avalon', `app.js${suffix}`));
    assert.equal(Number(response.headers.get('content-length')), sidecar.length);
    assert.equal(await response.text(), PLAIN_JS);
  }
});

test('identity clients and missing sidecars fall back without breaking', async t => {
  const { base } = await fixture(t);
  const identity = await fetch(base + '/games/avalon/app.js', { headers: { 'accept-encoding': 'identity' } });
  assert.equal(identity.status, 200);
  assert.equal(identity.headers.get('content-encoding'), null);
  assert.equal(await identity.text(), PLAIN_JS);
  const css = await fetch(base + '/games/avalon/app.css', { headers: { 'accept-encoding': 'br' } });
  assert.equal(css.status, 200);
  assert.equal(css.headers.get('content-encoding'), 'br');
  assert.equal(await css.text(), '.hall{color:red}\n'.repeat(200));
});

test('game bundle revalidation stays a 304 and other mounts keep the site CSP', async t => {
  const { base } = await fixture(t);
  const first = await fetch(base + '/games/avalon/app.js', { headers: { 'accept-encoding': 'br' } });
  const etag = first.headers.get('etag');
  assert.ok(etag);
  const revalidated = await fetch(base + '/games/avalon/app.js', { headers: { 'accept-encoding': 'br', 'if-none-match': etag } });
  assert.equal(revalidated.status, 304);
  const shell = await fetch(base + '/games/avalon/index.html', { headers: { 'accept-encoding': 'identity' } });
  assert.match(shell.headers.get('content-security-policy'), /font-src data:/);
  const boai = await fetch(base + '/games/boai/room.js', { headers: { 'accept-encoding': 'identity' } });
  const csp = boai.headers.get('content-security-policy');
  assert.match(csp, /frame-ancestors 'self'/);
  assert.doesNotMatch(csp, /font-src data:/);
});