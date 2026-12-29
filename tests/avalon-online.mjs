// From the repository root, build the mounts, then run node tests/avalon-online.mjs.
import assert from 'node:assert/strict';
import { startTableBrowser } from './helpers/remote-browser.mjs';

const suite = await startTableBrowser('avalon');
const { players, open } = suite;
const button = (p, id) => p.el('[data-do="' + id + '"]').first();
const press = (p, id) => p.hit(button(p, id));
const each = job => Promise.all(players.map(job));
const state = p => p.replies.reduce((a, b) => !a || b.version > a.version ? b : a, null)?.state;
async function phase(name) {
  await each(async p => {
    await p.el('.council.phase-' + name).waitFor();
    // The DOM and Playwright's background response reader finish independently.
    const until = Date.now() + 5000;
    while (state(p)?.phase !== name && Date.now() < until) await p.page.waitForTimeout(20);
    assert.equal(state(p)?.phase, name);
  });
}
const vote = async p => {
  await press(p, 'ballot');
  await press(p, 'pickVote:yes');
  await press(p, 'castVote');
  await p.el('dialog[data-panel="ballot"][open]').waitFor({ state: 'detached' });
};
const count = Number(process.argv[2] || 5);
assert.ok(Number.isInteger(count) && count >= 5 && count <= 10);
const sizes = [[1440, 900], [390, 844], [740, 360], [320, 568], [1024, 768],
  [667, 375], [412, 915], [1280, 720], [375, 812], [568, 320]].slice(0, count);

try {
  const host = await open(...sizes[0]);
  await press(host, 'start:online');
  await press(host, 'size:' + count);
  if (count === 9 && process.argv[3] === 'hidden') await press(host, 'version:hidden');
  await host.el('[data-field=name]').fill('梧桐');
  await press(host, 'begin');
  const code = await host.el('.rt-code').textContent();
  assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/);
  await host.snap('lobby');
  assert.ok(await host.btn('发牌并开始').isDisabled());
  for (let i = 1; i < sizes.length; i++) {
    const p = await open(...sizes[i], i === 2 ? '' : code);
    if (i === 2) {
      await press(p, 'start:online');
      await press(p, 'onlineTab:join');
      await p.el('[data-field=roomId]').fill(code.toLowerCase());
    }
    assert.equal(await p.el('[data-field=roomId]').inputValue(), code);
    await p.el('[data-field=name]').fill(['', '春雨', '一二三四五六七八九十', '晨曦', '小满', '兰台', '星野', '山河', '蓝天', '钟楼'][i]);
    await press(p, 'begin');
    await p.el('.rt-code').waitFor();
    assert.equal(await p.el('.rt-code').innerText(), code);
    assert.equal(await p.btn('发牌并开始').count(), 0);
  }
  const [, mobile, landscape, narrow] = players;
  await mobile.snap('mobile-waiting');
  await landscape.snap('landscape-waiting');
  await narrow.snap('narrow-waiting');
  await host.el('.rt-text').fill('待发草稿');
  await mobile.el('.rt-text').fill('大家好');
  await mobile.tap('发送');
  await host.el('.rt-lines').getByText('大家好').waitFor();
  assert.equal(await host.el('.rt-text').inputValue(), '待发草稿');
  await host.tap('发牌并开始');
  await phase('night');
  await each(p => press(p, 'reveal'));
  await each(async (p, i) => {
    await p.el('.your-card').waitFor();
    assert.equal(await p.el('.your-card').count(), 1);
    assert.equal(state(p).viewer.seat, i);
    assert.deepEqual(state(p).players.filter(x => x.role).map(x => x.seat), [i]);
  });
  const role = state(mobile).viewer.role;
  await mobile.el('body').evaluate(b => b.ownerDocument.defaultView.dispatchEvent(new Event('blur')));
  assert.equal(await mobile.el('.your-card').count(), 0);
  await mobile.page.reload();
  await mobile.el('.av-page').waitFor();
  if (await button(mobile, 'start:online').count()) await press(mobile, 'start:online');
  await press(mobile, 'reconnect');
  await press(mobile, 'reveal');
  assert.equal(state(mobile).viewer.role, role);
  await each(p => press(p, 'cover'));
  await phase('team');
  await host.snap('board');
  await mobile.snap('mobile-board');
  await landscape.snap('landscape-board');
  await narrow.snap('narrow-board');
  await press(narrow, 'onlineRoom');
  await narrow.el('.rt-text').fill('第三位是否愿意组队');
  await narrow.tap('发送');
  await narrow.el('.rt-lines').getByText('第三位是否愿意组队').waitFor();
  await narrow.tap('返回牌桌');
  await host.el('[data-do="onlineRoom"]').getByText('讨论 · 新').waitFor();
  await press(host, 'onlineRoom');
  await host.el('.rt-lines').getByText('第三位是否愿意组队').waitFor();
  await host.tap('返回牌桌');
  await mobile.context.setOffline(true);
  await mobile.el('.av-connection').waitFor();
  await mobile.context.setOffline(false);
  await mobile.el('.av-connection').waitFor({ state: 'hidden' });
  for (let i = 0; i < 3; i++) {
    await phase('team');
    const leader = players.find(p => state(p).can.proposeTeam);
    assert.ok(leader);
    const team = players.slice(0, state(leader).questSize);
    for (const [j] of team.entries()) await leader.hit(button(leader, 'seat:' + j).locator('.markbase'));
    await press(leader, 'propose');
    await phase('vote');
    await each(vote);
    await phase('mission');
    await Promise.all(team.map(vote));
    await each(p => press(p, 'proceed'));
    console.log('PASS mission', i + 1, 'team', team.length);
  }
  await phase('assassination');
  const assassin = players.find(p => state(p).can.assassinate);
  const expert = players.findIndex(p => state(p).viewer.role === 'epidemicExpert');
  await press(assassin, 'suspect');
  await press(assassin, 'pickPerson:' + expert);
  await press(assassin, 'makeAccusation');
  await phase('over');
  assert.ok(players.every(p => state(p).winner === 'threat'));
  await press(host, 'again');
  await phase('night');
  assert.ok(players.every(p => !state(p).reveal && state(p).readCount === 0));
  assert.deepEqual(suite.errors, []);
  console.log('PASS Avalon website, ' + count + ' clients, invitation, chat, private roles, refresh and reconnect, votes, finale and rematch');
} catch (error) {
  await suite.snapshotAll();
  throw error;
} finally { await suite.close(); }
