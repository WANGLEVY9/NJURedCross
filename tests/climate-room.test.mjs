import test from 'node:test';
import { checkRemoteClient } from './helpers/remote-client.mjs';
import assert from 'node:assert/strict';
import { climateTable } from '../lib/games/climate-room.js';
import { tableFixture } from './helpers/remote-table.mjs';

checkRemoteClient('climate', { count: 5, scriptId: 'firstWave' });

const day = async (host, initial) => {
  let table = initial;
  for (const move of ['friends', 'skip', 'skip', 'skip', 'skip']) {
    table = (await host.act(table.revision, { type: 'first', move })).table;
  }
  table = (await host.act(table.revision, { type: 'endFirst' })).table;
  return (await host.act(table.revision, { type: 'weather' })).table;
};

for (const count of [5, 8, 11, 13]) {
  test('气候哨兵远程看牌、私密口令、表决和终局 ' + count + ' 人', async t => {
    const { fill, enter, advance } = await tableFixture(t, climateTable);
    const { seats, table, code } = await fill({ count, scriptId: count === 11 ? 'thunderfall' : 'firstWave' });
    const [host, ...players] = seats;
    const { game } = table.state;
    assert.equal(host.seat, 0);
    assert.equal(game.players.length, count);
    await enter({ op: 'join', code }, 409);
    await seats[1].act(table.revision, { type: 'eliminate', targetId: 's0' }, 403);
    await host.act(table.revision, { type: 'endFirst' }, 409);
    const mine = await Promise.all(players.map(p => p.read()));
    for (const [i, { table: own }] of mine.entries()) {
      assert.doesNotMatch(JSON.stringify(own), /"seed"|secret|displayRole|internSeat|leftReason|poisoned|privateNotes|token|rngState/);
      assert.equal(own.state.role, game.players[i].displayRole);
      assert.notEqual(own.state.role, 'intern');
      assert.ok(own.state.players.every(p => !('role' in p)));
      if (game.players[i].team !== 'evil') assert.deepEqual(own.state.friends, []);
    }
    if (count === 11) assert.ok(game.players.some(p => p.role === 'intern'));
    await Promise.all(players.map(p => p.act(table.revision, { type: 'seen' })));
    assert.equal((await host.read()).table.state.seen.length, count);
    const whisper = { type: 'whisper', to: 0, text: '私密口令甲' };
    await seats[1].act(table.revision, whisper);
    await seats[1].act(table.revision, { ...whisper, to: 2 }, 403);
    await host.act(table.revision, { ...whisper, to: 1, text: '私密回复乙' });
    assert.equal((await seats[1].read()).table.state.notes.length, 2);
    assert.doesNotMatch(JSON.stringify(await seats[2].read()), /口令甲|回复乙/);
    let current = await day(host, table);
    advance(1200);
    const nomination = (from, targetId) => ({ type: 'nominate', from, targetId });
    await seats[1].act(current.revision, nomination('s1', 's0'), 409);
    current = (await seats[1].act(current.revision, nomination('s1', 's2'))).table;
    assert.equal(current.state.nominations[0].from, 's0');
    current = (await seats[2].act(current.revision, nomination('s2', 's3'))).table;
    const open = (await host.act(current.revision, { type: 'openVote' })).table;
    const vote = targetId => ({ type: 'vote', targetId });
    await seats[1].act(open.revision, vote('s1'), 409);
    const ballot = { revision: open.revision, action: vote('s2'), moveId: 'a3'.repeat(16) };
    const first = await seats[1].call('act', ballot);
    assert.equal(first.table.receipt, ballot.moveId);
    assert.deepEqual(await seats[1].call('act', ballot), first);
    assert.ok(!JSON.stringify(await host.read()).includes(ballot.moveId));
    await seats[1].call('act', { ...ballot, action: vote('s3') }, 409);
    await seats[1].act(open.revision, vote('s3'), 409);
    await host.act(open.revision, { type: 'resolve', received: 1 }, 409);
    await Promise.all(players.slice(1).map((p, i) => p.act(open.revision, vote(i === 0 ? 's3' : 'abstain'))));
    const before = (await seats[2].read()).table;
    const replay = await seats[1].call('act', ballot);
    assert.equal(replay.table.version, before.version);
    assert.equal(replay.table.state.ballot.received, count);
    assert.equal(before.state.ballot.received, count);
    assert.equal(before.state.ballot.submitted, true);
    assert.doesNotMatch(JSON.stringify(before.state), /"votes"|"tally"|"abstain"|"targetId"/);
    await host.act(open.revision, { type: 'resolve', received: 1, acceptMissing: true }, 409);
    current = (await host.act(open.revision, { type: 'resolve', received: count })).table;
    assert.equal(current.state.game.dayState.result.executed, null);
    assert.deepEqual(current.state.game.dayState.votes, {});
    if (count === 8) {
      current = (await host.act(current.revision, { type: 'runoff' })).table;
      current = (await host.act(current.revision, { type: 'openVote' })).table;
      await seats[1].act(open.revision, vote('s3'), 409);
      await Promise.all(players.map(p => p.act(current.revision, vote('s2'))));
      current = (await host.act(current.revision, { type: 'resolve', received: count })).table;
      assert.equal(current.state.game.dayState.result.executed, 's2');
    }
    advance(1100);
    if (current.phase === 'playing') {
      current = (await host.act(current.revision, { type: 'finish' })).table;
      if (current.phase === 'playing') current = (await host.act(current.revision, { type: 'early' })).table;
    }
    for (let i = 0; i < 4 && current.phase === 'playing'; i++) {
      current = (await host.act(current.revision, { type: 'eliminate', targetId: current.state.game.leader })).table;
    }
    assert.equal(current.phase, 'over');
    const final = await seats[1].read();
    assert.equal(final.table.state.frame.identities, undefined);
    assert.equal(final.table.state.game, undefined);
    const next = (await host.call('rematch', { revision: current.revision })).table;
    assert.equal(next.round, 2);
    assert.deepEqual(next.state.notes, []);
    assert.equal((await seats[1].read()).table.state.seen, false);
  });
}

