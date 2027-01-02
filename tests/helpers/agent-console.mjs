import assert from 'node:assert/strict';
import { agentRoutes } from '../../lib/agent/api.js';
import { createAgentTaskService } from '../../lib/agent/task-service.js';
import { createMockAgentModel } from '../../lib/agent/mock-model.js';

const root = '/api/console/agent';
const id = 'synthetic-assistant';
const taskPath = root + '/tasks/' + id;
const draftPath = '/api/volunteer/workflow/workspace-drafts';
const button = (owner, name) => owner.getByRole('button', { name, exact: true });
const saved = {
  name: '合成志愿培训', category: '急救培训', center: '生命中心', region: '南京活动',
  date: '2030-05-16', startTime: '09:00', endTime: '11:30', location: '合成教室', position: '合成岗位',
  content: '合成活动说明', work: '合成培训工作', capacity: 20, registrationLimit: 30, trainingHours: 0, travelHours: 0.5,
};

async function conversation(open, origin, failOnce) {
  const page = await open('/console/agent', '.agent-page', false, {}, {
    [root + '/status']: { ok: true, provider: 'mock', simulated: true },
    [root + '/history']: { ok: true, tasks: [] },
  });
  const service = createAgentTaskService({ model: createMockAgentModel(), idFactory: () => id });
  const writes = [];
  const instructions = [];
  const pending = '还在核对场地，稍后发送';
  let failed = false;
  await page.route('**/api/console/agent/**', async route => {
    const req = route.request();
    const url = new URL(req.url());
    assert.equal(url.origin, origin);
    const method = req.method();
    const body = method === 'GET' ? undefined : req.postDataJSON();
    if (method !== 'GET') writes.push([url.pathname.split('/').at(-1), body.version]);
    if (body?.instruction) instructions.push(body.instruction);
    if (failOnce && !failed && url.pathname.endsWith('/conversation-generate') && body.version === 3) {
      failed = true;
      return route.fulfill({ status: 502, json: { ok: false, message: '合成生成中断' } });
    }
    let response;
    await agentRoutes({ method, body }, {}, url, {
      service,
      requireConsoleAccess: () => ({ username: 'synthetic-super' }),
      requireCsrf: () => true,
      getPermissions: () => ['events', 'outreach'],
      readJson: async request => request.body,
      json(_res, status, payload) { response = { status, json: payload }; },
    });
    await route.fulfill(response);
  });
  try {
    await page.getByText('当前为模拟模式', { exact: true }).waitFor();
    await page.locator('[name=agent-brief]').fill('合成培训，预计20人，时间地点待定');
    await button(page, '创建任务').click();
    await page.locator('[name=agent-confirm-name]').fill(saved.name);
    await page.locator('[name=agent-confirm-capacity]').fill('20');
    await button(page, '确认并生成').click();
    const expected = [
      ['tasks', undefined], ['conversation-generate', 1], ['conversation-confirm', 2], ['conversation-generate', 3],
    ];
    if (failOnce) {
      await page.getByText('任务操作未完成', { exact: true }).waitFor();
      assert.deepEqual(writes, expected);
      const input = page.locator('[name=agent-brief]');
      await input.fill(pending);
      await button(page, '重新加载').click();
      await page.getByText('任务操作未完成', { exact: true }).waitFor({ state: 'hidden' });
      assert.equal(await input.inputValue(), pending);
      assert.deepEqual(writes, expected);
      await button(page, '生成完整方案').click();
      expected.push(['conversation-generate', 3]);
    }
    await page.getByRole('heading', { name: '模拟活动筹备方案' }).waitFor();
    assert.deepEqual(writes, expected);
    assert.equal(new URL(page.url()).searchParams.get('task'), id);
    assert.equal(await page.getByRole('dialog').count(), 0);
    if (failOnce) {
      const input = page.locator('[name=agent-brief]');
      assert.equal(await input.inputValue(), pending);
      assert.deepEqual(instructions, []);
      await button(page, '发送').click();
      await page.waitForFunction(() => globalThis.document.querySelector('[name=agent-brief]')?.value === '');
      assert.deepEqual(instructions, [pending]);
      assert.deepEqual(writes, [...expected, ['conversation-generate', 4]]);
      return;
    }

    const card = page.locator('details[data-conversation-editor]');
    await card.locator('summary').click();
    for (const [key, value] of Object.entries(saved)) {
      const field = card.locator('[name=agent-activity-' + key + ']');
      if (await field.evaluate(node => node.tagName === 'SELECT')) {
        await field.selectOption(String(value), { force: true });
      } else await field.fill(String(value));
    }
    await button(card, '预览活动配置').click();
    await button(card, '保存活动配置').click();
    await button(page, '带入活动创建表单').click();
    const form = page.getByRole('dialog', { name: '新建活动' });
    await form.waitFor();
    assert.deepEqual(writes, [...expected, ['activity-draft', 4]]);
    assert.equal(await form.locator('input[name=name]').inputValue(), saved.name);
    assert.equal(await form.locator('select[name=region]').inputValue(), 'nanjing');
    assert.equal(await form.locator('select[name=category]').inputValue(), saved.center);
    assert.equal(new URL(page.url()).searchParams.has('agentTask'), false);
    await button(form, '取消').click();
    await form.waitFor({ state: 'hidden' });
    await button(page, '新建活动').click();
    assert.equal(await form.locator('input[name=name]').inputValue(), '');
    assert.equal(await form.getByText('已带入工作助手的配置').count(), 0);
  } finally {
    await page.close();
  }
}

