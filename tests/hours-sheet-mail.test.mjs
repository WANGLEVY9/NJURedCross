import test from 'node:test';
import assert from 'node:assert/strict';
import {hoursSheetNotification, hoursSheetReviewerIds} from '../lib/events/hours-sheet-mail.js';
import {isRetryableMailKind} from '../lib/mail/retry-policy.js';

/** 账号目录的最小形状：`deliverable()` 要求校园邮箱本地部分等于学号。 */
function account(id, name, studentId, extra = {}) {
  return {
    accountId: id,
    username: id,
    realName: name,
    email: `${studentId}@smail.nju.edu.cn`,
    studentId,
    emailVerified: true,
    status: '启用',
    role: 'presidium',
    ...extra,
  };
}

const reviewers = [
  account('r1', '甲审核', '251880001'),
  account('r2', '乙审核', '251880002'),
  account('r3', '丙审核', '251880003'),
];

function eventWith(ids) {
  return {
    _id: 'evt-1',
    活动ID: 'ACT-1',
    活动名称: '11.29 住院患儿关怀',
    报名页配置: JSON.stringify({approval: {levels: {final: {ids}}}}),
  };
}

function submittedState(event, overrides = {}) {
  return {
    event,
    events: [event, {...event, _id: 'evt-2', 活动ID: 'ACT-2'}],
    required: [{_id: 'a'}, {_id: 'b'}, {_id: 'c'}],
    pending: [],
    absent: [{_id: 'c'}],
    complete: 3,
    current: {
      phase: 'submitted',
      revision: 3,
      submittedAt: '2026-11-30T03:12:00.000Z',
      submittedBy: 'owner-1',
      ...overrides,
    },
  };
}

test('reviewer ids follow the final level, falling back to reviewerIds and de-duplicating', () => {
  assert.deepEqual(hoursSheetReviewerIds(eventWith(['r1', 'r1', 'r2'])), ['r1', 'r2']);
  const legacy = {_id: 'e', 活动名称: '合成', 报名页配置: JSON.stringify({approval: {reviewerIds: ['x', 'y']}})};
  assert.deepEqual(hoursSheetReviewerIds(legacy), ['x', 'y']);
  assert.deepEqual(hoursSheetReviewerIds({_id: 'e', 报名页配置: '{}'}), []);
  assert.deepEqual(hoursSheetReviewerIds({_id: 'e', 报名页配置: 'not-json'}), []);
});

test('submission mail goes only to reviewers who still hold hours authority', async () => {
  const event = eventWith(['r1', 'r2', 'r3']);
  const routing = {
    assertHoursReviewer: async (_event, id) => {
      // 名单里有 r2，但已调岗：断言失败的人不能收到催审邮件。
      if (id === 'r2') throw Object.assign(new Error('仅对应地区和分管类别的终审人'), {statusCode: 403});
    },
  };
  const {messages, skipped} = await hoursSheetNotification('submitted', {
    state: submittedState(event),
    accounts: reviewers,
    routing,
    origin: 'https://njuredcross.cn',
    actorName: '负责人丁',
  });
  assert.equal(skipped, '');
  assert.deepEqual(messages.map((row) => row.to), [
    '251880001@smail.nju.edu.cn',
    '251880003@smail.nju.edu.cn',
  ]);
  const body = messages[0].text;
  assert.match(body, /甲审核：/);
  assert.match(body, /《11\.29 住院患儿关怀》的时长表已由负责人提交/);
  assert.match(body, /已处理：3 人（含缺席 1 人）/);
  assert.match(body, /班次：共 2 个/);
  assert.match(body, /提交人：负责人丁/);
  assert.match(body, /提交时间：2026-11-30 11:12（北京时间）/);
  assert.match(body, /前往审核：https:\/\/njuredcross\.cn\/console\/events\?event=evt-1/);
  assert.equal(messages[0].kind, 'workflow-hours-sheet');
  assert.equal(messages[0].activityId, 'ACT-1');
  assert.ok(messages.every((row) => !/平台超管代处理/.test(row.text)));
});

test('submission without any eligible reviewer falls back to active super admins', async () => {
  const event = eventWith([]);
  const accounts = [
    ...reviewers,
    account('sa', '平台超管', '251880009', {role: 'super_admin'}),
  ];
  const {messages} = await hoursSheetNotification('submitted', {
    state: submittedState(event),
    accounts,
    routing: {assertHoursReviewer: async () => {}},
    origin: 'https://njuredcross.cn',
  });
  assert.deepEqual(messages.map((row) => row.to), ['251880009@smail.nju.edu.cn']);
  assert.match(messages[0].text, /该活动未配置可用审核人，本提醒由平台超管代处理。/);
});

test('no reviewer and no super admin means no mail rather than a half-sent one', async () => {
  const {messages, skipped} = await hoursSheetNotification('submitted', {
    state: submittedState(eventWith(['r1'])),
    accounts: [],
    routing: {assertHoursReviewer: async () => {}},
    origin: 'https://njuredcross.cn',
  });
  assert.deepEqual(messages, []);
  assert.equal(skipped, 'no-reviewer');
});

