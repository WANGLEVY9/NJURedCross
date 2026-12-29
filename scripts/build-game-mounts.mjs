// 发布期把三个独立试玩包挂载进主站 /games/<id>/ 路径空间。
// 包内 html/js/css 使用绝对前缀（/assets /styles /app /shared /public /start.js），
// 这里统一重写到挂载前缀，避免与主站自身 /app /styles /assets 冲突。
// /api/ 前缀保留，交由平台中间件（同源+限流）处理联机房间。
import { cp, mkdir, readFile, writeFile, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { execFileSync, execSync } from 'node:child_process';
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
if (!existsSync(join(boaiMount, 'assets', 'map-preview.webp'))) throw new Error('Boai map preview missing');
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

// 艾瓦隆：网站单独构建，首屏无需等待牌桌、其他屏幕尺寸的图片与音频。
const avalonDir = join(root, 'packages', 'avalon-action');
const avalonOut = join(outRoot, 'avalon');
await mkdir(avalonOut, { recursive: true });
if (!existsSync(join(avalonDir, 'node_modules', 'esbuild'))) {
  // On Windows npm is a .cmd shim. Use a fixed command with no interpolated paths or arguments.
  execSync('npm ci --no-audit --no-fund', { cwd: avalonDir, stdio: 'inherit', windowsHide: true });
}
execFileSync(process.execPath, ['build.mjs', '--site'], { cwd: avalonDir, stdio: 'inherit' });
for (const name of await readdir(avalonOut)) {
  if (!/\.(js|css)$/.test(name)) continue;
  const plain = await readFile(join(avalonOut, name));
  await writeFile(join(avalonOut, `${name}.br`), brotliCompressSync(plain, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 5 } }));
  await writeFile(join(avalonOut, `${name}.gz`), gzipSync(plain, { level: 6 }));
}

console.log('Game mounts ready: boai, uno-campus, avalon');
