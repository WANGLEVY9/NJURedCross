// Produce one portable, offline HTML document. No servers or remote assets.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { extname } from 'node:path';
import { createHash } from 'node:crypto';

const root = new URL('./', import.meta.url);
const read = (path) => readFileSync(new URL(path, root));
const text = (path) => read(path).toString('utf8').replaceAll('\r\n', '\n');
const sha = (value, format = 'hex') => createHash('sha256').update(value).digest(format);
const mime = { '.woff2': 'font/woff2', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg' };
function dataURI(path) {
  const type = mime[extname(path)];
  if (!type) throw new Error('未知资源格式 ' + path);
  return 'data:' + type + ';base64,' + read(path).toString('base64');
}

// An outdated still would give the no-WebGL table a different pawn shape.
for (const [name, hash] of Object.entries(JSON.parse(text('art/pawns-plain.json')))) {
  if (sha(name.endsWith('.js') ? text(name) : read(name)) !== hash) {
    throw new Error('请核对普通棋子的材质与备用图 ' + name);
  }
}
const styles = [
  'base',
  'panels',
  'room',
  'foyer',
  'cabinet',
  'compact',
  'sheets',
  'window',
  'relief',
  'audio',
];
const css = styles
  .map((name) => text('src/' + name + '.css'))
  .join('\n')
  .replace(
    /url\(['"]?\.\.\/art\/([a-z0-9.-]+)['"]?\)/g,
    (_, name) => "url('" + dataURI('art/' + name) + "')"
  );
if (/url\(\s*['"]?(?!['"]?data:)/i.test(css) || /<\/style/i.test(css)) {
  throw new Error('样式引用了未打包的资源');
}

const emblem = dataURI('../../public/assets/nju-red-cross-emblem.jpg');
const images = { 'njurc.jpg': emblem, 'back.webp': dataURI('art/back.webp') };
for (const key of ['wide', 'folio', 'tall', 'hero', 'pawns']) {
  const name = key === 'pawns' ? 'pawns-plain' : key;
  images[key + '.webp'] = dataURI('art/' + name + '.webp');
}

const info = JSON.parse(text('audio/clips.json'));
const files = {};
for (const key of ['hall', 'table', 'tabletop']) {
  const sound = read('audio/' + key + (key === 'tabletop' ? '.wav' : '.mp3'));
  if (sha(sound) !== info[key].sha256) throw new Error('音频与播放区间表不匹配 ' + key);
  files[key] = sound.toString('base64');
}

const app = await build({
  absWorkingDir: fileURLToPath(root),
  entryPoints: ['src/start.js'],
  bundle: true,
  platform: 'browser',
  charset: 'utf8',
  target: 'es2022',
  format: 'iife',
  minify: true,
  write: false,
});
const js = [
  'globalThis.AVALON_ASSETS=' + JSON.stringify(images) + ';',
  'globalThis.AVALON_SOUND=' + JSON.stringify({ info, files }) + ';',
  app.outputFiles[0].text,
].join('\n');
if (/<\/script/i.test(js)) throw new Error('脚本包含 HTML 结束标签');
const policy = [
  "default-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "script-src 'sha256-" + sha(js, 'base64') + "'",
  "style-src 'unsafe-inline'",
  'img-src data: blob:',
  'font-src data:',
  "connect-src 'none'",
].join('; ');
const html = `<!doctype html>
<html lang="zh-CN" data-avalon-host>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#193b2e">
<title>艾瓦隆：行动 · 南京大学红十字会</title>
<link rel="icon" href="${emblem}">
<style data-avalon-style>${css}</style>
</head>
<body>
<noscript>请在浏览器中启用 JavaScript 后再打开游戏。</noscript>
<script>${js}</script>
</body></html>
`;
writeFileSync(new URL('play.html', root), html);
console.log('已生成 play.html', Buffer.byteLength(html), 'bytes', sha(html));
