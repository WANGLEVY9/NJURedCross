import { readFile, readdir, realpath, stat } from 'node:fs/promises';
import { resolve, relative, isAbsolute, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { mapConcurrent } from './map-concurrent.js';
import { PLAZA_GAMES } from '../../public/app/portal/plaza-games.js';

/**
 * Delivery-time front-end assembly.
 *
 * The index shell declares one stylesheet per feature surface, which means the
 * browser must complete ~20 round trips before first paint. On the links this
 * platform serves (hundreds of milliseconds of round trip each) that dominates
 * load time, so the shell is rewritten at delivery time to a single concatenated
 * stylesheet. `public/index.html` stays the single source of truth — the ordered
 * list is read from it, never duplicated here.
 */

const STYLE_TAG = /<link\b[^>]*\brel="stylesheet"[^>]*>/g;
const STYLES_PREFIX = '/styles/';

export const STYLE_BUNDLE_PATH = '/styles/app.css';
/** The console ships its own bundle so management never pays for portal visuals. */
export const CONSOLE_STYLE_BUNDLE_PATH = '/styles/app-console.css';
/**
 * 布局所必需的那几张表单独成包，其余（主题装饰、日历、发现页、活动广场等）
 * 作为增强包后台加载。首屏因此只下载关键 CSS，慢链路上不再被装饰样式拖住。
 */
export const EXTRA_STYLE_BUNDLE_PATH = '/styles/app-extra.css';
export const CONSOLE_EXTRA_STYLE_BUNDLE_PATH = '/styles/app-console-extra.css';

/**
 * Portal-only enhancement sheets are split into route bundles. They are named
 * in the style manifest but deliberately absent from the HTML shell, so a
 * visitor does not download the materials/warmth/morning/booking/events/home
 * styles until that route is actually opened.
 */
export const ROUTE_STYLE_BUNDLE_PATHS = Object.freeze({
  warmth: '/styles/app-route-warmth.css',
  morning: '/styles/app-route-morning.css',
  booking: '/styles/app-route-booking.css',
  materials: '/styles/app-route-materials.css',
  events: '/styles/app-route-events.css',
  home: '/styles/app-route-home.css',
});

const PORTAL_ROUTE_GROUPS = [
  { key: 'warmth', hrefs: ['/styles/warmth.css'], exact: ['/community', '/warmth', '/me', '/change-password'], prefix: [] },
  { key: 'morning', hrefs: ['/styles/morning.css'], exact: [], prefix: ['/morning'] },
  { key: 'booking', hrefs: ['/styles/calendar.css', '/styles/booking.css'], exact: ['/events', '/workflow-events', '/status', '/me', '/change-password'], prefix: ['/events/'] },
  { key: 'materials', hrefs: ['/styles/material-services.css'], exact: ['/reimbursements'], prefix: ['/materials'] },
  { key: 'events', hrefs: ['/styles/events-plaza.css'], exact: ['/events', '/workflow-events', '/outreach', '/submit', '/photos', '/tasks', '/showcase', '/community', '/warmth'], prefix: ['/events/', '/materials'] },
  { key: 'home', hrefs: ['/styles/home-experience.css'], exact: ['/'], prefix: [] },
];
const PORTAL_EMPTY_ROUTES = {
  exact: ['/about', '/login', '/register', '/verify-email', '/reset-password', '/games/uno', ...PLAZA_GAMES.map(game => game.href)],
  prefix: [],
};
const ROUTE_HREFS = new Set(PORTAL_ROUTE_GROUPS.flatMap(group => group.hrefs));
const routeMatch = group => ({ exact: group.exact, prefix: group.prefix });

const CRITICAL_STYLES = ['/styles/tokens.css', '/styles/base.css', '/styles/components.css', '/styles/mobile.css', '/styles/themes.css', '/styles/brand-lockup.css', '/styles/light-field.css'];
const SURFACE_STYLE = { portal: '/styles/portal.css', console: '/styles/admin.css' };
const isCritical = (href, surface) => CRITICAL_STYLES.includes(href) || href === SURFACE_STYLE[surface];

/** Modules every surface reaches for; preloading them flattens the import waterfall. */
const COMMON_PRELOAD = [
  '/app/core/format.js',
  '/app/core/store.js',
  '/app/core/telemetry.js',
  '/app/core/public-read-cache.js',
  '/app/ui/overlay.js',
  // The rest of main.js's static graph: without hints these are only discovered
  // after main.js arrives, adding a full round trip to every cold load.
  '/app/core/keys.js',
  '/app/core/themes.js',
  '/app/core/toast.js',
  '/app/core/upload-retry.js',
  '/app/ui/palette.js',
  '/app/portal/development-access.js',
  '/app/shared/telemetry-route.js',
];

const SURFACE_PRELOAD = {
  console: [
    '/app/console/shell.js',
    '/app/console/navigation.js',
    '/app/console/task-route.js',
    '/app/console/scroll-state.js',
    '/app/ui/theme-picker.js',
    '/app/ui/chart.js',
  ],
  portal: [
    '/app/portal/navigation.js',
    '/app/portal/page-art.js',
    '/app/ui/theme-picker.js',
    '/app/ui/select.js',
  ],
};

function hrefOf(tag) {
  const match = tag.match(/href="([^"]+)"/);
  return match ? match[1] : null;
}

