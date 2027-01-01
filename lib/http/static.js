import { createHash } from 'node:crypto';
import { encodePublicText, preferredEncoding } from './compression.js';
import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { readFile, readdir, stat } from 'node:fs/promises';
import { extname, resolve, relative, sep, isAbsolute } from 'node:path';
import { json, securityHeaders } from './response.js';
import { mapConcurrent } from './map-concurrent.js';
import { gameAt, gameLoadingContent } from '../../public/app/portal/game-loading.js';
import {
  createWebAssets,
  STYLE_BUNDLE_PATH,
  CONSOLE_STYLE_BUNDLE_PATH,
  EXTRA_STYLE_BUNDLE_PATH,
  CONSOLE_EXTRA_STYLE_BUNDLE_PATH,
  ROUTE_STYLE_BUNDLE_PATHS,
} from './web-assets.js';

// Only the campus voice bank asks for a short prefix before downloading a full recording.
function voiceRange(value, size) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(value || '');
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return { start, end };
}

/** Native ESM is shipped unbundled. A delivery-time release token pins each
 * self-contained game leaf module, its stylesheet and its art for immutable
 * caching; the shell stays `no-store` and a deploy rotates the token. Scope is
 * deliberately small: many page modules are both statically and lazily imported,
 * so giving only one of those URLs a token would create two live module
 * instances and split state.
 */
