import { ROLES, WEATHER, SCRIPTS, NIGHT_ORDER } from './data.js';

const KEY = 'climate.session.v1';
export const privacyNotice = '本标签页将保存身份、操作日志和未提交选择。共用设备请勿开启，交还设备前请清除。';
export const restoreNotice = '确认已停止投屏，周围只有协调员？恢复后将显示全部身份。';
export const guide = '可在主持页开启本标签页恢复。刷新后需手动恢复，关闭标签页后可能丢失。投屏前先遮屏，收回设备并停止共享后再返回主持页。';

const known = (table,key) => typeof key === 'string' && Object.hasOwn(table,key);
function validFace(player,secret) {
  if (!known(ROLES,player?.role)) return false;
  if (player.role !== 'intern') return player.displayRole === player.role;
  return player.id === secret?.internSeat && ['stationchief','empath'].includes(secret.internMask) &&
    player.displayRole === secret.internMask;
}

export function publicBoard(game) {
  const day = game.phase === 'day';
  const phase = game.phase === 'firstNight' ? '首夜' : '第 ' + game.day + (day ? ' 天' : ' 夜');
  const result = day ? game.dayState.result : null;
  const seat = id => game.players.find(p => p.id === id)?.seat;
  const rows = ['社区韧性 ' + game.resilience + ' / 4'];
  if (known(WEATHER,game.weather.current)) rows.push('天气 · ' + WEATHER[game.weather.current].name);
  if (day) {
    const left = game.players.filter(p => p.left).map(p => p.seat + ' 号');
    rows.push('累计离队 · ' + (left.join('、') || '暂无'));
  }
  if (result) rows.push('第 ' + result.round + ' 轮 · 最高 ' + result.top + ' 票 · ' +
    (result.executed ? seat(result.executed) + ' 号离队' : '无人离队'));
  return { title: phase, rows };
}

// The public renderer receives only these display primitives. Never forward a save, player or log object.
export function publicFrame(game, reveal = false) {
  const frame = publicBoard(game);
  frame.weather = known(WEATHER,game.weather.current) ? game.weather.current : null;
  if (game.winner === 'community' || game.winner === 'evil') {
    frame.title = game.winner === 'community' ? '社区阵营获胜' : '灾谣阵营获胜';
    if (reveal === true) {
      frame.identities = game.players.map(p => ({ seat: p.seat, role: p.role }));
    }
  }
  return frame;
}

// A hand-off receives only a seat number. Never put a hidden card behind the cover.
export function handFrame(game, completed, faceUp = false) {
  if (game?.phase !== 'firstNight' || game.winner || !Number.isInteger(completed) ||
      completed < 0 || completed > game.playerCount) return null;
  const total = game.playerCount;
  if (completed === total) return { total, seat: null };
  const player = game.players[completed];
  if (player?.seat !== completed + 1) return null;
  const frame = { total, seat: player.seat };
  if (faceUp === true) {
    if (!validFace(player,game.secret)) return null;
    frame.role = player.displayRole;
  }
  return frame;
}

const fields = ['game','voteDraft','targetDraft','targetDraft2','nomFrom','nomTo','evacTarget','partnerTarget','fnPick','playerCount','scriptId','useHoarder','seed'];
export function saveSession(state) {
  const data = Object.fromEntries(fields.map(k => [k,state[k]]));
  if (state.progress) data.progress = state.progress;
  sessionStorage.setItem(KEY, JSON.stringify({ version: 1, data }));
}
export function clearSession() { sessionStorage.removeItem(KEY); }
export function hasSession() { return sessionStorage.getItem(KEY) !== null; }

