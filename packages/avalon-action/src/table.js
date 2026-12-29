// The public play surface reads only the projected view. Admission and ballot progress
// are independent: onlookers never see anyone's vote or a private identity.
import { configFor, ROLES, NIGHT_ORDER } from './data.js';
import {
  h,
  el,
  span,
  pic,
  icon,
  glyph,
  btn,
  control,
  taskLabel,
  seatLabel,
  heroName,
  prettyRoom,
} from './ui.js';
import { utilities } from './foyer.js';

function b(...children) {
  return h('b', null, children);
}
const rule = (...xs) => span('move-line', span('line-words', xs));
const sep = () => span('pinpoint');
// Centroids in the camera gate (x increases to the right, y down).
// The player nearest this viewer remains in the same spot after a vote or handover.
export function positions(n, i) {
  const odd = !!(n % 2),
    pairs = Math.floor(n / 2),
    levels = pairs - (odd ? 1 : 2);
  const left = i < pairs + (odd ? 1 : 0),
    ix = left ? i : n - 1 - i + (odd ? 1 : 0);
  let x, y, tx, ty;
  if (odd && i === 0) {
    x = 0.5;
    y = 0.752;
    tx = 0.5;
    ty = 0.803;
  } else if (!odd && ix === 0) {
    x = 0.307;
    y = 0.731;
    tx = 0.172;
    ty = 0.8;
  } else if (ix === levels + 1) {
    x = 0.271;
    y = 0.247;
    tx = 0.206;
    ty = 0.304;
  } else {
    const pts =
      levels === 1
        ? [[0.176, 0.53]]
        : levels === 2
          ? [
              [0.159, 0.619],
              [0.173, 0.409],
            ]
          : [
              [0.15, 0.699],
              [0.156, 0.522],
              [0.165, 0.344],
            ];
    [x, y] = pts[ix - 1];
    if (odd && levels < 3) y += 0.021;
    const row = ix / (levels + 1);
    ty = odd ? 0.802 - 0.498 * row : 0.801 - 0.497 * row;
    tx = 0.16 + 0.046 * row;
  }
  return { x: left ? x : 1 - x, y, tx: left ? tx : 1 - tx, ty, left };
}
function seats(ui, selectable) {
  const { v, mode, picks } = ui,
    n = v.playerCount;
  const personal = mode === 'solo' || mode === 'online',
    viewer = personal ? v.viewer.seat : 0;
  const over = v.phase === 'over',
    voting = v.phase === 'vote',
    proposing = v.phase === 'team';
  return el(
    'c-places',
    v.players.map(({ seat: i, name }) => {
      const p = positions(n, (i - viewer + n) % n),
        mine = personal && i === viewer,
        lead = !over && v.leader === i;
      const voted = voting && v.voteFlags[i]?.hasVoted;
      const marked = proposing
        ? picks.includes(i)
        : ['vote', 'mission'].includes(v.phase) && v.team.includes(i);
      const face = over ? v.reveal?.[i] : null;
      const label = [
        seatLabel(i),
        name,
        mine && name !== '你' ? '我' : '',
        lead ? '队长' : '',
        marked ? '已入队' : '',
        voted ? '已投票' : '',
        face ? ROLES[face.role].name : '',
      ]
        .filter(Boolean)
        .join('，');
      const cls = [
        'place',
        p.y < 0.28 ? 'back-row' : '',
        p.y > 0.718 ? 'near-row' : '',
        mine ? 'mine' : '',
        marked ? 'chosen' : '',
        lead ? 'leader' : '',
        voted ? 'voted' : '',
        p.left ? 'west' : 'east',
        face?.camp || '',
      ].join(' ');
      const percent = (n) => (n * 100).toFixed(3) + '%';
      const attrs = {
        title: label,
        'aria-label': label,
        disabled: mode === 'cast' || (!selectable && !over),
        vars: {
          x: percent(p.x),
          y: percent(p.y),
          u: percent(p.tx),
          v: percent(p.ty),
          z: (0.778 + p.y * 0.325).toFixed(3),
          mz: (0.8 + p.ty * 0.26).toFixed(3),
        },
        'data-seat': i,
        'aria-pressed': selectable ? String(marked) : null,
      };
      const shown = mine && mode === 'solo' ? '你' : mine ? name + ' · 我' : name;
      return control(
        (over ? 'summary:' : 'seat:') + i,
        cls,
        attrs,
        span('markbase'),
        span('piece-fallback', span('fallback-shadow'), lead ? span('mini-chief') : span('turned-pawn')),
        span(
          'c-plaque',
          span('c-id', b(i + 1), span('c-name' + (Array.from(shown).length > 2 ? ' extended' : ''), shown))
        ),
        lead && span('leader-note', span('captain-flag', icon('crown'), span('flag-text', '队长'))),
        marked && span('c-joined', icon('check')),
        voted && h('span', { class: 'c-voted', title: '已投票' }, icon('lock'), span('', '已投')),
        face && span('c-job', ROLES[face.role].name)
      );
    })
  );
}
function pips(type, label, n, len = 3) {
  return span(
    'c-stones ' + type,
    span('stone-label', label),
    h(
      'span',
      { class: 'holes', 'aria-label': n + ' 次' },
      Array.from({ length: len }, (_, j) => span(j < n ? 'filled' : ''))
    )
  );
}
function scores(v, allow) {
  const cfg = configFor(v.playerCount, v.variant);
  return el(
    'c-rail',
    el(
      'c-history',
      cfg.questSizes.map((size, i) => {
        const round = v.history[i],
          double = cfg.failThreshold[i] === 2;
        const on = !round && i === v.missionIndex && ['team', 'vote', 'mission'].includes(v.phase);
        const verdict = round ? (round.success ? '成功' : '失败') : '';
        const label =
          taskLabel(i) +
          '，' +
          size +
          ' 人，' +
          cfg.failThreshold[i] +
          ' 张失败票可破坏任务' +
          (round ? '，' + verdict : on ? '，本轮' : '');
        const caption = round ? '' : double ? ['失败', span('ticket-unit', '票'), '×2'] : on ? '本轮' : '';
        return control(
          'history',
          'milestone' + (on ? ' current' : '') + (round ? ' done ' + (round.success ? 'pass' : 'fail') : ''),
          { title: label, 'aria-label': label, disabled: !allow },
          span('counter', round ? icon(round.success ? 'check' : 'close') : b(size)),
          span('counter-label', caption)
        );
      })
    ),
    el('c-score', pips('success', '成功', v.successes), span('c-divide'), pips('failure', '失败', v.fails))
  );
}
function title(...xs) {
  return h('h2', { class: 'move-title' }, xs);
}
function small(...xs) {
  return el('move-text', xs);
}
function button(a, text, symbol, disabled = false) {
  return control(a, 'press-key', { disabled }, span('punch', symbol && icon(symbol), span('', text)));
}
const action = (...children) => el('c-actions', children);
const numbers = (who) =>
  span(
    'attendees',
    who.map((s) => b(s + 1))
  );
