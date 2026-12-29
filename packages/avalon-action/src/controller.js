/* global createAvalonRoom */ // Injected only by the website build.
// 艾瓦隆行动。组队草稿与私密操作只属于当前窗口。
import {
  h,
  el,
  span,
  txt,
  pic,
  icon,
  btn,
  asset,
  panelTitle,
  prettyRoom,
  glyph,
  group,
  num,
  taskLabel,
  marker,
} from './ui.js';
import { createGame, project, applyAction, actorSeat } from './engine.js';
import { configFor, ROLES } from './data.js';
import { practiceNames, decide, discuss } from './practice.js';
import { hall as entry } from './hall.js';
import { setup, nameEditor } from './foyer.js';
import { watchKeys } from './relief.js';
import { table } from './table.js';
import {
  guide,
  gallery,
  log,
  notes,
  privateRole,
  blindVote,
  seatChoice,
  settings,
  confirmPanel,
  pinEntry,
  reveal,
} from './manual.js';
import { soundscape, glints, choreography } from './effects.js';
import { sculpture } from './sculpture.js';

const prefs = 'avalon-table-art-proof-08';
const privateWindows = new Set(['identity', 'ballot', 'accuse', 'unlock', 'roster', 'ready', 'notes']);
function readPreferences() {
  const defaults = {
    volume: 45,
    mute: false,
    reduce: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    quality: 'auto',
    music: true,
    effects: true,
    musicLevel: 60,
    effectsLevel: 80,
  };
  try {
    const v = JSON.parse(localStorage.getItem(prefs));
    if (v && typeof v === 'object') {
      for (const k of ['mute', 'reduce', 'music', 'effects'])
        if (typeof v[k] === 'boolean') defaults[k] = v[k];
      if (['auto', 'low', 'high'].includes(v.quality)) defaults.quality = v.quality;
      for (const k of ['volume', 'musicLevel', 'effectsLevel'])
        if (Number.isFinite(v[k])) defaults[k] = Math.round(Math.min(100, Math.max(0, v[k])));
    }
  } catch {
    /* Settings are optional. */
  }
  return defaults;
}
function randomInt(n) {
  if (!Number.isInteger(n) || n < 1 || n > 4294967296) throw new RangeError('无效的随机选项数量。');
  const data = new Uint32Array(1);
  do {
    crypto.getRandomValues(data);
  } while (data[0] >= Math.floor(4294967296 / n) * n);
  return data[0] % n;
}
function freshForm() {
  const roomId = (new URLSearchParams(location.search).get('room') || '').trim().toUpperCase().slice(0, 4);
  return {
    n: 8,
    variant: 'rumor',
    identity: 'auto',
    method: 'pass',
    names: Array(10).fill(''),
    name: '',
    action: roomId ? 'join' : 'create',
    roomId,
    pin: '',
  };
}
function key(v) {
  return [v.phase, v.missionIndex, v.leader, v.rejectStreak, v.nightStep].join('|');
}
function patch(old, fresh) {
  if (old?.classList?.contains('model-slot') && fresh?.classList?.contains('model-slot')) return;
  // Keep the existing seats, focus, artwork and animation timelines wherever possible.
  if (!old || old.nodeName !== fresh.nodeName || old.nodeType !== fresh.nodeType) {
    if (old) old.replaceWith(fresh);
    return;
  }
  if (fresh.nodeType === 3) {
    if (old.nodeValue !== fresh.nodeValue) old.nodeValue = fresh.nodeValue;
    return;
  }
  for (const a of [...old.attributes]) if (!fresh.hasAttribute(a.name)) old.removeAttribute(a.name);
  for (const a of fresh.attributes) {
    if (old.getAttribute(a.name) === a.value) continue;
    if (a.name === 'style') old.style.cssText = fresh.style.cssText;
    else old.setAttribute(a.name, a.value);
  }
  const n = Array.from(fresh.childNodes);
  for (let i = 0; i < n.length; i++) {
    if (!old.childNodes[i]) old.append(n[i]);
    else patch(old.childNodes[i], n[i]);
  }
  while (old.childNodes.length > n.length) old.lastChild.remove();
}

