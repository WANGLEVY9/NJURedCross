import test from 'node:test';
import assert from 'node:assert/strict';
import { processAvatar, AVATAR_SIZE } from '../lib/account-avatar.js';
import sharp from 'sharp';

test('avatar upload is normalised to a small square webp', async () => {
  const source = await sharp({ create: { width: 600, height: 300, channels: 3, background: '#b91c37' } }).png().toBuffer();
  const file = new File([source], 'avatar.png', { type: 'image/png' });
  const result = await processAvatar(file);
  const meta = await sharp(result.buffer).metadata();
  assert.equal(meta.format, 'webp');
  assert.equal(meta.width, AVATAR_SIZE);
  assert.equal(meta.height, AVATAR_SIZE);
  assert.match(result.key, /^[a-f0-9]{64}$/);
});

test('avatar upload rejects non-images', async () => {
  const file = new File([Buffer.from('not an image')], 'avatar.txt', { type: 'text/plain' });
  await assert.rejects(() => processAvatar(file), error => error.code === 'avatar_type');
});