function message(ui, active) {
  const { v, mode, picks } = ui,
    shared = mode === 'shared',
    cast = mode === 'cast',
    solo = mode === 'solo';
  const t = taskLabel(v.missionIndex),
    crew = seatLabel(v.leader),
    name = heroName(v.players[v.leader].name);
  const leader = name === '你' ? '你' : crew + ' ' + name;
  if (ui.dealing) {
    const p = v.players[ui.deal];
    return el(
      'move-body issue',
      pic('back.webp', 'counter-back'),
      rule('领取身份牌'),
      title(cast ? '轮流看牌' : seatLabel(ui.deal) + ' ' + heroName(p.name)),
      small(cast ? '请按座号传递设备' : '请在无人旁观时翻牌'),
      !cast && action(button('receive', '私下查看', 'lock'))
    );
  }
  if (v.phase === 'night' && mode === 'online') {
    return el('move-body vigil', rule('身份确认'), title(v.acknowledged ? '等待其他玩家' : '请私下看牌'),
      small(v.readCount + '/' + v.playerCount + ' 已确认身份'),
      v.acknowledged ? small('全员确认后自动开始组队') : action(button('myRole', '查看我的身份', 'lock')));
  }
  if (v.phase === 'night') {
    const entry = NIGHT_ORDER[v.nightStep];
    const can = shared;
    return el(
      'move-body vigil',
      rule(icon(v.nightStep === 3 ? 'sun' : 'moon'), '夜序 ' + (v.nightStep + 1) + ' / 4'),
      title(entry.title),
      small(entry.text),
      can
        ? action(button('dawn', v.nightStep === 3 ? '天亮，开始组队' : '完成本步', 'arrow'))
        : small(cast ? '请听主持人口令' : '请等房主推进夜序')
    );
  }
  if (v.phase === 'over') {
    const good = v.winner === 'guard';
    return el(
      'move-body finish',
      rule(icon(good ? 'shield' : 'moon'), '本局结束'),
      title((good ? '守护' : '威胁') + '阵营获胜'),
      small(v.winReason),
      !cast &&
        action(button('recap', '查看复盘', 'scroll'), btn('history', '行动记录', null, 'av-quiet clear-team'))
    );
  }
  let terms = rule(t, sep(), '队长 ' + crew),
    heading,
    detail,
    go;
  if (v.phase === 'team') {
    if (v.forcedTeam) terms = rule(t, sep(), '队长 ' + crew, sep(), '免表决');
    heading = active ? title('选择 ', b(v.questSize), ' 名队员') : title('队长组队');
    detail = active
      ? picks.length
        ? small('已选', numbers(picks))
        : small(mode === 'shared' ? '点选棋子，可选队长本人' : '点选桌边棋子，可选自己')
      : small(solo ? leader + ' 即将提案' : leader + ' 正在选人');
    go = active
      ? action(
          button('propose', v.forcedTeam ? '派出小队' : '提交组队', null, picks.length !== v.questSize),
          picks.length > 0 && btn('clear', '清空', 'reset', 'av-quiet clear-team')
        )
      : solo
        ? action(button('autoTeam', '查看提案', 'arrow'))
        : small('本轮需要 ' + v.questSize + ' 人');
  } else if (v.phase === 'vote') {
    const count = v.voteFlags.filter((x) => x.hasVoted).length;
    terms = rule(t, sep(), '需 ' + (Math.floor(v.playerCount / 2) + 1) + ' 票同意');
    heading = title('组队表决');
    detail = small(numbers(v.team), span('tally-now', count + '/' + v.playerCount + ' 已投'));
    if (!cast)
      go =
        shared || v.can.teamVote
          ? action(button('ballot', shared ? seatLabel(ui.actor) + ' 表决' : '秘密表决', 'lock'))
          : small('已封票，等待全员');
  } else if (v.phase === 'mission') {
    const tally = v.teamVoteSummary;
    terms = rule(
      t,
      sep(),
      tally?.forced ? '直接通过' : tally ? tally.approve + ' 同意 / ' + tally.reject + ' 反对' : '队伍已通过'
    );
    heading = title('执行任务');
    detail = small(
      v.failThreshold === 2 ? '两张失败票才失败' : '一张失败票即失败',
      span('tally-now', v.missionCast + '/' + v.team.length + ' 已投')
    );
    if (!cast)
      go =
        shared || v.can.missionVote
          ? action(button('ballot', shared ? seatLabel(ui.actor) + ' 出牌' : '提交任务牌', 'lock'))
          : solo
            ? action(button('resolve', '查看任务结果', 'arrow'))
            : small(v.submitted ? '已封票，等待小队' : '等待小队执行任务');
  } else if (v.phase === 'assassination') {
    terms = rule('三次任务成功');
    heading = title('最终指认');
    detail = small(
      shared ? '请高危行为者接过设备，私下指认。' : '高危行为者若认出疾控专家，威胁阵营将获胜。'
    );
    if (!cast)
      go =
        shared || v.can.assassinate
          ? action(button('suspect', '开始指认', 'target'))
          : solo
            ? action(button('botAccuse', '查看指认', 'target'))
            : small('等待指认');
  }
  return el('move-body', terms, heading, detail, go);
}

