import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mailSubject} from '../lib/mail/subject.js';
import {applyMailTemplate, defaultMailSettings, openMailSettings} from '../lib/mail/templates.js';
import {digestSubject} from '../lib/attachment/digest.js';
import {renderSuccessMail, successMailDefaults} from '../public/app/shared/result-mail.js';

/* 主题口径：`<通知名称>-<概要>`，单行、名词短语、不带品牌前缀。 */

test('主题按「通知名称-概要」拼接，并压成单行', () => {
  assert.equal(mailSubject('活动报名', '献血周报名成功'), '活动报名-献血周报名成功');
  assert.equal(mailSubject('待办汇总', '活动 2 条（12-04 08:00）'), '待办汇总-活动 2 条（12-04 08:00）');
  assert.equal(mailSubject('账户安全'), '账户安全', '没有概要时只保留名称');
  assert.equal(mailSubject('活动报名', '  \n 献血周  \r\n 报名成功 '), '活动报名-献血周 报名成功');
  assert.equal(mailSubject('活动报名', '   '), '活动报名');
  assert.throws(() => mailSubject('  ', '概要'), /缺少通知名称/);
});

test('过长的主题截断到投递记录表的列宽，避免表内与实发不一致', () => {
  const subject = mailSubject('活动报名', '献血周'.repeat(80));
  assert.equal(subject.length, 120);
  assert.ok(subject.startsWith('活动报名-'));
});

test('保存过旧主题配置的站点只替换未改动的默认值', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mail-subject-'));
  const path = join(dir, 'mail.json');
  try {
    const saved = defaultMailSettings();
    saved.templates['attendance-reminder'].subject = '南大红会｜签到提醒：{活动名称}';
    saved.templates['registration-success'].subject = '请查收：{活动名称}报名结果';
    await writeFile(path, JSON.stringify(saved));

    const settings = await openMailSettings(path);
    const templates = settings.read().templates;
    assert.equal(templates['attendance-reminder'].subject, '活动签到-{活动名称}签到提醒');
    assert.equal(templates['registration-success'].subject, '请查收：{活动名称}报名结果', '自定义主题不被覆盖');
  } finally {
    await rm(dir, {recursive: true, force: true});
  }
});

test('模板渲染后仍是新口径，且保留活动名称变量', () => {
  const message = {
    kind: 'workflow-result',
    templateId: 'attendance-reminder',
    subject: '占位主题',
    text: '占位正文',
    templateVariables: {'姓名': '合成同学', '活动名称': '合成献血车服务', '报名信息': '服务岗位：引导'},
  };
  assert.equal(applyMailTemplate(message).subject, '活动签到-合成献血车服务签到提醒');
});

test('活动自带的成功邮件模板：旧默认值改口径，自定义文案不动', () => {
  assert.equal(successMailDefaults.subject, '活动报名-{活动名称}报名成功');
  const event = {'活动名称': '献血周', '报名日期': '2026-12-05', '报名时段': '08:00-12:00', '地点': '苏州校区'};
  const migrated = renderSuccessMail({subject: '南大红会｜{活动名称}报名成功', text: '正文'}, event);
  assert.equal(migrated.subject, '活动报名-献血周报名成功');
  const custom = renderSuccessMail({subject: '【录用】{活动名称}', text: '正文'}, event);
  assert.equal(custom.subject, '【录用】献血周');
  assert.equal(renderSuccessMail(null, event).subject, '活动报名-献血周报名结果');
});

test('待办汇总主题写明类别与条数，时间放在括号里', () => {
  const slot = {label: '早间汇总', at: '2026-12-04 08:00'};
  assert.equal(digestSubject({slot, count: 3, recipient: {items: [{type: 'activity'}]}}), '待办汇总-活动 3 条（12-04 08:00）');
  assert.equal(digestSubject({slot, count: 2, recipient: {items: [{type: 'review'}, {type: 'activity'}]}}), '待办汇总-宣传与活动 2 条（12-04 08:00）');
  assert.equal(digestSubject({slot, count: 1}), '待办汇总-宣传 1 条（12-04 08:00）');
});

test('业务代码里不再直接拼旧式主题前缀', async () => {
  const offenders = [];
  const walk = async (dir) => {
    for (const entry of await readdir(dir, {withFileTypes: true})) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) { await walk(full); continue; }
      if (!entry.name.endsWith('.js')) continue;
      const lines = (await readFile(full, 'utf8')).split('\n');
      lines.forEach((line, index) => {
        if (/subject\s*:\s*[`'"]\s*(?:南大红会|南京大学红十字会|南大红会·)/.test(line)) offenders.push(`${full}:${index + 1}`);
      });
    }
  };
  await walk('lib');
  for (const file of ['server.js']) {
    const lines = (await readFile(file, 'utf8')).split('\n');
    lines.forEach((line, index) => {
      if (/subject\s*:\s*[`'"]\s*(?:南大红会|南京大学红十字会)/.test(line)) offenders.push(`${file}:${index + 1}`);
    });
  }
  assert.deepEqual(offenders, [], '主题应统一走 mailSubject()，迁移用的旧文案常量除外');
});
