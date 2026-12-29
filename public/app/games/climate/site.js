// Network services belong to the native and Next.js website mounts only.
// The single-file preview still uses the same studio without network imports.
import { h } from '../../core/dom.js';
import { roomInterface } from '../room-panel.js';
import { roomCode, validRoom } from '../remote-table.js';
import { mountClimate as studio } from './studio.js';
import { publicFrame } from './session.js';
import { publicView } from './screen.js';
import { ROLES, SCRIPTS, WEATHER } from './data.js';
import { box, txt, hint, button, card, label, select, row } from './library.js';

export function mountClimate(element) {
  return studio(element, { frame: publicFrame, view: publicView, connect });
}

const field = (name, length, value = '') => h('input', {
  value, maxlength: length, autocomplete: 'off', placeholder: name, aria: { label: name },
});

function connect(root, app, callbacks) {
  const room = roomInterface('climate', callbacks);
  const { client } = room;
  const invited = roomCode(new URLSearchParams(location.search).get('room'));
  let lastRead = 0, publicRead = 0;
  function entry() {
    const cfg = app.config;
    const name = field('昵称', 14);
    const code = field('六位房间码', 8, validRoom(invited) ? invited : '');
    const feedback = h('p', { class: 'cs-warn', role: 'status' });
    const count = h('select', { aria: { label: '联机人数' } },
      Array.from({ length: 9 }, (_, i) => h('option', { value: i + 5, selected: i + 5 === cfg.playerCount }, (i + 5) + ' 位玩家')));
    const script = h('select', { aria: { label: '联机剧本' } }, Object.values(SCRIPTS).map(s =>
      h('option', { value: s.id, text: s.name, selected: s.id === cfg.scriptId })));
    const replace = h('input', { type: 'checkbox', checked: cfg.useHoarder });
    async function enter(input) {
      if (client.busy) return;
      feedback.textContent = input ? '正在连接房间…' : '正在恢复座位…';
      try { await client.enter(input); }
      catch (error) { feedback.textContent = error.message; }
    }
    const join = () => enter({ op: 'join', code: code.value, name: name.value });
    const create = () => enter({ op: 'create', settings: {
      count: Number(count.value), scriptId: script.value, useHoarder: replace.checked,
    } });
    code.autocapitalize = 'characters';
    const resume = client.saved && box('cs-netResume',
      txt('b', '本标签页保留了房间 ' + client.saved + ' 的座位'),
      hint('请先停止投屏。恢复时可能收到属于你的身份、口令或协调员记录。'),
      row(button('恢复房间 ' + client.saved, () => enter(), 'cs-gold', 'restore'),
        button('放弃旧座位', () => app.ask('放弃旧座位', '放弃后不能恢复本座位。协调员请先恢复并结束原房间。', () => {
          client.forget(); app.go('online');
        }, '确认放弃', '取消'), 'cs-text')));
    const invite = box('cs-netOption', txt('h3', '我是玩家'), hint('输入协调员发来的房间码，在自己的设备上看牌与投票。'),
      h('form', { on: { submit: e => { e.preventDefault(); if (!document.hidden) void join(); } } },
        name, code, button('加入房间', join, 'cs-gold', 'link')));
    const createRoom = box('cs-netOption', txt('h3', '我是协调员'), hint('协调员不占玩家席位。建房后邀请 5 至 13 位玩家，服务器随机发牌。'),
      count, script, h('label', null, replace, '启用囤积者替换'), button('创建协调员房间', create, 'cs-glass', 'begin'));
    return box('cs-netPage cs-netEntry',
      box('cs-netGate', row(button('返回大厅', () => app.go('home'), 'cs-text', 'back'), txt('h2', '好友联机')),
        resume, feedback, box('cs-netOptions', invite, createRoom),
        hint('房间在服务器内存中临时保留。服务器重启或全员离开两小时后清空。关闭标签页可能丢失座位。')));
  }
  function panel(compact) {
    const { settings, seat, messages } = client.current;
    publicRead = messages.at(-1)?.id || 0;
    root.querySelector('.cs-onlineCode')?.classList.remove('has-new');
    return room.build({ compact, title: '气候哨兵', detail: SCRIPTS[settings.scriptId].name + ' · ' +
      settings.count + ' 人局 · ' + (seat ? '你是 ' + seat + ' 号' : '你是协调员'),
      back: compact ? app.close : callbacks.pause });
  }
  function controls() {
    return box('cs-netControls', panel(true),
      row(button('暂回大厅', () => app.ask('暂回大厅', '对局保留。请从原标签页恢复房间，关闭标签页可能失去座位。', callbacks.pause, '暂回大厅', '取消'),
        'cs-text', 'back'), client.current.seat === 0 ? button('声音与画面', () => app.inspect('storage'), 'cs-text', 'sound') : null));
  }
  function lobby() { return box('rt-page', panel(false)); }
  function codeButton() {
    const unread = client.current.messages.at(-1)?.id > publicRead;
    return button('房间 ' + client.current.code, () => app.inspect('netRoom'),
      'cs-glass cs-onlineCode' + (unread ? ' has-new' : ''), '', { title: '房间讨论', aria: { label: '房间讨论' } });
  }
  function noteButton() {
    const unread = client.current.state.notes.at(-1)?.id > lastRead;
    return button('私密口令', () => app.inspect('netNotes'), 'cs-glass cs-onlineNotes' + (unread ? ' has-new' : ''));
  }
  function identity() {
    const { state, seat } = client.current;
    return box('cs-netCard', txt('h2', seat + ' 号 · 仅本人查看'), card(state.role, true),
      box('cs-netAbility', txt('p', '你的身份是' + label(state.role)), hint(ROLES[state.role].ability)),
      state.friends.length ? hint('灾谣阵营座号 · ' + state.friends.join('、')) : null,
      button(state.seen ? '盖住身份' : '盖牌并确认', () => state.seen ? app.close() : app.send({ type: 'seen' }), 'cs-gold', 'cover'));
  }
  function notes() {
    const { seats, seat } = client.current;
    const recipient = seat ? null : select('接收口令的玩家',
      seats.slice(1).map(s => [String(s.seat), s.seat + ' 号 · ' + s.name]), null, () => {}, '请选择一名玩家');
    const text = field('私密口令内容', 160);
    const response = h('p', { class: 'cs-warn', role: 'status' });
    const send = async () => {
      if (client.busy || !text.value.trim()) return;
      const to = seat ? 0 : Number(recipient.value);
      if (!seat && !to) { response.textContent = '请选择接收玩家。'; return; }
      const message = text.value;
      try {
        await client.post('act', { action: { type: 'whisper', text: message, to } });
        if (text.value === message) text.value = '';
        response.textContent = '';
      } catch (err) { response.textContent = err.message; }
    };
    const done = client.current.phase === 'over';
    const body = box('cs-netNotes', txt('h2', '私密口令'),
      hint(done ? '本局已结束，重新发牌后清空旧口令。' : seat ? '只发给协调员。夜间可在这里说明能力目标，等待协调员回复。' : '仅选中的玩家能收到该条口令。请核对座号后再发送。'),
      box('cs-noteList'), done ? null : [recipient, text, response, button('发送口令', send, 'cs-gold')]);
    fillNotes(body, client.current.state.notes);
    return body;
  }
  function fillNotes(node, messages) {
    const list = node.querySelector('.cs-noteList');
    if (!list) return;
    lastRead = messages.at(-1)?.id || 0;
    list.replaceChildren(...messages.map(m => box('cs-note', txt('b', m.from ?
      m.from + ' 号 → 协调员' : '协调员 → ' + m.to + ' 号'), txt('p', m.text))));
    if (!messages.length) list.append(hint('尚无私密口令。'));
    list.scrollTop = list.scrollHeight;
    root.querySelector('.cs-onlineNotes')?.classList.remove('has-new');
  }
  // A hidden night action, other seats' ballot counts and whispers must not
  // remount a player's board, focus the first control or discard a draft.
  function boardKey({ frame, role, seen, players, nominations, canNominate, evacuated, ballot }) {
    return JSON.stringify([frame, role, seen, players, nominations, canNominate, evacuated,
      ballot && [ballot.round, ballot.candidates, ballot.need, ballot.submitted, ballot.eligible]]);
  }
  function player() {
    const { seat, seats, state, phase } = client.current;
    const me = state.players[seat - 1];
    const who = id => {
      const player = state.players.find(p => p.id === id);
      return player ? player.seat + ' 号 · ' + seats[player.seat].name : '未指定';
    };
    const { frame, ballot } = state;
    const options = state.players.filter(p => !p.left && p.id !== me.id && p.id !== state.evacuated).map(p => [p.id, who(p.id)]);
    const nomination = select('提名对象', options, null, () => {});
    const nominate = () => {
      const targetId = nomination.value;
      if (!targetId) { nomination.focus(); return; }
      app.ask('提交提名', '确认提名' + who(targetId) + '？本轮每人只能提名一次。', () => app.send({ type: 'nominate', targetId }), '确认提名', '返回修改', 'nominate');
    };
    const choices = ballot && select('投给谁', [...ballot.candidates.map(id => [id, who(id)]), ['abstain', '弃权']], null, () => {});
    const vote = () => {
      const targetId = choices.value;
      if (!targetId) { choices.focus(); return; }
      app.ask('核对选票', '你选择了' + (targetId === 'abstain' ? '弃权' : who(targetId)) +
        '。封票后本轮不能改票。', () => app.send({ type: 'vote', targetId }), '确认封票');
    };
    return box('cs-netPage cs-netPlayer',
      box('cs-netSurface',
        box('cs-netHeading', txt('h2', '气候哨兵'), row(codeButton(), phase !== 'over' ? noteButton() : null)),
        box('cs-netInfo', txt('span', '你是 ' + seat + ' 号 · ' + seats[seat].name + (me.left ? ' · 已离队' : '')),
          phase !== 'over' ? button(state.seen ? '查看我的身份' : '领取身份牌', () => app.inspect('netCard'), 'cs-gold', 'card') : null),
        box('cs-netBoard', frame.weather ? card(frame.weather) : null,
          box('', txt('h2', frame.title), ...frame.rows.map(text => txt('p', text)), frame.weather ? hint(WEATHER[frame.weather].effect) : null)),
        phase === 'over' ? hint('本局结束。协调员可再开一局，个人选票和口令不公开。') :
          state.phase === 'day' ? box('cs-netDay', txt('h3', ballot ? '第 ' + ballot.round + ' 轮表决' : '公开讨论'),
            state.evacuated ? hint(who(state.evacuated) + ' 已登记疏散，今日不得被提名。') : null,
            state.nominations.length ? box('cs-netNominations', state.nominations.map(n => hint(who(n.from) + ' → ' + who(n.to)))) : null,
            state.canNominate ? row(nomination, button('提交提名', nominate, 'cs-glass')) : null,
            ballot ? box('cs-netBallot', txt('p', '已封票 ' + ballot.received + '/' + ballot.total + ' · 门槛 ' + ballot.need + ' 票', 'cs-onlineTotal'),
              !ballot.eligible ? hint('已离队，本轮无需投票。') : ballot.submitted ? hint('本轮已封票，等待协调员结算。') :
                row(choices, button('提交选票', vote, 'cs-gold'))) : hint('协调员开启表决后即可投票。')) :
            hint('请等待协调员的口令。能力目标和查验结果通过“私密口令”单独传递。'),
        box('cs-netSeats', state.players.map(p => txt('span', who(p.id) + (p.left ? ' · 已离队' : ''), p.left ? 'is-left' : '')))));
  }
  function sync(table, previous) {
    if (table.round !== previous?.round) lastRead = publicRead = 0;
    const latest = table.messages.at(-1)?.id || 0;
    if (root.querySelector('.rt-panel')) publicRead = latest;
    root.querySelector('.cs-onlineCode')?.classList.toggle('has-new', latest > publicRead);
    const { notes: messages, ballot, seen } = table.state;
    if (messages.at(-1)?.id !== previous?.state?.notes.at(-1)?.id) fillNotes(root, messages);
    root.querySelector('.cs-onlineNotes')?.classList.toggle('has-new', messages.at(-1)?.id > lastRead);
    const count = root.querySelector('.cs-onlineTotal');
    if (count && ballot) count.textContent = '已封票 ' + ballot.received + '/' + ballot.total + ' · 门槛 ' + ballot.need + ' 票';
    const resolve = root.querySelector('.cs-onlineResolve');
    if (resolve && ballot) resolve.disabled = !ballot.received;
    const hands = root.querySelector('.cs-onlineHands');
    if (hands && !table.seat) hands.textContent = '已看牌 ' + seen.length + ' / ' + table.settings.count + ' 人';
  }
  return { client, invited: validRoom(invited), entry, lobby, controls, notes, identity, player, boardKey, sync, noteButton, codeButton };
}