function header(ui) {
  const { v, mode } = ui,
    cast = mode === 'cast';
  const tag = mode === 'online' ? ui.net.current.code : mode === 'solo' ? '单人练习' : cast ? '公共投屏' : '围桌开局';
  const privateInfo = mode === 'solo' || mode === 'online';
  return h(
    'header',
    { class: 'crown-rail' },
    el(
      'desk-title',
      !cast && glyph('exit', 'back', '离开牌桌'),
      h('h1', null, '艾瓦隆', span('dot', '·'), '行动'),
      span('desk-mode', span('mode-label', tag), span('mode-pop', prettyRoom(v)))
    ),
    cast
      ? span('casting', icon('cast'), '公共画面')
      : el(
          'desk-nav',
          privateInfo && v.phase !== 'over' && btn('myRole', '我的身份', 'eye', 'av-quiet inspect-id'),
          !privateInfo &&
            ui.method === 'host' &&
            v.phase !== 'over' &&
            btn('roster', '主持手册', 'lock', 'av-quiet inspect-id'),
          glyph('history', 'scroll', '行动记录'),
          glyph('guide', 'book', '玩法手册'),
          utilities(ui)
        )
  );
}
function foot(ui) {
  const { v, mode } = ui,
    cast = mode === 'cast',
    shared = mode === 'shared',
    n = v.playerCount;
  const showLeader =
    !ui.dealing &&
    !v.missionIndex &&
    !v.rejectStreak &&
    v.phase === 'team' &&
    (shared || v.can?.chooseLeader);
  return h(
    'footer',
    { class: 'foot-rail' },
    el(
      'desk-status',
      v.phase === 'night'
        ? span('', icon('lock'), ui.dealing ? '传递前请盖牌' : '闭眼环节')
        : v.phase === 'over'
          ? span('', icon('shield'), '本局结束')
          : v.forcedTeam
            ? span('', icon('shield'), '本轮直接通过')
            : span('veto', icon('shield'), pips('rejects', '连续否决', v.rejectStreak, 2))
    ),
    !cast &&
      el(
        'desk-controls',
        mode === 'online' && btn('onlineRoom', ui.unread ? '讨论 · 新' : '房间讨论', 'chat', 'av-quiet av-discuss'),
        mode === 'solo' && ['team', 'vote'].includes(v.phase) && btn('hints', '听取发言', 'chat', 'av-quiet'),
        showLeader && btn('chooseLeader', '任命队长', 'crown', 'av-quiet'),
        !ui.dealing && v.phase === 'night' && shared && btn('skip', '直接天亮', 'sun', 'av-quiet'),
        shared &&
          btn('project', '公共投屏', 'cast', 'av-quiet', { title: '公共投屏', 'aria-label': '公共投屏' }),
        btn('roles', '角色图鉴', 'cards', 'av-quiet', { title: '角色图鉴', 'aria-label': '角色图鉴' })
      )
  );
}
export function table(ui) {
  const { v, mode } = ui,
    n = v.playerCount;
  const active = v.phase === 'team' && (mode === 'shared' || v.can?.proposeTeam);
  const cls = [
    'council',
    'table-page',
    'board-frame',
    'phase-' + v.phase,
    'count-' + n,
    n % 2 ? 'odd' : 'even',
    mode,
    active ? 'can-pick' : '',
    ui.dealing ? 'dealing' : '',
  ].join(' ');
  return h(
    'section',
    { class: cls, 'aria-label': '对局牌桌' },
    h('div', { class: 'model-slot', 'aria-hidden': 'true' }),
    el('cabinet-shade'),
    header(ui),
    seats(ui, active),
    v.phase !== 'night' && scores(v, mode !== 'cast'),
    h('section', { class: 'table-center', 'aria-live': 'polite' }, message(ui, active)),
    foot(ui)
  );
}
