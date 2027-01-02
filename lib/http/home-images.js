import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { observedFetch, observer } from '../observability.js';
import { runExternalRequest } from './external-request.js';
import { createReadCache } from './read-cache.js';
import { securityHeaders } from './response.js';
import { HOME_WEBP, homeImageVariants } from './home-image-catalog.js';

const volunteer = new URL('../../public/assets/volunteers/volunteer-03.jpg', import.meta.url);
const maxBytes = 512 * 1024;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

async function coverBytes(source, signal, fetchImpl) {
  const url = new URL(source.image);
  if (url.origin !== 'https://mmbiz.qpic.cn' || !url.pathname.startsWith('/mmbiz_jpg/')) {
    throw new Error('Unknown image source');
  }
  const response = await observedFetch('external', fetchImpl, url, { signal, redirect: 'error' });
  if (response.status !== 200 || !/^image\/jpeg\b/i.test(response.headers.get('content-type')) ||
      Number(response.headers.get('content-length')) > maxBytes) {
    await response.body?.cancel();
    throw new Error('Unexpected cover response');
  }
  let length = 0;
  const chunks = [];
  for await (const chunk of response.body) {
    length += chunk.length;
    if (length > maxBytes) throw new Error('Cover too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, length);
}

function verified(bytes, source) {
  if (hash(bytes) !== source.digest) throw new Error('Unexpected image content');
  return bytes;
}

async function render(bytes, { source, size }) {
  const image = sharp(bytes, { limitInputPixels: 2_000_000, failOn: 'warning' }).timeout({ seconds: 3 }).rotate();
  const crop = source.crop;
  if (crop) image.extract({ left: crop.x, top: crop.y, width: crop.width, height: crop.height });
  const body = await image.resize({ width: size, withoutEnlargement: true }).webp(HOME_WEBP).toBuffer();
  return { body, etag: '"' + hash(body) + '"' };
}

// Fixed keys only. Concurrent reads share one download per cover and one
// encode per size. Neither originals nor generated photos enter Git or disk.
export function createHomeImageHandler({ fetchImpl = fetch, timeoutMs = 3000, variants = homeImageVariants } = {}) {
  const originals = createReadCache({ maxEntries: 4, ttlMs: 86_400_000 });
  const images = createReadCache({ maxEntries: 10, ttlMs: 86_400_000 });
  const load = source => originals.get(source.digest, () => source.crop
    ? runExternalRequest(async signal => verified(await coverBytes(source, signal, fetchImpl), source), { timeoutMs })
    : observer.dependency('content', 'read', async () => verified(await readFile(volunteer), source)));

  return async function homeImage(req, res, url) {
    const error = (status, extra) => {
      res.writeHead(status, { ...securityHeaders(), 'Cache-Control': 'no-store', ...extra });
      res.end();
    };
    const variant = variants.get(url.pathname);
    if (!variant) return error(404);
    if (req.method !== 'GET' && req.method !== 'HEAD') return error(405, { Allow: 'GET, HEAD' });
    let image;
    try {
      image = await images.get(url.pathname, async () => {
        const bytes = await load(variant.source);
        return observer.dependency('content', 'generate', () => render(bytes, variant));
      });
    } catch {
      if (!res.destroyed && !res.headersSent) return error(503, { 'Retry-After': '10' });
      return;
    }
    if (res.destroyed || res.headersSent) return;
    const headers = { ...securityHeaders(), 'Content-Type': 'image/webp',
      'Cache-Control': 'public, max-age=31536000, immutable', ETag: image.etag };
    if (req.headers['if-none-match'] === image.etag) {
      res.writeHead(304, headers);
      return res.end();
    }
    res.writeHead(200, { ...headers, 'Content-Length': image.body.length });
    res.end(req.method === 'HEAD' ? undefined : image.body);
  };
}

export const homeImage = createHomeImageHandler();