export default function loadAvalonPage() {
  const stage = el('av-stage'),
    dust = h('canvas', { class: 'av-fireflies', 'aria-hidden': 'true' });
  const dialog = h('dialog', { class: 'av-dialog', tabindex: '-1', 'aria-label': '牌桌操作' });
  const note = h('div', { class: 'av-toast', role: 'status', 'aria-live': 'polite' });
  const ambient = el('av-world', el('av-landscape'), el('av-tableau'), el('av-shade'));
  const root = el('av-page', ambient, dust, stage, dialog, note);
  const ui = {
    page: 'home',
    mode: '',
    net: null,
    unread: false,
    standalone: !!document.querySelector('[data-avalon-host]'),
    settings: readPreferences(),
    form: freshForm(),
    v: null,
    dealing: false,
    deal: 0,
    method: 'pass',
    actor: -1,
    picks: [],
    vote: null,
    chosen: null,
    modal: '',
    role: 'epidemicExpert',
    book: 'game',
    recordTab: 'round',
    marks: [],
  };
  const audio = soundscape(ui.settings),
    fx = glints(dust, ui.settings),
    motion = choreography(stage, ui.settings);
  // Static pieces remain usable while the 3D renderer loads or if it fails.
  let surface, requestedSurface = false;
  function mountSurface() {
    if (surface) return surface.mount();
    if (requestedSurface || ui.page !== 'play') return;
    requestedSurface = true;
    import('./display.js').then(({ showSurface }) => {
      if (disposed) return;
      surface = showSurface(stage, ui.settings);
      surface.mount();
    }).catch(() => {
      console.warn('牌桌使用预渲染画面');
    });
  }
  const scope = new AbortController(),
    signal = scope.signal;
  let disposed = false,
    local = null,
    hostPin = '',
    lastPage = '',
    toastTimeout,
    modelCleanup,
    turnBusy = false,
    castWin = null,
    castMount = null;
  let modalParent = '',
    beforeFocus = null,
    secretTimer,
    gameEpoch = 0;
  const connection = h('div', { class: 'av-connection', role: 'status', hidden: true });
  const network = typeof createAvalonRoom === 'function' ? createAvalonRoom({
    changed: receiveTable,
    status: text => {
      connection.hidden = !text;
      connection.textContent = text;
    },
    ended: reason => { home(); if (reason) toast(reason); },
  }) : null;
  if (network) {
    ui.net = network.client;
    root.append(connection);
    const code = (new URLSearchParams(location.search).get('room') || '').trim().toUpperCase();
    if (/^[A-HJ-NP-Z2-9]{6}$/.test(code)) {
      ui.form.roomId = code;
      ui.form.action = 'join';
      ui.mode = 'online';
      ui.page = 'setup';
    }
  }
  function onlinePanel(compact) {
    const room = ui.net.current;
    return network.build({
      title: '艾瓦隆行动', detail: prettyRoom({ playerCount: room.settings.count, variant: room.settings.variant }) +
        ' · 你是 ' + (room.seat + 1) + ' 号', compact, back: () => compact ? close(false) : home(),
    });
  }
  function receiveTable(next, previous) {
    if (disposed) return;
    ui.mode = ui.method = 'online';
    ui.actor = next.seat;
    if (next.phase === 'lobby') {
      if (ui.page !== 'room') {
        if (ui.modal) close(false);
        ui.page = 'room';
        paint();
      }
      return;
    }
    const prev = ui.v;
    const starting = !prev || !previous || previous.round !== next.round;
    if (!starting && next.messages.at(-1)?.id !== previous.messages.at(-1)?.id && ui.modal !== 'onlineRoom') {
      ui.unread = true;
      const label = stage.querySelector('[data-do="onlineRoom"] .btn-copy');
      if (label) label.textContent = '讨论 · 新';
    }
    if (!starting && previous.host !== next.host && ui.modal === 'recap') modalPaint('recap');
    if (!starting && next.revision === previous.revision && next.state.readCount === prev.readCount &&
        next.state.missionCast === prev.missionCast && next.state.submitted === prev.submitted &&
        next.state.voteFlags.filter(p => p.hasVoted).length === prev.voteFlags.filter(p => p.hasVoted).length) return;
    if (starting) {
      ui.unread = false;
      ui.picks = [];
      gameEpoch++;
    } else if (ui.modal === 'ballot' && (!next.state.can.teamVote && !next.state.can.missionVote ||
        prev.phase !== next.state.phase)) close(false);
    ui.v = next.state;
    updateView(prev, starting);
  }
  function toast(msg) {
    if (disposed) return;
    const n = dialog.open ? dialog.querySelector('.sheet-message') || note : note;
    clearTimeout(toastTimeout);
    note.textContent = '';
    n.textContent = String(msg || '');
    toastTimeout = setTimeout(() => {
      n.textContent = '';
    }, 3100);
  }
  function save() {
    try {
      localStorage.setItem(prefs, JSON.stringify(ui.settings));
    } catch {
      /* optional */
    }
  }
  function preferences() {
    root.classList.toggle('av-still', ui.settings.reduce || ui.settings.quality === 'low');
    root.classList.toggle('av-low', ui.settings.quality === 'low');
    save();
    audio.apply();
    fx.apply(true);
  }
  let publishedView = null,
    publishedDeal = false;
  function hasProjection() {
    // The player can close, reload or navigate the popup at any time. Never
    // write into a new document or close another page when leaving this game.
    if (!castWin || castWin.closed || !castMount?.isConnected) return false;
    try {
      return castWin.document === castMount.ownerDocument;
    } catch {
      return false;
    }
  }
  function projectTable() {
    if (ui.mode !== 'shared' || !local || !hasProjection()) return;
    if (castMount.firstChild && publishedView === ui.v && publishedDeal === ui.dealing) return;
    const view = project(local);
    const state = { v: view, mode: 'cast', picks: [], dealing: ui.dealing, settings: ui.settings };
    const node = table(state);
    const projected = castWin.document.importNode(node, true);
    if (castMount.firstChild) patch(castMount.firstChild, projected);
    else castMount.append(projected);
    publishedView = ui.v;
    publishedDeal = ui.dealing;
  }
  function cast() {
    if (hasProjection()) {
      castWin.focus();
      return;
    }
    const target = window.open('', '_blank', 'popup,width=1300,height=820');
    if (!target) {
      toast('请允许本地页面打开投屏窗口。');
      return;
    }
    castWin = target;
    const d = target.document;
    d.documentElement.lang = 'zh-CN';
    d.title = '公共牌桌 · 艾瓦隆：行动';
    for (const k of ['wide', 'folio', 'tall', 'hero', 'pawns'])
      d.documentElement.style.setProperty(
        '--view-' + k,
        document.documentElement.style.getPropertyValue('--view-' + k)
      );
    d.head.append(d.importNode(document.querySelector('[data-avalon-style]'), true));
    castMount = d.createElement('div');
    castMount.className = 'av-stage';
    const base = d.createElement('div');
    base.className = 'av-page projection av-still';
    base.dataset.scene = 'play';
    base.append(d.importNode(ambient, true), castMount);
    d.body.replaceChildren(base);
    target.opener = null;
    projectTable();
  }
  function endCast() {
    if (hasProjection()) castWin.close();
    castWin = castMount = publishedView = null;
  }
  function paint() {
    if (disposed) return;
    const scene = ui.page === 'room' ? 'setup' : ui.page;
    root.dataset.scene = scene;
    audio.stage(scene);
    if (ui.page === 'room' && lastPage === 'room') return;
    let body;
    if (ui.page === 'home') body = entry(ui);
    else if (ui.page === 'setup') body = setup(ui);
    else if (ui.page === 'room') body = el('rt-page', onlinePanel(false));
    else body = table(ui);
    if (ui.page === lastPage && ui.page === 'play' && stage.firstChild) patch(stage.firstChild, body);
    else stage.replaceChildren(body);
    if (lastPage !== ui.page) {
      stage.scrollTop = 0;
      lastPage = ui.page;
    }
    mountSurface();
    if (ui.mode === 'shared') projectTable();
  }
  // The action button is reused at the next seat. Focus a neutral heading instead
  // of reactivating it with a held Enter key while passing the device.
  function focusHandoff() {
    if (ui.mode !== 'shared' || dialog.open) return;
    const heading = stage.querySelector('.move-title');
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
  function cleanupSheet() {
    clearTimeout(secretTimer);
    if (modelCleanup) {
      modelCleanup();
      modelCleanup = null;
    }
    ui.vote = null;
    ui.chosen = null;
    dialog.replaceChildren();
    dialog.removeAttribute('data-secret');
  }
  function close(restore = true) {
    const back = restore ? modalParent : '';
    modalParent = '';
    ui.modal = '';
    cleanupSheet();
    if (dialog.open) dialog.close();
    if (back) {
      open(back);
      return;
    }
    if (beforeFocus?.isConnected) beforeFocus.focus({ preventScroll: true });
    beforeFocus = null;
    fx.apply(true);
  }
  function modalBody(id) {
    const { v, mode } = ui;
    const shared = mode === 'shared';
    switch (id) {
      case 'guide':
        return guide(ui);
      case 'roles':
        return gallery(ui);
      case 'zoom':
        return [
          glyph('unzoom', 'close', '关闭原牌', 'zoom-exit'),
          pic('roles/' + ROLES[ui.role].name + '.webp', 'full-face', ROLES[ui.role].name),
        ];
      case 'exhibit':
        return [
          panelTitle('红格格骑士'),
          el(
            'showcase',
            pic('hero.webp', 'static-piece'),
            h('canvas', {
              class: 'interactive-piece',
              tabindex: 0,
              'aria-label': '拖动旋转，滚轮或双指缩放，方向键旋转，Home 复位',
            })
          ),
          el(
            'sculpture-tools',
            h('button', { type: 'button', 'data-model': '-', 'aria-label': '缩小棋子' }, '−'),
            h(
              'button',
              { type: 'button', 'data-model': 'Home', 'aria-label': '还原棋子视角' },
              icon('reset'),
              '复位'
            ),
            h('button', { type: 'button', 'data-model': '+', 'aria-label': '放大棋子' }, '+')
          ),
          el('sculpture-tip', '拖动旋转，双指或滚轮缩放'),
        ];
      case 'settings':
        return settings(ui);
      case 'onlineRoom':
        return [panelTitle('房间讨论'), onlinePanel(true)];
      case 'names':
        return nameEditor(ui);
      case 'history':
        return log(ui);
      case 'notes':
        return notes(ui);
      case 'recap':
        return log(ui, true);
      case 'unlock':
        return pinEntry(ui);
      case 'roster':
        return [
          panelTitle('本局身份', '仅供不参赛的主持人查看。'),
          reveal(local.players),
          btn('cover', '盖住身份', 'hide', 'av-solid wide'),
        ];
      case 'identity':
        return privateRole(
          shared ? project(local, ui.deal).viewer : v.viewer,
          ui.dealing ? 'nextCard' : 'cover',
          mode === 'online' && v.phase === 'night' && !v.acknowledged ? '盖牌并确认身份' :
            ui.dealing ? (ui.deal + 1 === v.playerCount ? '盖牌，交还主持人' : '盖牌，传给下一位') : '盖住身份'
        );
      case 'ready':
        return [
          el('privacy-top', icon('lock'), '身份牌已封好'),
          pic('back.webp', 'ready-back'),
          txt('h2', mode === 'solo' ? '先看你的身份' : '查看本局身份'),
          txt('p', mode === 'solo' ? '请记住自己的能力与线索，再开始第一轮。' : '仅在无人旁观时翻牌。'),
          btn('reveal', '翻开身份牌', 'eye', 'av-solid wide'),
        ];
      case 'ballot':
        return blindVote(ui, shared ? project(local, ui.actor).viewer : v.viewer);
      case 'accuse':
        return seatChoice(ui, id, shared ? ui.actor : v.viewer.seat);
      case 'leader':
        return seatChoice(ui, id);
      case 'hints':
        return [
          panelTitle('围桌发言', '电脑根据公开记录发言，供你判断。'),
          el(
            'bot-lines',
            discuss(v).map((m) =>
              el('message', txt('strong', num(m.seat + 1) + '　' + v.players[m.seat].name), txt('p', m.text))
            )
          ),
          btn('close', '继续推理', 'back', 'av-dark wide'),
        ];
      case 'skip':
        return confirmPanel(
          '直接天亮？',
          '确认玩家已完成夜序。跳过后将进入第一轮组队。',
          'fastForward',
          '进入组队'
        );
      case 'exit':
        if (mode === 'online') return confirmPanel('暂回大厅？',
          '本局仍在进行，座位会保留。请从原标签页重连，关闭标签页可能丢失座位。', 'leave', '暂回大厅');
        return confirmPanel('返回大厅？', '当前牌局随之结束。', 'leave', '确认离开');
      case 'event':
        return eventBody();
      default:
        return [];
    }
  }
  function modalPaint(id, resetScroll = false) {
    const focus = document.activeElement?.getAttribute('data-do');
    const scroll = resetScroll ? 0 : dialog.querySelector('.sheet')?.scrollTop || 0;
    const sheet = el('sheet', ...modalBody(id), h('div', { class: 'sheet-message', role: 'status' }));
    dialog.replaceChildren(sheet);
    sheet.scrollTop = scroll;
    if (focus && !resetScroll)
      [...sheet.querySelectorAll('button')]
        .find((b) => b.dataset.do === focus)
        ?.focus({ preventScroll: true });
  }
  function open(id, parent = '') {
    if (disposed) return;
    if (!dialog.open) beforeFocus = document.activeElement;
    cleanupSheet();
    modalParent = parent;
    ui.modal = id;
    dialog.dataset.panel = id;
    const secret = privateWindows.has(id);
    if (secret) dialog.dataset.secret = 'yes';
    dialog.setAttribute('aria-label', secret ? '私密操作' : '牌桌操作');
    modalPaint(id, true);
    if (!dialog.open) dialog.showModal();
    dialog.focus({ preventScroll: true });
    note.textContent = '';
    fx.apply(true);
    if (id === 'event') motion.reveal(dialog);
    if (id === 'exhibit') {
      const canvas = dialog.querySelector('canvas');
      const fallback = () => {
        if (canvas.isConnected) {
          canvas.parentElement.classList.remove('loaded');
          dialog.querySelector('.sculpture-tip').textContent = '当前设备显示预渲染棋子';
        }
      };
      sculpture(
        canvas,
        ui.settings.reduce || ui.settings.quality === 'low',
        fallback,
        ui.settings.quality
      ).then((dispose) => {
        if (canvas.isConnected) modelCleanup = dispose;
        else dispose?.();
      });
    }
    if (secret)
      secretTimer = setTimeout(() => {
        if (privateWindows.has(ui.modal)) close(false);
      }, 90000);
  }
  function eventBody() {
    const e = ui.eventData;
    const text = e.type === 'mission' ? (e.m.success ? '任务成功' : '任务失败') : '组队被否决';
    const small =
      e.type === 'mission'
        ? '收到 ' +
          e.m.failCount +
          ' 张失败票，' +
          (e.m.threshold === 2 ? '本轮至少两张才算失败。' : '一张即可破坏任务。')
        : e.m.approve +
          ' 同意 · ' +
          e.m.reject +
          ' 反对，' +
          (ui.v.forcedTeam ? '下一队直接执行任务。' : '交由下一位队长组队。');
    return [
      el(
        'award-name',
        taskLabel(e.m.index) + '　·　' + group(e.m.team) + (e.type === 'mission' ? ' 出队' : ' 提名')
      ),
      el(
        'award-stage ' + (e.type === 'mission' && e.m.success ? 'triumph' : 'loss'),
        el('award-rays'),
        el(
          'coin-3d',
          marker('empty-seal'),
          Array.from({ length: 9 }, (_, i) => h('i', { class: 'coin-band', vars: { depth: i - 4 + 'px' } })),
          marker(e.type === 'mission' && e.m.success ? 'success' : 'failure')
        ),
        span('award-flash')
      ),
      txt('h2', text),
      txt('p', small),
      btn('proceed', ui.v.phase === 'over' ? '查看结局' : '继续', 'arrow', 'av-solid wide'),
    ];
  }

  function home() {
    ui.net?.stop();
    connection.hidden = true;
    ui.unread = false;
    gameEpoch++;
    motion.clear();
    endCast();
    close(false);
    local = null;
    hostPin = '';
    turnBusy = false;
    Object.assign(ui, {
      page: 'home',
      mode: '',
      v: null,
      picks: [],
      dealing: false,
      deal: 0,
      actor: -1,
      method: 'pass',
    });
    ui.marks = [];
    ui.form.pin = '';
    ui.form.action = 'create';
    ui.form.roomId = '';
    ui.form.name = '';
    paint();
  }
  function updateView(previous, starting = false) {
    const v = ui.v;
    if (!previous || key(previous) !== key(v)) ui.picks = [];
    ui.page = 'play';
    if (starting || !previous) {
      ui.marks = [];
      ui.recordTab = 'round';
      if (ui.modal) close(false);
      paint();
      if (v.phase === 'over') {
        open('recap');
        return;
      }
      audio.cue('deal');
      if (ui.dealing) motion.deal(asset('back.webp'));
      if (ui.mode === 'online') {
        if (v.phase === 'night' && !v.acknowledged && !document.hidden) open('ready');
      } else if (ui.mode !== 'shared') open('ready');
      else if (ui.method === 'host') open('roster');
      return;
    }
    const change = key(previous) !== key(v);
    paint();
    const m = v.history.length > previous.history.length ? v.history.at(-1) : null;
    const p = v.proposals.length > previous.proposals.length ? v.proposals.at(-1) : null;
    if (m || (p && !p.passed)) {
      ui.eventData = m ? { type: 'mission', m } : { type: 'team', m: p };
      open('event');
      audio.cue(m ? (m.success ? 'success' : 'failure') : 'reject');
    } else if (v.phase === 'over' && previous.phase !== 'over') {
      if (ui.modal !== 'event') open('recap');
      audio.cue(v.winner);
    } else if (previous.phase === 'night' && v.phase === 'team') audio.cue('day');
    else if (p?.passed) audio.cue('start');
    if (change && v.phase === 'team' && !ui.modal) {
      motion.transfer(previous.leader);
      fx.burst(stage.querySelector('.leader'));
    }
  }
  function playLocal(pin = ui.form.pin) {
    const f = ui.form;
    const solo = ui.mode === 'solo';
    if (!solo && f.method === 'host' && !/^\d{4}$/.test(pin)) {
      toast('请先设置四位主持口令。');
      return;
    }
    gameEpoch++;
    hostPin = !solo && f.method === 'host' ? pin : '';
    f.pin = '';
    local = createGame({
      playerCount: f.n,
      variant: f.variant,
      names: solo ? practiceNames(f.n) : f.names,
      randomInt,
    });
    if (solo && f.identity !== 'auto') {
      const candidates = local.players.filter((p) => p.role === f.identity);
      const p = candidates[randomInt(candidates.length)];
      if (p) {
        const first = local.players[0];
        [first.role, p.role] = [p.role, first.role];
        [first.camp, p.camp] = [p.camp, first.camp];
      }
    }
    if (solo) while (local.phase === 'night') step({ type: 'advanceNight' });
    ui.method = solo ? 'solo' : f.method;
    ui.dealing = !solo && f.method === 'pass';
    ui.deal = 0;
    ui.actor = actorSeat(local);
    ui.v = project(local, solo ? 0 : -1);
    updateView(null, true);
  }
  function step(action) {
    const result = applyAction(local, action);
    if (result.error) throw new Error(result.error);
    local = result.state;
  }
  function computer(seat) {
    if (seat === 0 || seat < 0) throw new Error('请亲自完成当前选择。');
    const result = decide(project(local, seat));
    if (!result) throw new Error('当前无需电脑操作。');
    step(result);
  }
  function computersVote(phase) {
    const seats = phase === 'vote' ? local.players.map((p) => p.seat) : local.team.slice();
    for (const s of seats) {
      if (s === 0 || local.phase !== phase) continue;
      computer(s);
    }
  }
  async function act(type, extra = {}) {
    if (turnBusy || !ui.v) return;
    turnBusy = true;
    const epoch = gameEpoch;
    try {
      const shared = ui.mode === 'shared',
        prev = ui.v;
      if (ui.modal) close(false);
      if (ui.mode === 'online') {
        await ui.net.post('act', { action: { type, ...extra } });
        return;
      }
      if (type === 'autoTeam' || type === 'botAccuse') computer(actorSeat(local));
      else if (type === 'resolve') computersVote('mission');
      else if (type === 'skip') {
        while (local.phase === 'night') step({ type: 'advanceNight' });
      } else {
        step({ type, seat: shared ? (type === 'chooseLeader' ? 0 : ui.actor) : 0, ...extra });
        if (!shared && (type === 'teamVote' || type === 'missionVote'))
          computersVote(type === 'teamVote' ? 'vote' : 'mission');
      }
      ui.actor = actorSeat(local);
      ui.v = project(local, shared ? -1 : 0);
      updateView(prev);
      if (type === 'teamVote' || type === 'missionVote') focusHandoff();
    } catch (e) {
      toast(e.message);
    } finally {
      if (epoch === gameEpoch || ui.mode === 'online') turnBusy = false;
    }
  }
  function checkSetup() {
    const f = ui.form,
      cfg = configFor(f.n, f.variant);
    if (![...cfg.guard, ...cfg.threat].includes(f.identity)) f.identity = 'auto';
    if (ui.page === 'setup') {
      const saved = stage.querySelector('.prep-box')?.scrollTop || 0;
      const pos = stage.scrollTop;
      paint();
      const el = stage.querySelector('.prep-box');
      if (el) el.scrollTop = saved;
      stage.scrollTop = pos;
    }
  }
  async function begin() {
    if (ui.page !== 'setup') return;
    if (ui.mode !== 'online') {
      playLocal();
      return;
    }
    if (ui.net) {
      const { name, roomId, action, n, variant } = ui.form;
      await ui.net.enter({ op: action, name, code: roomId, settings: { count: n, variant } });
      return;
    }
    home();
    toast('本版仅预览联机设置。');
  }
  function takeSeat(i) {
    if (!ui.v || ui.v.phase !== 'team' || !(ui.mode === 'shared' || ui.v.can.proposeTeam)) return;
    const inside = ui.picks.includes(i);
    if (inside) ui.picks = ui.picks.filter((x) => x !== i);
    else if (ui.picks.length >= ui.v.questSize) {
      toast('小队已满，请先取消一名队员。');
      return;
    } else ui.picks.push(i);
    paint();
    audio.cue(inside ? 'unpick' : 'pick');
  }
  function unlock() {
    if (ui.modal !== 'unlock' || ui.method !== 'host') return;
    const v = dialog.querySelector('[data-field="unlock"]');
    if (!hostPin || v?.value !== hostPin) {
      if (v) {
        v.value = '';
        v.focus();
      }
      toast('口令不匹配。');
      return;
    }
    if (ui.v.phase === 'over') {
      close(false);
      playLocal(hostPin);
    } else open('roster');
  }
  async function dispatch(action) {
    if (disposed) return;
    const [a, val] = action.split(':'),
      i = Number(val),
      f = ui.form;
    audio.action(a);
    switch (a) {
      case 'start':
        ui.mode = val;
        ui.page = 'setup';
        paint();
        break;
      case 'size':
        f.n = i;
        checkSetup();
        break;
      case 'version':
        f.variant = val;
        checkSetup();
        break;
      case 'handover':
        if (f.method !== val) f.pin = '';
        f.method = val;
        checkSetup();
        break;
      case 'onlineTab':
        f.action = val;
        checkSetup();
        break;
      case 'reconnect':
        if (ui.net?.saved) await ui.net.enter();
        break;
      case 'forgetRoom':
        if (ui.net?.saved && window.confirm('放弃后将无法恢复本座位。若是主持人，请先重连并结束旧房间。确认放弃？')) {
          ui.net.forget();
          paint();
        }
        break;
      case 'onlineRoom':
        if (ui.net?.current) {
          ui.unread = false;
          const label = stage.querySelector('[data-do="onlineRoom"] .btn-copy');
          if (label) label.textContent = '房间讨论';
          open('onlineRoom');
        }
        break;
      case 'home':
        home();
        break;
      case 'prepare':
      case 'begin':
        await begin();
        break;
      case 'names':
        open('names');
        break;
      case 'saveNames': {
        for (const el of dialog.querySelectorAll('input'))
          f.names[Number(el.dataset.field.slice(5))] = el.value.trim();
        close();
        toast('已保存座位。');
        break;
      }
      case 'guide':
      case 'roles':
      case 'settings':
      case 'exhibit':
      case 'recap':
      case 'history':
      case 'hints':
      case 'exit':
      case 'skip':
        open(a);
        break;
      case 'record':
        ui.recordTab = val;
        modalPaint('history', true);
        break;
      case 'notes':
        if (ui.v?.viewer && ui.mode !== 'shared') open('notes', 'history');
        break;
      case 'mark':
        if (ui.modal === 'notes') {
          ui.marks[i] = ((ui.marks[i] || 0) + 1) % 3;
          modalPaint('notes');
        }
        break;
      case 'book':
        ui.book = val;
        modalPaint('guide');
        break;
      case 'selectRole':
        ui.role = val;
        modalPaint('roles');
        break;
      case 'role':
        ui.role = val;
        open('roles', ui.modal);
        break;
      case 'zoom':
        open('zoom', modalParent);
        break;
      case 'unzoom':
        open('roles', modalParent);
        break;
      case 'close':
      case 'cover':
        if (ui.mode === 'online' && a === 'cover' && ui.modal === 'identity' &&
            ui.v.phase === 'night' && !ui.v.acknowledged) await act('acknowledge');
        else close();
        break;
      case 'project':
        close(false);
        cast();
        break;
      case 'leave': {
        home();
        break;
      }
      case 'roster':
        open('unlock');
        break;
      case 'unlock':
        unlock();
        break;
      case 'myRole':
      case 'receive':
      case 'reveal':
        audio.cue('open');
        open('identity');
        break;
      case 'nextCard': {
        if (!ui.dealing || ui.modal !== 'identity') break;
        close(false);
        ui.deal++;
        if (ui.deal >= ui.v.playerCount) ui.dealing = false;
        audio.cue('cover');
        paint();
        focusHandoff();
        break;
      }
      case 'dawn':
        await act('advanceNight');
        break;
      case 'fastForward':
        await act('skip');
        break;
      case 'chooseLeader':
        open('leader');
        break;
      case 'suspect':
        open('accuse');
        break;
      case 'pickPerson':
        ui.chosen = i;
        modalPaint(ui.modal);
        break;
      case 'appoint':
      case 'makeAccusation': {
        if (ui.chosen !== null)
          await act(a === 'appoint' ? 'chooseLeader' : 'assassinate', { target: ui.chosen });
        break;
      }
      case 'seat':
        takeSeat(i);
        break;
      case 'clear':
        ui.picks = [];
        paint();
        break;
      case 'propose':
        if (ui.picks.length === ui.v.questSize) await act('proposeTeam', { team: ui.picks.slice() });
        break;
      case 'ballot':
        open('ballot');
        break;
      case 'pickVote':
        ui.vote = val;
        modalPaint('ballot');
        break;
      case 'castVote': {
        if (!ui.vote || ui.modal !== 'ballot') break;
        audio.cue('seal');
        if (ui.v.phase === 'vote') await act('teamVote', { approve: ui.vote === 'yes' });
        else if (ui.v.phase === 'mission') await act('missionVote', { success: ui.vote === 'yes' });
        break;
      }
      case 'resolve':
      case 'botAccuse':
      case 'autoTeam':
        await act(a);
        break;
      case 'summary':
        open('recap');
        break;
      case 'proceed': {
        close(false);
        if (ui.v.phase === 'over') {
          audio.cue(ui.v.winner);
          open('recap');
        } else {
          if (ui.v.phase === 'team') motion.transfer(ui.eventData.m.leader);
          fx.burst(
            [...stage.querySelectorAll('.milestone.current')].find((n) => n.offsetWidth),
            true
          );
        }
        break;
      }
      case 'again': {
        if (ui.v?.phase !== 'over' || ui.modal !== 'recap') break;
        // A participant may still be holding the device at the end of a hand.
        // Do not deal or expose the next host roster until the host is back.
        if (ui.mode === 'online') {
          await ui.net.post('rematch');
          break;
        }
        if (ui.method === 'host') open('unlock', 'recap');
        else {
          close(false);
          playLocal();
        }
        break;
      }
      case 'mute':
      case 'option':
      case 'quality': {
        const s = ui.settings;
        if (a === 'quality') s.quality = val;
        else if (a === 'mute' || val === 'sound') s.mute = !s.mute;
        else s[val] = !s[val];
        audio.unlock();
        preferences();
        if (a === 'option' && val === 'effects' && s.effects) audio.cue('tap');
        paint();
        if (ui.modal === 'settings') modalPaint('settings');
        break;
      }
      case 'fullscreen': {
        try {
          if (document.fullscreenElement) await document.exitFullscreen();
          else await root.requestFullscreen();
        } catch {
          toast('此浏览器未开启全屏。');
        }
        break;
      }
    }
  }

  const observe = (target, event, fn) => target.addEventListener(event, fn, { signal });
  const runAction = (id) => dispatch(id).catch((e) => toast(e.message || '操作未生效。'));
  watchKeys(root, observe);
  observe(root, 'pointerdown', audio.unlock);
  observe(root, 'keydown', (e) => {
    if (e.repeat && (e.key === 'Enter' || (e.key === ' ' && e.target.closest('button')))) {
      e.preventDefault();
      return;
    }
    audio.unlock(e);
  });
  let handoffPoint = null;
  observe(root, 'click', (e) => {
    const b = e.target.closest('[data-do]');
    if (!b || b.disabled || b.type === 'submit' || document.hidden || (dialog.open && !dialog.contains(b))) return;
    // A double tap at the exact handoff point must not open the next seat.
    // Mobile browsers also count unrelated taps as repeats, even on other controls.
    if (handoffPoint && e.detail > 1 && ['receive', 'ballot'].includes(b.dataset.do) &&
        Math.hypot(e.clientX - handoffPoint.x, e.clientY - handoffPoint.y) <= 8) return;
    handoffPoint = e.detail && ['nextCard', 'castVote'].includes(b.dataset.do)
      ? { x: e.clientX, y: e.clientY } : null;
    if (!e.detail) audio.unlock(e);
    runAction(b.dataset.do);
  });
  observe(root, 'input', (e) => {
    const k = e.target.dataset.field,
      v = e.target.value;
    if (['name', 'pin', 'identity'].includes(k)) ui.form[k] = v;
    if (k === 'roomId') {
      ui.form.roomId = v.toUpperCase();
      e.target.value = ui.form.roomId;
    }
    if (['volume', 'musicLevel', 'effectsLevel'].includes(k)) {
      ui.settings[k] = Number(v);
      save();
      audio.unlock();
      audio.apply();
      e.target.closest('.volume-line').querySelector('output').textContent = v + '%';
    }
  });
  observe(root, 'change', (e) => {
    if (e.target.dataset.field === 'effectsLevel') audio.cue('tap');
  });
  observe(root, 'submit', (e) => {
    e.preventDefault();
    const k = e.target.dataset.form;
    runAction(k === 'names' ? 'saveNames' : k);
  });
  observe(dialog, 'cancel', (e) => {
    e.preventDefault();
    if (ui.modal === 'zoom') open('roles', modalParent);
    else close();
  });
  observe(dialog, 'click', (e) => {
    if (e.target === dialog && !privateWindows.has(ui.modal)) close();
  });
  function cover() {
    if (privateWindows.has(ui.modal)) {
      close(false);
      focusHandoff();
    }
    for (const inp of root.querySelectorAll('[type=password]')) inp.value = '';
    if (ui.page === 'setup') ui.form.pin = '';
  }
  observe(window, 'blur', cover);
  observe(window, 'pagehide', () => {
    audio.page(true);
    cover();
    endCast();
  });
  observe(window, 'pageshow', () => audio.page(false));
  observe(document, 'visibilitychange', () => {
    if (document.hidden) cover();
    audio.apply();
    fx.apply(true);
  });
  observe(document, 'fullscreenchange', () => {
    paint();
    if (ui.modal === 'settings') modalPaint('settings');
  });
  observe(window, 'beforeunload', (e) => {
    if (local && local.phase !== 'over') {
      e.preventDefault();
      e.returnValue = true;
    }
  });
  paint();
  root.classList.toggle('av-still', ui.settings.reduce || ui.settings.quality === 'low');
  root.classList.toggle('av-low', ui.settings.quality === 'low');
  fx.apply(true);
  return {
    title: '艾瓦隆：行动',
    node: root,
    dispose() {
      disposed = true;
      gameEpoch++;
      scope.abort();
      ui.net?.dispose();
      endCast();
      cleanupSheet();
      surface?.dispose();
      motion.clear();
      fx.dispose();
      audio.dispose();
      clearTimeout(toastTimeout);
      local = null;
      hostPin = '';
    },
  };
}
