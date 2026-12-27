import { h } from '../core/dom.js';
import { createTableClient, roomInvitation } from './remote-table.js';

const part = (tag, cls, text) => h(tag, { class: 'rt-' + cls, text });
const button = (text, cls, click) => h('button', { type: 'button', class: 'rt-button rt-' + cls, text, on: { click } });

// Both games share the waiting room and public discussion. Keep the text field
// mounted across incoming messages, presence changes and other players' votes.
export function roomInterface(game, hooks) {
  const climate = game === 'climate';
  let panel = null;
  const client = createTableClient(game, {
    changed(next, previous) {
      if (panel?.node.isConnected) panel.update(next);
      hooks.changed(next, previous);
    },
    status(text) {
      if (panel?.node.isConnected) panel.connection.textContent = text;
      hooks.status(text);
    },
    ended(reason) { panel = null; hooks.ended(reason); },
  });

  function build({ back, title, detail, compact = false }) {
    const current = client.current;
    const url = roomInvitation(game, current.code);
    const connection = part('p', 'connection', client.status);
    const error = h('p', { class: 'rt-feedback', role: 'status' });
    const members = part('ol', 'members');
    const counter = part('span', 'counter');
    const log = h('div', { class: 'rt-lines', role: 'log', aria: { label: '公开发言' } });
    const header = part('strong', 'code', current.code);
    const share = button('复制邀请', 'share', async () => {
      try {
        await navigator.clipboard.writeText(url);
        error.textContent = '已复制邀请链接。';
      } catch {
        link.hidden = false;
        link.select();
        error.textContent = '请复制下方链接，或直接分享房间码。';
      }
    });
    const link = h('input', { class: 'rt-invite', value: url, readonly: true, hidden: true, aria: { label: '邀请链接' } });
    const send = async (op, fields) => {
      error.textContent = '';
      try { await client.post(op, fields); return true; }
      catch (err) { error.textContent = err.message; return false; }
    };
    const begin = button('发牌并开始', 'primary', () => send('start'));
    const close = button('结束房间', 'danger', () => {
      if (window.confirm('结束房间会清除所有人的本局进度，确认结束吗？')) void send('close');
    });
    const leave = button('退出房间', 'leave', () => {
      if (window.confirm('确认释放自己的座位并返回大厅？')) void send('leave');
    });
    const go = button(compact ? '返回牌桌' : '暂回大厅', 'back', () => back());
    const field = h('input', { class: 'rt-text', maxlength: 120, autocomplete: 'off',
      placeholder: '所有人都能看到，请勿发送身份和口令', aria: { label: '公开发言' } });
    const publish = h('button', { type: 'submit', class: 'rt-button rt-send', text: '发送' });
    const form = h('form', { class: 'rt-compose', on: { submit: async event => {
      event.preventDefault();
      event.stopPropagation();
      const text = field.value.trim();
      if (!text || publish.disabled) return;
      publish.disabled = true;
      if (await send('chat', { text }) && field.value.trim() === text) field.value = '';
      publish.disabled = false;
    } } }, field, publish);
    const hint = part('p', 'hint');
    const node = h('section', { class: 'rt-panel' + (compact ? ' rt-compact' : ''), aria: { label: '联机房间' } },
      h('header', { class: 'rt-top' },
        h('div', { class: 'rt-title' }, part('h2', 'name', title), part('p', 'detail', detail)),
        h('div', { class: 'rt-invitation' }, part('span', 'label', '房间码'), header, share)),
      link, connection,
      h('div', { class: 'rt-grid' },
        h('section', { class: 'rt-party' }, h('h3', null, '房间成员', counter), members),
        h('section', { class: 'rt-chat' }, h('h3', null, '公开讨论'), log, form)),
      hint, error,
      h('footer', { class: 'rt-buttons' }, go, leave, close, begin));
    let seatKey = '', lastLine = -1;
    const update = table => {
      const host = table.seat === table.host, waiting = table.phase === 'lobby';
      const online = table.seats.filter(s => s?.online).length;
      begin.hidden = !host || !waiting;
      begin.disabled = online !== table.seats.length;
      close.hidden = !host;
      leave.hidden = !waiting || host;
      share.hidden = !waiting;
      counter.textContent = online + '/' + table.seats.length + ' 在线';
      hint.textContent = waiting
        ? (host ? '人齐后由你发牌。' : '请等待' + (climate ? '协调员' : '房主') + '发牌。') +
          '大厅离线席位保留 45 秒。请在原标签页恢复，关闭标签页可能失去座位。'
        : '对局中保留原座位。网络恢复会自动重连，刷新后可从原标签页重新进入。';
      const nextKey = JSON.stringify([table.seats, table.host]);
      if (seatKey !== nextKey) {
        seatKey = nextKey;
        members.replaceChildren(...table.seats.map((s, index) => {
          const isHost = index === table.host, mine = index === table.seat;
          const label = climate && !index ? '协' : String(index + (climate ? 0 : 1)).padStart(2, '0');
          const tag = !s ? '' : !s.online ? '离线' : mine && isHost ? '我 · 房主' : mine ? '我' : isHost ? '房主' : '在线';
          return h('li', { class: (mine ? 'rt-mine ' : '') + (!s ? 'rt-vacant' : !s.online ? 'rt-away' : '') },
            part('span', 'number', label), part('span', 'nickname', s ? s.name : '等待加入'), part('span', 'tag', tag));
        }));
      }
      const id = table.messages.at(-1)?.id ?? 0;
      if (id !== lastLine) {
        const near = log.scrollHeight - log.scrollTop - log.clientHeight < 32;
        lastLine = id;
        log.replaceChildren(...table.messages.map(m => h('p', null,
          h('b', { text: (climate && !m.seat ? '协调员' : (m.seat + (climate ? 0 : 1)) + ' 号 ' + m.name) }),
          h('span', { text: m.text }))));
        if (!id) log.append(part('p', 'empty', '还没有公开发言。'));
        if (near || table.messages.at(-1)?.seat === table.seat) log.scrollTop = log.scrollHeight;
      }
    };
    panel = { node, update, connection };
    update(current);
    return node;
  }
  return { client, build };
}
