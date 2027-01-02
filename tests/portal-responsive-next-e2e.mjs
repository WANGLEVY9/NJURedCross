/** npm run test:responsive after the standalone web build. Only local fixtures are allowed. */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium, firefox, webkit } from 'playwright';
import { materialProductionServer } from './helpers/material-production-server.js';
import { taskRoute } from '../public/app/console/task-route.js';
import { exerciseAgentConversation, exerciseAgentHandoff } from './helpers/agent-console.mjs';
import { exerciseOverlayBridge } from './helpers/overlay-bridge.mjs';
import { reviewRefresh, workspaceRefresh, summaryRefresh, summaryBatchDenied, checkApplicantRetry, checkAttachmentSelection } from './helpers/finance-retry.mjs';
import { calendarFixture, checkCalendarRefresh } from './helpers/calendar-access.mjs';

const port = Number(process.env.SAMPLE_PORT || 3177);
assert.ok(Number.isInteger(port) && port >= 1024 && port <= 65535);
const origin = 'http://127.0.0.1:' + port;
const session = await fetch(origin + '/api/auth/session').then(response => response.json());
assert.equal(session.user?.username, 'synthetic-super', 'Start the synthetic preview with --admin');
const engine = { chromium, firefox, webkit }[process.env.NEXT_ENGINE || 'chromium'];
assert.ok(engine, 'Choose chromium, firefox or webkit');
const useEdge = engine === chromium && !process.env.PORTAL_CHROME && process.platform === 'win32' && !existsSync(chromium.executablePath());
const browser = await engine.launch({
  executablePath: engine === chromium ? process.env.PORTAL_CHROME || undefined : undefined,
  channel: useEdge ? 'msedge' : undefined,
});
const errors = [];
const homeSizes = [
  [320, 568], [390, 844], [480, 320], [568, 320], [667, 375], [740, 360],
  [844, 390], [915, 412], [960, 540], [768, 1024], [961, 540], [1024, 768],
  [1280, 720], [1366, 768], [1440, 900], [1920, 1080], [2560, 1080], [3840, 1080],
];

async function open(path, selector, guest = false, options = {}, samples = {}) {
  const page = await browser.newPage({
    baseURL: origin, locale: 'zh-CN', reducedMotion: 'reduce', serviceWorkers: 'block',
    viewport: { width: 1280, height: 800 }, ...options,
  });
  page.setDefaultTimeout(12000);
  page.on('pageerror', error => errors.push(path + ': ' + error.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (route.request().method() === 'GET' && Object.hasOwn(samples, url.pathname)) {
      if (typeof samples[url.pathname] === 'function') return samples[url.pathname](route);
      return route.fulfill({ json: samples[url.pathname] });
    }
    if (guest && url.pathname === '/api/auth/session') {
      return route.fulfill({ json: { ok: true, authenticated: false } });
    }
    return route.continue();
  });
  const response = await page.goto(path);
  assert.ok(response.ok(), path + ' HTTP ' + response.status());
  await page.locator(selector).first().waitFor({ timeout: 25000 });
  return page;
}

async function resize(page, width, height) {
  await page.setViewportSize({ width, height });
  await page.evaluate(async () => {
    await globalThis.document.fonts.ready;
    await new Promise(done => globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(done)));
  });
  const docWidth = await page.evaluate(() => globalThis.document.documentElement.scrollWidth);
  assert.ok(docWidth <= width + 1, page.url() + ' at ' + width + 'px is ' + docWidth + 'px wide');
}

async function checkSubmitSession() {
  const key = 'nju-rc-submit-draft-v2';
  const draft = { kind: 'article', title: '合成草稿', content: '合成段落', center: '博爱中心',
    activity: '校园急救体验', articleCategory: '活动预热', savedAt: 101 };
  const storageState = { cookies: [], origins: [{ origin, localStorage: [{ name: key, value: JSON.stringify(draft) }] }] };
  const options = { storageState, viewport: { width: 390, height: 844 } };
  const catalog = '/api/public/media/activities';
  const members = [catalog, '/api/portal/pen-name', '/api/public/attachments/mine'];
  const samples = {
    '/api/public/writing-types': { ok: true, articleCategories: ['活动预热'] },
    '/api/portal/pen-name': { ok: true, penName: '' },
    '/api/public/attachments/mine': { ok: true, attachments: [], config: {} },
  };
  const attempts = [];
  const guest = await open('/submit', 'h1', true, options, {
    ...samples,
    ...Object.fromEntries(members.map(path => [path, route => {
      attempts.push(path);
      return route.fulfill({ status: 401, json: { ok: false } });
    }])),
  });
  await guest.getByRole('link', { name: '登录活动平台', exact: true }).waitFor();
  // An untouched visit must survive a full 800 ms draft debounce.
  await guest.waitForTimeout(1050);
  assert.deepEqual(attempts, []);
  assert.deepEqual(await guest.evaluate(k => JSON.parse(globalThis.localStorage.getItem(k)), key), draft);
  assert.equal(await guest.getByText('活动列表未加载', { exact: true }).count(), 0);
  await guest.close();

  const { promise, resolve } = Promise.withResolvers();
  let reads = 0;
  const page = await open('/submit', '.submit-steps', false, options, {
    ...samples,
    [catalog]: async route => {
      reads++;
      await promise;
      return route.fulfill({ json: { ok: true, allActivities: [{ name: draft.activity, center: draft.center }] } });
    },
  });
  try {
    await page.getByRole('button', { name: /下一步.*填写内容/ }).click();
    const title = page.locator('input[name="title"]');
    assert.equal(await title.inputValue(), draft.title);
    await title.fill('合成改稿');
    await page.waitForFunction(k => JSON.parse(globalThis.localStorage.getItem(k)).title === '合成改稿', key);
    assert.equal(await page.evaluate(k => JSON.parse(globalThis.localStorage.getItem(k)).activity, key), draft.activity);
  } finally {
    resolve();
  }
  await page.waitForFunction(value => globalThis.document.querySelector('select[name="activity"]')?.value === value, draft.activity);
  assert.equal(reads, 1);
  await page.getByRole('combobox', { name: /所属部门/ }).click();
  await page.getByRole('option', { name: '生命中心', exact: true }).click();
  await page.waitForFunction(k => JSON.parse(globalThis.localStorage.getItem(k)).center === '生命中心', key);
  assert.equal(await page.evaluate(k => JSON.parse(globalThis.localStorage.getItem(k)).activity, key), '');
  await page.close();

  // Reload immediately after typing, while the 800 ms save is still pending.
  // A catalog that arrives later must respect a more recent manual selection.
  const gate = Promise.withResolvers();
  let columns = ['活动预热', '活动总结', '合成栏目'];
  const fast = await open('/submit', '.submit-steps', false, options, {
    ...samples,
    [catalog]: { ok: true, allActivities: [{ name: draft.activity, center: draft.center }] },
    '/api/public/writing-types': async route => {
      await gate.promise;
      return route.fulfill({ json: { ok: true, articleCategories: columns } });
    },
  });
  const next = fast.getByRole('button', { name: /下一步.*填写内容/ });
  const title = fast.locator('input[name="title"]');
  const chip = fast.locator('.submit-chip-row');
  const loaded = () => chip.getByText('合成栏目', { exact: true }).waitFor();
  const selected = () => fast.locator('select[name="articleCategory"]').inputValue();
  try {
    await next.click();
    await chip.getByRole('button', { name: '活动总结', exact: true }).click();
  } finally {
    gate.resolve();
  }
  await loaded();
  assert.equal(await selected(), '活动总结');
  await title.fill('最后一次输入的标题');
  await fast.reload();
  await next.click();
  await loaded();
  assert.equal(await title.inputValue(), '最后一次输入的标题');
  assert.equal(await selected(), '活动总结');
  await fast.waitForFunction(value => globalThis.document.querySelector('select[name="activity"]')?.value === value, draft.activity);
  columns = ['合成栏目'];
  await fast.reload();
  await next.click();
  await loaded();
  assert.equal(await selected(), '');
  await fast.close();

  const failed = await open('/submit', '.submit-steps', false, {}, {
    ...samples,
    [catalog]: route => route.fulfill({ status: 503, json: { ok: false, message: '合成活动列表暂不可用' } }),
  });
  await failed.getByText('活动列表未加载', { exact: true }).first().waitFor();
  await failed.close();
}

