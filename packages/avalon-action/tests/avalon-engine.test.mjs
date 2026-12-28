import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, applyAction, project, actorSeat, RULES } from '../src/engine.js';
import { CONFIGS, ROLES, NIGHT_ORDER } from '../src/data.js';

function run(state, action) {
  const result = applyAction(state, action);
  assert.equal(result.error, null, `动作失败：${result.error}`);
  return result.state;
}
function dawn(state) {
  let s = state;
  while (s.phase === 'night') s = run(s, { type: 'advanceNight', seat: 0 });
  return s;
}
function voteTeam(state, approveSeats) {
  let s = state;
  for (let seat = 0; seat < s.playerCount; seat += 1) {
    s = run(s, { type: 'teamVote', seat, approve: approveSeats.includes(seat) });
  }
  return s;
}
function assignRoles(state, roles) {
  const s = structuredClone(state);
  s.players.forEach((p, i) => {
    p.role = roles[i];
    p.camp = ROLES[roles[i]].camp;
  });
  return s;
}

test('配置表：5–10 人及 9 人两种配牌与说明书一致', () => {
  for (const cfg of Object.values(CONFIGS)) {
    const s = createGame({ playerCount: cfg.playerCount, variant: cfg.variant, seed: 41 });
    assert.equal(s.playerCount, cfg.playerCount);
    assert.equal(s.variant, cfg.variant);
    assert.deepEqual(s.players.map((p) => p.role).sort(), [...cfg.guard, ...cfg.threat].sort(), cfg.label);
    assert.equal(cfg.questSizes.length, 5);
    assert.deepEqual(cfg.failThreshold, [1, 1, 1, 2, 1]);
  }
});

test('同种子可复现发牌与首任队长', () => {
  const a = createGame({ playerCount: 8, seed: 2026 });
  const b = createGame({ playerCount: 8, seed: 2026 });
  assert.deepEqual(
    a.players.map((p) => p.role),
    b.players.map((p) => p.role)
  );
  assert.equal(a.leader, b.leader);
  assert.equal(a.rngState, b.rngState);
});

test('夜序四步后天亮，进入组队', () => {
  let s = createGame({ playerCount: 5, seed: 9 });
  assert.equal(s.phase, 'night');
  assert.equal(NIGHT_ORDER.length, 4);
  s = dawn(s);
  assert.equal(s.phase, 'team');
  assert.equal(s.nightStep, NIGHT_ORDER.length);
});

test('私密视野：专家/负责人/威胁阵营/谣言者', () => {
  const roles = [
    'epidemicExpert',
    'redCrossLead',
    'highRisk',
    'fakeExpert',
    'volunteer',
    'undetectedInfected',
    'rumorSpreader',
    'volunteer',
    'volunteer',
    'volunteer',
  ];
  const s = assignRoles(createGame({ playerCount: 10, seed: 5 }), roles);
  const expert = project(s, 0).viewer.knowledge;
  assert.deepEqual(expert.people.map((p) => p.seat).sort(), [2, 3, 6].sort());
  assert.equal(
    expert.people.some((p) => p.seat === 5),
    false,
    '未检测感染者不可被专家看到'
  );

  const lead = project(s, 1).viewer.knowledge;
  assert.deepEqual(lead.people.map((p) => p.seat).sort(), [0, 3].sort());

  const evil = project(s, 3).viewer.knowledge;
  assert.deepEqual(evil.people.map((p) => p.seat).sort(), [2, 3, 5].sort());
  assert.equal(
    evil.people.some((p) => p.seat === 6),
    false,
    '谣言传播者不与队友互认'
  );

  const rumor = project(s, 6).viewer.knowledge;
  assert.equal(rumor.kind, 'none');
});

test('投影不泄漏身份、票面与 RNG 状态', () => {
  const s = dawn(createGame({ playerCount: 7, seed: 12 }));
  const leader = s.leader;
  let g = run(s, { type: 'proposeTeam', seat: leader, team: [leader, (leader + 1) % 7] });
  g = run(g, { type: 'teamVote', seat: leader, approve: true });
  const v = project(g, 0);
  assert.equal('rngState' in v, false);
  assert.equal('missionVotes' in v, false);
  assert.equal(v.voteFlags.length, 7);
  assert.equal(v.teamVoteSummary, null, '结算前的组队票不公布');
  const nonSelf = v.players.filter((p) => !p.isSelf);
  assert.equal(
    nonSelf.every((p) => p.role === null),
    true
  );
  assert.equal(JSON.stringify(v).includes('rngState'), false);
});