export async function exerciseAgentConversation(open, origin) {
  await conversation(open, origin, false);
  await conversation(open, origin, true);
}

export async function exerciseAgentHandoff(open, origin, resize) {
  const task = {
    id, mode: 'activity', taskType: 'conversation', status: 'result_ready',
    activityDraft: { ...saved, category: '培训项目' + 'A'.repeat(96) },
  };
  const link = '/console/events?agentTask=' + id;
  const options = { viewport: { width: 390, height: 844 }, hasTouch: true };
  let reads = 0;
  const page = await open(link, '.activity-v2', false, options, {
    [taskPath]: route => { reads++; return route.fulfill({ json: { ok: true, task } }); },
  });
  try {
    const dialog = page.getByRole('dialog', { name: '新建活动' });
    await dialog.waitFor();
    const field = dialog.locator('input[name=name]');
    assert.equal(await field.inputValue(), saved.name);
    assert.equal(await dialog.locator('select[name=category]').inputValue(), saved.center);
    assert.equal(new URL(page.url()).searchParams.has('agentTask'), false);
    const name = saved.name + '-' + Date.now();
    await field.fill(name);
    for (const [width, height] of [[320, 568], [844, 390], [390, 844]]) {
      await resize(page, width, height);
      assert.equal(await field.inputValue(), name);
      assert.ok(await dialog.evaluate(box => {
        const rect = box.getBoundingClientRect();
        return [...box.querySelectorAll('p,input,button,[data-slot=notice]')].filter(n => n.offsetWidth).every(n => {
          const bounds = n.getBoundingClientRect();
          return bounds.left >= rect.left - 1 && bounds.right <= rect.right + 1 && n.scrollWidth <= n.clientWidth + 1;
        });
      }), 'Assistant content extends outside the dialog at ' + width);
    }
    assert.equal(reads, 1);
    const created = page.waitForResponse(r => r.url() === origin + draftPath && r.request().method() === 'POST');
    await button(dialog, '开始填写').click();
    const response = await created;
    assert.equal(response.status(), 201);
    const { id: draftId } = (await response.json()).result;
    await dialog.waitFor({ state: 'hidden' });
    const editor = page.locator('.activity-draft-workspace');
    await editor.locator('input[name=name]').waitFor();
    assert.equal(new URL(page.url()).searchParams.get('draft'), draftId);
    assert.equal(await editor.locator('input[name=name]').inputValue(), name);
    const row = editor.locator('[data-position=true]');
    await row.waitFor();
    const columns = { name: saved.position, date: saved.date, start: saved.startTime, end: saved.endTime,
      capacity: '20', flexibleCapacity: '10', work: saved.work, location: saved.location,
      serviceHours: '2.5', trainingHours: '0', travelHours: '0.5' };
    for (const [key, expected] of Object.entries(columns)) {
      assert.equal(await row.locator('[name$="-' + key + '"]').inputValue(), expected, key);
    }
  } finally {
    await page.close();
  }

  for (const response of [
    { status: 403, json: { ok: false, message: '合成任务无查看权限' } },
    { json: { ok: true, task: { ...task, id: 'other' } } },
    { json: { ok: true, task: { ...task, activityDraft: null } } },
  ]) {
    const denied = await open(link, '.activity-v2', false, {}, { [taskPath]: route => route.fulfill(response) });
    try {
      await denied.getByText('无法带入活动配置', { exact: true }).waitFor();
      assert.equal(await denied.getByRole('dialog').count(), 0);
      assert.equal(new URL(denied.url()).searchParams.has('agentTask'), false);
    } finally {
      await denied.close();
    }
  }

  // Opening a blank form while the saved task is loading supersedes that request.
  let release;
  let started;
  const waiting = new Promise(resolve => { started = resolve; });
  const ready = new Promise(resolve => { release = resolve; });
  const manual = await open(link, '.activity-v2', false, {}, {
    [taskPath]: async route => {
      started();
      await ready;
      await route.fulfill({ json: { ok: true, task } }).catch(() => {});
    },
  });
  try {
    await Promise.race([waiting, manual.waitForTimeout(5000).then(() => assert.fail('No assistant request'))]);
    await button(manual, '新建活动').click();
    const form = manual.getByRole('dialog', { name: '新建活动' });
    const field = form.locator('input[name=name]');
    await field.fill('手动填写');
    release();
    await resize(manual, 390, 844);
    assert.equal(await field.inputValue(), '手动填写');
    assert.equal(await form.getByText('已带入工作助手的配置').count(), 0);
    assert.equal(new URL(manual.url()).searchParams.has('agentTask'), false);
  } finally {
    release();
    await manual.close();
  }
}