test('identity anchor still applies: unverified or non-campus mailbox is skipped', async () => {
  const event = eventWith(['r1', 'r2', 'r3']);
  const accounts = [
    account('r1', '甲审核', '251880001', {emailVerified: false}),
    // 收信邮箱可以另配，但身份邮箱必须是学号校园邮箱。
    account('r2', '乙审核', '251880002', {email: 'someone@qq.com'}),
    // 邮箱本地部分与学号不一致：不是本人学号邮箱。
    account('r3', '丙审核', '251880003', {email: '251889999@smail.nju.edu.cn'}),
  ];
  const {messages, skipped} = await hoursSheetNotification('submitted', {
    state: submittedState(event),
    accounts,
    routing: {assertHoursReviewer: async () => {}},
    origin: 'https://njuredcross.cn',
  });
  assert.deepEqual(messages, []);
  assert.equal(skipped, 'no-reviewer');
});

test('delivery address honours the configured notification mailbox', async () => {
  const event = eventWith(['r1']);
  const accounts = [account('r1', '甲审核', '251880001', {notificationEmail: 'reviewer@foxmail.com'})];
  const {messages} = await hoursSheetNotification('submitted', {
    state: submittedState(event),
    accounts,
    routing: {assertHoursReviewer: async () => {}},
    origin: 'https://njuredcross.cn',
  });
  assert.deepEqual(messages.map((row) => row.to), ['reviewer@foxmail.com']);
});

test('submission idempotency key is stable per delivery and changes with the committed time', async () => {
  const event = eventWith(['r1']);
  const input = {
    state: submittedState(event),
    accounts: [reviewers[0]],
    routing: {assertHoursReviewer: async () => {}},
    origin: 'https://njuredcross.cn',
  };
  const first = await hoursSheetNotification('submitted', input);
  const again = await hoursSheetNotification('submitted', input);
  assert.equal(first.messages[0].idempotencyKey, again.messages[0].idempotencyKey);
  const later = await hoursSheetNotification('submitted', {
    ...input,
    state: submittedState(event, {submittedAt: '2026-11-30T05:00:00.000Z'}),
  });
  assert.notEqual(first.messages[0].idempotencyKey, later.messages[0].idempotencyKey);
});

test('return mail reaches every responsible owner with the reason and the edit link', async () => {
  const event = eventWith(['r1']);
  const routing = {
    assertHoursReviewer: async () => {},
    hoursRecipient: async () => ({
      accountId: 'owner-1',
      email: '251880011@smail.nju.edu.cn',
      recipients: [
        {accountId: 'owner-1', email: '251880011@smail.nju.edu.cn'},
        {accountId: 'owner-2', email: 'owner2@foxmail.com'},
      ],
    }),
  };
  const {messages} = await hoursSheetNotification('returned', {
    state: submittedState(event, {returnedAt: '2026-11-30T06:40:00.000Z', returnReason: '遗漏'}),
    accounts: [],
    routing,
    origin: 'https://njuredcross.cn',
    actorName: '主席团戊',
    reason: '第二班次的缺席人员没有写说明，请补齐后重新提交。',
  });
  assert.deepEqual(messages.map((row) => row.to), ['251880011@smail.nju.edu.cn', 'owner2@foxmail.com']);
  const body = messages[0].text;
  assert.match(body, /《11\.29 住院患儿关怀》的时长表已被退回/);
  assert.match(body, /退回人：主席团戊/);
  assert.match(body, /退回时间：2026-11-30 14:40（北京时间）/);
  assert.match(body, /第二班次的缺席人员没有写说明/);
  assert.match(body, /前往修改：https:\/\/njuredcross\.cn\/console\/events\?event=evt-1/);
  assert.equal(messages[0].kind, 'workflow-hours-sheet');
});

test('missing owner mailbox cannot block the committed return', async () => {
  const routing = {
    assertHoursReviewer: async () => {},
    hoursRecipient: async () => {
      throw Object.assign(new Error('负责人的已验证邮箱尚未接入'), {statusCode: 503});
    },
  };
  const {messages, skipped} = await hoursSheetNotification('returned', {
    state: submittedState(eventWith(['r1'])),
    routing,
    origin: 'https://njuredcross.cn',
    reason: '合成原因',
  });
  assert.deepEqual(messages, []);
  assert.equal(skipped, 'no-owner');
});

test('return reason is trimmed and capped, and unknown kinds send nothing', async () => {
  const routing = {
    assertHoursReviewer: async () => {},
    hoursRecipient: async () => ({accountId: 'o', email: '251880011@smail.nju.edu.cn'}),
  };
  const long = '很长的原因'.repeat(200);
  const {messages} = await hoursSheetNotification('returned', {
    state: submittedState(eventWith(['r1'])),
    routing,
    origin: '',
    reason: long,
  });
  const body = messages[0].text;
  assert.ok(body.includes('很长的原因'));
  assert.ok(body.length < 3000);
  assert.ok(!body.includes('前往修改：'), '空 origin 时不应生成半截链接');

  const unknown = await hoursSheetNotification('approved', {
    state: submittedState(eventWith(['r1'])),
    routing,
    origin: 'https://njuredcross.cn',
  });
  assert.deepEqual(unknown.messages, []);
  assert.equal(unknown.skipped, 'unknown-kind');
});

test('hours sheet notices are retryable so an SMTP hiccup does not lose the only reminder', () => {
  assert.equal(isRetryableMailKind('workflow-hours-sheet'), true);
  assert.equal(isRetryableMailKind('workflow-hours'), false);
});
