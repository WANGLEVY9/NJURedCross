import test from 'node:test';
import { checkRemoteClient } from './helpers/remote-client.mjs';
import assert from 'node:assert/strict';
import { avalonTable } from '../lib/games/avalon-room.js';
import { tableFixture } from './helpers/remote-table.mjs';

checkRemoteClient('avalon', { count: 5 });

const latest = results => results.map(r => r.table).sort((a, b) => b.version - a.version)[0];

for (const [count, variant] of [[5], [6], [7], [8], [9, 'hidden'], [9, 'rumor'], [10]]) {
  test('艾瓦隆远程完整对局、并发投票与复盘 ' + count + ' ' + (variant || ''), async t => {
    const { fill, advance } = await tableFixture(t, avalonTable);
    const { seats, table } = await fill({ count, variant });
    const all = await Promise.all(seats.map(s => s.read()));
    for (const [i, response] of all.entries()) {
      assert.equal(response.table.state.viewer.seat, i);
      const state = response.table.state;
      assert.equal(state.players.filter(p => p.role !== null).length, 1);
      assert.equal(state.players[i].role, state.viewer.role);
      assert.equal(state.reveal, null);
      assert.doesNotMatch(JSON.stringify(response), /"token"|"seed"|rngState|missionVotes|teamVotes/);
      for (const s of seats) assert.ok(!JSON.stringify(response).includes(s.token));
    }
    const acknowledge = { type: 'acknowledge' };
    const waiting = seats[1].read(table.version);
    await seats[0].act(table.revision, acknowledge);
    assert.equal((await waiting).table.state.readCount, 1);
    await seats[0].act(table.revision, acknowledge, 409);
    let current = latest(await Promise.all(seats.slice(1).map(s => s.act(table.revision, acknowledge))));
    assert.equal(current.state.phase, 'team');
    for (let i = 0; i < 5; i++) {
      advance(1000);
      const { leader, questSize } = current.state;
      const team = Array.from({ length: questSize }, (_, j) => j);
      const proposal = { type: 'proposeTeam', team, seat: leader };
      await seats[(leader + 1) % count].act(current.revision, proposal, 409);
      current = (await seats[leader].act(current.revision, proposal)).table;
      if (i === 2) assert.equal(current.state.phase, 'mission');
      else {
        assert.equal(current.state.phase, 'vote');
        const revision = current.revision;
        const vote = { type: 'teamVote', approve: i > 1 };
        const ballot = { revision, action: vote, moveId: String(i).padStart(32, '0') };
        const first = await seats[0].call('act', ballot);
        assert.equal(first.table.receipt, ballot.moveId);
        assert.deepEqual(await seats[0].call('act', ballot), first);
        assert.ok(!JSON.stringify(await seats[1].read()).includes(ballot.moveId));
        await seats[0].call('act', { ...ballot, action: { ...vote, approve: !vote.approve } }, 409);
        await seats[0].act(revision, vote, 409);
        current = latest(await Promise.all(seats.slice(1).map(s => s.act(revision, vote))));
        const replay = await seats[0].call('act', ballot);
        assert.equal(replay.table.version, current.version);
        assert.equal(replay.table.state.viewer.seat, 0);
        await seats[0].act(revision, vote, 409);
      }
      if (i < 2) { assert.equal(current.state.phase, 'team'); continue; }
      assert.equal(current.state.phase, 'mission');
      const quest = { type: 'missionVote', success: true, seat: 0 };
      await seats.at(-1).act(current.revision, quest, 409);
      current = latest(await Promise.all(team.map(s => seats[s].act(current.revision, quest))));
    }
    assert.equal(current.state.phase, 'assassination');
    const assassin = all.findIndex(r => r.table.state.viewer.role === 'highRisk');
    const expert = all.findIndex(r => r.table.state.viewer.role === 'epidemicExpert');
    const accusation = { type: 'assassinate', target: expert };
    await seats[expert].act(current.revision, accusation, 409);
    const result = (await seats[assassin].act(current.revision, accusation)).table;
    assert.equal(result.phase, 'over');
    assert.equal(result.state.winner, 'threat');
    assert.equal(result.state.reveal.length, count);
    await seats[1].call('rematch', { revision: result.revision }, 403);
    const next = (await seats[0].call('rematch', { revision: result.revision })).table;
    assert.equal(next.round, 2);
    assert.equal(next.state.readCount, 0);
    assert.equal(next.state.reveal, null);
    await seats[0].call('close', { round: 1 }, 409);
    await seats[0].call('close', { round: 2 });
    await seats[1].read(undefined, 410);
  });
}

test('艾瓦隆断线保留原座，超过宽限期只释放大厅席位，旧凭证不能冒用', async t => {
  const { enter, advance, post } = await tableFixture(t, avalonTable, { limit: 1 });
  const create = { op: 'create', settings: { count: 5 } };
  const first = await enter(create, 200, 'a'.repeat(32));
  assert.equal((await enter(create, 200, 'a'.repeat(32))).token, first.token);
  await enter(create, 503);
  const second = await enter({ op: 'join', code: first.code });
  await post({ op: 'start', code: first.code, token: '0'.repeat(40), revision: 0 }, 403);
  await first.call('start', { revision: 0 }, 409);
  await second.call('close', { round: 0 }, 403);
  advance(30000);
  assert.equal((await second.read()).table.seats[0].online, false);
  assert.equal((await first.read()).table.seats[0].online, true);
  advance(20000);
  await second.read();
  advance(26000);
  assert.equal((await second.read()).table.host, 1);
  await first.read(undefined, 403);
  const replacement = await enter({ op: 'join', code: first.code });
  assert.equal(replacement.seat, 0);
  assert.notEqual(replacement.token, first.token);
  await replacement.call('leave', { round: 0 });
  await second.call('leave', { round: 0 });
  await enter(create);
  advance(7201000);
  await enter(create);
});
