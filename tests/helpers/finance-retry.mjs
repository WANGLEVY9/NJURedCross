import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';

const root = '/api/reimbursements';
const byName = (page, name) => page.getByRole('button', { name, exact: true }).first();
const queueFailures = [
  ['write_lock_timeout', '等待其他写入完成超时，本次请求没有开始处理，请稍后重试。'],
  ['write_lock_busy', '其他写入正在进行，本次请求没有开始处理，请稍后重试。'],
  ['external_request_timeout', '操作等待超时，已执行的写入可能需要核对，请勿直接重复提交。'],
];

async function refresh(page, path, status) {
  const wait = page.waitForResponse(response => new URL(response.url()).pathname === path && response.status() === status);
  await page.evaluate(() => globalThis.dispatchEvent(new Event('focus')));
  await wait;
}

export async function reviewRefresh(page, origin) {
  const note = page.locator('[name="reviewNote"]');
  const sent = [], failures = [queueFailures[0], queueFailures[2], ['invalid_review', '审核意见需要补充。']];
  await page.route(origin + root + '/requests/*/review', route => {
    const [code, message] = failures[sent.length];
    sent.push(route.request().postDataJSON().note);
    return route.fulfill({ status: code === 'invalid_review' ? 400 : 503, json: { ok: false, code, message } });
  });
  await byName(page, '初审材料').click();
  await note.fill('请补充票据');
  for (const title of ['审核尚未开始', '审核结果待核对', '审核未完成']) {
    await byName(page, '退回申请人补充').click();
    await byName(page, '确认退回').click();
    await page.getByText(title, { exact: true }).first().waitFor();
    assert.equal(await note.inputValue(), '请补充票据');
  }
  let status = 503;
  await page.route(origin + root, route => status === 200 ? route.fallback()
    : route.fulfill({ status, json: { ok: false, message: '合成列表刷新失败' } }));
  await refresh(page, root, status);
  await page.locator('[data-slot="region-refresh-error"], .region__refresh-error').first().waitFor({ state: 'attached' });
  assert.equal(await note.inputValue(), '请补充票据');
  await byName(page, '退回申请人补充').click();
  await byName(page, '确认退回').waitFor();
  status = 403;
  await refresh(page, root, status);
  await page.locator('[role="dialog"]').first().waitFor({ state: 'detached' });
  assert.equal(await note.count(), 0);
  assert.equal(await page.locator('.material-finance-row, .rb-queue__row').count(), 0);
  status = 200;
  await refresh(page, root, status);
  await byName(page, '初审材料').waitFor();
  assert.equal(await page.locator('[role="dialog"]').count(), 0);
  assert.deepEqual(sent, ['请补充票据', '请补充票据', '请补充票据']);
}

/** A PDF and its pending confirmation belong to the current grant. */
export async function summaryRefresh(page, origin, checkScope) {
  const note = page.locator('[name="activityFinalNote"]');
  const summaryPath = root + '/summaries';
  let response = 503, readOnly = false, writes = 0;
  const countReviews = request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname.endsWith('/review')) writes++;
  };
  page.on('request', countReviews);
  await page.route(origin + root + '/config', route => readOnly ? route.fulfill({
    json: { ok: true, workflow: { version: 3, financeWorkspace: true, activityReview: true, permissions: ['view'] } },
  }) : route.fallback());
  await page.route(origin + summaryPath, route => {
    if (route.request().method() !== 'GET' || response === 200) return route.fallback();
    return route.fulfill({ status: response, json: { ok: false, message: '模拟活动终审刷新失败' } });
  });
  await note.fill('审核意见须保留');
  await refresh(page, summaryPath, 503);
  await page.getByText('活动汇总暂不可用', { exact: true }).first().waitFor();
  assert.equal(await note.inputValue(), '审核意见须保留');
  await checkScope();
  await byName(page, '终审通过，进入待打款').click();
  await byName(page, '确认终审通过').waitFor();

  response = 200;
  readOnly = true;
  await refresh(page, summaryPath, 200);
  await page.locator('[role=dialog]').first().waitFor({ state: 'detached' });
  assert.equal(await note.count(), 0);
  await byName(page, '查看与下载').click();
  await page.getByText('完整 PDF 已生成供核对，尚未终审通过。', { exact: true }).first().waitFor();
  assert.equal(await byName(page, '终审通过，进入待打款').count(), 0);

  response = 403;
  await refresh(page, summaryPath, 403);
  await page.locator('[role=dialog]').first().waitFor({ state: 'detached' });
  await byName(page, '重新加载').waitFor();
  assert.equal(await byName(page, '查看与下载').count(), 0);
  readOnly = false;
  response = 200;
  await byName(page, '重新加载').click();
  await byName(page, '预览与终审').waitFor();
  assert.equal(await page.locator('[role=dialog]').count(), 0);
  assert.equal(writes, 0);
  page.off('request', countReviews);
}

