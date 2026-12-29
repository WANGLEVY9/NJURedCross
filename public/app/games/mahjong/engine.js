/* ==========================================================================
   麻将 · 双模式 —— 纯函数规则引擎
   - 浏览器与服务端共用同一份规则；服务端房间负责权威发牌与动作校验。
   - 所有随机性来自 state.rngState（LCG），可复现、可序列化。
   - pending 只存可序列化描述，绝不存函数；project() 隐藏他人手牌与牌墙。
   - 两模式共用骨架：推倒胡（tuodao）/ 血战到底（xuecan）。
   ========================================================================== */
import {
  TILES_ALL, TILES_NUMBER, MODES, FAN_TUODAO, FAN_XUECAN, GANG_SETTLE,
  tileSuit, isHonor, tileSortKey, SUIT_LABEL, PLAYER_COUNT, INITIAL_HAND,
} from './data.js';

export {
  MODES, FAN_TUODAO, FAN_XUECAN, GANG_SETTLE,
  TILES_ALL, TILES_NUMBER, PLAYER_COUNT, INITIAL_HAND,
};

const sortHand = (hand) => hand.slice().sort((a, b) => tileSortKey(a).localeCompare(tileSortKey(b)));

function nextRandom(state) {
  state.rngState = (Math.imul(state.rngState, 1664525) + 1013904223) >>> 0;
  return state.rngState / 4294967296;
}

