// Read-only check of the deployed native service. A synthetic preview serves
// PNG fixtures and must not satisfy the WebP and conditional request checks.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { homeImageVariants } from '../lib/http/home-image-catalog.js';
import { MEDIA } from '../public/app/portal/media-manifest.js';

const origin = new URL(process.env.SMOKE_BASE_URL || 'http://127.0.0.1:3000').origin;
const request = (path, options) => fetch(origin + path, { redirect: 'error', signal: AbortSignal.timeout(12_000), ...options });
assert.equal(homeImageVariants.size, 10);
for (const [path, { source, size }] of homeImageVariants) {
  assert.ok(MEDIA[source.image].srcset.split(', ').includes(path + ' ' + size + 'w'), path);
  const res = await request(path);
  assert.equal(res.status, 200, path + ' returned ' + res.status);
  assert.equal(res.headers.get('content-type'), 'image/webp');
  assert.match(res.headers.get('cache-control'), /immutable/);
  const bytes = Buffer.from(await res.arrayBuffer());
  const tag = '"' + createHash('sha256').update(bytes).digest('hex') + '"';
  assert.equal(res.headers.get('etag'), tag, path);
  const image = sharp(bytes, { limitInputPixels: 2_000_000 });
  const { width, height, format } = await image.metadata();
  assert.deepEqual([width, height, format], [size, Math.round(size * source.height / source.width), 'webp'], path);
  await image.raw().toBuffer();
  const cached = await request(path, { headers: { 'If-None-Match': tag } });
  assert.equal(cached.status, 304, path);
  console.log(source.name, width + 'x' + height, bytes.length, 'bytes, cache OK');
}