export async function summaryBatchDenied(page, origin) {
  const reviews = [], pattern = origin + root + '/requests/*/review';
  const deny = route => {
    reviews.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 403, json: { ok: false, message: '本次操作的权限已变更' } });
  };
  await page.route(pattern, deny);
  try {
    await byName(page, '退回本批 2 笔申请').click();
    await page.locator('[name=activityReturnNote]').fill('测试退回');
    const send = byName(page, '确认退回 2 笔申请');
    await send.click();
    await page.getByText('部分申请未退回', { exact: true }).waitFor();
    assert.equal(reviews.length, 1);
    assert.match(await page.getByRole('dialog').innerText(), /权限变化，未提交/);
    assert.equal(await send.isDisabled(), true);
  } finally {
    await page.unroute(pattern, deny);
  }
}

export async function workspaceRefresh(page, origin, label = '查看材料') {
  await byName(page, label).waitFor();
  const path = root + '/finance';
  let status = 503;
  await page.route(origin + path, route => status === 200 ? route.fallback()
    : route.fulfill({ status, json: { ok: false, message: '合成财务刷新失败' } }));
  await byName(page, label).click();
  const dialog = page.locator('[role="dialog"]').first();
  await dialog.waitFor();
  await refresh(page, path, status);
  await page.getByText('财务工作台暂不可用', { exact: false }).first().waitFor({ state: 'attached' });
  assert.equal(await dialog.isVisible(), true);
  status = 403;
  await refresh(page, path, status);
  await dialog.waitFor({ state: 'detached' });
  assert.equal(await page.locator('[data-finance-item]').count(), 0);
  status = 200;
  await refresh(page, path, status);
  await byName(page, label).waitFor();
  assert.equal(await page.locator('[role="dialog"]').count(), 0);
}

