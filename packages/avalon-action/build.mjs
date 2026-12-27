// Default: one portable offline document. --site: the same game with on-demand assets.
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { extname } from 'node:path';
import { createHash } from 'node:crypto';

const root = new URL('./', import.meta.url);
const site = process.argv.includes('--site');
const output = new URL('../../public/games/avalon/', root);
if (site) mkdirSync(new URL('media/', output), { recursive: true });
function media(name, contents) {
  writeFileSync(new URL('media/' + name, output), contents);
  return '/games/avalon/media/' + name;
}
const read = (path) => readFileSync(new URL(path, root));
const text = (path) => read(path).toString('utf8').replaceAll('\r\n', '\n');
const sha = (value, format = 'hex') => createHash('sha256').update(value).digest(format);
const mime = { '.woff2': 'font/woff2', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg' };
function assetURL(path) {
  const type = mime[extname(path)];
  if (!type) throw new Error('未知资源格式 ' + path);
  // Keep the small subset fonts embedded per the site's font-src policy.
  if (site && type.startsWith('image/')) return media(path.split('/').at(-1), read(path));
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
  .concat(site ? [text('../../public/styles/remote-table.css'), text('src/online.css')] : [])
  .join('\n')
  .replace(
    /url\(['"]?\.\.\/art\/([a-z0-9.-]+)['"]?\)/g,
    (_, name) => "url('" + assetURL('art/' + name) + "')"
  );
const cssURLs = [...css.matchAll(/url\(\s*['"]?([^)'"]+)/gi)].map((match) => match[1]);
if (cssURLs.some((url) => !url.startsWith('data:') && !(site && url.startsWith('/games/avalon/media/'))) || /<\/style/i.test(css)) {
  throw new Error('样式引用了未打包的资源');
}

const emblem = assetURL('../../public/assets/nju-red-cross-emblem.jpg');
const images = { 'njurc.jpg': emblem, 'back.webp': assetURL('art/back.webp') };
for (const key of ['wide', 'folio', 'tall', 'hero', 'pawns']) {
  const name = key === 'pawns' ? 'pawns-plain' : key;
  images[key + '.webp'] = assetURL('art/' + name + '.webp');
}

const info = JSON.parse(text('audio/clips.json'));
const files = {};
for (const key of ['hall', 'table', 'tabletop']) {
  const name = key + (key === 'tabletop' ? '.wav' : '.mp3');
  const sound = read('audio/' + name);
  if (sha(sound) !== info[key].sha256) throw new Error('音频与播放区间表不匹配 ' + key);
  files[key] = site ? media(name, sound) : sound.toString('base64');
}

const app = await build({
  absWorkingDir: fileURLToPath(root),
  entryPoints: { app: 'src/start.js' },
  inject: site ? ['src/site-audio.js', 'src/site-room.js'] : [],
  bundle: true,
  platform: 'browser',
  charset: 'utf8',
  target: 'es2022',
  format: site ? 'esm' : 'iife',
  splitting: site,
  outdir: fileURLToPath(output),
  minify: true,
  write: false,
});
const entry = app.outputFiles.find((file) => file.path === fileURLToPath(new URL('app.js', output)));
const js = [
  'globalThis.AVALON_ASSETS=' + JSON.stringify(images) + ';',
  'globalThis.AVALON_SOUND=' + JSON.stringify(site ? { info, urls: files } : { info, files }) + ';',
  entry.text,
].join('\n');
if (/<\/script/i.test(js)) throw new Error('脚本包含 HTML 结束标签');
const policy = [
  "default-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  site ? "script-src 'self'" : "script-src 'sha256-" + sha(js, 'base64') + "'",
  site ? "style-src 'self'" : "style-src 'unsafe-inline'",
  site ? "img-src 'self' data: blob:" : 'img-src data: blob:',
  'font-src data:',
  site ? "connect-src 'self'" : "connect-src 'none'",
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
${site ? '<link data-avalon-style rel="stylesheet" href="/games/avalon/app.css">' : `<style data-avalon-style>${css}</style>`}
</head>
<body>
<noscript>请在浏览器中启用 JavaScript 后再打开游戏。</noscript>
${site ? '<script type="module" src="app.js"></script>' : `<script>${js}</script>`}
</body></html>
`;
if (site) {
  for (const file of app.outputFiles) {
    writeFileSync(file.path, file === entry ? js : file.contents);
  }
  writeFileSync(new URL('app.css', output), css);
  writeFileSync(new URL('index.html', output), html);
} else {
  writeFileSync(new URL('play.html', root), html);
  console.log('已生成 play.html', Buffer.byteLength(html), 'bytes', sha(html));
}
