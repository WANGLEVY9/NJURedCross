// Read-only public smoke. Native contracts (pages, #root, self-only script CSP,
// assets, public APIs, anonymous boundary) are asserted unchanged.
//
// Strangler migration guards (additive, inert until the Next sibling exists):
// - Sibling checks run when SMOKE_NEXT_BASE_URL is set, or when a local
//   standalone build exists (web/.next/standalone/web/server.js → default origin
//   http://127.0.0.1:3002). Liveness always; full Next page contract when the
//   health path renders.
// - Public routing checks run when SMOKE_NEXT_PATHS lists migrated paths
//   (comma separated; CI passes vars.NEXT_MIGRATED_PATHS) AND web/package.json
//   exists. Declared-migrated paths are asserted against the Next contract
//   (/_next/static assets, per-request nonce CSP, clickjacking protection)
//   INSTEAD of the native page contract; every other path keeps all native
//   assertions. See scripts/receiver-migration.md.
import { existsSync } from 'node:fs';

const baseUrl = (process.env.SMOKE_BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const webAppExists = existsSync(new URL('../web/package.json', import.meta.url));
const webBuildExists = existsSync(new URL('../web/.next/standalone/web/server.js', import.meta.url));
const migratedPaths = (process.env.SMOKE_NEXT_PATHS || '').split(',').map(path => path.trim()).filter(Boolean);
const nextPublicEnabled = webAppExists && migratedPaths.length > 0;
const nextOrigin = (process.env.SMOKE_NEXT_BASE_URL || (webBuildExists ? 'http://127.0.0.1:3002' : '')).replace(/\/$/, '');

const pages = ['/', '/events', '/materials', '/submit', '/warmth', '/status', '/about', '/console/login']
  .filter(path => !(nextPublicEnabled && migratedPaths.includes(path)));
const assets = ['/app/main.js', '/styles/tokens.css', '/styles/base.css', '/styles/components.css', '/styles/portal.css', '/styles/admin.css'];

async function request(path, options = {}, origin = baseUrl) {
  const response = await fetch(`${origin}${path}`, { redirect: 'manual', signal: AbortSignal.timeout(30_000), ...options });
  const contentType = response.headers.get('content-type') || '';
  const body = contentType.includes('application/json') ? await response.json() : await response.text();
  return { response, body, contentType };
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function checkPage(path) {
  const { response, body, contentType } = await request(path);
  assert(response.status === 200, `${path} returned ${response.status}`);
  assert(contentType.includes('text/html'), `${path} did not return HTML`);
  // Strangler 自动识别：路由一旦在 nginx 侧切到 Next（同域分流），页面正文必然
  // 引用 /_next/static 资产，此时按 Next 契约断言；否则按原生 #root 契约断言。
  // 存在的理由：路由切换（Owner 改 nginx）与 CI 变量 NEXT_MIGRATED_PATHS
  // 的更新由不同人、不同步完成——/console/login 切到 Next 后变量未同步，
  // 本冒烟曾长期按原生契约判它「缺 application root」而恒红。以页面实际形态
  // 判定归属，既不让已迁移路由假红，也不放宽任何一套契约（两套断言都要全过）。
  if (String(body).includes('/_next/static/')) return await checkNextPage(baseUrl, path);
  assert(body.includes('id="root"'), `${path} is missing the application root`);
  assert(response.headers.get('content-security-policy')?.includes("script-src 'self'"), `${path} is missing the self-only script CSP`);
  assert(response.headers.get('x-frame-options') === 'DENY', `${path} is missing clickjacking protection`);
  return `${response.status} ${path}`;
}

async function checkAsset(path) {
  const { response, body } = await request(path);
  assert(response.status === 200, `${path} returned ${response.status}`);
  assert(String(body).length > 50, `${path} appears empty`);
  return `${response.status} ${path}`;
}

async function checkPublicApi(path, validate) {
  const { response, body, contentType } = await request(path);
  assert(response.status === 200, `${path} returned ${response.status}`);
  assert(contentType.includes('application/json'), `${path} did not return JSON`);
  assert(body?.ok === true, `${path} did not return ok=true`);
  validate(body);
  return `${response.status} ${path}`;
}

/** Next page contract: SSR HTML, hashed /_next/static assets, per-request nonce CSP. */
async function checkNextPage(origin, path) {
  const { response, body, contentType } = await request(path, {}, origin);
  assert(response.status === 200, `${origin}${path} returned ${response.status}`);
  assert(contentType.includes('text/html'), `${origin}${path} did not return HTML`);
  assert(String(body).includes('/_next/static/'), `${origin}${path} is not serving Next assets`);
  const csp = response.headers.get('content-security-policy') || '';
  assert(/script-src[^;]*'nonce-/.test(csp), `${origin}${path} is missing the per-request nonce CSP`);
  assert(response.headers.get('x-frame-options') === 'DENY' || /frame-ancestors 'none'/.test(csp), `${origin}${path} is missing clickjacking protection`);
  const nextAssets = [...new Set([...String(body).matchAll(/(?:src|href)="(\/_next\/static\/[^"#]+)"/g)].map(match => match[1]))].slice(0, 12);
  assert(nextAssets.length > 0, `${origin}${path} references no /_next/static assets`);
  for (const asset of nextAssets) {
    const { response: assetResponse, body: assetBody } = await request(asset, {}, origin);
    assert(assetResponse.status === 200, `${origin}${asset} returned ${assetResponse.status}`);
    assert(String(assetBody).length > 0, `${origin}${asset} appears empty`);
    assert(/immutable/.test(assetResponse.headers.get('cache-control') || ''), `${origin}${asset} must be immutable`);
  }
  return `${response.status} ${path} (Next, ${nextAssets.length} assets)`;
}

const results = [];
for (const path of pages) results.push(await checkPage(path));
for (const path of assets) results.push(await checkAsset(path));

results.push(await checkPublicApi('/api/public/overview', (body) => {
  assert(body.stats && Number.isFinite(body.stats.openEvents), 'public overview is missing numeric openEvents');
  assert(Array.isArray(body.featured), 'public overview is missing featured events');
  assert(Array.isArray(body.programs), 'public overview is missing service programs');
}));

results.push(await checkPublicApi('/api/public/events', (body) => {
  assert(body.stats && Number.isFinite(body.stats.total), 'public events is missing numeric total');
  assert(Array.isArray(body.events), 'public events is missing the events array');
  assert(Array.isArray(body.facets?.campuses), 'public events is missing campus facets');
}));

const missingEvent = await request('/api/public/events/SMOKE-NOT-FOUND');
assert(missingEvent.response.status === 404, `missing public event returned ${missingEvent.response.status}`);
assert(missingEvent.body?.ok === false, 'missing public event did not return ok=false');
results.push('404 /api/public/events/SMOKE-NOT-FOUND');

const protectedHealth = await request('/api/health');
assert(protectedHealth.response.status === 401, `unauthenticated /api/health returned ${protectedHealth.response.status}`);
results.push('401 /api/health (unauthenticated boundary)');

// Next sibling checks: guarded, additive; native results above are untouched.
if (nextOrigin) {
  const healthPath = process.env.SMOKE_NEXT_HEALTH_PATH || '/';
  const { response } = await request(healthPath, {}, nextOrigin);
  // Any answer below 500 proves the sibling process is alive; before its first
  // route migrates, a 404 on / is legitimate and must not fail the smoke.
  assert(response.status < 500, `Next sibling at ${nextOrigin} is unhealthy (${response.status})`);
  results.push(`${response.status} ${nextOrigin}${healthPath} (sibling liveness)`);
  if (response.status === 200) results.push(await checkNextPage(nextOrigin, healthPath));
}
if (nextPublicEnabled) {
  for (const path of migratedPaths) results.push(await checkNextPage(baseUrl, path));
}

console.log(`Public smoke check passed against ${baseUrl}`);
if (!nextOrigin && !nextPublicEnabled) console.log('  Next sibling checks inert (no web/ build output, SMOKE_NEXT_BASE_URL or SMOKE_NEXT_PATHS).');
for (const result of results) console.log(`  ${result}`);
