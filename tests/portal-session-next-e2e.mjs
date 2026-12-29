// Run against a local Next standalone build using SAMPLE_PORT. No account or server API is needed.
import assert from 'node:assert/strict';
import { chromium, firefox, webkit } from 'playwright';

const port = Number(process.env.SAMPLE_PORT || 3100);
assert.ok(Number.isInteger(port) && port > 0 && port <= 65535);
const origin = 'http://127.0.0.1:' + port;
const engine = { chromium, firefox, webkit }[process.env.NEXT_ENGINE || 'chromium'];
assert.ok(engine, 'Choose chromium, firefox or webkit');
const browser = await engine.launch({
  executablePath: engine === chromium ? process.env.PORTAL_CHROME || undefined : undefined,
});

async function exercise(width) {
  const mobile = width < 600;
  const page = await browser.newPage({
    baseURL: origin,
    viewport: { width, height: mobile ? 844 : 980 },
    isMobile: mobile && engine !== firefox, hasTouch: mobile, reducedMotion: 'reduce', locale: 'zh-CN',
  });
  page.setDefaultTimeout(10000);
  const errors = [];
  const documents = [];
  let lookups = 0;
  let signedIn = true;
  const entry = '/status?from=portal';
  const member = { username: 'fixture-member', realName: '测试参与者', email: 'fixture@example.invalid', role: 'member' };
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    if (request.resourceType() === 'document') documents.push(url.pathname);
    if (url.pathname === '/api/auth/session') {
      return route.fulfill({ json: signedIn
        ? { ok: true, authenticated: true, user: member, csrfToken: 'synthetic-value' }
        : { ok: true, authenticated: false } });
    }
    if (url.pathname === '/api/auth/account') {
      return route.fulfill({ json: signedIn ? { ok: true, account: member } : { ok: false } });
    }
    if (url.pathname === '/api/public/registrations/lookup' && request.method() === 'POST') {
      lookups += 1;
      signedIn = false;
      return route.fulfill({ status: 401, json: { ok: false, message: '测试会话已过期' } });
    }
    if (/^\/api\/.*(?:telemetry|metrics)/.test(url.pathname)) return route.fulfill({ json: { ok: true } });
    if (request.method() !== 'GET' || url.pathname.startsWith('/api/')) {
      errors.push(request.method() + ' ' + url.pathname);
      return route.abort();
    }
    return route.continue();
  });
  try {
    await page.goto(entry);
    const code = page.locator('[name=code]');
    await code.fill('REG-TEST2601');
    await page.getByRole('button', { name: '查询状态' }).click();
    await page.waitForURL(url => url.pathname === '/login');
    await page.getByRole('button', { name: '继续登录', exact: true }).click();
    await page.getByRole('heading', { level: 1, name: /登录/ }).first().waitFor();
    assert.equal(new URL(page.url()).searchParams.get('next'), entry);
    assert.equal(lookups, 1);
    assert.doesNotMatch(await page.locator('body').innerText(), /测试参与者|REG-TEST2601|fixture@example\.invalid/);
    assert.deepEqual(documents, ['/status'], 'Stay in the portal when the login route is migrated');
    assert.deepEqual(errors, []);
    console.log('Session expiry and return URL passed at ' + width + 'px');
  } finally {
    await page.close();
  }
}

try {
  for (const width of [390, 1440]) await exercise(width);
} finally {
  await browser.close();
}