export function readSession() {
  const saved = JSON.parse(sessionStorage.getItem(KEY) || 'null');
  const d = saved?.data;
  const g = d?.game;
  const fail = () => { throw new Error('记录已损坏或版本不兼容'); };
  if (saved?.version !== 1 || g?.version !== 3 || !fields.every(k => Object.hasOwn(d,k))) fail();
  const obj = v => v && typeof v === 'object' && !Array.isArray(v);
  if (!Array.isArray(g.players) || g.players.length !== g.playerCount || g.playerCount < 5 || g.playerCount > 13 ||
      !known(SCRIPTS,g.scriptId) || d.scriptId !== g.scriptId || d.playerCount !== g.playerCount ||
      !['firstNight','day','night'].includes(g.phase) || !Number.isInteger(g.step) || !NIGHT_ORDER[g.step] ||
      !Number.isInteger(g.day) || !Number.isInteger(g.resilience) || g.resilience < 0 || g.resilience > 4 ||
      ![g.secret,g.night,g.weather,g.dayState,d.voteDraft,d.fnPick].every(obj) ||
      ![g.log,g.weather.deck,g.weather.discard,g.dayState.nominations,g.night.guarded].every(Array.isArray) ||
      !g.players.every((p,i) => p?.seat === i+1 && typeof p.id === 'string' && validFace(p,g.secret) &&
        typeof p.name === 'string' && typeof p.left === 'boolean') ||
      new Set(g.players.map(p => p.id)).size !== g.playerCount ||
      (g.weather.current !== null && !known(WEATHER,g.weather.current)) ||
      !g.weather.deck.every(w => known(WEATHER,w)) || !g.log.length || !g.log.every(l => typeof l?.text === 'string')) fail();
  const whole = (n,min,max) => Number.isSafeInteger(n) && n >= min && n <= max;
  const validId = id => g.players.some(p => p.id === id);
  const optionalId = id => id === null || validId(id);
  const validChoice = id => id === 'abstain' || validId(id);
  const votes = v => obj(v) && Object.entries(v).every(([id,choice]) => validId(id) && validChoice(choice));
  const ds = g.dayState;
  const res = ds.result;
  if (!whole(d.playerCount,5,13) || typeof d.useHoarder !== 'boolean' ||
      !Number.isSafeInteger(d.seed) || d.seed !== g.seed ||
      typeof ds.noNominate !== 'boolean' || typeof g.weather.nextDayNoNominate !== 'boolean' ||
      g.day < 0 || ![null,'evil','community'].includes(g.winner) ||
      !['panicseed','thunder'].includes(g.leaderType) || !optionalId(g.leader) ||
      !g.players.every(p => obj(p.uses) && obj(p.claims) && Array.isArray(p.acts) &&
        (!p.claims.partner || validId(p.claims.partner))) ||
      !g.weather.discard.every(w => known(WEATHER,w)) || !g.night.guarded.every(validId) ||
      !Array.isArray(g.night.guardedPrev) || !g.night.guardedPrev.every(validId) ||
      (g.night.markedPrev != null && (!Array.isArray(g.night.markedPrev) || !g.night.markedPrev.every(validId))) ||
      !g.players.every(p => !p.inherited || (p.role === 'psychologist' && known(ROLES,p.inherited.id) && whole(p.inherited.day,1,g.day))) || !Array.isArray(ds.postponed) ||
      !ds.postponed.every(entry => typeof entry?.text === 'string') ||
      !ds.nominations.every(n => validId(n?.from) && validId(n?.to)) ||
      !whole(ds.voteRound,1,2) || !votes(ds.votes) || !votes(d.voteDraft) ||
      ![d.targetDraft,d.targetDraft2,d.nomFrom,d.nomTo,d.evacTarget,d.partnerTarget].every(optionalId) ||
      !['disruptor','puppeteerA','puppeteerB','evaluator'].every(k=>d.fnPick[k]===undefined || optionalId(d.fnPick[k])) ||
      (d.fnPick.intel && (!obj(d.fnPick.intel) || !Object.entries(d.fnPick.intel).every(([id,r]) =>
        validId(id) && (!r || known(ROLES,r))))) ||
      (g.secret.internSeat && (!validId(g.secret.internSeat) || !['stationchief','empath'].includes(g.secret.internMask))) ||
      (g.secret.hoarderSwap && !['removed','added'].every(k => Object.hasOwn(ROLES,g.secret.hoarderSwap[k]))) ||
      (ds.voteRound === 2 && !res) || (res !== null && (!obj(res) ||
        !whole(res.round,1,ds.voteRound) || !whole(res.need,1,13) || !whole(res.top,0,13) ||
        !obj(res.tally) || !Object.entries(res.tally).every(([id,n]) => validId(id) && whole(n,0,13)) ||
        !Array.isArray(res.tied) || !res.tied.every(validId) || !optionalId(res.executed) ||
        !Array.isArray(res.topVotes) || !res.topVotes.every(row => validId(row?.id) && whole(row.votes,0,13)) ||
        (res.round < ds.voteRound && res.topVotes.length < 2)))) fail();
  const out = Object.fromEntries(fields.map(k => [k,d[k]]));
  if (d.progress !== undefined) {
    if (!obj(d.progress) || !whole(d.progress.first,0,5)) fail();
    const recap = d.progress.lastSummary;
    if (recap !== null && (!obj(recap) || !whole(recap.day,1,g.day) ||
        !whole(recap.before,0,4) || !whole(recap.after,0,4) ||
        !Array.isArray(recap.lines) || !recap.lines.every(line => typeof line === 'string') ||
        !Array.isArray(recap.left) || !recap.left.every(seat => whole(seat,1,g.playerCount)))) fail();
    out.progress = { first:d.progress.first, lastSummary:recap };
    if (d.progress.dealtSeats !== undefined) {
      if (!whole(d.progress.dealtSeats,0,g.playerCount)) fail();
      out.progress.dealtSeats = d.progress.dealtSeats;
    }
  }
  return out;
}

export function hostGuide(game, draft, candidates) {
  if (game.winner) return '对局已结束。核对胜负原因，收回设备后再复盘身份。';
  if (game.phase === 'firstNight') return '请全员闭眼，先让灾谣阵营互认。按顺序读完所有口令，无人响应时也留出相同时间。';
  if (game.phase === 'night') {
    const step = NIGHT_ORDER[game.step];
    return step.key === 'dawn' ? '确认所有人闭眼，再进入黎明并宣布离队情况。' :
      '当前窗口 · ' + step.label + '。核对角色和目标后提交，无人行动时点“跳过本窗口”。';
  }
  const d = game.dayState;
  if (!game.weather.current) return '先翻开今日天气并宣读效果，再开始讨论。';
  if (d.noNominate) return '寒潮影响仍在，今天不提名、不表决。讨论后直接结束白天。';
  if (d.result?.round === d.voteRound) {
    if (!d.result.executed && d.voteRound === 1 && d.result.topVotes.length >= 2)
      return '首轮无人离队。可进入复表决，也可结束白天。';
    return '表决已结算。公布结果，核对韧性变化后进入夜晚。';
  }
  const alive = game.players.filter(p => !p.left);
  if (!candidates.length) return '讨论结束后选择提名者和被提名者，提交提名。无人提名可直接入夜。';
  const remaining = alive.filter(p => draft[p.id] !== 'abstain' && !candidates.includes(draft[p.id]));
  return (d.voteRound === 2 ? '复表决' : '首轮表决') + (remaining.length ?
    ' · 还差 ' + remaining.length + ' 票，从 ' + remaining[0].seat + ' 号开始核对。' : ' · 已全部录入，请核对票数再提交。');
}
