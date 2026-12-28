// 发布期把运行时按需打包的样式 bundle 落盘，供 nginx 直 serv /styles/ 使用。
// 原生壳的 app*.css / app-route-*.css 是虚拟文件；若发布包不含它们，直 serv 会 404。
import { writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { createWebAssets, ROUTE_STYLE_BUNDLE_PATHS } from '../lib/http/web-assets.js';

const publicDir = resolve(process.argv[2] || 'public');
const assets = createWebAssets(publicDir, { refreshIntervalMs: 0 });
const targets = [
  ['portal', 'critical'],
  ['portal', 'extra'],
  ['console', 'critical'],
  ['console', 'extra'],
  ...Object.keys(ROUTE_STYLE_BUNDLE_PATHS).map(key => ['portal', `route:${key}`]),
];
let written = 0;
for (const [surface, part] of targets) {
  const entry = await assets.bundle(surface, part);
  if (!entry) continue;
  const file = resolve(publicDir, '.' + entry.href);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, entry.body);
  written += 1;
}
console.log(`Emitted ${written} style bundles into ${publicDir}/styles`);