test('气候哨兵协调员席位不转交，掉线后恢复原来的主持权限', async t => {
  const { enter, advance, fill } = await tableFixture(t, climateTable);
  const { seats, code } = await fill({ count: 5, scriptId: 'firstWave' });
  advance(60000);
  const guest = (await seats[2].read()).table;
  assert.equal(guest.host, 0);
  assert.equal(guest.seats[0].online, false);
  assert.equal(guest.state.game, undefined);
  await seats[2].call('close', { round: 1 }, 403);
  await enter({ op: 'join', code }, 409);
  assert.equal((await seats[0].read()).table.state.game.players.length, 5);
  advance(7201000);
  await seats[0].read(undefined, 410);
});


test('协调员独自离开等待室时定时清理，不会占满建房名额', async t => {
  const { enter, advance } = await tableFixture(t, climateTable, { limit: 1 });
  const make = { op: 'create', settings: { count: 5, scriptId: 'firstWave' } };
  const host = await enter(make);
  advance(30000);
  await enter(make, 503);
  await host.read();
  advance(46000);
  await enter(make);
  await host.read(undefined, 410);
});

test('不同玩家可同时提名，撤回表决后旧的提名和投票不能覆盖新一轮', async t => {
  const { fill } = await tableFixture(t, climateTable);
  const { seats, table } = await fill({ count: 8, scriptId: 'blackout' });
  const [host, one, two, three] = seats;
  const current = await day(host, table);
  const action = (targetId = 's4') => ({ type: 'nominate', targetId });
  const [first, second] = await Promise.all([one.act(current.revision, action()), two.act(current.revision, action('s3'))]);
  const revision = Math.max(first.table.revision, second.table.revision);
  const stored = (await host.read()).table.state.game.dayState.nominations;
  assert.deepEqual(stored.map(n => n.from).sort(), ['s0', 's1']);
  await one.act(current.revision, action('s5'), 409);
  const opened = (await host.act(revision, { type: 'openVote' })).table;
  await two.act(opened.revision, { type: 'vote', targetId: 's3' });
  const cancelled = (await host.act(opened.revision, { type: 'cancelVote' })).table;
  assert.equal(cancelled.state.ballot, null);
  await three.act(current.revision, action(), 409);
  await three.act(cancelled.revision, action());
  await two.act(opened.revision, { type: 'vote', targetId: 's4' }, 409);
});
