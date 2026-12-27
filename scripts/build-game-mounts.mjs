// 发布期把三个独立试玩包挂载进主站 /games/<id>/ 路径空间。
// 包内 html/js/css 使用绝对前缀（/assets /styles /app /shared /public /start.js），
// 这里统一重写到挂载前缀，避免与主站自身 /app /styles /assets 冲突。
// /api/ 前缀保留，交由平台中间件（同源+限流）处理联机房间。
import { cp, mkdir, readFile, writeFile, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { brotliCompressSync, gzipSync, constants as zlibConstants } from 'node:zlib';

const root = resolve('.');
const outRoot = join(root, 'public', 'games');

async function walk(dir, base = dir, acc = []) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await walk(path, base, acc);
    else acc.push(path);
  }
  return acc;
}

function rewrite(text, prefix) {
  return text
    .replace(/(['"(])\/assets\//g, `$1${prefix}/assets/`)
    .replace(/(['"(])\/styles\//g, `$1${prefix}/styles/`)
    .replace(/(['"(])\/app\//g, `$1${prefix}/app/`)
    .replace(/(['"(])\/shared\//g, `$1${prefix}/shared/`)
    .replace(/(['"(])\/public\//g, `$1${prefix}/public/`)
    .replace(/(['"(])\/start\.js/g, `$1${prefix}/start.js`);
}

async function mountPackage(pkg, prefix, extraMounts = []) {
  const src = join(root, 'packages', pkg, 'public');
  const dest = join(outRoot, prefix);
  await mkdir(dest, { recursive: true });
  await cp(src, dest, { recursive: true });
  for (const file of await walk(dest)) {
    if (/\.(html|js|mjs|css)$/.test(file)) {
      const text = await readFile(file, 'utf8');
      const next = rewrite(text, `/games/${prefix}`);
      if (next !== text) await writeFile(file, next);
    }
  }
  for (const [from, to] of extraMounts) {
    const target = join(dest, to);
    await mkdir(resolve(target, '..'), { recursive: true });
    await cp(join(root, from), target, { recursive: true });
  }
  return dest;
}

await rm(outRoot, { recursive: true, force: true });
await mkdir(outRoot, { recursive: true });

// 博爱之城：静态资源 + 同屏试玩；联机走 /api/games/boai/。
const boaiMount = await mountPackage('boai-jinling', 'boai');
// The small board and the lobby share a single preview. Keep the original
// map available for detail views and for the standalone/offline package.
await sharp(join(boaiMount, 'assets', 'map.webp'))
  .resize({ width: 1200, withoutEnlargement: true }).webp({ quality: 87 })
  .toFile(join(boaiMount, 'assets', 'map-preview.webp'));
const boaiIndex = join(boaiMount, 'index.html');
const preload = '<link rel="preload" as="image" href="/games/boai/assets/map-preview.webp" data-boai-map>';
await writeFile(boaiIndex, (await readFile(boaiIndex, 'utf8')).replace('</head>', preload + '</head>'));
// 服务端房间与引擎 vendoring 进 lib/ 与 public/（发布运行时只含这两棵树）。
await mkdir(join(root, 'lib', 'games'), { recursive: true });
await cp(join(root, 'packages', 'boai-jinling', 'lib', 'games', 'boai-room.mjs'), join(root, 'lib', 'games', 'boai-room.js'));
await mkdir(join(root, 'public', 'app', 'games', 'boai'), { recursive: true });
await cp(join(root, 'packages', 'boai-jinling', 'public', 'app', 'games', 'boai'), join(root, 'public', 'app', 'games', 'boai'), { recursive: true });

// UNO 校园版：shared/src 物理落入挂载（public/ 由静态层别名到主站 public）。
await mountPackage('uno-campus', 'uno-campus');
await mkdir(join(outRoot, 'uno-campus', 'shared'), { recursive: true });
await cp(join(root, 'packages', 'shared', 'src'), join(outRoot, 'uno-campus', 'shared', 'src'), { recursive: true });

// 艾瓦隆：esbuild 产出单文件离线 HTML（资源内联），直接落盘。
const avalonDir = join(root, 'packages', 'avalon-action');
const avalonOut = join(outRoot, 'avalon');
await mkdir(avalonOut, { recursive: true });
if (!existsSync(join(avalonDir, 'node_modules', 'esbuild'))) {
  execFileSync('npm', ['ci', '--no-audit', '--no-fund'], { cwd: avalonDir, stdio: 'inherit' });
}
execFileSync(process.execPath, ['build.mjs'], { cwd: avalonDir, stdio: 'inherit' });
const source = join(avalonDir, 'play.html');
if (!existsSync(source)) throw new Error('avalon build output not found');
// 站点响应头 CSP 是 script-src/style-src 'self'，与包内 meta CSP 取交集后内联
// 脚本/样式会被拦截（整页空白）。发布期外置为同源文件，meta 同步改 'self'。
let html = (await readFile(source)).toString('utf8');
const style = html.match(/<style data-avalon-style>[\s\S]*?<\/style>/);
const script = html.match(/<script>[\s\S]*?<\/script>/);
if (!style || !script) throw new Error('avalon play.html layout changed');
await writeFile(join(avalonOut, 'app.css'), style[0].slice('<style data-avalon-style>'.length, -'</style>'.length));
await writeFile(join(avalonOut, 'app.js'), script[0].slice('<script>'.length, -'</script>'.length));
html = html
  .replace(style[0], '<link rel="stylesheet" href="app.css">')
  .replace(script[0], '<script src="app.js"></script>')
  .replace(/<meta http-equiv="Content-Security-Policy" content="[^"]*">/,
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; base-uri \'none\'; form-action \'none\'; script-src \'self\'; style-src \'self\'; img-src data: blob:; font-src data:; connect-src \'none\'">');
await writeFile(join(avalonOut, 'index.html'), html);
// 十几 MB 的包发布期预压缩，交付直读侧车，避免每请求重压。
for (const name of ['app.js', 'app.css']) {
  const plain = await readFile(join(avalonOut, name));
  await writeFile(join(avalonOut, `${name}.br`), brotliCompressSync(plain, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 5 } }));
  await writeFile(join(avalonOut, `${name}.gz`), gzipSync(plain, { level: 6 }));
}

console.log('Game mounts ready: boai, uno-campus, avalon');