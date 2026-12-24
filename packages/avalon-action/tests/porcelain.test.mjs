// Keep the runtime profile, the two pieces of trim and the fallback sheet in sync.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { turnPawn, ivory, cinnabar } from '../src/model.js';

const mesh = turnPawn();
const [count, indices] = new Uint32Array(mesh, 0, 2);
const vertices = new DataView(mesh, 8, count * 16);
const faces = new Uint16Array(mesh, 8 + count * 16, indices);
const rows = Array.from({ length: count }, (_, i) => {
  const xyz = [0, 2, 4].map((a) => vertices.getInt16(16 * i + a, true));
  const normal = [6, 7, 8].map((a) => vertices.getInt8(16 * i + a) / 127);
  const [metal, rough, red, green, blue, flag] = [10, 11, 12, 13, 14, 15].map((a) =>
    vertices.getUint8(16 * i + a)
  );
  return {
    xyz,
    id: xyz.join(','),
    normal,
    radius: Math.hypot(...xyz.slice(0, 2)) / 7000,
    z: xyz[2] / 7000 + 2.448,
    metal,
    rough,
    red,
    green,
    blue,
    gold: flag === 0,
  };
});
test('高 1.511，半径 0.51，底部贴合原有桌面', () => {
  const close = (x, y) => assert.ok(Math.abs(x - y) < 0.00011, [x, y]);
  close(Math.max(...rows.map((r) => r.z)), 1.511);
  close(Math.min(...rows.map((r) => r.z)), 0);
  close(Math.max(...rows.map((r) => r.radius)), 0.51);
  assert.equal(mesh.byteLength, 8 + 16 * count + 2 * indices);
  assert.equal(indices % 3, 0);
  assert.ok(indices / 3 <= 5000);
  for (const r of rows) assert.ok(Math.abs(Math.hypot(...r.normal) - 1) < 0.008);
});
test('含两个独立金边，釉面和金属的法线及材质分开', () => {
  const bands = new Set();
  let last = -1;
  for (const r of rows.filter((r) => r.gold).sort((a, b) => a.z - b.z)) {
    if (r.z - last > 0.04) bands.add(r.z.toFixed(3));
    last = r.z;
    assert.ok(r.metal > 200 && r.red > r.green && r.green > r.blue);
  }
  assert.deepEqual([...bands], ['0.077', '0.707']);
  assert.ok(rows.filter((r) => !r.gold).every((r) => r.rough < 38 && r.metal < 20));
  assert.ok(ivory[0] > ivory[1] && ivory[1] > ivory[2]);
  assert.ok(cinnabar[0] > 10 * cinnabar[1]);
});
test('沿材质接缝合并同位置顶点后，所有边闭合、绕序一致，没有退化面', () => {
  const edge = new Map();
  for (let i = 0; i < faces.length; i += 3) {
    const f = Array.from(faces.subarray(i, i + 3), (n) => rows[n]);
    assert.ok(f.every((v) => v && v.gold === f[0].gold));
    const [a, b, c] = f.map((r) => r.xyz);
    const u = b.map((x, j) => x - a[j]),
      v = c.map((x, j) => x - a[j]);
    const cross = u.map((_, j) => u[(j + 1) % 3] * v[(j + 2) % 3] - u[(j + 2) % 3] * v[(j + 1) % 3]);
    assert.ok(Math.hypot(...cross) > 0);
    for (let k = 0; k < 3; k++) {
      const from = f[k].id,
        to = f[(k + 1) % 3].id;
      const key = [from, to].sort().join('|');
      const e = edge.get(key) || [0, 0];
      e[0]++;
      e[1] += from < to ? 1 : -1;
      edge.set(key, e);
    }
  }
  for (const [key, e] of edge) assert.deepEqual(e, [2, 0], key);
  assert.equal(new Set(rows.map((r) => r.id)).size - edge.size + indices / 3, 2);
});
test('实时棋子与备用棋子的源码和贴图版本一致', () => {
  const read = (name) => readFileSync(new URL('../' + name, import.meta.url));
  const manifest = JSON.parse(read('art/pawns-plain.json'));
  for (const [name, checksum] of Object.entries(manifest)) {
    const data = read(name);
    const contents = name.endsWith('.js') ? data.toString('utf8').replaceAll('\r\n', '\n') : data;
    assert.equal(createHash('sha256').update(contents).digest('hex'), checksum);
  }
  const image = read('art/pawns-plain.webp');
  assert.equal(image.toString('ascii', 8, 16), 'WEBPVP8X');
  assert.equal(image.readUIntLE(24, 3) + 1, 768);
  assert.equal(image.readUIntLE(27, 3) + 1, 384);
});
console.log({ vertices: count, triangles: indices / 3, bytes: mesh.byteLength });
