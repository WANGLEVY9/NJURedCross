import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import sharp from 'sharp';

const names = ['welcome', 'events', 'status', 'borrow', 'games'];
const layers = Promise.all(names.map(async name => {
  const asset = new URL('../web/components/portal/illustrations/guide-' + name + '.webp', import.meta.url);
  const { data, info } = await sharp(await readFile(asset)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { name, data, width: info.width, height: info.height };
}));

test('all five guide illustrations have the same square stage with clear outside edges', async () => {
  for (const { name, data, width, height } of await layers) {
    assert.deepEqual([width, height], [896, 896], name);
    const alpha = (x, y) => data[4 * (y * width + x) + 3];
    for (let i = 0; i < width; i++) {
      assert.equal(alpha(i, 0) + alpha(i, height - 1) + alpha(0, i) + alpha(width - 1, i), 0, name);
    }
  }
});

test('the comb, eyes, cheek line, bow and feet are registered in the decoded images', async () => {
  const [base, ...others] = await layers;
  for (const pose of others) {
    function compare(left, top, right, bottom) {
      let pixels = 0;
      for (let y = top; y < bottom; y++) {
        const from = (y * base.width + left) * 4;
        const end = (y * base.width + right) * 4;
        // Lossless WebP can discard RGB inside fully transparent pixels.
        for (let i = from; i < end; i += 4) {
          if (base.data[i + 3] === 0 && pose.data[i + 3] === 0) continue;
          assert.equal(base.data.readUInt32LE(i), pose.data.readUInt32LE(i),
            pose.name + ' changed a fixed contour at row ' + y);
          pixels++;
        }
      }
      assert.ok(pixels > 200, 'The reference region must contain artwork');
    }
    compare(322, 38, 621, 243);
    compare(209, 244, 615, 311);
    if (pose.name !== 'games') compare(298, 317, 575, 417);
    compare(239, 420, 628, 477);
    compare(333, 497, 549, 543);
    compare(144, 754, 699, 850);
  }
});
