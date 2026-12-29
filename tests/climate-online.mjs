// Run from the repository root. All seats use separate isolated browser contexts.
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { startTableBrowser } from './helpers/remote-browser.mjs';

const count = Number(process.argv[2] || 5);
assert.ok(Number.isInteger(count) && count >= 5 && count <= 13);
const suite = await startTableBrowser('climate');
const { players, open, errors } = suite;
const latest = p => p.replies.reduce((a, b) => !a || b.version > a.version ? b : a, null);
// The page can paint before Playwright receives the whole HTTP response.
async function observed(p, match) {
  const until = Date.now() + 5000;
  while (!match(latest(p)) && Date.now() < until) await delay(20);
  assert.ok(match(latest(p)), 'expected an updated seat response');
  return latest(p);
}
const field = (p, label) => p.el('[aria-label="' + label + '"]');
const dialogue = p => p.el('.cs-dialog');
const noSecrets = async p => assert.equal(await p.el('.cs-netCard,.cs-netNotes,.cs-host,.cs-person').count(), 0);
const waitText = (p, selector, hasText) => p.el(selector).filter({ hasText }).first().waitFor();
const acknowledge = async p => {
  await p.tap('领取身份牌');
  await p.el('.cs-netCard').waitFor();
  const table = await observed(p, t => t?.state?.role);
  const host = await observed(players[0], t => t?.state?.game);
  assert.equal(table.state.role, host.state.game.players[table.seat - 1].displayRole);
  assert.notEqual(table.state.role, 'intern');
  assert.ok(table.state.players.every(player => !('role' in player)));
  await p.tap('盖牌并确认');
  await p.btn('查看我的身份').waitFor();
  await noSecrets(p);
};
const backToHost = async p => {
  await noSecrets(p);
  await p.tap('收回设备，返回主持页');
  await p.tap('已停止共享，返回主持');
  await p.el('.cs-host').waitFor();
};
const sizes = [[390, 844], [568, 320], [320, 568], [1024, 768], [412, 915], [667, 375], [375, 812],
  [1280, 720], [740, 360], [414, 896], [1366, 768], [844, 390], [360, 640]];