/**
 * One stylesheet bundle per surface: the console never downloads portal-only
 * visuals and the portal never downloads the admin workspace styles. Sheets
 * without `data-surface` are shared by both surfaces.
 */
function bundleTags(source, surface) {
  const tags = (source.match(STYLE_TAG) || []).filter(tag => {
    const href = hrefOf(tag);
    if (!href?.startsWith(STYLES_PREFIX) || ['/styles/boot.css','/styles/font-faces.css'].includes(href)) return false;
    const scope = tag.match(/\bdata-surface="([^"]+)"/)?.[1];
    return !scope || !surface || scope === surface;
  });
  const deferred = tags.filter(tag => /\bdata-deferred-style\b/.test(tag));
  // The startup stylesheet remains independently render-blocking. Preserve
  // page-specific/lazy links rather than promoting them into the shared bundle.
  return deferred.length ? deferred : tags;
}

function accountStyles(budget, files, bytes) {
  budget.files += files;
  budget.bytes += bytes;
  if (budget.files > 256) throw new Error('CSS import limit exceeded');
  if (budget.bytes > 8_000_000) throw new Error('CSS import size limit exceeded');
}

// Deliberately support a small CSS grammar. Unsupported imports must leave the
// original linked stylesheets in charge rather than silently change semantics.
async function inlineStyles(root, href, budget, ancestors = []) {
  if (ancestors.length >= 16) throw new Error('CSS import limit exceeded');
  accountStyles(budget, 1, 0);
  const base = new URL('https://local.invalid/styles/');
  const url = new URL(href, base);
  if (url.origin !== base.origin || url.search || url.hash || !url.pathname.startsWith(STYLES_PREFIX)) {
    throw new Error('Only local styles may be bundled');
  }
  const stylesRoot = await realpath(resolve(root, 'styles'));
  const file = await realpath(resolve(root, `.${decodeURIComponent(url.pathname)}`));
  const within = relative(stylesRoot, file);
  if (!within || within === '..' || within.startsWith(`..${sep}`) || isAbsolute(within) || !file.endsWith('.css')) {
    throw new Error('CSS import escapes styles directory');
  }
  if (ancestors.includes(file)) throw new Error('Cyclic CSS import');
  const info = await stat(file);
  if (info.size > 2_000_000) throw new Error('CSS import size limit exceeded');
  accountStyles(budget, 0, info.size);
  // Checkout line endings must not change delivered CSS, hashes or size budgets.
  const source = (await readFile(file, 'utf8')).replace(/\r\n?/g, '\n');
  // Consume comments and strings as complete tokens so apparent imports within
  // either are never interpreted. url() tokens also retain their source base.
  const tokens = /\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|url\(\s*(?:"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|[^()]*)\s*\)|@import\b|[^\s]/gi;
  let result = '', cursor = 0, importsAllowed = true;
  for (let token; (token = tokens.exec(source));) {
    const value = token[0];
    if (value.startsWith('/*')) continue;
    if (value.toLowerCase() === '@import') {
      if (!importsAllowed) throw new Error('CSS import after rules');
      const rest = source.slice(tokens.lastIndex);
      const match = rest.match(/^\s*(?:"([^"\\]*)"|'([^'\\]*)'|url\(\s*(?:"([^"\\]*)"|'([^'\\]*)'|([^\s()'"\\]+))\s*\))\s*([^;{}]*);/i);
      if (!match) throw new Error('Unsupported CSS import');
      const target = match[1] ?? match[2] ?? match[3] ?? match[4] ?? match[5];
      const media = match[6].trim();
      if (!target || /[\\\u0000-\u0020]/.test(target) || /^(?:[a-z][\w+.-]*:|\/\/)/i.test(target)) throw new Error('Unsupported CSS import URL');
      if (/\b(?:layer|supports)\b/i.test(media) || /[^\w\s(),.:/<>=%-]/.test(media)) throw new Error('Unsupported CSS import condition');
      let parentheses = 0;
      for (const char of media) {
        if (char === '(') parentheses++;
        if (char === ')' && --parentheses < 0) throw new Error('Invalid CSS media condition');
      }
      if (parentheses) throw new Error('Invalid CSS media condition');
      const childUrl = new URL(target, url);
      const child = await inlineStyles(root, childUrl.href, budget, [...ancestors, file]);
      result += source.slice(cursor, token.index) + (media ? `@media ${media}{\n${child}\n}` : child);
      cursor = tokens.lastIndex + match[0].length;
      tokens.lastIndex = cursor;
      continue;
    }
    importsAllowed = false;
    if (value === '@' && /^\s*(?:charset|namespace|import)\b/i.test(source.slice(tokens.lastIndex))) throw new Error('Unsupported CSS directive');
    if (/^url\(/i.test(value)) {
      const raw = value.slice(4, -1).trim();
      const target = /^['"]/.test(raw) ? raw.slice(1, -1) : raw;
      if (target.includes('\\')) throw new Error('Unsupported escaped CSS URL');
      if (target && !target.startsWith('/') && !target.startsWith('#') && !/^[a-z][\w+.-]*:/i.test(target)) {
        const asset = new URL(target, url);
        result += source.slice(cursor, token.index) + `url(${JSON.stringify(asset.pathname + asset.search + asset.hash)})`;
        cursor = tokens.lastIndex;
      }
    }
  }
  return result + source.slice(cursor);
}

/** 关键样式单独成包；共享增强作为通用包；路由专属表拆成按需包。 */
function splitTags(source, surface) {
  const tags = bundleTags(source, surface);
  const critical = tags.filter(tag => isCritical(hrefOf(tag), surface));
  // 识别不出关键样式表时（精简的合成外壳）退化为单一 bundle，保持原有语义。
  if (!critical.length) return { critical: tags, rest: [], routes: [] };
  const rest = tags.filter(tag => !isCritical(hrefOf(tag), surface));
  // The console keeps its original two-bundle shape; only the portal has
  // route-specific sheets worth deferring.
  if (surface !== 'portal') return { critical, rest, routes: [] };
  const routes = PORTAL_ROUTE_GROUPS
    .map(group => ({ ...group, tags: rest.filter(tag => group.hrefs.includes(hrefOf(tag))) }))
    .filter(group => group.tags.length);
  return { critical, rest: rest.filter(tag => !ROUTE_HREFS.has(hrefOf(tag))), routes };
}

function renderShell(shellSource, surface, bundles) {
  const { critical, rest, routes } = splitTags(shellSource, surface);
  // Route-specific originals must be removed from the HTML too: a <link> (even
  // media=print) would still download the bytes we are trying to defer.
  const selected = [...critical, ...rest, ...routes.flatMap(group => group.tags)];
  const deferred = selected.some(tag => /\bdata-deferred-style\b/.test(tag));
  const activation = (hrefs, priority) => (deferred ? ` media="print" data-deferred-style data-bundled-styles="${hrefs.join(' ')}"` : '')
    + (priority ? ' fetchpriority="high"' : '');
  const criticalHrefs = critical.map(hrefOf);
  const restHrefs = rest.map(hrefOf);
  let seen = 0;
  const withBundle = shellSource.replace(STYLE_TAG, tag => {
    if (!selected.includes(tag)) {
      // Drop the other surface's sheets; keep boot CSS and unscoped links as-is.
      const scope = tag.match(/\bdata-surface="([^"]+)"/)?.[1];
      return scope && scope !== surface ? '' : tag;
    }
    seen += 1;
    if (seen > 1) return '';
    const own = bundles[surface];
    const links = [`<link rel="stylesheet" href="${own.critical.href}?v=${own.critical.version}"${activation(criticalHrefs, true)} />`];
    if (restHrefs.length) links.push(`<link rel="stylesheet" href="${own.extra.href}?v=${own.extra.version}"${activation(restHrefs, false)} />`);
    return links.join('');
  });
  const preloads = [...COMMON_PRELOAD, ...(SURFACE_PRELOAD[surface] || [])]
    .map(module => `<link rel="modulepreload" href="${module}" />`)
    .join('');
  // The other surface's bundle stays addressable so an in-app switch can load it
  // on demand instead of shipping every surface's styles to every visitor.
  // Portal route bundles are declared here but never emitted as <link>: boot.js
  // inserts them only for the route that needs them (including SPA navigation).
  const manifest = `<script type="application/json" id="style-manifest">${JSON.stringify({
    portal: {
      href: bundles.portal.critical.href,
      version: bundles.portal.critical.version,
      styles: splitTags(shellSource, 'portal').critical.map(hrefOf),
      routes: routes.map(group => ({
        key: group.key,
        href: bundles.portal.routes[group.key].href,
        version: bundles.portal.routes[group.key].version,
        styles: group.tags.map(hrefOf),
        match: routeMatch(group),
      })),
      empty: PORTAL_EMPTY_ROUTES,
    },
    console: { href: bundles.console.critical.href, version: bundles.console.critical.version, styles: splitTags(shellSource, 'console').critical.map(hrefOf) },
  })}</script>`;
  return withBundle.replace('</head>', `${manifest}${preloads}</head>`);
}

export function createWebAssets(publicDir, { refreshIntervalMs = 500 } = {}) {
  const root = resolve(publicDir);
  let built = null;
  let pending = null;
  let checkedRelease = '';
  let signature = '';
  let checkedAt = Number.NEGATIVE_INFINITY;

  async function styleFiles(directory) {
    const entries = await readdir(directory, { withFileTypes: true });
    const files = [];
    for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
      const path = resolve(directory, entry.name);
      if (entry.isDirectory()) files.push(...await styleFiles(path));
      else if (entry.isFile() && entry.name.endsWith('.css')) files.push(path);
    }
    return files;
  }

  async function sourceSignature() {
    const indexPath = resolve(root, 'index.html');
    const files = [indexPath, ...await styleFiles(resolve(root, 'styles'))];
    const rows = await mapConcurrent(files, 8, async file => {
      const info = await stat(file);
      return `${relative(root, file)}:${info.size}:${info.mtimeMs}`;
    });
    return rows.join('|');
  }

  // A shared top-level sheet has the same import base on both surfaces. Cache
  // it only for this build. Each occurrence still counts towards the receiving
  // bundle's limits, including all nested imports, and stays in cascade order.
  async function compileSheet(sheets, href, budget) {
    const existing = sheets.get(href);
    if (existing) {
      const { css, files, bytes } = await existing;
      accountStyles(budget, files, bytes);
      return css;
    }
    // Each bundle processes its own links serially. Nested imports keep their
    // original ancestry checks and never wait on another top-level sheet.
    const before = { ...budget };
    const pending = inlineStyles(root, href, budget).then(css => ({
      css, files: budget.files - before.files, bytes: budget.bytes - before.bytes,
    }));
    sheets.set(href, pending);
    return (await pending).css;
  }

  async function buildBundle(shellSource, tags, sheets) {
    const hrefs = tags.map(hrefOf);
    const chunks = [];
    const budget = { files: 0, bytes: 0 };
    for (const href of hrefs) {
      chunks.push(`/* ${href} */\n${await compileSheet(sheets, href, budget)}`);
    }
    const bundle = chunks.join('\n');
    // The token pins the shell to the bundle it was built against, so the bundle
    // can be cached immutably while index.html keeps `no-store`.
    const version = createHash('sha256').update(bundle).update(shellSource).digest('hex').slice(0, 12);
    return { version, bundle, hrefs, stylesheetCount: hrefs.length };
  }

  async function build() {
    const shellSource = await readFile(resolve(root, 'index.html'), 'utf8');
    const portalTags = splitTags(shellSource, 'portal');
    const consoleTags = splitTags(shellSource, 'console');
    const sheets = new Map();
    const groups = [portalTags.critical, portalTags.rest, consoleTags.critical, consoleTags.rest,
      ...portalTags.routes.map(group => group.tags)];
    const [portalCritical, portalExtra, consoleCritical, consoleExtra, ...routeResults] =
      await mapConcurrent(groups, 8, tags => buildBundle(shellSource, tags, sheets));
    const routes = Object.fromEntries(portalTags.routes.map((group, index) => [group.key, {
      href: ROUTE_STYLE_BUNDLE_PATHS[group.key],
      version: routeResults[index].version,
      body: routeResults[index].bundle,
    }]));
    const bundles = {
      portal: {
        critical: { href: STYLE_BUNDLE_PATH, version: portalCritical.version, body: portalCritical.bundle },
        extra: { href: EXTRA_STYLE_BUNDLE_PATH, version: portalExtra.version, body: portalExtra.bundle },
        routes,
      },
      console: {
        critical: { href: CONSOLE_STYLE_BUNDLE_PATH, version: consoleCritical.version, body: consoleCritical.bundle },
        extra: { href: CONSOLE_EXTRA_STYLE_BUNDLE_PATH, version: consoleExtra.version, body: consoleExtra.bundle },
      },
    };
    return {
      version: portalCritical.version,
      bundle: portalCritical.bundle,
      stylesheetCount: portalCritical.stylesheetCount,
      bundles,
      shell: {
        portal: renderShell(shellSource, 'portal', bundles),
        console: renderShell(shellSource, 'console', bundles),
      },
    };
  }

  async function refresh(release) {
    const currentSignature = await sourceSignature();
    if (!built || currentSignature !== signature) {
      // Publish a signature only when every referenced stylesheet was built.
      built = await build();
      signature = currentSignature;
    }
    checkedAt = Date.now();
    if (release) checkedRelease = release;
    return built;
  }

  async function assets(release = '') {
    // A new shell must not pin a previous release's bundle for its lifetime,
    // even if an unrelated CSS request just checked the old files.
    if (pending) {
      if (!release || pending.release === release) return pending.task;
      await pending.task;
      return assets(release);
    }
    if (built && (!release || release === checkedRelease) && Date.now() - checkedAt < refreshIntervalMs) return built;
    // The shell and several independently requested CSS bundles often arrive
    // in one burst. Share the filesystem scan as well as the build.
    pending = { release, task: refresh(release).finally(() => { pending = null; }) };
    return pending.task;
  }

  return {
    async shell(surface, release) {
      const current = await assets(release);
      const name = surface === 'console' ? 'console' : 'portal';
      return { html: current.shell[name], version: current.bundles[name].version };
    },
    async bundle(surface, part = 'critical') {
      const current = await assets();
      const chosen = surface === 'console' ? current.bundles.console : current.bundles.portal;
      const entry = part.startsWith('route:')
        ? chosen.routes?.[part.slice('route:'.length)]
        : part === 'extra' ? chosen.extra : chosen.critical;
      return entry ? { body: entry.body, version: entry.version, href: entry.href } : null;
    },
  };
}