const UNO_LAZY = /(\bimport\s*\(\s*)(['"])([^'"]*\/pages\/uno\.js)\2(\s*\))/g;
const SHELL_MODULE = /(["'])(\/app\/[^"']+?\.(?:js|mjs))\1/g;
const ENTRY_MODULES = new Set(['/app/main.js', '/app/boot.js', '/app/portal/events-fonts.js']);
const VERSIONED_MODULE_PREFIXES = [
  '/app/console/pages/special-registry-workspace.js',
  '/app/console/pages/special-registry-enable.js',
];
const UNO_PAGE = '/app/portal/pages/uno.js';
const UNO_HINTS = [
  UNO_PAGE,
  '/app/games/uno/engine.js',
  '/app/games/uno/ai.js',
  '/app/games/uno/client.js',
];
/** 气候哨兵与 UNO 同构：叶子页模块 + 规则引擎 + 数据表 + 独立样式表。 */
const CLIMATE_LAZY = /(\bimport\s*\(\s*)(['"])([^'"]*\/pages\/climate\.js)\2(\s*\))/g;
const CLIMATE_PAGE = '/app/portal/pages/climate.js';
const CLIMATE_HINTS = [
  CLIMATE_PAGE,
  '/app/games/climate/engine.js',
  '/app/games/climate/data.js',
];
const CLIMATE_STYLE = '/styles/climate.css';
const MAHJONG_LAZY = /(\bimport\s*\(\s*)(['"])([^'"]*\/pages\/mahjong\.js)\2(\s*\))/g;
const MAHJONG_PAGE = '/app/portal/pages/mahjong.js';
const VERSION_TTL_MS = 1000;

/** Only the game leaf module and static assets are versioned; shared modules keep one URL. */
export function versionablePath(path) {
  return ENTRY_MODULES.has(path) || path === UNO_PAGE || path === CLIMATE_PAGE || path === MAHJONG_PAGE
    || VERSIONED_MODULE_PREFIXES.includes(path)
    || path.startsWith('/assets/') || path.startsWith('/styles/');
}

function withVersion(path, version) {
  if (!version) return path;
  const hashAt = path.indexOf('#');
  const head = hashAt < 0 ? path : path.slice(0, hashAt);
  const tail = hashAt < 0 ? '' : path.slice(hashAt);
  return `${head}${head.includes('?') ? '&' : '?'}v=${version}${tail}`;
}

/** Pure helper, shared with release verification so delivered bytes stay auditable. */
export function rewriteModuleUrls(source, version) {
  const pin = (_all, prefix, quote, specifier, suffix) =>
    `${prefix}${quote}${withVersion(specifier, version)}${quote}${suffix}`;
  return source.replace(UNO_LAZY, pin).replace(CLIMATE_LAZY, pin).replace(MAHJONG_LAZY, pin);
}

async function frontendFiles(root) {
  const found = [];
  async function walk(dir) {
    let entries;
    try { entries = await readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
      const file = resolve(dir, entry.name);
      if (entry.isDirectory()) await walk(file);
      else if (/\.(?:js|mjs|css)$/.test(entry.name)) found.push(file);
    }
  }
  await walk(resolve(root, 'app'));
  await walk(resolve(root, 'styles'));
  found.push(resolve(root, 'index.html'));
  return found;
}

/** Any front-end source change produces a new token; stats are cached briefly. */
export function createAssetVersion(root, { ttlMs = VERSION_TTL_MS } = {}) {
  let value = '', checkedAt = Number.NEGATIVE_INFINITY, pending = null;
  return {
    async current() {
      if (value && Date.now() - checkedAt < ttlMs) return value;
      if (pending) return pending;
      pending = (async () => {
        // Keep sorted input order in the token while bounding filesystem work.
        const rows = await mapConcurrent(await frontendFiles(root), 8, async file => {
          try { const info = await stat(file); return `${relative(root, file)}:${info.size}:${info.mtimeMs}`; }
          catch { return null; } // A removed optional asset must not break the shell.
        });
        value = createHash('sha256').update(rows.filter(Boolean).join('|')).digest('hex').slice(0, 16);
        checkedAt = Date.now();
        return value;
      })().finally(() => { pending = null; });
      return pending;
    },
  };
}

async function versionedShell(html, version, publicDir, { uno, game } = {}) {
  const paths = [...new Set([...html.matchAll(SHELL_MODULE)].map(match => match[2]).filter(versionablePath))];
  const exists = new Map();
  await Promise.all(paths.map(async path => {
    try { exists.set(path, (await stat(resolve(publicDir, `.${path}`))).isFile()); }
    catch { exists.set(path, false); }
  }));
  let result = html.replace(SHELL_MODULE, (all, quote, path) =>
    exists.get(path) && versionablePath(path) ? `${quote}${withVersion(path, version)}${quote}` : all);
  if (!/data-asset-version=/.test(result)) {
    result = result.replace(/<html\b([^>]*)>/, (_all, attrs) => `<html${attrs} data-asset-version="${version}">`);
  }
  const hints = [];
  if (game) {
    // Replace the service splash before parsing so the browser never fetches
    // the unrelated activity photo, even with a stalled module graph.
    result = result.replace(/<main id="boot-screen"[^>]*>[\s\S]*?<\/main>/, () =>
      `<main id="boot-screen" class="game-loading" data-game="${game.id}" data-game-loading="1"
        aria-labelledby="boot-title" tabindex="-1">${gameLoadingContent(game, true, path => withVersion(path, version))}</main>`);
    hints.push(`<link rel="stylesheet" href="${withVersion('/styles/game-loading.css', version)}" data-game-loading-style data-boot-style />`);
  }
  if (uno) {
    hints.push(
      ...UNO_HINTS.map(path => `<link rel="modulepreload" href="${versionablePath(path) ? withVersion(path, version) : path}" />`),
      `<link rel="preload" as="style" href="${withVersion('/styles/uno.css', version)}" />`,
    );
  }
  if (game?.id === 'climate') {
    hints.push(
      ...CLIMATE_HINTS.map(path => `<link rel="modulepreload" href="${versionablePath(path) ? withVersion(path, version) : path}" />`),
      `<link rel="preload" as="style" href="${withVersion(CLIMATE_STYLE, version)}" />`,
    );
  }
  if (game?.id === 'mahjong') {
    hints.push(
      `<link rel="modulepreload" href="${withVersion(MAHJONG_PAGE, version)}" />`,
      `<link rel="preload" as="style" href="${withVersion('/styles/mahjong.css', version)}" />`,
    );
  }
  if (hints.length) result = result.replace('</head>', `${hints.join('')}</head>`);
  return result;
}

// Only deterministic public assets use this bounded cache. Share concurrent
// builds, then replace their promises with plain values. A failure is retryable
// and an evicted build must not reinsert itself or remove a newer generation.
function cachedAsset(cache, key, limit, build) {
  if (cache.has(key)) return cache.get(key);
  if (cache.size >= limit) cache.delete(cache.keys().next().value);
  const pending = Promise.resolve().then(build).then(value => {
    if (cache.get(key) === pending) cache.set(key, value);
    return value;
  }, error => {
    if (cache.get(key) === pending) cache.delete(key);
    throw error;
  });
  cache.set(key, pending);
  return pending;
}

/** Serve the public directory and fall back to the SPA shell for extensionless routes. */
export function createStaticHandler(directory, { assetVersion = createAssetVersion(directory) } = {}) {
  const publicDir = resolve(directory);
  const mimeTypes = {
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.wasm': 'application/wasm',
    '.html': 'text/html; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.wav': 'audio/wav',
    '.mp3': 'audio/mpeg',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
  };

  const assets = new Map();
  const webAssets = createWebAssets(publicDir);
  const bundles = new Map();
  const shells = new Map();
  // Only the platform's own bundle graph is rewritten. Static handlers for
  // third-party or synthetic directories keep serving their files verbatim.
  let moduleGraph = null;

  function hasModuleGraph() {
    moduleGraph ??= stat(resolve(publicDir, 'app/main.js')).then(info => info.isFile(), () => false)
      .then(exists => { moduleGraph = exists; return exists; });
    return moduleGraph;
  }

  function surfaceOf(pathname) {
    return pathname.startsWith('/console') || pathname.startsWith('/admin') ? 'console' : 'portal';
  }

  async function sendAppShell(req, res, url) {
    const surface = surfaceOf(url.pathname);
    const uno = url.pathname === '/games/uno';
    const game = gameAt(url.pathname);
    const release = await hasModuleGraph() ? await assetVersion.current() : '';
    // The shell is deterministic for a release; stat-ing every preload target
    // per request would add avoidable work to the one document we cannot cache.
    const key = `${surface}|${release}|${uno}|${game?.id || ''}`;
    const prepare = async html => ({
      html: release ? await versionedShell(html, release, publicDir, { uno, game }) : html,
      encodings: new Map(),
    });
    try {
      let shell;
      try {
        const build = async () => prepare((await webAssets.shell(surface, release)).html);
        shell = release ? await cachedAsset(shells, key, 8, build) : await build();
      } catch {
        // Serve original links during a failed build, without pinning that
        // fallback to this release once the filesystem recovers.
        shell = await prepare(await readFile(resolve(publicDir, 'index.html'), 'utf8'));
      }
      const encoded = await cachedAsset(shell.encodings, preferredEncoding(req), 3, () => encodePublicText(req, shell.html));
      res.writeHead(200, { ...securityHeaders(), ...encoded.headers, 'Content-Type': mimeTypes['.html'], 'Cache-Control': 'no-store' });
      res.end(encoded.body);
    } catch {
      json(res, 500, { ok: false, message: 'Application shell is missing' });
    }
  }

  /** The concatenated stylesheet. Only `/styles/app*.css?v=<current>` is immutable. */
  async function sendStyleBundle(req, res, url, surface, part = 'critical') {
    let entry;
    try {
      entry = await webAssets.bundle(surface, part);
    } catch {
      return json(res, 500, { ok: false, message: 'Application shell is missing' });
    }
    if (!entry) return json(res, 404, { ok: false, message: 'Unknown style bundle' });
    const { body, version } = entry;
    const etag = `W/"${version}"`;
    const cacheControl = url.searchParams.get('v') === version
      ? 'public, max-age=31536000, immutable'
      : 'no-cache';
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, { ...securityHeaders(), ETag: etag, Vary: 'Accept-Encoding', 'Cache-Control': cacheControl });
      return res.end();
    }
    const key = `${version}|${preferredEncoding(req)}`;
    const encoded = await cachedAsset(bundles, key, 16, () => encodePublicText(req, body));
    res.writeHead(200, {
      ...securityHeaders(),
      ...encoded.headers,
      'Content-Type': mimeTypes['.css'],
      'Cache-Control': cacheControl,
      ETag: etag,
    });
    res.end(encoded.body);
  }

  async function staticFile(req, res, url) {
    let requested;
    try {
      requested = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
    } catch {
      return json(res, 400, { ok: false, message: 'Malformed request path' });
    }
    if (requested.includes('\0')) return json(res, 400, { ok: false, message: 'Malformed request path' });
    // 独立游戏挂载：uno-campus 的 /public/ 别名到主站 public（shared 已物理落入挂载）。
    let aliasRoot = null;
    let aliasPath = requested;
    if (requested.startsWith('/games/uno-campus/public/')) {
      aliasRoot = publicDir;
      aliasPath = requested.slice('/games/uno-campus/public'.length);
    } else if (requested.startsWith('/public/')) {
      // 游戏包内相对路径逃逸到仓库 public/（ standalone 服务器曾映射该前缀）。
      aliasRoot = publicDir;
      aliasPath = requested.slice('/public'.length);
    } else if (requested.startsWith('/shared/')) {
      // 包内相对路径逃逸到仓库根 shared/（packages/shared，已物理落入 uno-campus 挂载）。
      aliasRoot = resolve(publicDir, 'games', 'uno-campus', 'shared');
      aliasPath = requested.slice('/shared'.length);
    } else if (requested.match(/^\/games\/(boai|uno-campus)\/app\/platform\/telemetry\.js$/)) {
      // 包内把主站 core/telemetry.js 以 platform/telemetry.js 之名引用。
      aliasRoot = publicDir;
      aliasPath = '/app/core/telemetry.js';
    }
    if (requested === STYLE_BUNDLE_PATH) return sendStyleBundle(req, res, url, 'portal', 'critical');
    if (requested === EXTRA_STYLE_BUNDLE_PATH) return sendStyleBundle(req, res, url, 'portal', 'extra');
    if (requested === CONSOLE_STYLE_BUNDLE_PATH) return sendStyleBundle(req, res, url, 'console', 'critical');
    if (requested === CONSOLE_EXTRA_STYLE_BUNDLE_PATH) return sendStyleBundle(req, res, url, 'console', 'extra');
    const routeStyle = Object.entries(ROUTE_STYLE_BUNDLE_PATHS).find(([, path]) => path === requested);
    if (routeStyle) return sendStyleBundle(req, res, url, 'portal', `route:${routeStyle[0]}`);
    // index.html is the application shell, not an ordinary asset: it must be
    // rewritten for delivery, so it never takes the plain file path.
    if (requested === '/index.html') return sendAppShell(req, res, url);
    const baseDir = aliasRoot || publicDir;
    const file = resolve(baseDir, `.${aliasPath}`);
    const relativePath = relative(baseDir, file);
    if (relativePath === '..' || relativePath.startsWith(`..${sep}`) || isAbsolute(relativePath)) return json(res, 403, { ok: false, message: 'Forbidden' });
    const extension = extname(file);
    // 游戏挂载页需被本站外壳同源嵌入，放宽 frame-ancestors 为 'self'（仅本站可框）。
    const isGameMount = requested.startsWith('/games/');
    const sendHeaders = () => {
      const base = securityHeaders();
      if (isGameMount) base['Content-Security-Policy'] = String(base['Content-Security-Policy']).replace("frame-ancestors 'none'", "frame-ancestors 'self'");
      // Voice is opt-in on the isolated table document. An embedding portal keeps
      // its stricter policy and cannot start recording on behalf of a player.
      if (requested === '/games/uno-campus/index.html') {
        base['Permissions-Policy'] = 'camera=(), microphone=(self), geolocation=()';
      }
      // 艾瓦隆样式内嵌 data: 字体；站点 CSP 无 font-src，default-src 'self' 会拦。
      if (requested.startsWith('/games/avalon/')) base['Content-Security-Policy'] += '; font-src data:';
      return base;
    };

    let info;
    try {
      info = await stat(file);
      if (!info.isFile()) throw new Error('not a file');
    } catch {
      // 游戏挂载缺少的基建模块（core/platform/ui/shared 等）回退主站 public 同后缀。
      const gameFallback = requested.match(/^\/games\/(boai|uno-campus)\/((app|shared|styles|assets)\/.*)$/);
      if (gameFallback) {
        const fallbackFile = resolve(publicDir, gameFallback[2]);
        try {
          const fallbackInfo = await stat(fallbackFile);
          if (fallbackInfo.isFile()) {
            const fallbackRelative = relative(publicDir, fallbackFile);
            if (!(fallbackRelative === '..' || fallbackRelative.startsWith(`..${sep}`) || isAbsolute(fallbackRelative))) {
              return staticFile(req, res, new URL(`/${gameFallback[2]}${url.search}`, url));
            }
          }
        } catch { /* fall through to shell/404 */ }
      }
      // Client-side routes such as /events/EVT-1 or /console/materials have no
      // file on disk: return the application shell so the router can take over.
      if (!extension) return sendAppShell(req, res, url);
      return json(res, 404, { ok: false, message: 'File not found' });
    }

    // Unversioned assets must revalidate. A matching release token pins the
    // whole front-end graph, so modules, styles and game art are immutable
    // until the next deploy changes the token in the no-store shell.
    let cacheControl = extension === '.html' ? 'no-store' : 'no-cache';
    let fontContents = null;
    const version = url.searchParams.get('v');
    const rewrite = ['.js', '.mjs'].includes(extension) && info.size <= 512_000;
    // Plain images, fonts and styles do not depend on the application graph.
    const release = (version || rewrite) && await hasModuleGraph() ? await assetVersion.current() : '';
    // A lazy import may change after deployment even if its source file did not.
    const revision = rewrite && release ? '-' + release : '';
    const etag = `W/"${info.size.toString(16)}-${info.mtimeMs.toString(16)}${revision}"`;
    const pinned = Boolean(release && version === release && requested !== '/index.html');
    if (pinned) cacheControl = 'public, max-age=31536000, immutable';
    else if (['.woff2', '.webp', '.jpg', '.jpeg', '.png'].includes(extension) && requested.startsWith('/assets/') && /^[a-f0-9]{64}$/.test(version || '')) {
      try {
        fontContents = await readFile(file);
        if (createHash('sha256').update(fontContents).digest('hex') === version) {
          cacheControl = 'public, max-age=31536000, immutable';
        }
      } catch {
        return json(res, 404, { ok: false, message: 'File not found' });
      }
    }
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, { ...sendHeaders(), ETag: etag, Vary:'Accept-Encoding', 'Cache-Control': cacheControl });
      return res.end();
    }

    // 艾瓦隆拆分后各个脚本均小于旧阈值，仍优先使用发布期的预压缩文件。
    if (requested.startsWith('/games/') && (info.size > 512_000 ||
        (requested.startsWith('/games/avalon/') && ['.js', '.css'].includes(extension)))) {
      const encoding = preferredEncoding(req);
      const sidecar = encoding === 'br' ? `${file}.br` : encoding === 'gzip' ? `${file}.gz` : null;
      if (sidecar) {
        try {
          const body = await readFile(sidecar);
          res.writeHead(200, {
            ...sendHeaders(),
            'Content-Type': mimeTypes[extension] || 'application/octet-stream',
            'Content-Encoding': encoding,
            'Content-Length': body.length,
            Vary: 'Accept-Encoding',
            'Cache-Control': cacheControl,
            ETag: etag,
            'Last-Modified': info.mtime.toUTCString(),
          });
          return res.end(body);
        } catch { /* 侧车缺失时回退按需压缩 */ }
      }
    }

    if ((req.method === 'GET' || req.method === 'HEAD') &&
        /^\/games\/uno-campus\/assets\/uno\/voice-(?:zh|en)\.wav$/.test(requested)) {
      const modified = info.mtime.toUTCString();
      const headers = { ...sendHeaders(), 'Content-Type': 'audio/wav', 'Accept-Ranges': 'bytes',
        'Last-Modified': modified, 'Cache-Control': cacheControl, ETag: etag };
      // Our weak ETag cannot be used for If-Range. A stale validator needs the whole file.
      const range = req.method === 'GET' && (!req.headers['if-range'] || req.headers['if-range'] === modified)
        ? voiceRange(req.headers.range, info.size) : null;
      if (range && range.start > range.end) {
        res.writeHead(416, { ...headers, 'Content-Range': 'bytes */' + info.size });
        return res.end();
      }
      if (range) headers['Content-Range'] = 'bytes ' + range.start + '-' + range.end + '/' + info.size;
      headers['Content-Length'] = range ? range.end - range.start + 1 : info.size;
      res.writeHead(range ? 206 : 200, headers);
      if (req.method === 'HEAD') return res.end();
      // A language switch can cancel the stream at any time. Close its file descriptor too.
      try { await pipeline(createReadStream(file, range || {}), res); }
      catch (error) { if (!res.destroyed) res.destroy(error); }
      return;
    }

    try {
      const compressible = ['.js', '.mjs', '.css', '.svg', '.html', '.json'].includes(extension);
      const build = async () => {
        let contents = fontContents || await readFile(file);
        // 大型游戏包是自包含构建，不含平台懒加载导入，跳过逐请求重写。
        if (release && rewrite) {
          const source = contents.toString('utf8');
          const rewritten = rewriteModuleUrls(source, release);
          if (rewritten !== source) contents = Buffer.from(rewritten);
        }
        return compressible ? encodePublicText(req, contents) : { body: contents, headers: {} };
      };
      const encoded = compressible && extension !== '.html' && info.size <= 512_000
        ? await cachedAsset(assets, `${file}|${preferredEncoding(req)}|${etag}`, 128, build)
        : await build();
      res.writeHead(200, {
        ...sendHeaders(),
        ...encoded.headers,
        'Content-Type': mimeTypes[extension] || 'application/octet-stream',
        'Cache-Control': cacheControl,
        ETag: etag,
        'Last-Modified': info.mtime.toUTCString(),
      });
      res.end(encoded.body);
    } catch {
      json(res, 404, { ok: false, message: 'File not found' });
    }
  }

  return staticFile;
}