export async function checkAttachmentSelection(page) {
  const invoice = page.locator('#reimbursement-invoice');
  const warning = page.locator('[data-slot=upload-warning]');
  const empty = { name: 'empty.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(0) };
  const pdf = await PDFDocument.create();
  pdf.addPage([260, 200]);
  const valid = { ...empty, name: 'first.pdf', buffer: Buffer.from(await pdf.save()) };
  const remove = name => byName(page, '移除 ' + name);
  await invoice.setInputFiles([valid, empty]);
  await warning.waitFor();
  assert.match(await warning.innerText(), /文件内容为空/);
  assert.equal(await remove(valid.name).count(), 0);

  await invoice.setInputFiles(valid);
  await remove(valid.name).waitFor();
  await warning.waitFor({ state: 'hidden' });
  const replace = page.locator('input[type=file][hidden]').first();
  await replace.setInputFiles(empty);
  await warning.waitFor();
  assert.match(await warning.innerText(), /原材料已保留/);
  assert.ok(await remove(valid.name).isVisible());
  await replace.setInputFiles({ ...valid, name: 'replacement.pdf' });
  await remove('replacement.pdf').waitFor();
  await warning.waitFor({ state: 'hidden' });
  assert.equal(await remove(valid.name).count(), 0);
}

export async function checkApplicantRetry(open, origin) {
  const activity = { id: 'synthetic-event', name: '合成活动', campus: '苏州', category: '未分类', date: new Date().toISOString().slice(0, 10) };
  let reads = 0, uploads = 0;
  const returned = {
    id: 'old', code: 'BX-OLD', name: '合成申请人', purpose: '原申请事由', activityName: '原申请的长活动名称和时间应能在窄屏完整显示',
    activityId: activity.id, status: 'returned', statusLabel: '待补充', revision: 1, stateVersion: 2,
    expenseDate: activity.date, expenseItems: [{ id: 'paper', category: '其他', label: '纸张', amountCents: 1500 }],
    amountCents: 1500, history: [{ note: '请补充凭证' }], bundle: { id: 'old-bundle', originalUrls: [] },
  };
  const submitted = [], locked = [];
  const page = await open('/reimbursements', '[name="reimbursementName"]', false, {}, {
    [root + '/activities']: { ok: true, activities: [activity] },
    [root + '/mine']: route => {
      reads++;
      return route.fulfill({ json: { ok: true, requests: [returned] } });
    },
  });
  try {
    const supplement = byName(page, '补充后重提');
    await supplement.waitFor();
    await page.route(origin + root + '**', async route => {
      const path = new URL(route.request().url()).pathname;
      if (route.request().method() !== 'POST') {
        if (path === root + '/mine') locked.push(['receipt', await supplement.isDisabled()]);
        return route.fallback();
      }
      locked.push([path === root ? 'submit' : 'upload', await supplement.isDisabled()]);
      if (new URL(route.request().url()).pathname === root + '/bundles') {
        uploads++;
        return route.fulfill({ status: 201, json: { ok: true, bundle: { id: 'synthetic-bundle', files: [] } } });
      }
      const [code, message] = queueFailures[submitted.length];
      submitted.push(route.request().postDataJSON().idempotencyKey);
      return route.fulfill({ status: 503, json: { ok: false, code, message } });
    });
    const field = name => page.locator('[name="' + name + '"]');
    const select = (name, value) => field(name).selectOption(value, { force: true });
    await select('reimbursementCampus', activity.campus);
    await select('reimbursementActivityCategory', activity.category);
    await select('reimbursementActivity', activity.id);
    if (await field('reimbursementName').isEditable()) await field('reimbursementName').fill('合成申请人');
    await field('expenseDate').fill(activity.date);
    await field('reimbursementPurpose').fill('合成报销核对');
    await select('expenseCategory0', '火车票/高铁票');
    await field('expenseRail0FromStation').fill('南京南');
    await field('expenseRail0ToStation').fill('上海虹桥');
    await field('expenseLabel0').fill('合成条目');
    await field('expenseAmount0').fill('15.00');
    const pdf = await PDFDocument.create();
    pdf.addPage([300, 200]);
    await page.locator('input[type=file]').first().setInputFiles({
      name: 'synthetic.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()),
    });
    const check = page.getByRole('checkbox').first();
    if (!await check.isChecked()) await check.click();
    assert.equal(reads, 1);
    for (const [code, message] of queueFailures) {
      const uncertain = code === 'external_request_timeout';
      const response = uncertain && page.waitForResponse(origin + root + '/mine');
      await byName(page, '提交审核申请').click();
      await page.getByText(message, { exact: false }).first().waitFor();
      const title = uncertain ? '提交结果待确认，填写内容已保留' : '申请未提交，填写内容已保留';
      await page.getByText(title, { exact: true }).first().waitFor();
      if (response) await response;
      assert.equal(reads, uncertain ? 2 : 1);
      assert.equal(await field('reimbursementPurpose').inputValue(), '合成报销核对');
    }
    assert.equal(uploads, 1);
    assert.equal(submitted.length, 3);
    assert.ok(submitted[0]);
    assert.equal(new Set(submitted).size, 1);
    assert.deepEqual(locked, [['upload', true], ['submit', true], ['submit', true], ['submit', true], ['receipt', true]]);
    await page.getByText(/已回读我的报销/).first().waitFor();
    await checkFirstSupplementInput(page, returned);
  } finally {
    await page.close();
  }
}

// Observe the first render that presents a supplement. A second render should
// never replace text that arrived immediately after its banner appeared.
async function checkFirstSupplementInput(page, returned) {
  const first = await page.evaluate(() => new Promise(resolve => {
    const doc = globalThis.document;
    const observer = new globalThis.MutationObserver(() => {
      if (!doc.querySelector('[data-slot="supplement-banner"]')) return;
      observer.disconnect();
      const field = doc.querySelector('[name="reimbursementPurpose"]');
      const value = field.value;
      field.value = '刚输入的新事由';
      field.dispatchEvent(new Event('input', { bubbles: true }));
      globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(() => resolve([value, field.value])));
    });
    const button = [...doc.querySelectorAll('button')].find(item => item.textContent === '补充后重提');
    if (!button || button.disabled) {
      resolve(null);
      return;
    }
    observer.observe(doc.body, { childList: true, subtree: true });
    button.click();
    globalThis.setTimeout(() => { observer.disconnect(); resolve(null); }, 5000);
  }));
  assert.deepEqual(first, [returned.purpose, '刚输入的新事由']);
  await page.setViewportSize({ width: 320, height: 568 });
  const selected = page.locator('[data-field-name="reimbursementActivity"] .select-menu__value');
  await selected.waitFor();
  const layout = await selected.evaluate(async el => {
    const doc = el.ownerDocument;
    await doc.fonts.ready;
    return [doc.documentElement.scrollWidth, el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight];
  });
  assert.ok(layout[0] <= 321 && layout[1] <= 1 && layout[2] <= 1, 'Clipped supplement activity ' + layout);
  await byName(page, '取消补充').click();
  assert.equal(await page.locator('[name="reimbursementPurpose"]').inputValue(), '');
  assert.ok(await byName(page, '提交审核申请').isDisabled());
}