test('组队须超过半数；连续两次否决后强制通过', () => {
  let s = dawn(createGame({ playerCount: 5, seed: 33 }));
  s = run(s, { type: 'chooseLeader', seat: 0, target: 0 });
  assert.equal(actorSeat(s), 0);

  s = run(s, { type: 'proposeTeam', seat: 0, team: [0, 1] });
  s = voteTeam(s, [0, 1]); // 2/5，未过半
  assert.equal(s.phase, 'team');
  assert.equal(s.leader, 1);
  assert.equal(s.rejectStreak, 1);

  s = run(s, { type: 'proposeTeam', seat: 1, team: [1, 2] });
  s = voteTeam(s, [0, 1]); // 2/5，再次否决
  assert.equal(s.leader, 2);
  assert.equal(s.forcedTeam, true);

  s = run(s, { type: 'proposeTeam', seat: 2, team: [2, 3] });
  assert.equal(s.phase, 'mission');
  assert.equal(s.teamVoteSummary.forced, true);
  assert.equal(actorSeat(s), 2);
});

test('守护阵营任务票只能成功；威胁阵营可投失败', () => {
  let s = dawn(createGame({ playerCount: 10, seed: 44 }));
  s = assignRoles(s, [
    'volunteer',
    'volunteer',
    'volunteer',
    'volunteer',
    'volunteer',
    'volunteer',
    'epidemicExpert',
    'redCrossLead',
    'highRisk',
    'fakeExpert',
  ]);
  s.phase = 'mission';
  s.team = [0, 8];
  s.missionIndex = 0;
  s = run(s, { type: 'missionVote', seat: 0, success: false });
  assert.equal(s.missionVotes[0], true, '守护阵营强行投失败也按成功计');
  s = run(s, { type: 'missionVote', seat: 8, success: false });
  assert.equal(s.lastMission.failCount, 1);
  assert.equal(s.lastMission.success, false, '首轮 1 张任务失败即可破坏任务');
});

test('第四个任务需 2 张任务失败', () => {
  let s = dawn(createGame({ playerCount: 10, seed: 55 }));
  s = assignRoles(s, [
    'highRisk',
    'fakeExpert',
    'volunteer',
    'volunteer',
    'volunteer',
    'volunteer',
    'epidemicExpert',
    'redCrossLead',
    'volunteer',
    'volunteer',
  ]);
  s.missionIndex = 3;
  s.phase = 'mission';
  s.team = [0, 1, 2, 3, 4];
  s = run(s, { type: 'missionVote', seat: 0, success: false });
  s = run(s, { type: 'missionVote', seat: 1, success: false });
  for (const seat of [2, 3, 4]) s = run(s, { type: 'missionVote', seat, success: true });
  assert.equal(s.lastMission.threshold, 2);
  assert.equal(s.lastMission.failCount, 2);
  assert.equal(s.lastMission.success, false);
  assert.equal(s.fails, 1, '第三次失败才终局，所以仍继续');
});

test('最终指认：命中疾控专家则威胁胜，否则守护胜', () => {
  const realRoles = [
    'highRisk',
    'epidemicExpert',
    'redCrossLead',
    'volunteer',
    'volunteer',
    'fakeExpert',
    'protectionMissing',
    'volunteer',
  ];
  let s = assignRoles(createGame({ playerCount: 8, seed: 66 }), realRoles);
  s.phase = 'assassination';
  const bad = run(s, { type: 'assassinate', seat: 0, target: 6 });
  assert.equal(bad.winner, 'guard');
  const good = run(s, { type: 'assassinate', seat: 0, target: 1 });
  assert.equal(good.winner, 'threat');
  assert.equal(good.phase, 'over');
  const notAssassin = applyAction(s, { type: 'assassinate', seat: 1, target: 0 });
  assert.ok(notAssassin.error);
});

test('三次任务失败立即终局，不再进入最终指控', () => {
  let s = dawn(createGame({ playerCount: 6, seed: 77 }));
  s.fails = 2;
  s.phase = 'mission';
  s.missionIndex = 2;
  s.team = [0, 1, 2];
  s = run(s, { type: 'missionVote', seat: 0, success: false });
  s = run(s, { type: 'missionVote', seat: 1, success: true });
  s = run(s, { type: 'missionVote', seat: 2, success: true });
  assert.equal(s.winner, 'threat');
  assert.equal(s.phase, 'over');
});

test('公开发言过滤换行与尖括号', () => {
  const s = createGame({ playerCount: 5, seed: 88 });
  const g = run(s, { type: 'chat', seat: 1, text: '你好\n<script>' });
  assert.equal(g.messages.at(-1).text, '你好script');
  assert.equal(RULES.maxMessages, 50);
});