function shuffle(list, state) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(nextRandom(state) * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function log(state, text, tone = '') {
  state.log.push({ round: state.round, turn: state.turn, text, tone });
  if (state.log.length > 240) state.log.shift();
}

function ok(state, message) {
  if (message) log(state, message);
  return { state, error: null };
}

function reject(state, message) {
  return { state, error: message };
}

export function actorSeat(state) {
  if (!state) return -1;
  if (state.pending) return state.pending.actor;
  return state.turn;
}

function playerOf(state, seat) {
  return state.players[Number(seat)] || null;
}

function tileCounts(tiles) {
  const map = new Map();
  for (const tile of tiles) map.set(tile, (map.get(tile) || 0) + 1);
  return map;
}

/* ------------------------- 胡牌判定（核心） ------------------------- */

/** counts 能否拆成 n 组面子（顺子/刻子）。 */
// 固定为万、筒、条各九格，随后是七种字牌。仅在判型的临时计数中原地拆牌。
// 每种可摸牌只试一次，不重复检查同一花色和点数的四个实体副本。
const KINDS = [...new Set(TILES_ALL)];
const RANK = new Map(KINDS.map((tile, index) => [tile, index]));
const NUMBER_KINDS = new Set(TILES_NUMBER).size;

function handCounts(tiles) {
  const counts = new Uint8Array(KINDS.length);
  for (const tile of tiles) {
    const rank = RANK.get(tile);
    if (rank === undefined) return null;
    counts[rank] += 1;
  }
  return counts;
}

function canFormSets(counts, n, first = 0) {
  while (first < counts.length && !counts[first]) first += 1;
  if (first === counts.length) return n === 0;
  if (n <= 0) return false;
  if (counts[first] >= 3) {
    counts[first] -= 3;
    const good = canFormSets(counts, n - 1, first);
    counts[first] += 3;
    if (good) return true;
  }
  if (first < NUMBER_KINDS && first % 9 < 7 && counts[first + 1] && counts[first + 2]) {
    for (let j = first; j < first + 3; j += 1) counts[j] -= 1;
    const good = canFormSets(counts, n - 1, first);
    for (let j = first; j < first + 3; j += 1) counts[j] += 1;
    return good;
  }
  return false;
}

function winningCounts(counts, size, melds) {
  const need = 4 - melds;
  if (!counts || need < 0 || size !== 3 * need + 2) return false;
  if (!melds && counts.every(n => !n || n === 2 || n === 4)) return true;
  for (let i = 0; i < counts.length; i += 1) {
    if (counts[i] < 2) continue;
    counts[i] -= 2;
    const good = canFormSets(counts, need);
    counts[i] += 2;
    if (good) return true;
  }
  return false;
}

function isSevenPairs(tiles, meldCount) {
  if (meldCount || tiles.length !== 14) return false;
  return [...tileCounts(tiles).values()].every(n => n === 2 || n === 4);
}

/** 碰碰胡（对对胡）：去掉一对将后，其余全是刻子；杠按一刻计。 */
function isAllTriples(tiles) {
  if (tiles.length < 5 || tiles.length % 3 !== 2) return false;
  const counts = tileCounts(tiles);
  for (const [tile, count] of counts) {
    if (count < 2) continue;
    counts.set(tile, count - 2);
    const good = [...counts.values()].every((v) => v === 0 || v === 3);
    counts.set(tile, count);
    if (good) return true;
  }
  return false;
}

/**
 * 组成和牌的完整牌组；杠按 3 张刻子计。
 * MJ04/MJ05：自摸的 winTile 已在手牌中，不能再追加，否则牌数变 15 导致七对/碰碰胡漏判。
 */
function winTilesOf(player, selfDraw, winTile) {
  const hand = selfDraw || !winTile ? player.hand.slice() : [...player.hand, winTile];
  const melds = player.melds.flatMap((m) => m.tiles.slice(0, 3));
  return [...hand, ...melds];
}

/** 血战定缺是否已净：手牌与副露中均无缺门花色。 */
function missingCleared(player) {
  if (!player.missing) return true;
  const all = [...player.hand, ...player.melds.flatMap((m) => m.tiles)];
  return !all.some((tile) => tileSuit(tile) === player.missing);
}

function missingTile(state, player, tile) {
  return state.mode === 'xuecan' && tileSuit(tile) === player.missing;
}

/** 仅判定牌型。点炮时 newTile 为他人的出牌，自摸时手牌已含所摸牌。 */
export function canWin(state, seat, newTile = null) {
  const player = playerOf(state, seat);
  if (!player || player.won) return false;
  if (state.mode === 'xuecan' && !missingCleared(player)) return false;
  if (newTile && missingTile(state, player, newTile)) return false;
  const tiles = [...player.hand, ...(newTile ? [newTile] : [])];
  const meldCount = player.melds.length;
  return winningCounts(handCounts(tiles), tiles.length, meldCount);
}

/** 吃碰后也要出牌（drew），但只有实际摸牌或杠后补牌才有本席的 lastDrawn。 */
export function canSelfDraw(state, seat) {
  return state.phase === 'playing' && !state.pending && state.turn === seat && state.drew
    && state.lastDrawn?.seat === seat && state.players[seat].hand.includes(state.lastDrawn.tile)
    && canWin(state, seat);
}

/** 与动作校验共用暗杠和补杠候选，原生牌桌优先选择暗杠。 */
export function gangChoices(state, seat) {
  const player = playerOf(state, seat);
  if (!player || player.won || state.phase !== 'playing' || state.pending || state.turn !== seat || !state.drew) return [];
  const counts = tileCounts(player.hand);
  const choices = [];
  for (const [tile, count] of counts) {
    if (count === 4 && !missingTile(state, player, tile)) choices.push(tile);
  }
  for (const meld of player.melds) {
    const tile = meld.tiles[0];
    if (meld.type === 'peng' && counts.get(tile) === 1 && !missingTile(state, player, tile)) choices.push(tile);
  }
  return choices;
}

/** 沿用原判型口径，只模拟手牌，不复制牌墙、对手手牌、结算和整局日志。 */
export function tingTiles(state, seat) {
  const player = playerOf(state, seat);
  if (!player) return [];
  const { hand, melds } = player;
  const counts = handCounts(hand);
  if (!counts) return [];
  const limit = state.mode === 'tuodao' ? KINDS.length : NUMBER_KINDS;
  const out = [];
  for (const discard of new Set(hand)) {
    if (state.mode === 'xuecan' && player.missing) {
      const rest = hand.slice();
      rest.splice(rest.indexOf(discard), 1);
      if (!missingCleared({ ...player, hand: rest })) continue;
    }
    const d = RANK.get(discard);
    counts[d] -= 1;
    for (let draw = 0; draw < limit; draw += 1) {
      if (missingTile(state, player, KINDS[draw])) continue;
      counts[draw] += 1;
      const won = winningCounts(counts, hand.length, melds.length);
      counts[draw] -= 1;
      if (won) { out.push(discard); break; }
    }
    counts[d] += 1;
  }
  return sortHand(out);
}

/** 响应按钮复用引擎的顺子检查，座位 3 的下家是座位 0。 */
export function claimChoices(state, seat) {
  const p = state?.pending;
  const player = state?.players[seat];
  if (p?.kind !== 'claim' || !player || player.won || seat === p.by || missingTile(state, player, p.tile)) return [];
  const choices = [];
  if (p.stage === 'hu' && canWin(state, seat, p.tile)) choices.push('hu');
  const count = player.hand.filter(t => t === p.tile).length;
  if (count >= 3) choices.push('gang');
  if (count >= 2) choices.push('peng');
  if (MODES[state.mode].canChi && seat === (p.by + 1) % state.players.length
      && canChiCombos(player.hand, p.tile).length) choices.push('chi');
  return choices;
}

/* ------------------------- 番种计算 ------------------------- */

function allPlayerTiles(player) {
  return [...player.hand, ...player.melds.flatMap((m) => m.tiles)];
}

/** 计算本局和牌番种列表（简化口径，不追求国标 81 番全量）。 */
export function scoring(state, seat, { selfDraw = false, gangDraw = false, lastTile = false, winTile = null } = {}) {
  const player = playerOf(state, seat);
  const table = state.mode === 'xuecan' ? FAN_XUECAN : FAN_TUODAO;
  const fans = [];
  const add = (id) => {
    const item = table.find((f) => f.id === id);
    if (item) fans.push({ id: item.id, name: item.name, fan: item.fan, desc: item.desc });
  };

  add('pinghu');
  const noOpenMelds = player.melds.every((m) => m.type === 'angang');
  if (noOpenMelds && table.some((f) => f.id === 'menqian')) add('menqian');
  if (selfDraw && table.some((f) => f.id === 'zimo')) add('zimo');

  const tiles = winTilesOf(player, selfDraw, winTile);
  const suits = new Set(tiles.map((tile) => tileSuit(tile)));
  const numberSuits = new Set([...suits].filter((s) => s !== 'z'));
  if (numberSuits.size === 1 && !suits.has('z')) add('qingyise');
  else if (numberSuits.size === 1 && suits.has('z') && table.some((f) => f.id === 'hunyise')) add('hunyise');

  const allTriples = player.melds.every((m) => ['peng', 'gang', 'angang', 'bugang'].includes(m.type))
    && isAllTriples(tiles);
  if (allTriples && table.some((f) => f.id === 'pengpeng')) add('pengpeng');

  const pairTiles = selfDraw || !winTile ? player.hand : [...player.hand, winTile];
  const seven = isSevenPairs(pairTiles, player.melds.length);
  if (seven && table.some((f) => f.id === 'qixiaodui')) add('qixiaodui');
  if (seven && table.some((f) => f.id === 'qidui')) add('qidui');
  if (gangDraw && table.some((f) => f.id === 'gangshang')) add('gangshang');
  if (lastTile && table.some((f) => f.id === 'haidi')) add('haidi');

  return fans;
}

const fanTotal = (fans) => fans.reduce((sum, f) => sum + f.fan, 0);

/* ------------------------- 初始化 ------------------------- */

export function createGame({ playerCount = PLAYER_COUNT, names = [], seed = 1, mode = 'tuodao' } = {}) {
  const count = Math.max(PLAYER_COUNT, Math.min(PLAYER_COUNT, Number(playerCount) || PLAYER_COUNT));
  const modeId = typeof mode === 'string' && Object.hasOwn(MODES, mode) ? mode : 'tuodao';
  const config = MODES[modeId];
  const state = {
    version: 1,
    rngState: (Number(seed) || 1) >>> 0,
    mode: modeId,
    modeName: config.name,
    phase: 'playing',
    round: 1,
    turn: 0,
    dealer: 0,
    wall: [],
    players: [],
    lastDiscard: null,
    lastDrawn: null,
    drew: false,
    pending: null,
    result: null,
    log: [],
  };

  const deck = shuffle(config.tileSet === 'all' ? TILES_ALL : TILES_NUMBER, state);
  state.wall = deck.slice(INITIAL_HAND * count);
  for (let seat = 0; seat < count; seat += 1) {
    state.players.push({
      id: `p${seat}`,
      seat,
      name: String(names[seat] || `玩家${seat + 1}`).slice(0, 16),
      hand: sortHand(deck.slice(seat * INITIAL_HAND, (seat + 1) * INITIAL_HAND)),
      melds: [],
      missing: null,
      score: 0,
      won: false,
      handCount: INITIAL_HAND,
    });
  }

  log(state, `新局开始：${config.fullName}，${count} 人，每人 ${INITIAL_HAND} 张。`);

  if (config.needMissing) {
    // 血战到底：开局前所有玩家依次定缺。
    state.pending = { kind: 'missing', actor: 0, order: [0, 1, 2, 3] };
    log(state, '请先定缺：选择一门要打完的花色（万/条/筒）。');
  } else {
    drawTile(state, 0, false);
  }
  return state;
}

/* ------------------------- 摸牌 / 出牌 ------------------------- */

function drawTile(state, seat, fromGang = false) {
  const player = playerOf(state, seat);
  if (!state.wall.length) {
    state.phase = 'over';
    state.result = { type: 'draw', text: '牌墙摸完，本局流局。' };
    log(state, state.result.text);
    return false;
  }
  const tile = state.wall.shift();
  player.hand.push(tile);
  player.hand = sortHand(player.hand);
  player.handCount = player.hand.length;
  state.drew = true;
  state.lastDrawn = { seat, tile };
  state.gangDraw = fromGang;
  log(state, `${player.name}${fromGang ? '杠后补牌' : '摸牌'}。`);
  return true;
}

function nextActiveSeat(state, from) {
  const count = state.players.length;
  for (let step = 1; step <= count; step += 1) {
    const seat = (from + step) % count;
    if (!state.players[seat].won) return seat;
  }
  return from;
}

/**
 * 出牌后收集响应者，分成两阶段：
 * - hu：所有可胡者（按座位顺序），必须全部询问完毕才进入下一阶段；
 * - other：碰/杠优先于吃，各自按座位顺序。
 * MJ03：原实现把「同一玩家的胡与碰」排在一起，玩家选碰即清空 pending，
 * 后面的胡牌响应被直接跳过。必须把胡牌响应独立成阶段。
 */
function collectClaimants(state, tile, by) {
  const count = state.players.length;
  const hu = [];
  const pengGang = [];
  const chiSeats = [];
  const canChi = MODES[state.mode].canChi;
  for (let step = 1; step < count; step += 1) {
    const seat = (by + step) % count;
    const player = state.players[seat];
    if (player.won || missingTile(state, player, tile)) continue;
    const countOfTile = player.hand.filter((t) => t === tile).length;
    if (canWin(state, seat, tile)) hu.push(seat);
    // 同一玩家可碰时不再重复排入吃，避免同一席位被询问两次；碰/杠优先于吃。
    if (countOfTile >= 2) pengGang.push(seat);
    else if (canChi && step === 1 && canChiCombos(player.hand, tile).length) chiSeats.push(seat);
  }
  return { hu, other: [...pengGang, ...chiSeats] };
}

function canChiCombos(hand, tile) {
  if (isHonor(tile)) return [];
  const suit = tileSuit(tile);
  const num = Number(String(tile)[0]);
  const combos = [];
  const has = (n) => hand.includes(`${n}${suit}`);
  if (num >= 3 && has(num - 2) && has(num - 1)) combos.push([`${num - 2}${suit}`, `${num - 1}${suit}`]);
  if (num >= 2 && num <= 8 && has(num - 1) && has(num + 1)) combos.push([`${num - 1}${suit}`, `${num + 1}${suit}`]);
  if (num <= 7 && has(num + 1) && has(num + 2)) combos.push([`${num + 1}${suit}`, `${num + 2}${suit}`]);
  return combos;
}

/** 仅给正在响应的本人列出可选顺子。兼容只有一种吃法的旧按钮。 */
export function claimOptions(state, seat) {
  if (state?.pending?.kind !== 'claim' || state.pending.actor !== seat) return [];
  const tile = state.pending.tile;
  return claimChoices(state, seat).flatMap(choice => {
    if (choice !== 'chi') return [{ choice }];
    const combos = canChiCombos(state.players[seat].hand, tile);
    if (combos.length === 1) return [{ choice }];
    return combos.map(parts => ({
      choice, combo: parts.join(','),
      sequence: sortHand([...parts, tile]).map(code => code[0]).join('') + SUIT_LABEL[tileSuit(tile)],
    }));
  });
}

function finishClaim(state) {
  const pending = state.pending;
  state.pending = null;
  state.turn = nextActiveSeat(state, pending.by);
  drawTile(state, state.turn, false);
}

function startClaimWindow(state, tile, by) {
  const { hu, other } = collectClaimants(state, tile, by);
  const order = [...hu, ...other];
  state.lastDiscard = { tile, by, at: state.players.length };
  state.drew = false;
  state.lastDrawn = null;
  if (!order.length) {
    state.turn = nextActiveSeat(state, by);
    drawTile(state, state.turn, false);
    return;
  }
  state.pending = {
    kind: 'claim', actor: order[0], tile, by, order,
    huOrder: hu, claimOrder: other,
    stage: hu.length ? 'hu' : 'claim', index: 0,
    deferred: {}, fromDiscard: true,
  };
}

/**
 * 兑现当前顺序位置上的暂存响应（碰/杠/吃）。
 * MJ03 复测：只有轮到该玩家时才兑现，不能因为后面有人暂存了吃牌，
 * 就越过前面尚未响应的碰/杠。
 */
function resolveDeferred(state) {
  const pending = state.pending;
  if (!pending || pending.stage !== 'claim') return false;
  const seat = pending.claimOrder[pending.index];
  if (seat == null || !pending.deferred[seat]) return false;
  const deferred = pending.deferred[seat];
  delete pending.deferred[seat];
  applyClaimChoice(state, deferred);
  return true;
}

function advanceClaim(state) {
  const pending = state.pending;
  const list = pending.stage === 'hu' ? pending.huOrder : pending.claimOrder;
  const nextIndex = pending.index + 1;
  if (nextIndex < list.length) {
    state.pending = { ...pending, actor: list[nextIndex], index: nextIndex };
    resolveDeferred(state);
    return;
  }
  if (pending.stage === 'hu') {
    // 胡牌响应已收齐，转入碰/杠/吃。按 claimOrder 逐位兑现暂存意向：
    // 排在前面的碰/杠先于后面暂存的吃结算，不会被跳过。
    const next = { ...pending, stage: 'claim', index: 0, actor: pending.claimOrder[0] ?? null };
    state.pending = next;
    if (!pending.claimOrder.length) { finishClaim(state); return; }
    resolveDeferred(state);
    return;
  }
  finishClaim(state);
}

/* ------------------------- 和牌结算 ------------------------- */

function settleWin(state, seat, { selfDraw, fromSeat, winTile, gangDraw = false }) {
  const player = playerOf(state, seat);
  const lastTile = state.wall.length === 0;
  const fans = scoring(state, seat, { selfDraw, gangDraw, lastTile, winTile });
  const fan = fanTotal(fans);
  state.result = {
    type: 'win', seat, winner: player.name, selfDraw, from: fromSeat == null ? null : state.players[fromSeat].name,
    winTile, fans, fan, mode: state.mode,
  };
  player.won = true;
  // 血战口径：已胡牌退桌的玩家不再参与后续结算（见交付说明「规则口径」）。
  const payers = selfDraw
    ? state.players.filter((p) => p.seat !== seat && !p.won)
    : [];
  if (selfDraw) {
    for (const other of payers) other.score -= fan;
    player.score += fan * payers.length;
  } else if (fromSeat != null && state.players[fromSeat] && !state.players[fromSeat].won) {
    state.players[fromSeat].score -= fan;
    player.score += fan;
  }
  log(state, `${player.name}${selfDraw ? '自摸' : '和牌'}！${fan} 番。`, 'win');

  if (!MODES[state.mode].bloodBattle) {
    state.phase = 'over';
    state.pending = null;
    return;
  }
  // 血战到底：和牌者退桌，其余玩家继续，直到只剩一家。
  state.pending = null;
  const remaining = state.players.filter((p) => !p.won);
  if (remaining.length <= 1) {
    state.phase = 'over';
    return;
  }
  state.turn = nextActiveSeat(state, seat);
  if (!drawTile(state, state.turn, false)) return;
}

/** 血战刮风下雨：杠牌即时结算。 */
function settleGang(state, seat, kind, fromSeat = null) {
  const rates = GANG_SETTLE;
  const fan = kind === 'angang' ? rates.anGang : kind === 'bugang' ? rates.buGang : rates.mingGang;
  if (state.mode !== 'xuecan') return;
  const gainer = state.players[seat];
  if (kind === 'gang' && fromSeat != null && state.players[fromSeat]) {
    state.players[fromSeat].score -= fan;
    gainer.score += fan;
    log(state, `${gainer.name}明杠，${state.players[fromSeat].name}付 ${fan} 番（刮风）。`);
    return;
  }
  // 血战口径：退桌玩家不再付杠分
  const payers = state.players.filter((p) => p.seat !== seat && !p.won);
  for (const other of payers) other.score -= fan;
  gainer.score += fan * payers.length;
  log(state, `${gainer.name}${kind === 'angang' ? '暗杠（下雨）' : '补杠'}，${payers.length} 家各付 ${fan} 番。`);
}

/* ------------------------- 动作分发 ------------------------- */

/** 处理一次响应。胡与碰杠吃分阶段，避免后者抢在尚未询问的胡牌之前结算。 */
function applyClaimChoice(state, action) {
  const pending = state.pending;
  const seat = pending.actor;
  const choice = String(action.choice || 'pass');
  const tile = pending.tile;
  const player = playerOf(state, seat);

  if (choice === 'pass') { advanceClaim(state); return ok(state); }
  if (missingTile(state, player, tile)) return reject(state, '不能响应缺门牌。');

  if (choice === 'hu') {
    if (pending.stage !== 'hu') return reject(state, '胡牌响应阶段已结束。');
    if (!canWin(state, seat, tile)) return reject(state, '当前牌型不能和牌。');
    state.pending = null;
    settleWin(state, seat, { selfDraw: false, fromSeat: pending.by, winTile: tile });
    return ok(state);
  }

  if (choice !== 'peng' && choice !== 'gang' && choice !== 'chi') return reject(state, '未知的响应方式。');
  let picked;
  if (choice === 'chi') {
    if (!MODES[state.mode].canChi) return reject(state, '血战到底不能吃牌。');
    if (seat !== (pending.by + 1) % state.players.length) return reject(state, '只有下家可以吃牌。');
    const combos = canChiCombos(player.hand, tile);
    // 显式指定的顺子失效时不能改吃另一组。暂存响应前也要先验证。
    picked = action.combo == null ? combos[0] : combos.find(parts => parts.join(',') === String(action.combo));
    if (!picked) return reject(state, '这组牌无法吃，请重新选择。');
  }
  // MJ03：胡牌响应尚未收齐时点碰/杠/吃，只记意向（视作放弃胡），
  // 等所有胡牌响应结束后再按「碰杠 > 吃」优先级自动兑现。
  if (pending.stage === 'hu') {
    if (!claimChoices(state, seat).includes(choice)) return reject(state, '这张牌无法响应。');
    pending.deferred[seat] = { choice, combo: action.combo };
    advanceClaim(state);
    return ok(state);
  }

  if (choice === 'peng' || choice === 'gang') {
    const have = player.hand.filter((t) => t === tile).length;
    const need = choice === 'peng' ? 2 : 3;
    if (have < need) return reject(state, `手中${tile}不足 ${need} 张。`);
    for (let i = 0; i < need; i += 1) player.hand.splice(player.hand.indexOf(tile), 1);
    player.melds.push({ type: choice === 'peng' ? 'peng' : 'gang', tiles: choice === 'peng' ? [tile, tile, tile] : [tile, tile, tile, tile], from: pending.by });
    player.hand = sortHand(player.hand);
    player.handCount = player.hand.length;
    state.lastDiscard = null;
    state.pending = null;
    state.turn = seat;
    state.drew = true;
    if (choice === 'gang') {
      settleGang(state, seat, 'gang', pending.by);
      drawTile(state, seat, true);
    } else {
      log(state, `${player.name}碰 ${tile}。`);
    }
    return ok(state);
  }

  for (const part of picked) player.hand.splice(player.hand.indexOf(part), 1);
  player.melds.push({ type: 'chi', tiles: sortHand([...picked, tile]), from: pending.by });
  player.hand = sortHand(player.hand);
  player.handCount = player.hand.length;
  state.lastDiscard = null;
  state.pending = null;
  state.turn = seat;
  state.drew = true;
  log(state, `${player.name}吃 ${tile}。`);
  return ok(state);
}

export function applyAction(state, action) {
  if (!state || state.phase !== 'playing') return reject(state, '牌局已结束。');
  const type = String(action?.type || '');

  if (type === 'missing') {
    if (state.pending?.kind !== 'missing') return reject(state, '现在不是定缺阶段。');
    const seat = state.pending.actor;
    const suit = String(action.suit || '');
    if (!['m', 'p', 's'].includes(suit)) return reject(state, '请选择万、条或筒中的一门。');
    state.players[seat].missing = suit;
    // MJ07：投影把他人 missing 显示为「已定缺」，公共日志也不能写出具体花色。
    // 玩家自己的缺门在手牌区「缺 X」处显示。
    log(state, `${state.players[seat].name}已定缺。`);
    const next = state.pending.order.find((s) => !state.players[s].missing);
    if (next == null) {
      state.pending = null;
      drawTile(state, state.dealer, false);
    } else {
      state.pending = { ...state.pending, actor: next };
    }
    return ok(state);
  }

  if (type === 'draw') {
    if (state.pending) return reject(state, '请先处理当前提示。');
    if (state.drew) return reject(state, '你已经摸过牌了，请先出牌。');
    const seat = Number(action.seat ?? state.turn);
    if (seat !== state.turn) return reject(state, '还没轮到你摸牌。');
    if (!drawTile(state, seat, false)) return ok(state);
    return ok(state);
  }

  if (type === 'discard') {
    if (state.pending) return reject(state, '请先处理当前提示。');
    if (!state.drew) return reject(state, '请先摸牌再出牌。');
    const seat = Number(action.seat ?? state.turn);
    if (seat !== state.turn) return reject(state, '还没轮到你出牌。');
    const tile = String(action.tile || '');
    const player = playerOf(state, seat);
    const index = player.hand.indexOf(tile);
    if (index < 0) return reject(state, '手里没有这张牌。');
    if (state.mode === 'xuecan' && player.missing) {
      const hasMissing = player.hand.some((t) => tileSuit(t) === player.missing);
      if (hasMissing && tileSuit(tile) !== player.missing) {
        return reject(state, '请先打完缺门牌。');
      }
    }
    player.hand.splice(index, 1);
    player.hand = sortHand(player.hand);
    player.handCount = player.hand.length;
    log(state, `${player.name}打出 ${tile}。`);
    startClaimWindow(state, tile, seat);
    return ok(state);
  }

  if (type === 'claim') {
    if (state.pending?.kind !== 'claim') return reject(state, '现在没有可响应的出牌。');
    return applyClaimChoice(state, action);
  }

  if (type === 'hu') {
    if (state.pending) return reject(state, '请先处理当前提示。');
    const seat = Number(action.seat ?? state.turn);
    if (!canSelfDraw(state, seat)) return reject(state, '只有自己摸到和牌时才能自摸。');
    const winTile = state.lastDrawn.tile;
    settleWin(state, seat, { selfDraw: true, fromSeat: null, winTile, gangDraw: Boolean(state.gangDraw) });
    return ok(state);
  }

  if (type === 'gang') {
    if (state.pending) return reject(state, '请先处理当前提示。');
    if (!state.drew) return reject(state, '摸牌后才能开杠。');
    const seat = Number(action.seat ?? state.turn);
    const tile = String(action.tile || '');
    if (!gangChoices(state, seat).includes(tile)) return reject(state, '没有可开杠的牌。');
    const player = playerOf(state, seat);
    const meld = player.melds.find((m) => m.type === 'peng' && m.tiles[0] === tile);
    if (!meld) {
      for (let i = 0; i < 4; i += 1) player.hand.splice(player.hand.indexOf(tile), 1);
      player.melds.push({ type: 'angang', tiles: [tile, tile, tile, tile], from: seat });
      settleGang(state, seat, 'angang');
    } else {
      player.hand.splice(player.hand.indexOf(tile), 1);
      meld.type = 'bugang';
      meld.tiles = [tile, tile, tile, tile];
      settleGang(state, seat, 'bugang');
    }
    player.hand = sortHand(player.hand);
    player.handCount = player.hand.length;
    state.lastDiscard = null;
    if (drawTile(state, seat, true)) state.drew = true;
    return ok(state);
  }

  return reject(state, '未知动作。');
}

/** 单机局的 0 号位由真人操作，其余三家按相同的响应与自摸条件推进。 */
export function aiAction(state) {
  const seat = actorSeat(state);
  if (state.phase !== 'playing' || seat === 0) return null;
  if (state.pending?.kind === 'missing') return { type: 'missing', suit: 'm' };
  if (state.pending?.kind === 'claim') {
    return { type: 'claim', choice: claimChoices(state, seat).includes('hu') ? 'hu' : 'pass' };
  }
  if (!state.drew) return { type: 'draw', seat };
  if (canSelfDraw(state, seat)) return { type: 'hu', seat };
  const player = state.players[seat];
  if (!player.hand.length) return null;
  const tile = player.hand.find(t => missingTile(state, player, t)) || player.hand.at(-1);
  return { type: 'discard', seat, tile };
}

/** 给某座位使用的投影：隐藏他人手牌、牌墙内容与定缺。 */
export function project(state, seat = 0) {
  if (!state) return null;
  // 明确列出可见信息。响应队列和暂存意向都可能揭示他人牌型，不向浏览器发送。
  const me = Number(seat);
  const p = state.pending;
  const pending = !p ? null : p.kind === 'missing'
    ? { kind: p.kind, actor: p.actor }
    : { kind: p.kind, actor: p.actor, by: p.by, tile: p.tile, stage: p.stage };
  return {
    version: state.version, mode: state.mode, modeName: state.modeName, phase: state.phase,
    round: state.round, turn: state.turn, dealer: state.dealer, drew: state.drew,
    rngState: null, wall: [], wallCount: state.wall.length, pending,
    lastDiscard: state.lastDiscard && { ...state.lastDiscard },
    lastDrawn: state.lastDrawn?.seat === me ? { ...state.lastDrawn } : null,
    players: state.players.map((player, i) => ({
      id: player.id, seat: i, name: player.name, score: player.score, won: player.won,
      hand: i === me ? player.hand.slice() : [],
      handCount: player.hand.length,
      melds: player.melds.map(m => ({ type: m.type, from: m.from, tiles: m.tiles.slice() })),
      missing: i === me ? player.missing : player.missing ? '已定缺' : null,
    })),
    result: state.result ? structuredClone(state.result) : null,
    log: state.log.map(entry => ({ ...entry })),
  };
}