async function checkPersonalRecords() {
  const current = { code: 'LATE', eventName: '合成待补签班次', eventId: 'past', status: '已确认',
    result: '报名成功', date: '2026-11-06', slot: '14:00-16:00', location: '仙林',
    eventStatus: '已结束', attendanceOpen: true, attendanceSubmitted: false };
  const previous = { ...current, code: 'DONE', eventName: '合成已签到班次', eventId: 'previous',
    status: '已签到', attendanceOpen: false, attendanceSubmitted: true };
  const samples = {
    '/api/portal/workflow/me': { ok: true, registrations: [current, previous], ledger: [] },
    '/api/portal/workflow/wishlist': { ok: true, wishlist: [] },
    '/api/public/workflow/events': { ok: true, events: [{ id: 'other', name: '合成排班', scheduled: true,
      registrationOpen: true, date: '2030-01-12', slot: '09:00-11:00', location: '鼓楼', capacity: 2 }] },
  };
  const url = '/workflow-events?view=records';
  const page = await open(url, '#workflow-records', false, {}, samples);
  const records = page.locator('#workflow-records');
  const waitForRecord = name => records.getByRole('heading', { name, exact: true }).waitFor();
  const history = records.getByRole('button', { name: '历史报名' });
  await resize(page, 390, 844);
  await page.getByRole('button', { name: '刷新班次' }).click();
  await waitForRecord(current.eventName);
  await records.getByRole('button', { name: '现场签到' }).click();
  await page.getByRole('dialog').getByText('提交补签说明', { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await history.click();
  await waitForRecord(previous.eventName);
  await resize(page, 1366, 768);
  // These hard navigations replace the whole document. Let Next finish the
  // header prefetches first so WebKit does not cancel them during teardown.
  await page.waitForLoadState('networkidle');
  await page.reload();
  await waitForRecord(previous.eventName);
  await page.waitForLoadState('networkidle');
  await page.goto(url + '&registration=LATE');
  await waitForRecord(current.eventName);
  await history.click();
  await records.getByText('暂无历史报名记录。', { exact: true }).waitFor();
  await page.close();
}

async function checkHome() {
  const page = await open('/', '.park-point', true);
  for (const [width, height] of homeSizes) {
    await resize(page, width, height);
    const issues = await page.evaluate(() => {
      const doc = globalThis.document;
      const dock = doc.querySelector('.mobile-dock');
      const bottom = dock.clientHeight ? dock.getBoundingClientRect().top : globalThis.innerHeight;
      const problems = [];
      const signs = doc.querySelectorAll('.park-point');
      if (signs.length !== 4) problems.push('missing service links');
      for (const el of [...signs, doc.querySelector('.park-way .campus-guide')]) {
        const r = el.getBoundingClientRect();
        if (r.top < doc.querySelector('.phead').getBoundingClientRect().bottom || r.bottom > bottom + 1 ||
            !el.contains(doc.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) {
          problems.push('covered ' + el.textContent);
        }
        // Layout offsets stay in the sign's coordinate system even when the sign is rotated.
        for (const text of el.querySelectorAll('strong, small')) {
          if (el.clientWidth - text.offsetLeft - text.scrollWidth < 3) problems.push('edge ' + text.textContent);
        }
      }
      for (const area of ['.phead', '.pfoot']) {
        const names = doc.querySelectorAll(area + ' .brand-lockup__text > *');
        if (!names.length) problems.push(area + ' wordmark missing');
        for (const name of names) {
          if (name.clientWidth && name.scrollWidth > name.clientWidth + 1) problems.push(area + ' wordmark cropped');
        }
      }
      return problems;
    });
    assert.deepEqual(issues, [], 'Homepage ' + width + 'x' + height + ' ' + issues.join(', '));
    if (width > 960) continue;
    const menu = page.locator('.pmenu-btn');
    await menu.click();
    const last = page.locator('.pnav__utility:not([hidden])').last();
    await last.scrollIntoViewIfNeeded();
    const item = await last.boundingBox();
    const dock = await page.locator('.mobile-dock').boundingBox();
    assert.ok(item.y + item.height <= dock.y + 1, 'Menu under dock at ' + width + 'x' + height);
    await last.click({ trial: true });
    await page.keyboard.press('Escape');
    await page.locator('.pmenu-btn[aria-expanded="false"]').waitFor();
  }
  await page.close();
}

async function checkLabels() {
  for (const [path, selector, count] of [
    ['/login', '.auth-dl__row dt', 4],
    ['/submit', '.typecard__label', 2],
    ['/me', '.journal-hours dt', 3],
  ]) {
    const page = await open(path, selector, path === '/login');
    if (path === '/login') {
      await resize(page, 568, 320);
      await page.locator('.auth-reminder > footer').getByRole('button', { name: '继续登录' }).click();
      await page.locator('.auth-reminder').waitFor({ state: 'hidden' });
    }
    for (const [width, height] of [[320, 568], [360, 800], [390, 844], [667, 375], [768, 1024], [961, 640]]) {
      await resize(page, width, height);
      const labels = page.locator(selector);
      assert.equal(await labels.count(), count);
      const wrapped = await labels.evaluateAll(nodes => nodes.filter(el => {
        const range = el.ownerDocument.createRange();
        range.selectNodeContents(el);
        return range.getBoundingClientRect().height > parseFloat(globalThis.getComputedStyle(el).lineHeight) * 1.5;
      }).map(el => el.textContent));
      assert.deepEqual(wrapped, [], path + ' wrapped labels at ' + width + 'px ' + wrapped.join(', '));
    }
    await page.close();
  }
}

// Input placeholder text lives in the browser's internal editor, outside DOM text ranges.
async function checkHints(page, selector, width) {
  const hint = page.locator(selector).first();
  await hint.waitFor();
  const [need, space] = await hint.evaluate(el => {
    const css = globalThis.getComputedStyle(el);
    const font = globalThis.getComputedStyle(el, '::placeholder');
    const context = el.ownerDocument.createElement('canvas').getContext('2d');
    context.font = [font.fontStyle, font.fontWeight, font.fontSize, font.fontFamily].join(' ');
    const text = context.measureText(el.placeholder).width;
    // Some engines already exclude input padding from clientWidth.
    const content = el.getBoundingClientRect().width - ['borderLeftWidth', 'borderRightWidth', 'paddingLeft', 'paddingRight']
      .reduce((sum, key) => sum + parseFloat(css[key]), 0);
    return [text, content];
  });
  assert.ok(need > 0 && need <= space + 1, page.url() + ' placeholder at ' + width + 'px needs ' + need + ' of ' + space);
}

// Load the server-rendered controls without Next chunks, then verify the
// same geometry after hydration and a keyboard selection.
async function checkEventFirstPaint() {
  const page = await open('/events', '.discovery-filters', true);
  const filters = page.locator('.discovery-filters');
  const check = async () => {
    const groups = await filters.locator('[role="radiogroup"]').evaluateAll(nodes => nodes.map(group => {
      const buttons = [...group.querySelectorAll('[role="radio"]')];
      const selected = group.querySelector('[aria-checked="true"]').getBoundingClientRect();
      const thumb = group.querySelector('[data-slot="segmented-thumb"]').getBoundingClientRect();
      return {
        count: buttons.length,
        oneRow: buttons.every(button => Math.abs(button.getBoundingClientRect().top - selected.top) <= 1),
        aligned: ['top', 'left', 'width', 'height'].every(key => Math.abs(thumb[key] - selected[key]) <= 1),
      };
    }));
    assert.deepEqual(groups, [3, 4].map(count => ({ count, oneRow: true, aligned: true })));
  };
  const scripts = '**/_next/static/**/*.js*';
  await page.route(scripts, route => route.abort());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await filters.waitFor();
  const inlineCounts = await filters.getByRole('radiogroup').evaluateAll(groups =>
    groups.map(group => group.style.getPropertyValue('--choices')));
  assert.deepEqual(inlineCounts, ['', ''], 'Check the server HTML before the app scripts run');
  for (const width of [320, 720, 1024, 1440]) {
    await resize(page, width, 540);
    await check();
  }
  await page.unroute(scripts);
  await page.reload({ waitUntil: 'domcontentloaded' });
  const status = page.getByRole('radiogroup', { name: '按状态筛选' });
  await page.waitForFunction(group => group.style.getPropertyValue('--choices') === '4', await status.elementHandle());
  await resize(page, 720, 540);
  await status.getByRole('radio', { name: '报名中' }).press('End');
  const last = status.getByRole('radio', { name: '已结束' });
  await page.waitForFunction(radio => radio.getAttribute('aria-checked') === 'true', await last.elementHandle());
  await check();
  await page.close();
}

async function checkFormHints() {
  const samples = {
    '/api/auth/registration-config': { ok: true, enabled: true, minimumPasswordLength: 8, emailDomains: ['smail.nju.edu.cn'] },
    '/api/materials/schema': { ok: true, capabilities: { stockMovements: { mode: 'local-only', remoteWrites: false } } },
  };
  for (const [path, selector, guest] of [
    ['/events', '.discovery-filters input[aria-label="搜索活动"]', true],
    ['/console/login', 'input[name="username"]', true],
    ['/change-password', 'input[name="password"]', false],
    ['/materials/reimburse', 'input[name="expenseAmount0"]', false],
    ['/console/materials/intake', 'input[name="intakeCode"]', false],
  ]) {
    const intake = path === '/console/materials/intake';
    const page = await open(path, intake ? '.mt-intake__details summary' : selector, guest, {}, samples);
    if (intake) await page.getByText('使用扫码枪 / 手动输入编号', { exact: true }).click();
    for (const width of [320, 360, 390, 720, 768, 820, 844, 961, 1280, 1440]) {
      await resize(page, width, 800);
      await checkHints(page, selector, width);
    }
    if (path === '/events') {
      await resize(page, 720, 540);
      const search = page.locator(selector);
      await search.fill('志愿');
      await page.locator('.discovery-filters .search-field__clear').first().click();
      assert.equal(await search.inputValue(), '');
      await checkHints(page, selector, 720);
    }
    await page.close();
  }
}

async function checkFinance() {
  const page = await open('/console/reimbursements', '[data-finance-item]');
  for (const width of [320, 360, 390, 720, 721, 768, 960, 961, 1024, 1366, 1536, 1920]) {
    await resize(page, width, 800);
    await checkHints(page, 'input[name="financeSearch"]', width);
    const table = page.locator('.rb-finance__table[data-view]');
    const layout = await table.evaluate(el => {
      const parent = el.parentElement;
      const bounds = parent.getBoundingClientRect();
      const cells = el.querySelectorAll('.rb-finance__group-count, .rb-finance__money, .rb-finance__date, .rb-finance__ops');
      const clipped = [...cells].filter(cell => {
        const box = cell.getBoundingClientRect();
        return box.left < bounds.left - 1 || box.right > bounds.right + 1;
      });
      return [globalThis.getComputedStyle(el).display, parent.scrollWidth - parent.clientWidth, clipped.length, cells.length];
    });
    assert.ok(layout[1] <= 1 && !layout[2] && layout[3] > 0, 'Finance at ' + width + 'px ' + layout.join(', '));
    if (width >= 1536) assert.equal(layout[0], 'table');
  }
  await resize(page, 320, 568);
  await page.getByRole('button', { name: '查看材料', exact: true }).first().click();
  await page.getByRole('dialog').first().waitFor();
  await page.keyboard.press('Escape');
  await page.close();
}

async function checkFinanceWriteState() {
  const fixture = {
    id: 'test-review-a', code: 'BX-SYNTHETIC', name: '合成报销人', purpose: '合成财务审核', status: 'pending',
    statusLabel: '待初审', revision: 1, stateVersion: 2, amountCents: 1500, expenseDate: '2026-10-18',
    activityId: 'event-sample', activityName: '合成活动',
    expenseItems: [{ id: 'single', label: '合成费用', amountCents: 1500 }], history: [],
    bundle: { id: 'bundle-sample', originalUrls: [], sources: [], pageCount: 0, analyses: [], files: [] },
  };
  const page = await open('/console/reimbursements?view=initial', '.rb-queue__row', false, {}, {
    '/api/reimbursements/config': { ok: true, workflow: { version: 2, permissions: ['initial'] } },
    '/api/reimbursements': { ok: true, requests: [fixture] },
  });
  try {
    await reviewRefresh(page, origin);
  } finally {
    await page.close();
  }
  const finance = await open('/console/reimbursements', '[data-finance-item]');
  try {
    await workspaceRefresh(finance, origin);
  } finally {
    await finance.close();
  }
}

async function checkDraftRotation() {
  const page = await open('/console/reimbursements?view=activities', 'body');
  try {
    const create = page.getByRole('button', { name: '新建报销活动', exact: true });
    const input = page.locator('[name=financeActivityName]');
    const discard = page.getByRole('button', { name: '放弃修改', exact: true });
    await create.click();
    await input.waitFor();
    await resize(page, 1280, 800);
    await input.fill('合成未保存活动');
    await resize(page, 390, 844);
    await page.locator('.overlay-sheet').waitFor();
    await page.keyboard.press('Escape');
    await discard.waitFor();
    await page.getByRole('button', { name: '取消', exact: true }).click();
    await discard.waitFor({ state: 'hidden' });
    assert.equal(await input.inputValue(), '合成未保存活动');
    await resize(page, 844, 390);
    await page.locator('.overlay-drawer').waitFor();
    await page.keyboard.press('Escape');
    await discard.click();
    await input.waitFor({ state: 'hidden' });
    await create.click();
    await input.waitFor();
    assert.equal(await input.inputValue(), '');
    await resize(page, 390, 844);
    await page.locator('.overlay-sheet').waitFor();
    await page.keyboard.press('Escape');
    await input.waitFor({ state: 'hidden' });
    assert.equal(await discard.count(), 0);
  } finally {
    await page.close();
  }
}

async function checkPaymentRotation() {
  const item = {
    requestId: 'req-rotation', itemId: 'cost-1', code: 'BX-1', owner: 'applicant', applicant: '合成申请人',
    revision: 1, stateVersion: 3, status: 'approved', statusLabel: '待打款', label: '合成材料',
    activityId: 'activity', activity: '合成活动', activityCategory: '其他', amountCents: 1400, payableCents: 1400, canPay: true, fundingRegistered: true,
  };
  const page = await open('/console/reimbursements?view=payments', '[data-finance-item]', false, {}, {
    '/api/reimbursements/config': { ok: true, workflow: { version: 3, financeWorkspace: true, activityReview: true, permissions: ['initial', 'final', 'payment'] } },
    '/api/reimbursements/finance': { ok: true, items: [item], batches: [], activities: [], operator: { name: '合成审核人' }, permissions: { pay: true } },
  });
  const writes = [];
  try {
    await page.route(origin + '/api/reimbursements/finance/payments', route => {
      writes.push(route.request().method());
      return route.fulfill({ status: 400, json: { ok: false, message: '合成登记拦截' } });
    });
    const button = name => page.getByRole('button', { name, exact: true }).first();
    await resize(page, 1280, 800);
    await button('登记打款').click();
    await page.locator('[name=financePaymentAmount]').fill('14.00');
    const reference = page.locator('[name=financePaymentReference]');
    await reference.fill('MOCK-ROTATION');
    await page.getByRole('dialog').getByRole('checkbox').first().click();
    await button('确认登记打款').click();
    const confirm = button('确认登记');
    await confirm.waitFor();
    for (const [width, height] of [[390, 844], [844, 390], [320, 568]]) {
      await resize(page, width, height);
      await page.locator(width <= 720 ? '.overlay-sheet.rb-finance' : '.overlay-drawer.rb-finance').waitFor();
      await confirm.click({ trial: true, timeout: 3500 });
      assert.equal(await page.locator('[role=dialog]').count(), 2);
    }
    await button('取消').click();
    await confirm.waitFor({ state: 'hidden' });
    assert.equal(await reference.inputValue(), 'MOCK-ROTATION');
    assert.deepEqual(writes, []);
    await button('确认登记打款').click();
    await button('确认登记').click();
    await page.getByText('合成登记拦截', { exact: true }).first().waitFor();
    assert.deepEqual(writes, ['POST']);
  } finally {
    await page.close();
  }
}

async function checkSummaryAccess() {
  const activity = { id: 'sample-event', name: '合成活动', campus: '苏州', date: '2026-10-20' };
  const summary = {
    id: 'summary-1', code: 'HZ-SAMPLE', status: 'draft', protocolVersion: 2, stateVersion: 1, activity,
    form: { handlerName: '合成经办人', handlerPhone: 'SYNTHETIC', fillDate: activity.date },
    selections: [], rows: [], itemOrder: [], outstanding: [], totalCents: 1500, amountUpper: '壹拾伍元',
    duplicateMaterials: [], formUrl: '/sample-form', packetUrl: '/sample-packet',
  };
  const page = await open('/console/reimbursements/summary?activity=sample-event&summary=summary-1', '[name=activityFinalNote]', false, {}, {
    '/api/reimbursements/config': { ok: true, workflow: { version: 3, financeWorkspace: true, activityReview: true, permissions: ['final', 'view'] } },
    '/api/reimbursements/activities': { ok: true, activities: [activity] },
    '/api/reimbursements': { ok: true, requests: [] },
    '/api/reimbursements/summaries': { ok: true, summaries: [summary] },
    '/api/reimbursements/finance': { ok: true, items: [], operator: {}, permissions: { edit: true } },
  });
  try {
    await summaryRefresh(page, origin, async () => {
      const checks = page.getByRole('dialog').getByRole('checkbox');
      await checks.nth(0).click();
      await checks.nth(1).click();
    });
  } finally {
    await page.close();
  }
}

async function checkSummaryBatch() {
  const activity = { id: 'sample-event', name: '合成活动', campus: '苏州', date: '2026-10-20' };
  const items = [1, 2].map(index => ({
    requestId: 'request-' + index, itemId: 'item-' + index, label: '测试支出' + index, applicant: '合成申请人' + index,
    revision: 1, stateVersion: 2, status: 'final_pending', canSummarize: true, amountCents: 1500, activityId: activity.id,
  }));
  const requests = items.map(item => ({
    id: item.requestId, code: 'BX-' + item.requestId, name: item.applicant, status: item.status, activityId: activity.id,
    amountCents: 1500, revision: 1, stateVersion: 2, expenseItems: [{ id: item.itemId, label: item.label, amountCents: 1500 }],
    bundle: { id: 'bundle-' + item.requestId, sources: [], files: [], analyses: [], originalUrls: [] }, history: [],
  }));
  const page = await open('/console/reimbursements/summary?activity=sample-event', '[name=summaryHandlerPhone]', false, {}, {
    '/api/reimbursements/config': { ok: true, workflow: { version: 3, financeWorkspace: true, activityReview: true, permissions: ['final'] } },
    '/api/reimbursements/activities': { ok: true, activities: [activity] },
    '/api/reimbursements': { ok: true, requests },
    '/api/reimbursements/summaries': { ok: true, summaries: [] },
    '/api/reimbursements/finance': { ok: true, items, operator: {}, permissions: { edit: true } },
  });
  try {
    await summaryBatchDenied(page, origin);
  } finally {
    await page.close();
  }
}

async function checkReimbursementFiles() {
  const page = await open('/reimbursements', '[name=reimbursementName]');
  try {
    await checkAttachmentSelection(page);
  } finally {
    await page.close();
  }
}

async function checkFinanceSubmission() {
  await checkApplicantRetry(open, origin);
}

async function checkFinanceSession() {
  const user = { ...session.user, username: 'synthetic-events', role: 'platform_admin',
    consoleAccess: true, permissions: ['events'], financePermissions: [], localPreview: false };
  const workflow = { version: 3, ledger: true, financeWorkspace: true, permissions: [] };
  for (const suffix of ['', '/ledger', '/summary', '/summary?activity=example']) {
    let reads = 0;
    const restricted = [];
    const samples = {
      '/api/auth/session': route => ++reads > 4
        ? route.fulfill({ status: 503, json: { ok: false } })
        : route.fulfill({ json: { ...session, user } }),
      '/api/reimbursements/config': { ok: true, workflow },
    };
    for (const path of ['', '/activities', '/summaries', '/ledger', '/finance']) {
      samples['/api/reimbursements' + path] = route => {
        restricted.push(path);
        return route.fulfill({ status: 403, json: { ok: false } });
      };
    }
    const page = await open('/console/reimbursements' + suffix, '[data-slot="notice"]', false, {}, samples);
    await page.getByText(/当前账号暂无财务审核权限/).first().waitFor();
    await resize(page, 360, 740);
    assert.equal(reads, 2, 'Only the initial session and one assignment refresh are allowed');
    assert.deepEqual(restricted, []);
    await page.close();
  }
}

async function checkLedgerSearch() {
  const searches = [];
  let failing = true;
  const page = await open('/console/reimbursements/ledger', '.rb-ledger__table tbody tr', false, {}, {
    '/api/reimbursements/ledger': route => {
      const search = new URL(route.request().url()).searchParams.get('search');
      searches.push(search);
      if (search && failing) return route.fulfill({ status: 400, json: { ok: false, message: '测试筛选失败' } });
      const row = { id: 'request', code: search ? 'BX-NEW' : 'BX-OLD', applicant: '合成申请人', amount: 360 };
      return route.fulfill({ json: { ok: true, rows: [row], totals: { count: 1, amountCents: 36000 } } });
    },
  });
  const field = page.locator('[name="ledgerSearch"]');
  await field.fill('三角巾');
  await field.press('Enter');
  await page.getByText(/测试筛选失败/).first().waitFor();
  // Wait past the input debounce so a second submission would be counted.
  await page.waitForTimeout(520);
  assert.deepEqual(searches, ['', '三角巾']);
  assert.equal(await page.locator('.rb-ledger__table').count(), 0);
  failing = false;
  await page.getByRole('button', { name: '刷新台账' }).click();
  await page.getByText('BX-NEW', { exact: true }).first().waitFor();
  await field.fill('');
  await field.blur();
  await page.getByText('BX-OLD', { exact: true }).first().waitFor();
  await page.waitForTimeout(520);
  assert.deepEqual(searches, ['', '三角巾', '三角巾', '']);
  await page.close();
}

async function checkCommunityRecords() {
  const samples = {
    '/api/community/morning/cards': {
      ok: true, stats: { pending: 1, published: 0, returned: 0, rejected: 0, exited: 0 },
      cards: [{
        id: 'C1', nickname: '合成同行', realName: '合成成员', campus: '仙林', status: '待审核',
        interestTags: ['摄影', '徒步'], submittedAt: '2026-12-28',
      }],
    },
    '/api/community/morning/revisions': { ok: true, revisions: [], stats: { pending: 0 } },
  };
  for (const view of ['birthday', 'morning']) {
    const selector = '.community-module [data-slot="data-table"]';
    const page = await open('/console/community/' + view, selector + ' tbody tr', false, {}, samples);
    const table = page.locator(selector).first();
    for (const width of [320, 360, 390, 720, 721, 740, 768, 844, 961, 1024, 1280, 1440]) {
      await resize(page, width, 1024);
      await checkHints(page, selector + ' input[type="search"]', width);
      const outside = await page.locator(
        '.community-module :is([data-slot="segmented"] button, .table-wrap, [data-slot="row-action"] button, .stack-4)',
      ).evaluateAll(elements => elements.filter(el => {
        const rect = el.getBoundingClientRect();
        const tableBox = el.closest('.table-wrap')?.getBoundingClientRect();
        return rect.width && (rect.left < -1 || rect.right > globalThis.innerWidth + 1 ||
          el.scrollWidth > el.clientWidth + 1 || (tableBox && (rect.left < tableBox.left - 1 || rect.right > tableBox.right + 1)));
      }).map(el => el.getAttribute('data-slot') || el.textContent.slice(0, 16)));
      assert.deepEqual(outside, [], view + ' at ' + width + 'px ' + outside.join(', '));
    }
    await resize(page, 768, 1024);
    const action = table.locator('[data-slot="row-action"] button').first();
    await action.focus();
    await action.click({ trial: true });
    const sort = table.locator('th[data-sortable]').first();
    const before = await sort.getAttribute('aria-sort');
    await sort.press('Enter');
    await page.waitForFunction(({ sel, original }) => {
      const direction = globalThis.document.querySelector(sel).getAttribute('aria-sort');
      return direction !== original && ['ascending', 'descending'].includes(direction);
    }, { sel: selector + ' th[data-sortable]', original: before });
    if (view === 'birthday') {
      const tabs = page.getByRole('radiogroup', { name: '参与人员视图' });
      await tabs.getByText(/黑名单/).click();
      await table.getByText('解除拉黑', { exact: true }).first().click({ trial: true });
      await tabs.getByText(/正常成员/).click();
      await table.getByText('解除拉黑', { exact: true }).first().waitFor({ state: 'hidden' });
    }
    await table.locator('tbody tr td').first().click();
    const detail = page.getByRole('dialog').first();
    await detail.waitFor();
    await page.keyboard.press('Escape');
    await detail.waitFor({ state: 'hidden' });
    await page.close();
  }
}

async function checkFilteredApprovals() {
  for (const program of ['morning', 'birthday']) {
    const morning = program === 'morning';
    const list = morning ? '/api/community/morning/cards' : '/api/community/submissions';
    const records = Array.from({ length: 31 }, (_, i) => ({
      id: 'sample-' + i, program, nickname: i === 26 ? '唯一匹配' : '其他记录' + i, realName: '合成成员',
      status: '待审核', campus: '仙林', content: '合成祝福', interestTags: ['摄影'], submittedAt: '2026-12-28',
    }));
    const samples = {
      [list]: { ok: true, stats: { pending: records.length, total: records.length }, [morning ? 'cards' : 'submissions']: records },
      '/api/community/morning/revisions': { ok: true, revisions: [], stats: { pending: 0 } },
      '/api/public/warmth/capabilities': { ok: true, birthday: { enabled: true, ready: true } },
    };
    const path = '/console/community/' + (morning ? 'morning' : 'birthday?tab=submissions');
    const page = await open(path, '[data-slot="batch-toolbar"]', false, {}, samples);
    const button = name => page.getByRole('button', { name, exact: true });
    const search = page.locator('.community-module input[type="search"]:visible').first();
    const calls = [];
    await page.route(origin + list + '/*/review', route => {
      calls.push(new URL(route.request().url()).pathname.split('/').at(-2));
      return route.fulfill({ json: { ok: true } });
    });
    await button('全选待审核').click();
    await button('通过所选（31）').waitFor();
    if (morning) {
      await page.getByRole('button', { name: '下一页', exact: true }).click();
      assert.ok(await page.getByRole('checkbox', { name: /唯一匹配/ }).isChecked());
    }
    await search.fill('无匹配');
    await button('通过所选（0）').waitFor();
    assert.ok(await button('全选待审核').isDisabled());
    await search.fill('唯一匹配');
    await button('全选待审核').click();
    await button('通过所选（1）').click();
    const confirm = button('全部通过');
    await confirm.waitFor();
    assert.ok(!(await page.locator('[role="dialog"]:visible,[role="alertdialog"]:visible').last().innerText()).includes('其他记录'));
    await confirm.click();
    await page.getByText('批量审核完成', { exact: true }).first().waitFor();
    assert.deepEqual(calls, ['sample-26']);
    await page.close();
  }
}

async function checkBlessingRecovery() {
  const records = ['missing', 'saved', 'unknown'].map(id => ({
    id, program: 'birthday', delivery: '祝福仓库', nickname: '合成作者', submittedAt: '2026-12-28',
    status: '已通过', content: '合成祝福 ' + id, libraryMissing: id === 'missing', libraryUnknown: id === 'unknown',
  }));
  const path = '/api/community/submissions';
  const attempts = [];
  const release = Promise.withResolvers();
  const page = await open('/console/community/birthday?tab=submissions', '[data-slot="batch-toolbar"]', false, {}, {
    '/api/public/warmth/capabilities': { ok: true, birthday: { enabled: true, ready: true } },
    [path]: { ok: true, stats: { approved: 3, total: 3 }, submissions: records },
  });
  try {
    await page.route(origin + path + '/*/review', async route => {
      const req = route.request();
      attempts.push([req.method(), new URL(req.url()).pathname, req.postDataJSON()]);
      if (attempts.length === 1) return route.fulfill({ status: 503, json: { ok: false, message: '合成写入未确认' } });
      await release.promise;
      return route.fulfill({ json: { ok: true, submission: { id: 'missing', status: '已通过' } } });
    });
    await page.getByRole('radiogroup', { name: '投稿视图' }).getByText('已通过（3）').click();
    const dialog = page.getByRole('dialog').last();
    const recover = dialog.getByRole('button', { name: '补入祝福库' });
    const openRow = id => page.getByRole('button', { name: '查看投稿 ' + id, exact: true }).click();
    await page.getByText('待补入库', { exact: true }).first().waitFor();
    await openRow('unknown');
    await dialog.getByText(/暂时无法核对/).waitFor();
    assert.equal(await recover.count(), 0);
    await draftButton(dialog, '关闭').click();
    await dialog.waitFor({ state: 'hidden' });
    await resize(page, 390, 844);
    await openRow('missing');
    await dialog.getByText(/祝福库缺少这条投稿/).waitFor();
    const failed = page.waitForResponse(r => r.status() === 503 && r.url().endsWith('/missing/review'));
    await recover.click();
    await failed;
    const second = page.waitForRequest(r => r.url().endsWith('/missing/review'));
    await recover.click();
    await second;
    await page.waitForFunction(() => Array.from(globalThis.document.querySelectorAll('[role=dialog] button')).some(button => button.disabled));
    assert.equal(attempts.length, 2);
    release.resolve();
    await dialog.waitFor({ state: 'hidden' });
    await page.getByText('待补入库', { exact: true }).first().waitFor({ state: 'hidden' });
    await openRow('missing');
    await dialog.getByText(/已经完成审核/).waitFor();
    assert.equal(await recover.count(), 0);
    const expected = ['POST', path + '/missing/review', { decision: 'approve', note: '', recoverLibrary: true }];
    assert.deepEqual(attempts, [expected, expected]);
  } finally {
    release.resolve();
    await page.close();
  }
}

async function checkAuditHistory() {
  const before = '2026-12-28T01:02:03.000Z';
  const positions = [];
  const page = await open('/console/audit', '.ops-audit__pager', false, {}, {
    '/api/audit/logs': route => {
      const params = new URL(route.request().url()).searchParams;
      const id = params.get('beforeId') || '';
      positions.push([params.get('before'), id]);
      const next = id === '' ? 'row3' : id === 'row3' ? 'row2' : '';
      const entries = !id ? [] : [{ id, at: before, actor: 'demo', action: 'event.confirm', result: 'success' }];
      return route.fulfill({ json: { ok: true, entries, scanned: 12, hasMore: Boolean(next), nextCursor: next ? { before, beforeId: next } : null } });
    },
  });
  const button = name => page.getByRole('button', { name, exact: true });
  await page.getByText('本批记录未匹配', { exact: true }).waitFor();
  await button('更早').click();
  await page.getByText('第 2 页', { exact: true }).waitFor();
  await button('更早').click();
  await page.getByText('第 3 页', { exact: true }).waitFor();
  await button('较新').click();
  await page.getByText('第 2 页', { exact: true }).waitFor();
  assert.deepEqual(positions, [[null, ''], [before, 'row3'], [before, 'row2'], [before, 'row3']]);
  await page.close();
}

async function checkCalendarAccess() {
  const fixture = calendarFixture();
  const page = await open('/console/calendar', '.activity-calendar', false, {}, {
    '/api/volunteer/workflow/calendar': fixture.respond,
  });
  try {
    await checkCalendarRefresh(page, fixture);
  } finally {
    await page.close();
  }
}

async function checkAuditFailureFilter() {
  const page = await open('/console/audit', '.ops-audit__pager');
  try {
    await page.getByRole('combobox', { name: '结果', exact: true }).click();
    const query = page.waitForResponse(response => new URL(response.url()).searchParams.get('result') === 'failed');
    await page.getByRole('option', { name: '失败', exact: true }).click();
    const payload = await (await query).json();
    assert.deepEqual([...new Set(payload.entries.map(entry => entry.result))].sort(), ['failed', 'failure', 'mail-failed']);
    const table = page.getByRole('table');
    // The unfiltered table already has all three failure codes. Wait for
    // React to replace those rows before checking the new result counts.
    await table.getByText('success', { exact: true }).first().waitFor({ state: 'detached' });
    for (const code of ['failed', 'failure', 'mail-failed']) {
      const matches = table.getByText(code, { exact: true });
      await matches.first().waitFor();
      assert.equal(await matches.count(), payload.entries.filter(entry => entry.result === code).length);
    }
    assert.equal(await table.getByText('success', { exact: true }).count(), 0);
  } finally {
    await page.close();
  }
}

async function checkFeedbackRefresh() {
  const item = { id: 'feedback-local', category: '活动', resolved: true, status: '已解决', version: 'original',
    content: '合成反馈', solution: '合成回复', resolutionMailStatus: '待发送' };
  let release;
  const gate = new Promise(done => { release = done; });
  let count = 0;
  const list = '/api/console/feedback';
  const page = await open('/console/feedback', '.feedback-inbox', false, {}, {
    [list]: async route => {
      if (++count === 2) await gate;
      return route.fulfill({ json: { ok: true, ready: true, items: [item] } });
    },
  });
  const writes = [];
  await page.route(origin + list + '/feedback-local', route => {
    writes.push(route.request().postDataJSON());
    return route.fulfill({ json: { ok: true, item: { resolved: false, status: '待解决', version: 'new' } } });
  });
  const button = name => page.getByRole('button', { name, exact: true });
  await page.getByRole('tab', { name: '全部状态' }).click();
  await page.getByText('处理结果邮件待发送', { exact: true }).waitFor();
  await Promise.all([page.waitForRequest(origin + list), button('刷新').click()]);
  await button('恢复待解决').click();
  await button('标记已解决').waitFor();
  release();
  await page.locator('.feedback-module [data-slot="region"][aria-busy]').waitFor({ state: 'hidden' });
  await button('标记已解决').click();
  await page.locator('textarea[name^="feedback-solution-"]').waitFor();
  assert.equal(await page.locator('.feedback-item').getAttribute('data-resolved'), 'false');
  assert.deepEqual(writes, [{ resolved: false, expectedVersion: 'original' }]);
  await page.close();
}

async function checkFeedbackCancel() {
  const list = '/api/console/feedback';
  const item = { id: 'feedback-draft', category: '活动', resolved: false, status: '待解决', version: 'sample', content: '合成反馈' };
  const page = await open('/console/feedback', '.feedback-inbox', false, {}, {
    [list]: { ok: true, ready: true, items: [item] },
  });
  const writes = [];
  let allow;
  const gate = new Promise(done => { allow = done; });
  const url = origin + list + '/' + item.id;
  await page.route(url, async route => {
    writes.push(route.request().postDataJSON());
    if (writes.length === 1) {
      await gate;
      return route.fulfill({ status: 400, json: { ok: false, message: '请补充反馈说明' } });
    }
    return route.fulfill({ json: { ok: true, item: { resolved: true, status: '已解决', version: 'next' } } });
  });
  const button = name => page.getByRole('button', { name, exact: true });
  await button('标记已解决').click();
  const field = page.locator('textarea[name^="feedback-solution-"]');
  await field.waitFor();
  await resize(page, 1280, 800);
  await field.fill('合成回复');
  // Switching between drawer and sheet must not mark a dirty reply as saved.
  const initial = await page.getByRole('dialog').getAttribute('id');
  await resize(page, 390, 844);
  await page.locator('.overlay-sheet').waitFor();
  assert.equal(await page.getByRole('dialog').getAttribute('id'), initial);
  assert.equal(await field.inputValue(), '合成回复');
  await button('取消').click();
  const discard = page.getByRole('dialog', { name: '放弃未保存的修改？' });
  await discard.waitFor();
  await resize(page, 844, 390);
  await page.locator('.overlay-drawer').waitFor();
  await discard.getByRole('button', { name: '取消', exact: true }).click();
  await discard.waitFor({ state: 'hidden' });
  assert.deepEqual(writes, []);
  assert.equal(await field.inputValue(), '合成回复');
  const submit = button('保存并发送结果');
  await Promise.all([page.waitForRequest(url), submit.click()]);
  assert.equal(await field.isDisabled(), true);
  await page.keyboard.press('Escape');
  assert.ok(await field.isVisible());
  allow();
  await page.getByText('请补充反馈说明', { exact: true }).first().waitFor();
  assert.equal(await field.inputValue(), '合成回复');
  await field.fill('已核实并修复');
  await submit.click();
  await field.waitFor({ state: 'hidden' });
  assert.deepEqual(writes, ['合成回复', '已核实并修复'].map(solution => ({ resolved: true, solution, expectedVersion: 'sample' })));
  await page.close();
}

async function checkShowcaseDetail() {
  const page = await open('/console/showcase', 'tbody tr .t-clamp-1');
  const preview = page.locator('tbody tr .t-clamp-1').filter({ hasText: /^https:\/\// }).first();
  const url = await preview.innerText();
  await preview.click();
  const full = page.locator('code').filter({ hasText: url }).first();
  await full.waitFor();
  for (const width of [320, 390, 768, 912, 932, 961, 1280, 1440]) {
    await resize(page, width, 800);
    const clipped = await full.evaluate(el => {
      const range = globalThis.document.createRange();
      range.selectNodeContents(el);
      const rects = Array.from(range.getClientRects());
      return !rects.length || rects.some(box => box.left < -1 || box.right > globalThis.innerWidth + 1);
    });
    assert.equal(clipped, false, 'Article URL in detail at ' + width + 'px');
    assert.equal(await full.textContent(), url);
  }
  await page.keyboard.press('Escape');
  await page.close();
}

async function checkLegacyBoard() {
  const page = await open('/games/uno', '.uno-board__felt.is-fitted', true);
  const board = page.locator('.uno-board__felt');
  const waitForBoard = fullscreen => page.waitForFunction(full => {
    const el = globalThis.document.querySelector('.uno-board__felt');
    if (!el) return false;
    const box = el.getBoundingClientRect();
    if (full && (!el.closest('.uno-page--immersive, .uno-page:fullscreen') || box.top < -1 || box.left < -1 ||
      box.right > globalThis.innerWidth + 1 || box.bottom > globalThis.innerHeight + 1)) return false;
    const cards = el.querySelectorAll('.uno-hand--table .uno-card');
    const elements = el.querySelectorAll(
      '.uno-hand--table .uno-card, .uno-actions button, .uno-seat__name, .uno-seat__count, .uno-turn__text, .uno-pile__img',
    );
    return cards.length > 0 && [...elements].every(item => {
      const r = item.getBoundingClientRect();
      return !r.width || !r.height || (r.left >= box.left - 2 && r.top >= box.top - 2 &&
        r.right <= box.right + 2 && r.bottom <= box.bottom + 2);
    });
  }, fullscreen);
  for (const [width, height] of [[320, 568], [390, 844], [568, 320], [667, 375], [844, 390], [961, 540], [1366, 768]]) {
    await resize(page, width, height);
    const dismiss = page.getByRole('button', { name: '仍用竖屏', exact: true });
    if (await dismiss.isVisible()) await dismiss.click();
    await waitForBoard(false);
  }
  for (const fallback of [false, true]) {
    await resize(page, 568, 320);
    if (fallback) {
      // Exercise the in-page layout when native fullscreen is unavailable.
      await page.locator('.uno-page').evaluate(el => {
        for (const key of ['requestFullscreen', 'webkitRequestFullscreen']) {
          Object.defineProperty(el, key, { configurable: true, value: undefined });
        }
      });
    }
    const actions = page.locator('.uno-head__actions button');
    await actions.filter({ hasText: /^全屏$/ }).first().click();
    // Firefox exits native fullscreen if Playwright resizes its viewport at this point.
    await waitForBoard(true);
    if (fallback) {
      await page.locator('.uno-page--immersive').waitFor();
      assert.deepEqual(await page.evaluate(() => [globalThis.innerWidth, globalThis.innerHeight]), [568, 320]);
    }
    await board.locator('.uno-hand--table button:enabled, .uno-actions button:enabled').first().click({ trial: true });
    await actions.filter({ hasText: /^退出全屏$/ }).first().click();
    await actions.filter({ hasText: /^全屏$/ }).first().waitFor();
  }
  await page.close();
}

async function checkRoster() {
  // The synthetic account can reopen a draft. Choose the roster scenario explicitly.
  const page = await open('/console/events', '.activity-v2-stage-scroll');
  const directory = page.locator('.activity-v2-stage-scroll');
  await directory.getByText('报名中', { exact: true }).click();
  await page.locator('.activity-v2-card').filter({ hasText: '工位值班（合成界面测试）' }).first().click();
  const details = page.locator('.activity-legacy-content').first();
  await details.locator('.activity-roster').first().waitFor();
  for (const width of [961, 1024, 1180, 1280, 1366, 1536, 1920]) {
    await resize(page, width, 768);
    for (const target of [directory, details]) {
      const overflow = await target.evaluate(el => el.scrollWidth - el.clientWidth);
      assert.ok(overflow <= 1, 'Activity controls clipped by ' + overflow + 'px at ' + width + 'px');
    }
    await page.locator('.activity-roster-search').getByText('筛选', { exact: true }).first().click({ trial: true });
  }
  await resize(page, 1024, 768);
  const toggle = page.locator('.activity-v2-collapse').first();
  await toggle.click();
  await directory.waitFor({ state: 'hidden' });
  await toggle.click();
  await directory.waitFor();
  await page.getByRole('button', { name: /编辑成功邮件/ }).first().click();
  await page.getByRole('dialog').first().waitFor();
  await page.keyboard.press('Escape');
  await page.close();
}

async function checkRegistrationAfterJobRemoval() {
  const root = '/api/volunteer/workflow';
  const id = 'synthetic-registration-group';
  const parent = {
    _id: id, 活动ID: id, 活动名称: '合成报名岗位测试', 状态: '报名中', 活动地区: '南京地区', 组织类别: '生命中心',
    报名页配置: JSON.stringify({
      workspaceSubmission: { origin: true }, approval: { mode: 'workspace-regional' }, bookingMode: 'grouped',
      positionPlan: { complete: true, groupId: 'group', eventIds: ['current'] },
    }),
    approvalAccess: { canManageRegistration: true },
  };
  const child = {
    ...parent, _id: 'current', 活动ID: 'current', 岗位: '现有服务岗',
    报名页配置: JSON.stringify({ parentActivityId: id, ordinary: { groupId: 'group' } }),
  };
  const retired = { ...child, _id: 'retired', 活动ID: 'retired', 岗位: '已移除摄影岗', 状态: '已归档' };
  const detail = {
    ok: true, events: [parent, retired, child], ledger: [],
    registrations: [
      { _id: 'current-booking', 活动ID: 'current', 姓名: '合成服务同学', 学号: '20300001', 报名状态: '已确认' },
      { _id: 'cancelled', 活动ID: 'current', 姓名: '合成取消同学', 学号: '20300002', 报名状态: '已取消' },
      { _id: 'withdrawn', 活动ID: 'current', 姓名: '合成撤回同学', 学号: '20300003', 报名状态: '已撤回' },
    ],
  };
  const samples = {
    [root + '/catalog']: { ok: true, lazyDetails: true, canManageActivities: true, events: [parent] },
    [root + '/events/' + id + '/detail']: detail,
  };
  const page = await open('/console/events?event=' + id, '.activity-registration-workspace', false, {}, samples);
  const workspace = page.locator('.activity-registration-workspace');
  const statuses = workspace.getByRole('radiogroup', { name: '报名状态' });
  for (const width of [1440, 1280, 1024, 1008, 1000, 961, 960, 768, 720, 430, 390, 320]) {
    await resize(page, width, 800);
    const stages = page.locator('.activity-v2-stages').first();
    assert.ok(await stages.evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'Activity stages cut off at ' + width + 'px');
    assert.equal(await workspace.getByText(/已移除摄影岗/).count(), 0, 'Removed position is still in the registration selector');
    await workspace.getByText('合成服务同学', { exact: true }).first().waitFor();
    const clipped = await statuses.evaluate(node => {
      const frame = node.parentElement.getBoundingClientRect();
      return [...node.querySelectorAll('button')].filter(button => {
        const rect = button.getBoundingClientRect();
        return rect.left < frame.left - 1 || rect.right > frame.right + 1 || button.scrollWidth > button.clientWidth + 1;
      }).map(button => button.textContent);
    });
    assert.deepEqual(clipped, [], 'Registration filters cut off at ' + width + 'px');
  }
  for (const label of ['全部状态', '待判定', '报名成功', '报名失败', '已请假', '已取消', '请假待审批', '已撤回']) {
    const choice = statuses.getByRole('radio', { name: label, exact: true });
    await choice.click();
    assert.equal(await choice.getAttribute('aria-checked'), 'true');
  }
  await workspace.getByText('合成撤回同学', { exact: true }).first().waitFor();
  assert.equal(await workspace.getByText('合成服务同学', { exact: true }).count(), 0);
  await statuses.getByRole('radio', { name: '已撤回' }).press('Home');
  await workspace.getByText('合成服务同学', { exact: true }).first().waitFor();
  await workspace.getByRole('button', { name: '报名截止', exact: true }).click();
  await page.getByRole('button', { name: '确认截止', exact: true }).waitFor();
  await page.close();
}


function activitySamples(blood) {
  const root = '/api/volunteer/workflow', id = blood ? 'proof-event' : 'running-sample', base = root + '/events/' + id;
  const event = {
    _id: id, 活动ID: id, 活动名称: blood ? '合成补签活动' : '合成时长初审', 状态: '进行中', 活动地区: '南京地区', 组织类别: '生命中心',
    报名日期: '2026-10-12', 报名时段: '上午 11~15点', 地点: '新街口中央', 服务时长: 4, 培训时长: 1, 交通时长: 0,
    报名页配置: JSON.stringify(blood ? { source: { kind: 'generated_blood' },
      blood: { start: '2026-10-12T11:00:00+08:00', end: '2026-10-12T15:00:00+08:00' } }
      : { workspaceSubmission: { origin: true }, approval: { mode: 'workspace-regional' } }),
    approvalAccess: { canManageRegistration: true },
  };
  const registrations = ['合成甲', '合成乙'].map((name, i) => ({
    _id: 'reg-' + i, 活动ID: id, 姓名: name, 学号: '99999000' + i, 报名状态: '已确认',
    报名日期: event.报名日期, 报名时段: event.报名时段,
  }));
  const review = { ok: true, result: { status: 'draft', token: 'v1', entries: [], canRecord: true } };
  return { root, base, path: '/console/events?event=' + id, review, samples: {
    [root + '/directory']: { ok: true, people: [] },
    [root + '/workspace-drafts']: { ok: true, drafts: [] },
    [root + '/catalog']: { ok: true, lazyDetails: true, canManageActivities: true, events: [event] },
    [base + '/detail']: { ok: true, events: [event], registrations, ledger: [], checkins: [] },
    [base + '/members']: { ok: true, people: [] },
    [base + '/running-review']: review,
    [base + '/mail-status']: { ok: true, items: [] },
    [root + '/registrations/reg-0/attendance-detail']: { ok: true, studentId: '999990000', hasPhoto: false, legacy: [], warnings: [] },
  } };
}

async function checkRunningSubset() {
  const { path, base, review, samples } = activitySamples(false);
  const page = await open(path, '.activity-running-workspace', false, {}, samples);
  const work = page.locator('.activity-running-workspace');
  const calls = [];
  await page.route(origin + base + '/running-*', route => {
    const request = route.request();
    if (request.method() === 'GET') return route.fallback();
    const body = request.postDataJSON();
    calls.push([request.method(), new URL(request.url()).pathname, body.items.map(item => item.id), body.token]);
    if (calls.length === 1) return route.fulfill({ status: 400, json: { ok: false, message: '请核对初审记录' } });
    review.result = { ...review.result, token: 'v2', entries: body.items };
    return route.fulfill({ json: { ok: true, result: { saved: true } } });
  });
  await work.getByRole('checkbox', { name: '选择合成甲' }).first().check();
  const bulk = work.getByRole('button', { name: '批量负责人初审' });
  await bulk.click();
  const dialog = page.getByRole('dialog').last();
  await dialog.getByText('合成甲', { exact: true }).first().waitFor();
  assert.equal(await dialog.getByText('合成乙', { exact: true }).count(), 0);
  assert.equal(await dialog.getByRole('button', { name: '预览时长表' }).count(), 0);
  // The editor is mounted outside the activity workspace. Page width alone
  // cannot detect a desktop-sized table scrolling inside the mobile sheet.
  const reviewTable = dialog.locator('.activity-running-review-table');
  for (const [width, height] of [[320, 568], [390, 844], [568, 320], [720, 540]]) {
    await resize(page, width, height);
    await page.locator('.overlay-sheet').waitFor();
    const result = await reviewTable.evaluate(panel => {
      const rect = panel.getBoundingClientRect();
      const cells = [...panel.querySelectorAll('td[data-label]')];
      const controls = [...panel.querySelectorAll('input:not([type="hidden"]), button')].filter(control => control.offsetWidth);
      return {
        overflow: panel.scrollWidth - panel.clientWidth,
        labels: cells.length,
        fields: controls.length,
        clipped: [...cells, ...controls].some(node => {
          const box = node.getBoundingClientRect();
          return box.left < rect.left - 1 || box.right > rect.right + 1;
        }),
      };
    });
    assert.ok(result.labels >= 10 && result.fields >= 6 && result.overflow <= 1 && !result.clipped,
      'Review form at ' + width + 'px ' + JSON.stringify(result));
  }
  await resize(page, 320, 568);
  const hours = reviewTable.getByRole('spinbutton', { name: '合成甲 服务时长' });
  const initialHours = await hours.inputValue();
  await hours.fill('3');
  await resize(page, 844, 390);
  assert.equal(await hours.inputValue(), '3');
  await hours.fill(initialHours);
  await resize(page, 1280, 800);
  assert.equal(calls.length, 0);
  const save = dialog.getByRole('button', { name: '保存初审' });
  await save.click();
  await dialog.getByText('请核对初审记录').waitFor();
  await save.click();
  await dialog.waitFor({ state: 'hidden' });
  const expected = ['PATCH', base + '/running-review', ['reg-0'], 'v1'];
  assert.deepEqual(calls, [expected, expected]);
  assert.equal(await bulk.isDisabled(), true);
  await work.getByRole('button', { name: '上传及预览时长表' }).click();
  await dialog.getByText('合成乙', { exact: true }).first().waitFor();
  await dialog.getByRole('button', { name: '预览时长表' }).waitFor();
  // The overlay is mounted outside ConsoleShell. Its download button must
  // remain usable after cancelling, without writing another review.
  const template = dialog.getByRole('button', { name: '下载名单模板' });
  const requests = [];
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await page.route(origin + base + '/running-template', async route => {
    requests.push(route.request().method());
    if (requests.length === 1) {
      await pending;
      return route.abort().catch(() => {});
    }
    return route.fulfill({ contentType: 'application/octet-stream', body: 'synthetic template' });
  });
  await Promise.all([page.waitForRequest(origin + base + '/running-template'), template.click()]);
  await dialog.getByRole('button', { name: '取消下载' }).click();
  await template.click({ trial: true });
  release();
  const [file] = await Promise.all([page.waitForEvent('download'), template.click()]);
  assert.equal(file.suggestedFilename(), '时长初审名单.xlsx');
  assert.deepEqual(requests, ['GET', 'GET']);
  assert.equal(calls.length, 2);
  await page.close();
}

async function checkRecordNotifications() {
  // Use IDs and labels from the local preview. A notification must select its
  // own row even when the previous target used the same page, tab or ID.
  const get = async path => {
    const response = await fetch(origin + '/api/' + path);
    assert.equal(response.status, 200);
    return response.json();
  };
  const [board, articles, registrations, posts] = await Promise.all([
    get('outreach/overview'), get('outreach/public-submissions'),
    get('community/interests'), get('community/submissions'),
  ]);
  const pair = (kind, rows, label, program) => rows.slice(0, 2).map(row => ({
    target: { kind, id: row.id, program }, expected: row[label],
  }));
  const run = async (view, targets, samples = {}) => {
    assert.equal(targets.length, 4);
    const items = targets.map(({ target }, index) => ({
      view, target, priority: 'high', type: '合成提醒', title: '核对记录 ' + index,
    }));
    const page = await open('/console/' + view, 'button[aria-label="通知中心"]', false,
      { viewport: { width: 1366, height: 768 } }, {
        ...samples,
        '/api/notifications/overview': { ok: true, items, stats: { high: 4, medium: 0, low: 0, total: 4 } },
      });
    const details = page.locator('aside.inspector:visible, [role=dialog]:visible');
    await page.evaluate(() => { globalThis.pendingNotificationTest = true; });
    try {
      for (const index of [0, 1, 2, 3, 3]) {
        const { expected, target } = targets[index];
        assert.ok(expected);
        await page.getByRole('button', { name: '通知中心', exact: true }).click();
        const drawer = page.getByRole('dialog').filter({ hasText: '核对记录 0' });
        await drawer.getByRole('button', { name: '处理', exact: true }).nth(index).click();
        await drawer.waitFor({ state: 'hidden' });
        const selected = details.filter({ hasText: expected });
        await selected.waitFor();
        assert.equal(await details.count(), 1);
        assert.equal(await page.evaluate(() => globalThis.pendingNotificationTest), true);
        assert.equal(new URL(page.url()).searchParams.has(target.kind), false);
        await selected.getByRole('button', { name: /^关闭(详情)?$/ }).first().click();
        await selected.waitFor({ state: 'hidden' });
      }
    } finally {
      await page.close();
    }
  };
  await run('outreach', [
    ...pair('campaign', board.campaigns, 'title'), ...pair('submission', articles.submissions, 'title'),
  ]);
  await run('community', [
    ...pair('interest', registrations.interests, 'nickname', 'birthday'),
    ...pair('submission', posts.submissions, 'id', 'birthday'),
  ]);
  const fixture = await materialProductionServer();
  try {
    fixture.state.role = 'manager';
    const overview = '/api/materials/overview';
    const data = await fetch(fixture.origin + overview).then(response => response.json());
    const QRCode = (await import('qrcode')).default;
    const images = {};
    for (const item of data.inventory.slice(0, 2)) {
      const body = await QRCode.toString(item.code, { type: 'svg' });
      images['/api/materials/inventory/' + item.id + '/qr'] = route => route.fulfill({ contentType: 'image/svg+xml', body });
    }
    await run('materials', [
      ...pair('application', data.applications, 'code'), ...pair('inventory', data.inventory, 'code'),
    ], { [overview]: data, ...images });
  } finally {
    await fixture.close();
  }
}

async function checkActivitySourceNotification() {
  const root = '/api/volunteer/workflow';
  const base = { 活动地区: '南京地区', 组织类别: '生命中心', 状态: '报名中', 报名日期: '2030-04-20' };
  const other = { ...base, _id: 'unrelated', 活动ID: 'source-a', 活动名称: '合成默认活动', 报名页配置: '{}' };
  const adopted = {
    ...base, _id: 'right', 活动ID: 'workflow-a', 活动名称: '合成已纳入的目标活动',
    报名页配置: JSON.stringify({ source: { key: 'managed:source-a', kind: 'managed' } }),
  };
  const notify = (id, title) => ({ view: 'activities', title, priority: 'high', target: { kind: 'source', id } });
  const items = [notify('managed:source-a', '合成提醒一'), notify('managed:source-b', '合成提醒二'), notify('managed:missing', '合成提醒三')];
  const samples = {
    [root + '/catalog']: { ok: true, lazyDetails: true, canManageActivities: true, events: [other, adopted] },
    [root + '/workspace-drafts']: { ok: true, drafts: [] },
    [root + '/events/right/detail']: { ok: true, events: [adopted], registrations: [], ledger: [], checkins: [] },
    [root + '/sources']: { ok: true, sources: [
      { key: 'managed:other', name: '合成其他来源' },
      { key: 'managed:source-b', name: '合成尚未纳入的目标来源' },
    ] },
    '/api/notifications/overview': { ok: true, items, stats: { high: 3, medium: 0, low: 0, total: 3 } },
  };
  const page = await open('/console/overview', 'button[aria-label="通知中心"]', false, {}, samples);
  const detail = page.locator('.activity-v2-detail .activity-v2-heading');
  const source = page.getByRole('region', { name: '待办来源活动' });
  const clickNotification = async index => {
    await page.locator('button[aria-label="通知中心"]').click();
    const drawer = page.getByRole('dialog').filter({ hasText: '合成提醒一' });
    await drawer.getByRole('button', { name: '处理', exact: true }).nth(index).click();
    await drawer.waitFor({ state: 'hidden' });
  };
  try {
    await clickNotification(0);
    await detail.getByText(adopted.活动名称, { exact: true }).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('event'), adopted._id);
    assert.equal(new URL(page.url()).searchParams.has('source'), false);
    await resize(page, 390, 844);
    await clickNotification(1);
    await source.getByText('合成尚未纳入的目标来源', { exact: true }).waitFor();
    assert.equal(await source.getByText('合成其他来源', { exact: true }).count(), 0);
    assert.equal(await detail.count(), 0);
    await resize(page, 1366, 768);
    await clickNotification(2);
    await source.getByText('无法定位对应来源活动', { exact: true }).waitFor();
    assert.equal(await detail.count(), 0);
    assert.equal(new URL(page.url()).searchParams.get('source'), 'managed:missing');
    await page.goto(taskRoute(items[0]) + '&source=managed:other');
    await page.getByText('无法定位对应来源活动，链接中的来源编号不正确。').waitFor();
    assert.equal(await detail.count(), 0);
  } finally {
    await page.close();
  }
}

async function checkMaterialLoss() {
  const fixture = await materialProductionServer();
  fixture.state.role = 'manager';
  const loan = fixture.data['物资管理'].find(row => row._id === 'synthetic-overdue');
  loan['借用用途'] = '合成归还核查';
  const overview = '/api/materials/overview';
  const read = () => fetch(fixture.origin + overview).then(response => response.json());
  const stock = data => data.inventory.find(item => item.code === 'NJU-RC-synthetic-pressure').quantity;
  const writes = [];
  let page;
  try {
    const before = stock(await read());
    page = await open('/console/materials?tab=applications', ':visible:text-is("合成归还核查")', false,
      { viewport: { width: 390, height: 844 } }, {
        [overview]: async route => {
          const data = await read();
          const unlinked = data.applications.find(row => row.id === 'synthetic-approved');
          Object.assign(unlinked, { purpose: '合成缺失关联记录', requestedAssetCode: null, needsVerification: true });
          return route.fulfill({ json: data });
        },
      });
    await page.route(origin + '/api/materials/applications/synthetic-overdue/return', async route => {
      const request = route.request();
      const response = await fetch(fixture.origin + new URL(request.url()).pathname, {
        method: request.method(), body: request.postDataBuffer(),
        headers: { 'content-type': request.headers()['content-type'], 'x-csrf-token': fixture.csrf },
      });
      writes.push(response.status);
      return route.fulfill({ status: response.status, json: await response.json() });
    });
    const row = text => page.getByText(text, { exact: true }).filter({ visible: true }).last();
    const button = name => page.getByRole('button', { name, exact: true }).last();
    await row('合成归还核查').click();
    await button('登记归还').click();
    await page.locator('[name=quantity]').fill('0');
    await page.locator('[name=lossQuantity]').fill('5');
    await page.locator('[name=note]').fill('合成全部损耗核查');
    await button('确认归还').click();
    await button('确认归还').click();
    await row('归还已写入流水').waitFor();
    await button('完成').click();
    await page.getByRole('dialog').first().waitFor({ state: 'hidden' });
    assert.deepEqual(writes, [200]);
    assert.equal(stock(await read()), before);
    assert.equal(loan['状态'], '已归还');
    assert.equal(loan['归还件数'], 0);
    const flows = fixture.data['物资流水表'].filter(r => r['申请单ID'] === loan._id && r['操作类型'] === '归还');
    assert.deepEqual(flows.map(r => [r['数量'], r['损耗数量']]), [[0, 5]]);
    await row('合成缺失关联记录').click();
    await row('申请物资待核实').waitFor();
    const inspector = page.locator('aside.inspector, [role=dialog]').filter({ hasText: '申请物资待核实' }).last();
    await inspector.waitFor();
    assert.equal(await inspector.getByRole('button', { name: '登记出库' }).count(), 0);
  } finally {
    await page?.close();
    await fixture.close();
  }
}

async function checkAssetScan() {
  const fixture = await materialProductionServer();
  fixture.state.role = 'manager';
  const inventory = fixture.data['工位物资表'];
  inventory.find(r => r._id === 'synthetic-kit')['资产编码'] = 'Legacy-Kit-042';
  const overview = '/api/materials/overview';
  const release = Promise.withResolvers();
  let page;
  try {
    page = await open('/console/materials?tab=inventory', 'button:visible:has-text("扫码定位")', false, {}, {
      [overview]: await fetch(fixture.origin + overview).then(r => r.json()),
      '/api/materials/scan': async route => {
        const url = new URL(route.request().url());
        const slow = url.searchParams.get('code') === 'synthetic-kit';
        if (slow) await release.promise;
        const response = await fetch(fixture.origin + url.pathname + url.search);
        await route.fulfill({ status: response.status, json: await response.json() });
      },
    });
    const button = name => page.getByRole('button', { name, exact: true }).last();
    await button('扫码定位').click();
    const drawer = page.getByRole('dialog').last();
    const code = drawer.locator('[name=code]');
    const lookup = async value => {
      await code.fill(value);
      await button('定位物资').click();
    };
    await lookup('Legacy-Kit-042');
    await drawer.getByText('NJU-RC-synthetic-kit', { exact: true }).waitFor();
    const slow = origin + '/api/materials/scan?code=synthetic-kit';
    await Promise.all([page.waitForRequest(slow), lookup('synthetic-kit')]);
    await lookup('NJU-RC-synthetic-pressure');
    await drawer.getByText('NJU-RC-synthetic-pressure', { exact: true }).waitFor();
    const returned = page.waitForResponse(slow);
    release.resolve();
    await (await returned).finished();
    await resize(page, 1280, 800);
    assert.equal(await drawer.getByText('NJU-RC-synthetic-kit', { exact: true }).count(), 0);
    await code.fill('synthetic-kit');
    await drawer.getByRole('button', { name: '入库', exact: true }).waitFor({ state: 'hidden' });
    await lookup('NJU-RC-synthetic-pressure');
    await drawer.getByRole('button', { name: '入库', exact: true }).click();
    await button('预览并确认写入').waitFor();
    await code.waitFor({ state: 'hidden' });
    assert.equal(await page.getByRole('dialog').count(), 1);
    assert.equal(await page.getByText('放弃未保存的修改？').count(), 0);
  } finally {
    release.resolve();
    await page?.close();
    await fixture.close();
  }
}

async function checkMaterialRecovery() {
  for (const inbound of [false, true]) {
    const queue = inbound ? 'inbound' : 'returns';
    const record = { id: 'pending-' + queue, code: 'SAMPLE', assetCode: 'NJU-RC-sample', name: '合成物资',
      quantity: 2, unit: '件', status: 'pending', revision: 1, processing: true, reviewNote: '原核对意见' };
    const data = { ok: true, records: [record], registrationReady: true };
    const endpoint = '/materials/' + queue;
    const page = await open('/console' + endpoint, '.mt-review-row', false, {
      viewport: inbound ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    }, { ['/api' + endpoint]: data, ['/api/preview' + endpoint]: data });
    const writes = [];
    await page.route(url => ['/api', '/api/preview'].some(prefix => url.pathname === prefix + endpoint + '/' + record.id + '/review'), route => {
      writes.push(route.request().postDataJSON());
      data.records = [];
      return route.fulfill({ json: { ok: true, record: { ...record, processing: false, status: 'approved' } } });
    });
    const button = name => page.getByRole('button', { name, exact: true });
    await button(inbound ? '核对入库' : '核对归还').click();
    const note = page.locator('textarea[name$="ReviewNote"]');
    await note.waitFor();
    assert.equal(await note.inputValue(), record.reviewNote);
    assert.equal(await note.isEditable(), false);
    assert.equal(await button(inbound ? '拒绝登记' : '退回登记').isDisabled(), true);
    await page.getByRole('checkbox', { name: /已核对/ }).click();
    await button(inbound ? '核对通过并入库' : '核对通过并入账').click();
    await button(inbound ? '确认入库' : '确认入账').click();
    await note.waitFor({ state: 'hidden' });
    await page.locator('.mt-review-row').waitFor({ state: 'hidden' });
    assert.deepEqual(writes, [{ action: 'approve', revision: 1, physicalChecked: true, note: record.reviewNote }]);
    await page.close();
  }
}

async function checkAttendanceSupplement() {
  const { path, root, base, samples } = activitySamples(true);
  const page = await open(path, '.activity-legacy-workspace', false, {}, samples);
  const writes = [];
  // WebKit can omit Blob bodies from intercepted requests. Capture the
  // original fetch body in the page as well, without altering the request.
  await page.evaluate(() => {
    const send = globalThis.fetch.bind(globalThis);
    globalThis.fetch = async (path, init) => {
      if (String(path).endsWith('/attendance-supplement')) {
        const request = new Request(path, init);
        const bytes = new Uint8Array(await request.arrayBuffer());
        globalThis.uploadPrefix = Array.from(bytes.slice(0, 3));
      }
      return send(path, init);
    };
  });
  await page.route(origin + root + '/registrations/reg-0/attendance-supplement', route => {
    const request = route.request();
    writes.push([request.method(), request.headers()['content-type']]);
    return route.fulfill({ json: { ok: true, result: { submitted: true } } });
  });
  await page.route(origin + base + '/attendance-batch', route => {
    writes.push('unexpected approval');
    return route.fulfill({ json: { ok: true, results: [] } });
  });
  await page.getByText('签到与初审', { exact: true }).first().click();
  await page.getByRole('button', { name: /^(查看签到(记录|详情)|核实到场与初审|签到详情)$/ }).first().click();
  const dialog = page.getByRole('dialog').last();
  const bytes = await page.evaluate(() => {
    const canvas = globalThis.document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    canvas.getContext('2d').fillRect(0, 0, 32, 32);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await dialog.getByLabel('签到凭证照片').setInputFiles({ name: 'synthetic.png', mimeType: 'image/png', buffer: Buffer.from(bytes, 'base64') });
  await dialog.getByRole('button', { name: '上传签到凭证', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.deepEqual(writes, [['POST', 'image/jpeg']]);
  assert.deepEqual(await page.evaluate(() => globalThis.uploadPrefix), [0xff, 0xd8, 0xff]);
  await page.close();
}

async function checkRunningRegistrationExport() {
  const root = '/api/volunteer/workflow';
  const id = 'synthetic-running-export';
  const base = root + '/events/' + id;
  const event = {
    _id: id, 活动ID: id, 活动名称: '合成截止报名活动', 状态: '进行中', 活动地区: '南京地区', 组织类别: '生命中心',
    报名页配置: JSON.stringify({ workspaceSubmission: { origin: true }, approval: { mode: 'workspace-regional' } }),
    approvalAccess: { canManageRegistration: true },
  };
  const samples = {
    [root + '/catalog']: { ok: true, lazyDetails: true, canManageActivities: true, events: [event] },
    [base + '/detail']: { ok: true, events: [event], registrations: [], ledger: [] },
    [base + '/running-review']: { ok: true, result: { entries: [], canRecord: false, canRecordReason: '项目内班次状态不一致' } },
  };
  const path = '/console/events?event=' + id;
  const page = await open(path, '.activity-running-workspace', false, {}, samples);
  const workspace = page.locator('.activity-running-workspace');
  const button = workspace.getByRole('button', { name: '下载报名信息表', exact: true });
  await workspace.getByText('项目内班次状态不一致', { exact: true }).waitFor();
  assert.equal(await workspace.getByRole('button', { name: '上传及预览时长表' }).isDisabled(), true);
  for (const width of [1280, 961, 390, 320]) {
    await resize(page, width, 768);
    await button.click({ trial: true });
    assert.ok(await workspace.evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'Running controls overflow at ' + width);
  }
  const methods = [];
  const release = Promise.withResolvers();
  const endpoint = origin + base + '/registration-export';
  let files = 0;
  page.on('download', () => { files += 1; });
  await page.route(endpoint, async route => {
    methods.push(route.request().method());
    if (methods.length === 1) {
      await release.promise;
      await route.abort().catch(() => {});
      return;
    }
    return route.fulfill({ contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', body: 'synthetic workbook' });
  });
  const first = page.waitForRequest(req => req.url() === endpoint);
  try {
    await button.click();
    await first;
    const cancel = workspace.getByRole('button', { name: '取消下载', exact: true });
    await cancel.click();
    await button.waitFor();
    assert.equal(files, 0);
    assert.equal(await page.getByText('报名信息表下载失败', { exact: true }).count(), 0);
  } finally {
    release.resolve();
  }
  const [file] = await Promise.all([page.waitForEvent('download'), button.click()]);
  assert.equal(file.suggestedFilename(), event.活动名称 + '-报名信息表.xlsx');
  assert.deepEqual(methods, ['GET', 'GET']);
  assert.equal(files, 1);
  await page.close();

  event.approvalAccess.canManageRegistration = false;
  const readOnly = await open(path, '.activity-running-workspace', false, {}, samples);
  await readOnly.getByText('项目内班次状态不一致', { exact: true }).waitFor();
  assert.equal(await readOnly.getByRole('button', { name: '下载报名信息表', exact: true }).count(), 0);
  await readOnly.close();
}

async function checkDraftLayout() {
  const page = await open('/console/events', '.activity-v2-stage-scroll');
  await page.locator('.activity-v2-stage-scroll').getByText('草稿', { exact: true }).click();
  await page.locator('.activity-v2-card').filter({ hasText: '合成草稿' }).first().click();
  const workspace = page.locator('.activity-v2-detail .activity-draft-workspace');
  const form = workspace.locator('.activity-draft-workspace__form');
  const fields = form.locator('.activity-draft-grid .select-menu__value');
  await fields.nth(1).waitFor();
  const save = workspace.getByRole('button', { name: '保存草稿', exact: true });
  for (const [width, height] of [[961, 540], [980, 600], [1024, 768], [1152, 864], [1280, 720], [1366, 768]]) {
    await resize(page, width, height);
    const values = await fields.evaluateAll(nodes => nodes.slice(0, 2).map(el => [
      el.textContent, el.scrollWidth - el.clientWidth, el.clientWidth,
    ]));
    assert.equal(values.length, 2);
    for (const [text, overflow, size] of values) {
      assert.ok(size > 0 && overflow <= 1, width + 'px crops the draft filter ' + text);
    }
    await fields.first().scrollIntoViewIfNeeded();
    const panel = await form.boundingBox();
    assert.ok(panel && panel.height > 145 && panel.y + panel.height <= height + 1, 'Draft scroll area at ' + width);
    const top = await form.evaluate(el => {
      el.scrollTop = el.scrollHeight;
      return el.scrollTop;
    });
    assert.ok(top > 0, 'Draft form must own vertical scrolling');
    await save.click({ trial: true });
    assert.ok(await form.evaluate(el => el.scrollTop > 0), 'Toolbar should remain outside the form scroll area');
    await form.evaluate(el => { el.scrollTop = 0; });
  }
  await page.close();
}

// Exercise the real local workflow and its optimistic versions. The integrated
// preview has no external accounts, mail delivery or production tables.
const draftRoot = '/api/volunteer/workflow/workspace-drafts';
const draftButton = (root, name) => root.getByRole('button', { name, exact: true }).first();

async function newScheduleDraft(page) {
  await draftButton(page, '新建活动').click();
  const dialog = page.getByRole('dialog').last();
  const name = '合成排班回归-' + Date.now();
  await dialog.locator('input[name=name]').fill(name);
  await dialog.locator('select[name=region]').selectOption('nanjing', { force: true });
  await dialog.locator('select[name=category]').selectOption('排班专项', { force: true });
  const created = page.waitForResponse(r => r.url() === origin + draftRoot && r.request().method() === 'POST');
  await draftButton(dialog, '开始填写').click();
  const response = await created;
  assert.equal(response.status(), 201);
  const { id } = (await response.json()).result;
  await dialog.waitFor({ state: 'hidden' });
  const workspace = page.locator('.activity-draft-workspace');
  await workspace.locator('.activity-schedule-editor').waitFor();
  assert.equal(new URL(page.url()).searchParams.get('draft'), id);
  return { name, id, workspace, endpoint: origin + draftRoot + '/' + id };
}

async function checkAgentConversation() {
  await exerciseAgentConversation(open, origin);
}

async function checkAgentHandoff() {
  await exerciseAgentHandoff(open, origin, resize);
}

async function checkOverlayBridge() {
  const page = await browser.newPage({ serviceWorkers: 'block' });
  page.on('pageerror', error => errors.push('overlay: ' + error.message));
  try {
    await exerciseOverlayBridge(page, origin);
  } finally {
    await page.close();
  }
}

async function checkConsoleDraftExit() {
  const page = await open('/console/events', '.activity-v2-stage-scroll', false, {}, {
    '/api/notifications/overview': {
      ok: true, stats: { high: 1, medium: 0, low: 0, total: 1 },
      items: [{ view: 'materials', title: '合成物资待办', priority: 'high', target: { kind: 'application', id: 'sample' } }],
    },
  });
  const release = Promise.withResolvers();
  try {
    const { workspace, name, id, endpoint } = await newScheduleDraft(page);
    const input = workspace.locator('input[name=name]');
    const button = label => draftButton(page, label);
    const refresh = button('重新加载当前页面数据');
    const confirm = page.getByRole('dialog').filter({ hasText: '放弃未保存的修改' });
    const local = name + '-未保存';
    const cancel = async () => {
      await draftButton(confirm, '取消').click();
      await confirm.waitFor({ state: 'hidden' });
      assert.equal(await input.inputValue(), local);
      assert.equal(new URL(page.url()).searchParams.get('draft'), id);
    };
    await input.fill(local);
    await refresh.click();
    await cancel();
    await page.keyboard.press('Control+k');
    await page.getByText('重新加载当前页面数据', { exact: true }).filter({ visible: true }).last().click();
    await cancel();
    await page.locator('a[href="/console/materials"]').filter({ visible: true }).first().click();
    await cancel();
    await button('通知中心').click();
    await draftButton(page.getByRole('dialog').filter({ hasText: '合成物资待办' }), '处理').click();
    await cancel();
    await resize(page, 390, 844);
    await button('返回活动列表').click();
    await cancel();
    await resize(page, 1366, 768);
    // Refresh during a slow save must leave the editor and its one write intact.
    let writes = 0;
    await page.route(endpoint, async route => {
      if (route.request().method() === 'PATCH') {
        writes += 1;
        await release.promise;
      }
      return route.continue();
    });
    const pending = page.waitForRequest(r => r.url() === endpoint && r.method() === 'PATCH');
    await draftButton(workspace, '保存草稿').click();
    await pending;
    await refresh.click();
    await page.getByText(/正在处理草稿/).first().waitFor();
    assert.equal(await input.inputValue(), local);
    const saved = page.waitForResponse(r => r.url() === endpoint && r.request().method() === 'PATCH');
    release.resolve();
    assert.equal((await saved).status(), 200);
    await workspace.locator('input[name=name]:enabled').waitFor();
    assert.equal(writes, 1);
    assert.equal((await (await page.request.get(endpoint)).json()).result.content.name, local);
    await input.fill(local + '-放弃');
    await refresh.click();
    await draftButton(confirm, '放弃修改').click();
    await page.waitForFunction(value => globalThis.document.querySelector('.activity-draft-workspace input[name=name]')?.value === value, local);
    assert.equal(writes, 1);
    const read = page.waitForResponse(response => response.url() === endpoint && response.request().method() === 'GET');
    await refresh.click();
    assert.equal((await read).status(), 200);
    assert.equal(await input.inputValue(), local);
    assert.equal(await confirm.count(), 0);
    assert.equal(writes, 1);
  } finally {
    release.resolve();
    await page.close();
  }
}

async function checkTaskExit() {
  const page = await open('/console/agent', '[name=agent-brief]');
  try {
    const input = page.locator('[name=agent-brief]');
    const local = '仅在本机输入的任务说明';
    await input.fill(local);
    await draftButton(page, '重新加载当前页面数据').click();
    const dialog = page.getByRole('dialog').filter({ hasText: '放弃未保存的内容' });
    await draftButton(dialog, '继续编辑').click();
    assert.equal(await input.inputValue(), local);
    await page.locator('a[href="/console/materials"]').filter({ visible: true }).first().click();
    await draftButton(dialog, '放弃并离开').click();
    await page.waitForURL(origin + '/console/materials');
  } finally {
    await page.close();
  }
}

async function checkSessionValidation() {
  let reads = 0;
  const page = await open('/change-password', 'input[name=code]', false, {}, {
    '/api/auth/account': { ok: true, account: { email: 'synthetic@example.invalid', emailVerified: true } },
    '/api/auth/registration-config': { ok: true, enabled: true, emailDomains: ['example.invalid'] },
    '/api/auth/session': route => { reads += 1; return route.fulfill({ json: session }); },
  });
  try {
    const before = reads;
    let attempts = 0;
    const message = '合成校验未通过，请检查本次输入。';
    await page.route(origin + '/api/auth/change-password', route => {
      attempts += 1;
      return route.fulfill({ status: 401, json: { ok: false, code: 'invalid_code', message } });
    });
    await page.locator('[name=code]').fill('123456');
    for (const key of ['password', 'confirm']) await page.locator('[name=' + key + ']').fill('ExampleOnly#Form22');
    await draftButton(page, '验证邮箱并修改密码').click();
    await page.getByText(message).waitFor();
    await resize(page, 390, 844);
    assert.equal(await page.locator('[name=code]').inputValue(), '123456');
    assert.equal(new URL(page.url()).pathname, '/change-password');
    assert.equal(attempts, 1);
    assert.equal(reads, before, 'an input error must not reset or reload the active session');
  } finally {
    await page.close();
  }
}

async function checkScheduleDraft() {
  const page = await open('/console/events', '.activity-v2-stage-scroll');
  try {
    const { workspace, name, endpoint } = await newScheduleDraft(page);
    const field = key => workspace.locator('[name="' + key + '"]');
    const click = label => draftButton(workspace, label).click();
    const reviewers = workspace.locator('.activity-people-pair fieldset').last().getByRole('checkbox');
    await reviewers.first().waitFor();
    if (!await reviewers.evaluateAll(nodes => nodes.some(node => node.getAttribute('aria-checked') === 'true'))) await reviewers.first().click();
    await field('date').fill('2030-11-28');
    await field('endDate').fill('2030-12-10');
    await click('2030-11-29');
    await click('下月');
    await click('2030-12-02');
    await click('2030-12-10');
    await field('cutoffMinutes').fill('');
    assert.equal(await field('cutoffMinutes').inputValue(), '');
    await click('保存草稿');
    await workspace.getByText(/提前截止分钟无效/).first().waitFor();
    await field('cutoffMinutes').fill('2880');
    await click('添加服务岗位');
    await field('schedule-location-0').fill('合成咨询岗');
    await field('schedule-0-0-capacity').fill('6');
    await click('添加时段');
    await click('添加服务岗位');
    await field('schedule-location-1').fill('合成引导岗');
    await field('work').fill('引导和秩序维护');
    await field('qqGroup').fill('12345678');
    assert.match(await field('notice').inputValue(), /2880分钟/);
    for (const [w, h] of [[320, 568], [844, 390], [1024, 768], [1366, 768]]) {
      await resize(page, w, h);
      assert.ok(await workspace.locator('.activity-schedule-editor, .activity-schedule-editor [role=group]').evaluateAll(nodes =>
        nodes.length > 1 && nodes.every(el => el.scrollWidth <= el.clientWidth + 1)), 'Schedule overflow at ' + w);
    }
    await click('保存草稿');
    const card = page.locator('.activity-v2-card').filter({ hasText: name });
    await card.getByText('9 个场次').waitFor();
    const draft = async () => (await (await page.request.get(endpoint)).json()).result;
    const saved = await draft();
    assert.equal(saved.version, 2);
    assert.equal(saved.content.special.cutoffMinutes, 2880);
    assert.deepEqual(saved.content.special.dates, ['2030-11-29', '2030-12-02', '2030-12-10']);
    assert.deepEqual(saved.content.special.places.map(place => place.periods.length), [2, 1]);
    await click('预览并提交');
    const dialog = page.getByRole('dialog').last();
    await dialog.getByText(/合成引导岗/).first().waitFor();
    await draftButton(dialog, '提交审核').click();
    await draftButton(page, '审批退回').waitFor();
    assert.equal((await draft()).submissionStatus, 'complete');
    assert.equal(new URL(page.url()).searchParams.get('stage'), '待审批');
    await card.getByText('待审批').waitFor();
    await draftButton(page, '审批退回').click();
    await dialog.locator('[name=return-reason]').fill('请补充引导内容');
    await draftButton(dialog, '确认退回').click();
    await dialog.waitFor({ state: 'hidden' });
    await page.getByText(/退回原因.*请补充引导内容/).first().waitFor();
    await draftButton(page, '活动信息修改').click();
    const edit = page.getByRole('dialog').first();
    await edit.locator('textarea[name=work]').fill('合成引导，核对物资并协助分组');
    await draftButton(edit, '保存修改').click();
    await draftButton(edit, '预览并提交').click();
    await dialog.getByText(/合成引导，核对物资并协助分组/).first().waitFor();
    await draftButton(dialog, '提交审核').click();
    await edit.waitFor({ state: 'hidden' });
    await draftButton(page, '审批通过').waitFor();
    assert.equal(await page.getByRole('dialog').count(), 0);
  } finally {
    await page.close();
  }
}

async function checkDraftRecovery() {
  const page = await open('/console/events', '.activity-v2-stage-scroll');
  try {
    const { workspace, name, id, endpoint } = await newScheduleDraft(page);
    const input = workspace.locator('input[name=name]');
    const save = draftButton(workspace, '保存草稿');
    const check = draftButton(workspace, '核对最新版本');
    const latest = async () => (await (await page.request.get(endpoint)).json()).result;
    const dialog = page.getByRole('dialog').last();
    const local = name + '-本页';
    const remote = name + '-其他窗口';
    const other = await open('/console/events?draft=' + id, '.activity-schedule-editor');
    try {
      await input.fill(local);
      await other.locator('.activity-draft-workspace input[name=name]').fill(remote);
      const saved = other.waitForResponse(r => r.url() === endpoint && r.request().method() === 'PATCH');
      await draftButton(other, '保存草稿').click();
      assert.equal((await saved).status(), 200);
    } finally {
      await other.close();
    }
    await save.click();
    await check.click();
    await draftButton(dialog, '取消').click();
    assert.equal(await input.inputValue(), local);
    assert.equal((await latest()).content.name, remote);
    assert.ok(await save.isDisabled());
    await check.click();
    await draftButton(dialog, '载入最新版本').click();
    await workspace.locator('input[name=name]:enabled').waitFor();
    assert.equal(await input.inputValue(), remote);
    let writes = 0;
    await page.route(endpoint, async route => {
      if (route.request().method() !== 'PATCH' || writes >= 2) return route.continue();
      // First request never reached the server. The next one committed but lost its receipt.
      if (++writes === 2) assert.equal((await route.fetch()).status(), 200);
      return route.fulfill({ status: 503, json: { ok: false, message: '合成测试中断' } });
    });
    await input.fill(local);
    for (const version of [2, 3]) {
      await save.click();
      await check.waitFor();
      assert.ok(await save.isDisabled());
      await check.click();
      await check.waitFor({ state: 'hidden' });
      await workspace.locator('input[name=name]:enabled').waitFor();
      assert.equal(await input.inputValue(), local);
      assert.equal((await latest()).version, version);
    }
    assert.equal(writes, 2);
    await draftButton(workspace, '更多操作').click();
    const copied = page.waitForResponse(r => r.url() === endpoint + '/copy' && r.request().method() === 'POST');
    await page.getByText('复制为新活动', { exact: true }).last().click();
    const response = await copied;
    assert.equal(response.status(), 201);
    const copyId = (await response.json()).result.id;
    assert.ok(copyId && copyId !== id);
    await page.waitForURL(url => url.searchParams.get('draft') === copyId);
    // replaceState runs before the previous form is unmounted. Wait for the
    // actual copy to render, not just for an already visible input.
    await page.waitForFunction(value => globalThis.document.querySelector('.activity-draft-workspace input[name=name]')?.value === value, local + '（副本）');
    assert.equal(await input.inputValue(), local + '（副本）');
    const copyName = name + '-复制后修改';
    await input.fill(copyName);
    await save.click();
    await page.locator('.activity-v2-card').filter({ hasText: copyName }).waitFor();
    await draftButton(workspace, '更多操作').click();
    await page.getByText('删除活动', { exact: true }).last().click();
    await dialog.getByText(copyName).waitFor();
    await draftButton(dialog, '删除活动').click();
    await dialog.waitFor({ state: 'hidden' });
    await page.waitForURL(url => url.searchParams.get('draft') !== copyId);
    assert.equal(await page.locator('.activity-v2-card').filter({ hasText: copyName }).count(), 0);
    assert.equal((await latest()).version, 3);
  } finally {
    await page.close();
  }
}

async function checkConsoleLabels() {
  for (const [path, name] of [
    ['/console/materials', '物资管理视图'],
    ['/console/admin', '管理员中心视图'],
  ]) {
    const page = await open(path, '[aria-label="' + name + '"]');
    const tabs = page.getByRole('tablist', { name });
    const items = tabs.getByRole('tab');
    assert.equal(await items.count(), 4);
    for (const width of [390, 360, 359, 335, 320]) {
      await resize(page, width, 568);
      assert.ok(await tabs.evaluate(el => el.scrollWidth <= el.clientWidth + 1), name + ' clipped at ' + width);
    }
    await items.first().press('End');
    await tabs.getByRole('tab', { name: path === '/console/materials' ? '出入库流水' : '操作记录', selected: true }).waitFor();
    await items.last().press('Home');
    await page.close();
  }
  for (const [path, selector] of [
    ['/console/overview', ".ops-overview [data-slot='metric'] > div:nth-child(3) span"],
    ['/console/volunteers', '.crumbs__current'],
    ['/console/outreach', '.desk-pipeline b'],
  ]) {
    const page = await open(path, selector);
    if (path === '/console/volunteers') await page.getByText(/活动管理 · 服务记录核对/).first().waitFor();
    if (path === '/console/outreach') await page.locator('.operations-toolbar').waitFor();
    for (const width of [320, 360, 390, 480, 600, 768, 961, 1024, 1280, 1536]) {
      await resize(page, width, 800);
      const labels = page.locator(selector + ', .crumbs__current, :is(.outreach-toolbar, .operations-toolbar) > [data-slot="segmented"]');
      const cropped = await labels.evaluateAll(nodes => nodes.filter(el => {
        // Inline fragments have no client box. Compare each visible line with its parent.
        if (globalThis.getComputedStyle(el).display === 'inline') {
          const box = el.parentElement.getBoundingClientRect();
          return [...el.getClientRects()].some(line => line.left < box.left - 1 || line.right > box.right + 1 ||
            line.top < box.top - 1 || line.bottom > box.bottom + 1);
        }
        if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) return true;
        if (!el.matches('.crumbs__current')) return false;
        const bar = el.closest('.topbar').getBoundingClientRect();
        const rect = el.getBoundingClientRect();
        return rect.top < bar.top || rect.bottom > bar.bottom;
      }).map(el => el.textContent));
      assert.deepEqual(cropped, [], path + ' at ' + width + 'px ' + cropped.join(', '));
    }
    if (path === '/console/outreach') {
      await resize(page, 320, 568);
      const tabs = page.getByRole('tablist', { name: '宣传管理视图' });
      const last = tabs.getByRole('tab', { name: '数据结构' });
      await last.click({ trial: true });
      await tabs.getByRole('tab').first().press('End');
      await tabs.getByRole('tab', { name: '数据结构', selected: true }).waitFor();
      await last.press('Home');
      await tabs.getByRole('tab', { name: '内容看板', selected: true }).waitFor();
    }
    await page.close();
  }
}

async function checkWideLabels() {
  const plaza = await open('/morning/plaza', '.plaza-intro h1', true);
  for (const width of [768, 800, 820, 960, 1024, 1152]) {
    await resize(plaza, width, 720);
    const clipped = await plaza.locator('.plaza-intro h1').evaluate(el =>
      el.getBoundingClientRect().height > parseFloat(globalThis.getComputedStyle(el).lineHeight) * 1.5);
    assert.ok(!clipped, '同行广场 title wrapped at ' + width + 'px');
  }
  await plaza.close();

  const game = await open('/games/mahjong', '.mj-entry', true);
  for (const [width, height] of [[1280, 600], [1728, 601], [1920, 650], [2560, 720], [3440, 1440]]) {
    await resize(game, width, height);
    const clipped = await game.locator('.mj-entry .mj-legend, .mj-mode__sub, .mj-play .mj-btn').evaluateAll(nodes =>
      nodes.filter(el => {
        const range = el.ownerDocument.createRange();
        range.selectNodeContents(el);
        const text = range.getBoundingClientRect();
        return text.height > parseFloat(globalThis.getComputedStyle(el).lineHeight) * 1.5 ||
          text.bottom > globalThis.innerHeight + 1;
      }).map(el => el.textContent));
    assert.deepEqual(clipped, [], 'Mahjong lobby ' + width + 'x' + height + ' ' + clipped.join(', '));
  }
  await game.close();
}

async function checkGameSummaries() {
  const page = await open('/community', '#games .game-ticket p', true);
  for (const width of [571, 768, 1081, 1100, 1152, 1280, 1440, 1728, 1920]) {
    await resize(page, width, 720);
    const summaries = page.locator('#games .game-ticket p');
    assert.equal(await summaries.count(), 5);
    const broken = await summaries.evaluateAll(nodes => nodes.filter(el => {
      const range = el.ownerDocument.createRange();
      range.selectNodeContents(el);
      const height = range.getBoundingClientRect().height;
      if (height > parseFloat(globalThis.getComputedStyle(el).lineHeight) * 2.1 ||
          el.scrollWidth > el.clientWidth + 1) return true;
      // On wider cards, keep each short clause intact.
      if (el.closest('.game-ticket').clientWidth < 215) return false;
      const text = el.firstChild;
      let start = 0;
      for (const clause of text.textContent.split(/(?<=，)/u)) {
        range.setStart(text, start);
        start += clause.length;
        range.setEnd(text, start);
        if (range.getClientRects().length > 1) return true;
      }
      return false;
    }).map(el => el.textContent));
    assert.deepEqual(broken, [], 'Game summaries at ' + width + 'px ' + broken.join(', '));
  }
  await page.close();
}

async function checkGameShelf() {
  const page = await open('/', '.park-point', true, {
    hasTouch: true, isMobile: engine !== firefox, deviceScaleFactor: 3, viewport: { width: 360, height: 800 },
  });
  await resize(page, 800, 360);
  await resize(page, 360, 800);
  await page.locator('.park-point').filter({ hasText: '校园桌游' }).tap();
  const cards = page.locator('#games .game-ticket');
  await cards.first().waitFor();
  assert.equal(await cards.count(), 5);
  assert.equal(await cards.locator('.game-print img').count(), 11);
  for (const card of await cards.all()) {
    await card.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const layers = card.locator('.game-print img');
    assert.ok(await layers.count() >= 2);
    for (const layer of await layers.all()) {
      await layer.waitFor({ state: 'visible' });
      await page.waitForFunction(image => image.complete && image.naturalWidth > 0, await layer.elementHandle());
    }
  }
  await page.close();
}

async function checkFrameHeader(page) {
  await resize(page, 320, 568);
  const cut = await page.locator('.phead .brand-lockup__en').evaluate(el =>
    el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1);
  assert.equal(cut, false, 'Game frame wordmark cropped at 320px');
}

async function checkCampusMount() {
  const page = await open('/games/uno-campus', '.game-frame__stage', true);
  const frame = page.frameLocator('.game-frame__stage');
  const menu = frame.locator('#campusMenu');
  await page.locator('.game-frame__stage:not([inert])').waitFor({ timeout: 40000 });
  await menu.waitFor();
  await checkFrameHeader(page);
  for (const [width, height] of [[320, 568], [390, 844], [480, 320], [740, 360], [844, 390], [1280, 800]]) {
    await resize(page, width, height);
    const covered = await menu.evaluate(root => {
      const doc = root.ownerDocument;
      const stage = doc.defaultView.frameElement;
      const outer = stage.getBoundingClientRect();
      return ['playSolo', 'new', 'friends', 'practice', 'rules', 'settings'].filter(action => {
        const button = root.querySelector(`[data-action="${action}"]`);
        if (!button || button.disabled) return true;
        const rect = button.getBoundingClientRect();
        const x = rect.left + rect.width / 2;
        const y = rect.top + rect.height / 2;
        // The controls must be reachable through both the game and its host.
        return !button.contains(doc.elementFromPoint(x, y)) ||
          stage.ownerDocument.elementFromPoint(outer.left + x, outer.top + y) !== stage;
      });
    });
    assert.deepEqual(covered, [], 'UNO menu controls at ' + width + 'x' + height + ' ' + covered.join(', '));
  }
  await menu.locator('[data-action="playSolo"]').click();
  await menu.waitFor({ state: 'hidden' });
  await frame.locator('#deck').click({ trial: true });
  await page.close();
}

async function checkBoai() {
  const page = await open('/games/boai', '.game-frame__stage', true);
  const frame = page.frameLocator('.game-frame__stage');
  const play = frame.locator('.tickets .primary').first();
  await play.waitFor();
  await checkFrameHeader(page);
  for (const [width, height] of [[320, 568], [480, 320], [568, 320], [667, 375], [844, 390]]) {
    await resize(page, width, height);
    const labels = frame.locator('.tickets .line > :first-child:visible');
    assert.ok(await labels.count() >= 2);
    const split = await labels.evaluateAll(nodes => nodes.filter(el => {
      const range = el.ownerDocument.createRange();
      range.selectNodeContents(el);
      return new Set([...range.getClientRects()].map(rect => Math.round(rect.top))).size > 1;
    }).map(el => el.textContent));
    assert.deepEqual(split, [], 'Boai labels at ' + width + 'x' + height + ' ' + split.join(', '));
    const box = await play.boundingBox();
    assert.ok(box && box.y >= 0 && box.y + box.height <= height + 1, 'Boai start button at ' + width + 'x' + height);
    await play.click({ trial: true });
  }
  await page.close();
}

async function checkClimate() {
  // The server response must be useful even before hydration can start.
  const cold = await open('/games/climate', '.game-loading:visible', true, { javaScriptEnabled: false });
  const cover = cold.locator('.game-loading:visible');
  assert.equal(await cover.locator('h1').innerText(), '气候哨兵');
  assert.equal(await cover.locator('a').getAttribute('href'), '/community#games');
  const portrait = cover.locator('.game-loading__portrait');
  assert.match(await portrait.locator('img').getAttribute('src'), /observer.*\.webp/);
  for (const [width, height] of [[1366, 768], [390, 844], [568, 320]]) {
    // With script execution disabled, don't wait for requestAnimationFrame.
    await cold.setViewportSize({ width, height });
    assert.deepEqual(await cover.boundingBox(), { x: 0, y: 0, width, height });
    assert.ok(await portrait.evaluate(frame => {
      const image = frame.querySelector('img');
      const crop = image.getBoundingClientRect();
      const card = frame.getBoundingClientRect();
      return image.naturalWidth > 0 && frame.ownerDocument.defaultView.getComputedStyle(frame).overflow === 'hidden'
        && crop.width > card.width && crop.y < card.y && crop.bottom > card.bottom;
    }), 'The illustration should fill the card without showing the role description');
    assert.ok(await cover.locator('a').evaluate(link => {
      const rect = link.getBoundingClientRect();
      return link.contains(link.ownerDocument.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
    }));
  }
  await cold.close();
  const page = await open('/games/climate', '.cs-enter .cs-btn', true);
  assert.equal(await page.locator('.game-loading').count(), 0);
  for (const [width, height] of [[375, 320], [480, 270], [480, 320], [568, 320], [667, 375], [740, 360], [781, 340], [844, 390]]) {
    await resize(page, width, height);
    const buttons = page.locator('.cs-enter .cs-btn');
    assert.equal(await buttons.count(), 2);
    const cropped = await buttons.evaluateAll(nodes => nodes.filter(el => {
      const rect = el.getBoundingClientRect();
      const range = el.ownerDocument.createRange();
      range.selectNodeContents(el);
      const text = range.getBoundingClientRect();
      return text.height > 31 || text.left < rect.left || text.right > rect.right ||
        rect.left < 0 || rect.right > globalThis.innerWidth || rect.bottom > globalThis.innerHeight;
    }).map(el => el.textContent));
    assert.deepEqual(cropped, [], 'Game entry at ' + width + 'px ' + cropped.join(', '));
    for (const button of await buttons.all()) await button.click({ trial: true });
  }
  await page.close();
}

try {
  const checks = [
    checkHome, checkLabels, checkSubmitSession, checkPersonalRecords, checkEventFirstPaint, checkFormHints, checkFinance, checkFinanceSession, checkFinanceWriteState, checkFinanceSubmission, checkPaymentRotation, checkDraftRotation, checkReimbursementFiles, checkSummaryAccess, checkSummaryBatch, checkLedgerSearch, checkCommunityRecords,
    checkFilteredApprovals, checkBlessingRecovery, checkAuditHistory, checkFeedbackRefresh, checkFeedbackCancel, checkShowcaseDetail,
    checkRegistrationAfterJobRemoval, checkRoster, checkRunningRegistrationExport, checkRunningSubset, checkAttendanceSupplement, checkMaterialRecovery, checkMaterialLoss, checkAssetScan, checkRecordNotifications, checkActivitySourceNotification,
    checkDraftLayout, checkConsoleLabels, checkScheduleDraft, checkDraftRecovery, checkAgentConversation, checkAgentHandoff,
    checkConsoleDraftExit, checkTaskExit, checkSessionValidation, checkAuditFailureFilter, checkOverlayBridge, checkCalendarAccess,
    checkClimate, checkWideLabels, checkGameSummaries, checkGameShelf, checkCampusMount, checkBoai, checkLegacyBoard,
  ];
  for (const check of checks) {
    await check();
    console.log(engine.name(), check.name, 'passed');
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