const names = ['梧桐', '秋水', '清风', '星野', '朝阳', '晨曦', '山岚', '钟楼', '兰台', '春雨', '一二三四五六七八九十', '小满', '山河'];
const measure = async p => {
  const clipped = await p.el('.cs-app').evaluate(root => [...root.querySelectorAll(
    '.cs-netPage,.cs-netGate,.cs-netSurface,.rt-page,.rt-panel,.cs-dialog,.cs-bar,.cs-nightFoot'
  )].filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 2).map(el => el.className));
  assert.deepEqual(clipped, []);
};
try {
  const touch = process.argv[3] === 'touch';
  const host = touch ? await open(390, 844) : await open(1440, 900);
  await host.btn('开始游戏').waitFor();
  await host.tap('好友联机');
  await field(host, '联机人数').selectOption(String(count));
  if (count >= 11) await field(host, '联机剧本').selectOption('thunderfall');
  else if (count === 8) await field(host, '联机剧本').selectOption('blackout');
  await host.snap('entry');
  await host.tap('创建协调员房间');
  const code = await host.el('.rt-code').innerText();
  assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.ok(await host.btn('发牌并开始').isDisabled());
  for (let i = 0; i < count; i++) {
    const p = await open(...sizes[i], i === 2 ? '' : code);
    if (i === 2) {
      await p.tap('好友联机');
      await field(p, '六位房间码').fill(code.toLowerCase());
      await p.snap('small-entry');
    } else assert.equal(await field(p, '六位房间码').inputValue(), code);
    await measure(p);
    await field(p, '昵称').fill(names[i]);
    await p.tap('加入房间');
    assert.equal(await p.el('.rt-code').innerText(), code);
    assert.equal(await p.btn('发牌并开始').count(), 0);
    await measure(p);
  }
  const [, mobile, wide, small] = players;
  const guests = players.slice(1);
  const each = job => Promise.all(guests.map(job));
  await host.el('.rt-text').fill('讨论草稿');
  await mobile.el('.rt-text').fill('大家好');
  await mobile.tap('发送');
  await waitText(host, '.rt-lines', '大家好');
  assert.equal(await host.el('.rt-text').inputValue(), '讨论草稿');
  await host.snap('lobby');
  await host.tap('发牌并开始');
  await host.el('.cs-host').waitFor();
  await each(async p => { await p.btn('领取身份牌').waitFor(); await noSecrets(p); await measure(p); });
  await mobile.tap('领取身份牌');
  await mobile.el('.cs-netCard').waitFor();
  await mobile.page.evaluate(() => globalThis.dispatchEvent(new Event('blur')));
  await noSecrets(mobile);
  await mobile.page.evaluate(() => globalThis.dispatchEvent(new Event('focus')));
  await mobile.tap('房间讨论');
  await mobile.tap('返回牌桌');
  await each(acknowledge);
  await waitText(host, '.cs-onlineHands', '已看牌 ' + count + ' / ' + count);
  await mobile.snap('player');
  await wide.snap('landscape-player');
  await small.snap('small-player');

  await mobile.tap('私密口令');
  await field(mobile, '私密口令内容').fill('我选三号，仅协调员查看');
  await mobile.tap('发送口令');
  await waitText(mobile, '.cs-noteList', '我选三号');
  await field(mobile, '私密口令内容').fill('第二条临时草稿');
  await host.tap('私密口令');
  await waitText(host, '.cs-noteList', '我选三号');
  await field(host, '接收口令的玩家').selectOption('1');
  await field(host, '私密口令内容').fill('收到三号，仅梧桐查看');
  await host.tap('发送口令');
  await waitText(mobile, '.cs-noteList', '收到三号');
  assert.equal(await field(mobile, '私密口令内容').inputValue(), '第二条临时草稿');
  await host.tap('关闭');
  await mobile.page.evaluate(() => globalThis.dispatchEvent(new Event('blur')));
  await noSecrets(mobile);
  await mobile.page.evaluate(() => globalThis.dispatchEvent(new Event('focus')));
  await host.page.reload();
  await host.tap('重连房间');
  await noSecrets(host);
  await host.tap('恢复房间 ' + code);
  await host.el('.cs-curtain').waitFor();
  await noSecrets(host);
  await host.tap('确认公开展示');
  await host.el('.cs-public').waitFor();
  await noSecrets(host);
  assert.doesNotMatch(await host.el('.cs-public').innerText(), /梧桐|口令|我选三号/);
  await host.tap('结束展示并遮屏');
  await backToHost(host);
  await observed(host, t => t?.state?.notes?.length === 2);
  if (touch) {
    for (const [width, height] of [[320, 568], [568, 320], [844, 390], [390, 844]]) {
      await host.page.setViewportSize({ width, height });
      await measure(host);
      await host.snap('host-' + width);
      await host.tap('房间讨论');
      await host.tap('返回牌桌');
      await host.tap('私密口令');
      await waitText(host, '.cs-noteList', '我选三号');
      await host.tap('关闭');
    }
  }
  const firstNightBoard = await mobile.el('.cs-netSurface').elementHandle();
  await host.tap('已完成互认');
  for (let i = 2; i <= 5; i++) {
    await waitText(host, '.cs-callTop', '0' + i + ' / 06');
    if (touch) await host.page.waitForTimeout(560); // Separate deliberate taps on the same button.
    await host.tap('跳过本步');
  }
  await observed(mobile, t => t?.revision >= 6);
  assert.equal(await firstNightBoard.evaluate(node => node.isConnected), true, 'a private action remounted the player board');
  if (touch) {
    // After the final skip, the next button can occupy the same touch point.
    // Browsers may tag this as a second click. Only opening the prompt is safe.
    const repeat = control => control.dispatchEvent('click', { detail: 2, bubbles: true });
    await host.btn('结束首夜').waitFor();
    await repeat(host.btn('结束首夜'));
    await host.btn('进入第一日').waitFor();
    await repeat(host.btn('进入第一日'));
    assert.equal(await host.btn('进入第一日').count(), 1, 'a repeated tap accepted the prompt');
    await host.tap('返回修改');
  }
  await host.tap('结束首夜');
  await host.tap('进入第一日');
  await host.tap('翻天气');
  await host.tap('进入讨论');
  await field(mobile, '提名对象').selectOption('s2');
  await mobile.tap('提交提名');
  await field(wide, '提名对象').selectOption('s3');
  await wide.tap('提交提名');
  if (count >= 11) {
    const confirmation = await wide.btn('确认提名').elementHandle();
    await mobile.tap('确认提名');
    await waitText(wide, '.cs-netDay', '1 号 · 梧桐 → 3 号');
    assert.ok(await confirmation.evaluate(node => node.isConnected), 'a concurrent nomination replaced the button under a finger');
    await wide.tap('确认提名');
  } else await Promise.all([mobile.tap('确认提名'), wide.tap('确认提名')]);
  await observed(host, t => t?.state?.game?.dayState?.nominations?.length === 2);
  await host.btn('开启玩家表决').waitFor();
  await host.tap('开启玩家表决');
  await each(async p => { await field(p, '投给谁').waitFor(); await measure(p); });
  await host.snap('sealed-ballot');
  await mobile.snap('vote');
  await small.snap('small-vote');
  await wide.snap('landscape-vote');
  await small.context.setOffline(true);
  await waitText(small, '.cs-netFeedback', '网络已断开');
  await small.context.setOffline(false);
  await small.el('.cs-netFeedback').waitFor({ state: 'hidden' });
  const vote = async (p, i) => {
    await field(p, '投给谁').selectOption(i === 0 ? 's2' : 'abstain');
    await p.tap('提交选票');
    await p.tap('确认封票');
    await waitText(p, '.cs-netBallot', '本轮已封票');
  };
  await field(wide, '投给谁').selectOption('abstain');
  await vote(mobile, 0);
  await waitText(wide, '.cs-onlineTotal', '已封票 1/');
  assert.equal(await field(wide, '投给谁').inputValue(), 'abstain');
  await mobile.page.reload();
  await mobile.tap('恢复房间 ' + code);
  await waitText(mobile, '.cs-netBallot', '本轮已封票');
  await noSecrets(mobile);
  assert.equal(await mobile.btn('提交选票').count(), 0);
  await Promise.all(guests.slice(1).map((p, i) => vote(p, i + 1)));
  await waitText(host, '.cs-onlineTotal', '已封票 ' + count + '/' + count);
  await host.tap('核对并结算');
  await host.tap('提交并结算');
  await waitText(host, '.cs-day', '第 1 轮结果');
  const settled = await observed(host, t => t?.state?.game?.dayState?.result);
  assert.deepEqual(settled.state.game.dayState.votes, {});
  await host.tap('结束白天');
  await host.tap('确认结算');
  await host.btn('提前进入黎明').waitFor();
  await host.tap('提前进入黎明');
  await host.tap('跳过并进入白天');
  await host.btn('翻天气').waitFor();
  for (let i = 0; i < 4 && !await host.btn('再开一局').count(); i++) {
    const leader = host.el('.cs-person:not(.is-out)[aria-label*="首领"]').first();
    const previous = await leader.getAttribute('data-seat');
    await host.hit(leader);
    await host.tap('设为离队');
    await host.hit(dialogue(host).getByRole('button', { name: '确认', exact: true }));
    await host.el('.cs-person.is-out[data-seat="' + previous + '"]').waitFor();
  }
  await host.btn('再开一局').waitFor();
  await each(async p => { await waitText(p, '.cs-netPage', '本局结束'); await noSecrets(p); });
  await host.tap('再开一局');
  await host.tap('重新发牌');
  await each(async p => {
    await p.btn('领取身份牌').waitFor();
    const restarted = await observed(p, t => t?.round === 2);
    assert.deepEqual(restarted.state.notes, []);
    for (const table of p.replies) {
      assert.doesNotMatch(JSON.stringify(table), /"seed"|secret|displayRole|internSeat|leftReason|poisoned|privateNotes|token|rngState|"votes"|"tally"|"targetId"/);
      if (table.seat !== 1) assert.doesNotMatch(JSON.stringify(table), /仅协调员查看|仅梧桐查看/);
    }
  });
  assert.deepEqual(errors, []);
  console.log('PASS climate', count, 'players + coordinator, seat privacy, recovery, chat, concurrent votes, day/night, rematch');
} catch (error) {
  await suite.snapshotAll();
  throw error;
} finally { await suite.close(); }
