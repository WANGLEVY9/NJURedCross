/* BGM 曲风选择与语音播报文案的回归测试。
 * 两个模块在 import 阶段均不访问 window，可直接用 node --test 跑。 */
import { UnoVoice } from '../public/app/games/uno/voice.js';
import { securityHeaders } from '../../../lib/http/response.js';
import { headers as tableHeaders } from '../lib/table-headers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { cardSpeech, unoSpeech, UNO_SPEECH } from '../public/app/games/uno/announce.js';
import { BGM_TRACKS, findBgmTrack } from '../public/app/games/uno/bgm.js';

const card = (spec = {}) => ({
  id: 'm1', color: 'b', kind: 'number', value: 4, image: 'b4.webp', ...spec,
});

test('数字牌播报为「颜色+数字」，如蓝4、红5', () => {
  assert.equal(cardSpeech(card()), '蓝4');
  assert.equal(cardSpeech(card({ color: 'r', value: 5 })), '红5');
  assert.equal(cardSpeech(card({ color: 'y', value: 0 })), '黄0');
});

test('功能牌播报为「颜色+中文功能名」', () => {
  assert.equal(cardSpeech(card({ color: 'g', kind: 'draw2', value: null })), '绿加二');
  assert.equal(cardSpeech(card({ color: 'r', kind: 'skip', value: null })), '红禁止');
  assert.equal(cardSpeech(card({ color: 'b', kind: 'reverse', value: null })), '蓝反转');
});

test('万能牌不加颜色前缀', () => {
  assert.equal(cardSpeech(card({ color: null, kind: 'wild', value: null })), '变色');
  assert.equal(cardSpeech(card({ color: null, kind: 'wild4', value: null })), '加四');
  assert.equal(cardSpeech(null), '');
});

test('喊 UNO 只说「乌诺」，不带姓名或「只剩一张」', () => {
  assert.equal(unoSpeech(), UNO_SPEECH);
  assert.equal(unoSpeech(), '乌诺');
  assert.doesNotMatch(unoSpeech(), /喊|剩|张|UNO/i);
});

test('BGM 提供四种可选曲风，未知 id 回退默认', () => {
  assert.deepEqual(BGM_TRACKS.map((t) => t.id), ['lounge', 'calm', 'bright', 'groove']);
  assert.deepEqual(BGM_TRACKS.map((t) => t.name), ['午后爵士', '舒缓', '欢快', '律动']);
  assert.equal(findBgmTrack('bright').name, '欢快');
  assert.equal(findBgmTrack('不存在的曲风').id, 'lounge');
});

test('每个曲风都有合法 BPM、走向和旋律配置', () => {
  for (const track of BGM_TRACKS) {
    if (track.url) { assert.match(track.url, /slower\.mp3$/); continue; }
    assert.ok(track.bpm >= 60 && track.bpm <= 200, `${track.name} BPM 应在合理范围`);
    assert.ok(track.progression.length >= 2, `${track.name} 至少两段和声`);
    assert.ok(track.melody.length >= 8, `${track.name} 旋律长度足够循环`);
    assert.ok(['sine', 'triangle', 'square'].includes(track.lead));
    assert.ok(track.leadGain > 0 && track.leadGain < 0.5);
  }
});

test('麦克风默认禁用，仅 UNO 文档可显式允许同源请求', () => {
  assert.match(securityHeaders()['Permissions-Policy'], /microphone=\(\)/);
  assert.match(tableHeaders['Permissions-Policy'], /microphone=\(self\)/);
});

test('取消授权或离房后返回的音轨立即停止，不向房间发 hello', async t => {
  const signals = [];
  const voice = new UnoVoice({ sendSignal: s => signals.push(s) });
  const originals = ['window', 'document', 'navigator'].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  t.after(() => {
    for (const [key, desc] of originals) {
      if (desc) Object.defineProperty(globalThis, key, desc);
      else delete globalThis[key];
    }
  });
  let resolveMic;
  let stopped = false;
  const pending = new Promise(resolve => { resolveMic = resolve; });
  const mocks = {
    window: { isSecureContext: true, RTCPeerConnection: class {} },
    document: {},
    navigator: { mediaDevices: { getUserMedia: () => pending } },
  };
  for (const [key, value] of Object.entries(mocks)) Object.defineProperty(globalThis, key, { value, configurable: true });
  const result = voice.start();
  voice.stop();
  resolveMic({ getTracks: () => [{ stop: () => { stopped = true; } }] });
  assert.equal(await result, false);
  assert.equal(stopped, true);
  assert.equal(voice.active, false);
  assert.deepEqual(signals, []);
});

test('59 条本地播报覆盖全牌组，片段连续且不超出音频长度', async () => {
  const { createDeck } = await import('../../shared/src/uno.js');
  const { CLIPS } = await import('../public/app/games/uno/clips.js');
  const { readFileSync } = await import('node:fs');
  const wav = readFileSync(new URL('../public/assets/uno/calls.wav', import.meta.url));
  const duration = wav.readUInt32LE(40) / wav.readUInt32LE(28);
  assert.equal(Object.keys(CLIPS).length, 59);
  for (const card of createDeck()) assert.ok(CLIPS[cardSpeech(card)], cardSpeech(card));
  let end = 0;
  for (const [at, length] of Object.values(CLIPS)) {
    assert.ok(Math.abs(at - end) < .0001);
    assert.ok(length > .2 && length < 2);
    end = at + length;
  }
  assert.ok(Math.abs(duration - end) < .0001);
});

test('四人开麦时按对端合并候选地址，断开后取消未发送批次，仍接受单条信令', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const added = [];
  class Peer {
    remoteDescription = {};
    addIceCandidate(item) { added.push(item.candidate); }
    close() {}
  }
  Object.defineProperty(globalThis, 'window', { value: { RTCPeerConnection: Peer }, configurable: true });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'window', previous);
    else delete globalThis.window;
  });
  const sent = [];
  const voice = new UnoVoice({ sendSignal: signal => sent.push(signal) });
  voice.active = true;
  voice.seat = 0;
  for (const seat of [1, 2, 3]) {
    const pc = voice.createPeer(seat);
    for (let index = 0; index < 3; index++) {
      pc.onicecandidate({ candidate: { toJSON: () => ({ candidate: seat + '-' + index }) } });
    }
  }
  voice.closePeer(2);
  t.mock.timers.tick(31);
  assert.deepEqual(sent.map(item => item.to), [1, 3]);
  assert.equal(sent[0].data.candidate, '1-0');
  await voice.handleSignal({ ...sent[0], from: 1 });
  await voice.handleSignal({ kind: 'candidate', from: 3, data: { candidate: 'legacy' } });
  assert.deepEqual(added, ['1-0', '1-1', '1-2', 'legacy']);
  voice.stop(false);
});
