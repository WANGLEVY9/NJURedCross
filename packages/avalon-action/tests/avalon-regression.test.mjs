import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, project, applyAction, actorSeat, ROLES } from '../src/engine.js';
import { CONFIGS } from '../src/data.js';
import { decide, discuss } from '../src/practice.js';

const run = (s, a) => {
  const r = applyAction(s, a);
  assert.equal(r.error, null);
  return r.state;
};
const dawn = (s) => {
  for (let i = 0; i < 4; i++) s = run(s, { type: 'advanceNight' });
  return s;
};
const propose = (s, team) => run(s, { type: 'proposeTeam', seat: s.leader, team });
const fill = (s, k) => {
  for (let seat = 0; seat < s.playerCount; seat++) s = run(s, { type: 'teamVote', seat, approve: seat < k });
  return s;
};
const mission = (s, fail) => {
  for (const seat of s.team) s = run(s, { type: 'missionVote', seat, success: !fail.includes(seat) });
  return s;
};
const ids = (s, condition) => s.players.filter(condition).map((p) => p.seat);
function secrecy(v) {
  for (const key of ['seed', 'rngState', 'teamVotes', 'missionVotes', 'ownTeamVote', 'ownMissionVote'])
    assert.ok(!(key in v));
  for (const p of v.players)
    if (!p.isSelf) {
      assert.equal(p.role, null);
      assert.equal(p.camp, null);
    }
  if (!v.winner) assert.equal(v.reveal, null);
  if (v.phase === 'vote') assert.equal(v.teamVoteSummary, null);
}
for (const cfg of Object.values(CONFIGS)) {
  const start = () => createGame({ ...cfg, seed: 200 + cfg.playerCount });
  const group = (s, n) => s.players.slice(0, n).map((p) => p.seat);
  test(cfg.label + ' · 逐席私密线索与无座位投屏', () => {
    const s = start();
    const pub = project(s);
    secrecy(pub);
    assert.equal(pub.viewer, null);
    for (const k of [null, -1, '0', {}, 99, undefined]) assert.equal(project(s, k).viewer, null);
    for (const me of s.players) {
      const v = project(s, me.seat);
      secrecy(v);
      assert.equal(v.viewer.role, me.role);
      const seen = v.viewer.knowledge.people?.map((p) => p.seat) || [];
      const expect =
        me.role === 'epidemicExpert'
          ? ids(s, (p) => p.camp === 'threat' && p.role !== 'undetectedInfected')
          : me.role === 'redCrossLead'
            ? ids(s, (p) => ['epidemicExpert', 'fakeExpert'].includes(p.role))
            : me.camp === 'threat' && me.role !== 'rumorSpreader'
              ? ids(s, (p) => p.camp === 'threat' && p.role !== 'rumorSpreader')
              : [];
      assert.deepEqual(seen, expect);
      for (const p of v.viewer.knowledge.people || [])
        assert.deepEqual(Object.keys(p).sort(), ['name', 'seat']);
    }
  });
  test(cfg.label + ' · 否决换队与第三次直接通过，不生成假票', () => {
    let s = dawn(start());
    const lead = s.leader;
    for (let j = 1; j <= 2; j++) {
      s = propose(s, group(s, cfg.questSizes[0]));
      const a = run(s, { type: 'teamVote', approve: true, seat: 0 }),
        b = run(s, { type: 'teamVote', approve: false, seat: 0 });
      assert.deepEqual(project(a, 1), project(b, 1));
      assert.deepEqual(project(a), project(b));
      assert.ok(applyAction(b, { type: 'teamVote', approve: true, seat: 0 }).error);
      s = fill(s, Math.floor(s.playerCount / 2));
      assert.equal(s.phase, 'team');
      assert.equal(s.leader, (lead + j) % s.playerCount);
      assert.ok(applyAction(s, { type: 'chooseLeader', seat: 0, target: 0 }).error);
      assert.equal(s.rejectStreak, j);
    }
    s = propose(s, group(s, cfg.questSizes[0]));
    assert.equal(s.phase, 'mission');
    assert.deepEqual(s.teamVotes, {});
    assert.equal(project(s).teamVoteSummary.approve, null);
    assert.equal(s.proposals.length, 3);
    s = mission(s, []);
    assert.equal(s.rejectStreak, 0);
    assert.ok(!s.forcedTeam);
    assert.equal(s.history.length, 1);
  });
  test(cfg.label + ' · 第四轮一票成功、两票失败、匿名性和两种终局', () => {
    const startState = dawn(start());
    const threats = ids(startState, (p) => p.camp === 'threat');
    const other = ids(startState, (p) => p.camp === 'guard');
    function round(s, k) {
      const team = [...threats, ...other].slice(0, cfg.questSizes[s.missionIndex]);
      const active = fill(propose(s, team), Math.floor(s.playerCount / 2) + 1);
      const a = run(active, { type: 'missionVote', success: false, seat: team[0] });
      const b = run(active, { type: 'missionVote', success: true, seat: team[0] });
      assert.deepEqual(project(a), project(b));
      assert.deepEqual(project(a, team[1]), project(b, team[1]));
      assert.equal(project(a).missionCast, 1);
      const left = mission(active, [team[0]]),
        right = mission(active, [team[1]]);
      assert.deepEqual(project(left), project(right));
      assert.deepEqual(project(left, team[0]), project(right, team[0]));
      return mission(active, team.slice(0, k));
    }
    let s = round(round(round(startState, 0), 1), 0);
    assert.equal(s.missionIndex, 3);
    const yes = round(s, 1),
      no = round(s, 2);
    assert.equal(yes.phase, 'assassination');
    assert.equal(yes.lastMission.success, true);
    assert.equal(no.lastMission.success, false);
    assert.equal(no.missionIndex, 4);
    const lost = round(no, 1);
    assert.equal(lost.winner, 'threat');
    assert.equal(lost.phase, 'over');
    assert.equal(project(lost).reveal.length, cfg.playerCount);
    for (const seat of other) {
      const over = run(yes, { type: 'assassinate', seat: actorSeat(yes), target: seat });
      assert.equal(over.winner, yes.players[seat].role === 'epidemicExpert' ? 'threat' : 'guard');
      assert.equal(project(over).reveal.length, cfg.playerCount);
      assert.deepEqual(project(over).accusation, { seat: actorSeat(yes), target: seat });
    }
  });
  test(cfg.label + ' · 电脑仅凭席位投影完成 100 局', () => {
    let seed = 107;
    function random() {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    const tally = { guard: 0, threat: 0 };
    for (let j = 0; j < 100; j++) {
      let s = dawn(createGame({ ...cfg, seed: 100099 * j + 1 })),
        n = 0;
      while (!s.winner && ++n < 220) {
        const seat = actorSeat(s);
        const v = project(s, seat);
        secrecy(v);
        const action = decide(v, random);
        assert.ok(action);
        assert.equal(action.seat, seat);
        if (action.type === 'missionVote' && v.viewer.camp === 'guard') assert.ok(action.success);
        if (['team', 'vote'].includes(v.phase)) {
          const talks = discuss(v);
          assert.ok(talks.length > 0);
          for (const msg of talks) {
            assert.ok(msg.seat > 0 && msg.seat < cfg.playerCount);
            assert.ok(msg.text.length > 0);
          }
        }
        s = run(s, action);
      }
      assert.equal(s.phase, 'over');
      assert.ok(n < 220);
      assert.ok(s.history.length >= 3 && s.history.length <= 5);
      const reveal = project(s).reveal;
      assert.ok(reveal.every((p) => ROLES[p.role].camp === p.camp));
      tally[s.winner]++;
    }
    assert.ok(tally.guard && tally.threat);
    console.log(cfg.key, JSON.stringify(tally));
  });
}

test('拒绝非整数、重复或越界的组队席位和字符串票面', () => {
  const s = dawn(createGame({ playerCount: 5, seed: 5 }));
  for (const team of [[0, 0, 1], [1, '0'], [1, 2.7], [null, 1], [0, 5], [0, 0], Array(2).fill(0, 1)])
    assert.ok(applyAction(s, { type: 'proposeTeam', seat: s.leader, team }).error);
  const v = propose(s, [0, 1]);
  assert.ok(applyAction(v, { type: 'teamVote', seat: 0, approve: 'false' }).error);
  assert.ok(applyAction(v, { type: 'teamVote', seat: null, approve: true }).error);
  assert.ok(applyAction(v, { type: 'teamVote', seat: 7, approve: true }).error);
  assert.ok(applyAction(v, { type: 'teamVote', seat: Symbol(), approve: true }).error);
});

test('外部修改投屏摘要和发言不会改变真实牌局', () => {
  let s = dawn(createGame({ playerCount: 5, seed: 17 }));
  s = run(s, { type: 'chat', seat: 1, text: '请队长先发言' });
  s = fill(propose(s, [0, 1]), 4);
  const before = structuredClone(s);
  const view = project(s);
  view.messages[0].text = '改写';
  view.teamVoteSummary.approve = 0;
  view.proposals[0].team.length = 0;
  view.players[0].name = '';
  assert.deepEqual(s, before);
});
