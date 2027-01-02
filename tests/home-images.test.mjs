import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtemp, readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { createHomeImageHandler } from '../lib/http/home-images.js';
import { homeImageMedia, homeImageVariants, HOME_IMAGE_PREFIX } from '../lib/http/home-image-catalog.js';
import { observer, createObserver } from '../lib/observability.js';
import { HOME_CONTENT } from '../public/app/portal/home-content.js';
import { MEDIA } from '../public/app/portal/media-manifest.js';
import { telemetryRoute } from '../public/app/shared/telemetry-route.js';
import { portalLoopback } from './helpers/portal-loopback.mjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const jpeg = bytes => new Response(bytes, { headers: { 'Content-Type': 'image/jpeg' } });
const covers = [...homeImageVariants].filter(([, variant]) => variant.source.name === 'cover-1');
const [small, large] = covers.map(([path]) => path);

async function syntheticCover(t, reply, timeoutMs) {
  const bytes = await sharp({ create: { width: 900, height: 382, channels: 3, background: 'white' } }).jpeg().toBuffer();
  const variants = new Map(covers.map(([path, entry]) => [path, { ...entry, source: { ...entry.source, digest: hash(bytes) } }]));
  const serve = createHomeImageHandler({ variants, timeoutMs, fetchImpl: (url, options) => reply(bytes, url, options) });
  const server = createServer((req, res) => serve(req, res, new URL(req.url, 'http://localhost')));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  return (path, options) => fetch('http://127.0.0.1:' + server.address().port + path, options);
}

test('all active homepage images use the shared catalog and retain the original crops', () => {
  assert.equal(homeImageVariants.size, 10);
  for (const item of [...HOME_CONTENT.slides, ...HOME_CONTENT.volunteers]) {
    assert.ok(MEDIA[item.image]);
    if (item.image.startsWith('/assets/events-carousel/')) continue;
    assert.deepEqual(MEDIA[item.image], homeImageMedia[item.image]);
    assert.equal(MEDIA[item.image].cropped, Boolean(item.crop));
    for (const candidate of MEDIA[item.image].srcset.split(', ')) {
      const [path, width] = candidate.split(' ');
      const { source, size } = homeImageVariants.get(path);
      assert.equal(width, size + 'w');
      assert.equal(source.image, item.image);
      assert.equal(telemetryRoute(path + '?secret=example'), '/api/public/home-images/:id');
    }
  }
});

test('the live request middleware serves all four volunteer sizes without session or database reads', async t => {
  const get = await portalLoopback(t, () => assert.fail('image must not enter the account or table API'));
  const variants = [...homeImageVariants].filter(([, entry]) => !entry.source.crop);
  assert.equal(variants.length, 4);
  for (const [path, { size }] of variants) {
    const response = await get(path);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'image/webp');
    assert.match(response.headers.get('cache-control'), /immutable/);
    const bytes = Buffer.from(await response.arrayBuffer());
    const metadata = await sharp(bytes).metadata();
    assert.deepEqual([metadata.width, metadata.height, metadata.format], [size, Math.round(1066 * size / 1600), 'webp']);
    assert.equal(response.headers.get('etag'), '"' + hash(bytes) + '"');
    assert.equal((await get(path, { 'If-None-Match': response.headers.get('etag') })).status, 304);
  }
  assert.equal((await get(HOME_IMAGE_PREFIX + 'unknown')).status, 404);
});

test('only listed paths are rendered, two sizes share one verified download and HEAD has no body', async t => {
  let calls = 0;
  const get = await syntheticCover(t, (bytes, url, options) => {
    calls++;
    assert.equal(url.href, HOME_CONTENT.slides[0].image);
    assert.equal(options.redirect, 'error');
    return jpeg(bytes);
  });
  assert.equal((await get(small + '-other')).status, 404);
  assert.equal((await get(small, { method: 'POST' })).status, 405);
  assert.equal(calls, 0);
  const [a, b, c] = await Promise.all([get(small), get(large), get(small, { method: 'HEAD' })]);
  assert.equal(calls, 1);
  assert.equal(c.status, 200);
  assert.equal(c.headers.get('content-length'), a.headers.get('content-length'));
  assert.equal((await c.arrayBuffer()).byteLength, 0);
  for (const [response, width, height] of [[a, 480, 182], [b, 900, 342]]) {
    assert.equal(response.status, 200);
    const metadata = await sharp(Buffer.from(await response.arrayBuffer())).metadata();
    assert.deepEqual([metadata.width, metadata.height], [width, height]);
  }
});

test('timeouts, origin errors and invalid content never replace a valid cover or leak into telemetry', async t => {
  const records = [];
  const trace = createObserver({ sink: event => records.push(event) });
  t.mock.method(observer, 'dependency', trace.dependency);
  let calls = 0;
  const get = await syntheticCover(t, (bytes, _, { signal }) => {
    calls++;
    if (calls === 1) return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
    if (calls === 2) throw new Error('SECRET-DOWNLOAD');
    if (calls === 3) return new Response('SECRET-NOT-FOUND', { status: 404 });
    if (calls === 4) return jpeg(Buffer.alloc(512 * 1024 + 1));
    if (calls === 5) return jpeg('SECRET-WRONG-HASH');
    return jpeg(bytes);
  }, 50);
  for (let i = 0; i < 5; i++) {
    const res = await get(small);
    assert.equal(res.status, 503);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(await res.text(), '');
  }
  assert.equal((await get(small)).status, 200);
  assert.equal((await get(large)).status, 200);
  assert.equal(calls, 6);
  assert.ok(records.some(item => item.error === 'external_request_timeout'));
  assert.ok(records.some(item => item.service === 'external' && item.operation === 'headers' && item.status === 404));
  assert.ok(records.some(item => item.service === 'content' && item.operation === 'generate' && !item.error));
  assert.doesNotMatch(JSON.stringify(records), /SECRET|qpic|mmbiz|cover-1|wx_fmt/);
});

test('partial regeneration preserves unrelated plaza images and their manifest entries', async t => {
  const root = await mkdtemp(join(tmpdir(), 'njrc-home-media-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const manifest = join(root, 'public/app/portal/media-manifest.js');
  const out = join(root, 'public/assets/volunteers/optimized');
  await mkdir(join(root, 'public/app/portal'), { recursive: true });
  await mkdir(out, { recursive: true });
  const plaza = Object.entries(MEDIA).filter(([key]) => key.startsWith('/assets/plaza/'));
  assert.equal(plaza.length, 12);
  const other = join(out, new URL(plaza[0][1].src, 'https://local').pathname.split('/').at(-1));
  await writeFile(other, 'unrelated');
  const script = fileURLToPath(new URL('../scripts/build-public-media.mjs', import.meta.url));
  for (const args of [['--home-only'], ['--local-only', '--prune']]) {
    execFileSync(process.execPath, [script, ...args], { cwd: root });
    const written = await readFile(manifest, 'utf8');
    const data = JSON.parse(written.split('export const MEDIA = ')[1].trim().slice(0, -1));
    assert.deepEqual(data, MEDIA);
    assert.equal(await readFile(other, 'utf8'), 'unrelated');
  }
});
