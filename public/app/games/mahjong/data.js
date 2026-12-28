/* ==========================================================================
   麻将 · 双模式 —— 单一事实源
   - 支持「推倒胡（广东简化番）」与「四川血战到底」两种玩法，玩家可选。
   - 牌张用短码：数牌 1m..9m（万）/ 1p..9p（筒）/ 1s..9s（条）；
     字牌 E/S/W/N/Z/F/B＝东南西北中发白。
   - 本文件只放数据与纯查询函数，不含规则判定（判定在 engine.js）。
   ========================================================================== */

export const SUIT_LABEL = { m: '万', p: '筒', s: '条', z: '字' };
export const HONOR_LABEL = { E: '东', S: '南', W: '西', N: '北', Z: '中', F: '发', B: '白' };
export const HONORS = ['E', 'S', 'W', 'N', 'Z', 'F', 'B'];
export const NUMBER_SUITS = ['m', 'p', 's'];
const CN_NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];

/** 推倒胡用 136 张（含字牌）；血战到底用 108 张（仅万条筒）。 */
function buildTiles(includeHonors) {
  const list = [];
  for (const suit of NUMBER_SUITS) {
    for (let n = 1; n <= 9; n += 1) {
      for (let copy = 0; copy < 4; copy += 1) list.push(`${n}${suit}`);
    }
  }
  if (includeHonors) {
    for (const honor of HONORS) {
      for (let copy = 0; copy < 4; copy += 1) list.push(honor);
    }
  }
  return list;
}

export const TILES_ALL = buildTiles(true);
export const TILES_NUMBER = buildTiles(false);

export function tileLabel(tile) {
  const code = String(tile || '');
  const match = /^([1-9])([mps])$/.exec(code);
  if (match) return `${CN_NUM[Number(match[1]) - 1]}${SUIT_LABEL[match[2]]}`;
  return HONOR_LABEL[code] || code;
}

export function tileSuit(tile) {
  const code = String(tile || '');
  const match = /^[1-9]([mps])$/.exec(code);
  if (match) return match[1];
  return 'z';
}

export function isHonor(tile) { return tileSuit(tile) === 'z'; }

/** 用于排序与胡牌拆解的键：花色序 + 数字 + 字牌序（数字必须补零，避免 10 与 1 错位）。 */
export function tileSortKey(tile) {
  const code = String(tile || '');
  const match = /^([1-9])([mps])$/.exec(code);
  // MJ01：原写 'mps'.indexOf(match[1])（数字），恒为 -1，导致同花色数字不排序。
  if (match) return `${'mps'.indexOf(match[2])}|${String(match[1]).padStart(2, '0')}`;
  return `3|${String(HONORS.indexOf(code)).padStart(2, '0')}`;
}

export const MODES = {
  tuodao: {
    id: 'tuodao',
    name: '推倒胡',
    fullName: '推倒胡（广东简化番）',
    desc: '136 张含字牌，可吃碰杠胡；牌型成型即可和，常见番种加分。上手快、节奏轻。',
    tileSet: 'all',
    tileCount: 136,
    canChi: true,
    needMissing: false,
    bloodBattle: false,
    fourCopiesWin: false,
    note: '推倒胡按「4 面子 + 1 将」或七小对判定，不设 8 番起和门槛。',
  },
  xuecan: {
    id: 'xuecan',
    name: '血战到底',
    fullName: '四川血战到底',
    desc: '108 张无字牌；开局定缺、不能吃，缺门未净不能和；一家和牌后继续血战，刮风下雨即时结算。',
    tileSet: 'number',
    tileCount: 108,
    canChi: false,
    needMissing: true,
    bloodBattle: true,
    fourCopiesWin: true,
    note: '定缺＝选一门花色，摸到须打掉，缺门未净不得和牌。',
  },
};

export const MODE_LIST = [MODES.tuodao, MODES.xuecan];

/** 推倒胡常见番种（广东简化口径，非国标 81 番）。 */
export const FAN_TUODAO = [
  { id: 'pinghu', name: '平胡', fan: 1, desc: '基本牌型成型即可和，无其他番。' },
  { id: 'menqian', name: '门前清', fan: 1, desc: '没有吃、碰、明杠；暗杠不破门清。' },
  { id: 'zimo', name: '自摸', fan: 1, desc: '自己摸牌成和，而非点炮。' },
  { id: 'pengpeng', name: '碰碰胡', fan: 2, desc: '四个刻子（或杠）+ 一对将。' },
  { id: 'hunyise', name: '混一色', fan: 2, desc: '全副牌由一种数牌花色加字牌组成。' },
  { id: 'qingyise', name: '清一色', fan: 4, desc: '全副牌只有一种数牌花色，无字牌。' },
  { id: 'qixiaodui', name: '七小对', fan: 4, desc: '七个对子组成的和牌。' },
  { id: 'gangshang', name: '杠上开花', fan: 1, desc: '开杠后补摸的那张牌直接成和。' },
  { id: 'haidi', name: '海底捞月', fan: 1, desc: '摸到牌墙最后一张牌成和。' },
];

/** 血战到底番种（简化口径，配合刮风下雨）。 */
export const FAN_XUECAN = [
  { id: 'pinghu', name: '平胡', fan: 1, desc: '基本牌型，定缺已净。' },
  { id: 'pengpeng', name: '对对胡', fan: 2, desc: '四个刻子（或杠）+ 一对将。' },
  { id: 'qingyise', name: '清一色', fan: 4, desc: '全副牌只有一种花色。' },
  { id: 'qidui', name: '七对', fan: 2, desc: '七个对子。' },
  { id: 'zimo', name: '自摸', fan: 1, desc: '自己摸牌成和。' },
  { id: 'gangshang', name: '杠上开花', fan: 1, desc: '开杠补摸成和。' },
];

/** 刮风下雨：血战到底杠牌即时结算，单位「番」。 */
export const GANG_SETTLE = {
  mingGang: 1,   // 明杠：点杠者独付 1 番
  anGang: 2,     // 暗杠：三家各付 2 番
  buGang: 1,     // 补杠：三家各付 1 番
};

export const PLAYER_COUNT = 4;
export const INITIAL_HAND = 13;
export const RULES = {
  players: PLAYER_COUNT,
  initialHand: INITIAL_HAND,
  modes: MODE_LIST,
};

/* --------------------------------------------------------------------------
   牌面雪碧图索引
   - 本版使用 scripts/build-mahjong-art.mjs 绘制的 34 种矢量牌面。
   - 布局 10 列 × 4 行：万 / 筒 / 条 / 字（东南西北中发白），与 faces.svg 一一对应。
   - 返回 { col, row } 供 CSS 变量 --mj-col / --mj-row 定位；未知牌返回 null（回退到文字）。
   -------------------------------------------------------------------------- */
const FACE_ROWS = ['m', 'p', 's'];
const HONOR_ORDER = ['E', 'S', 'W', 'N', 'Z', 'F', 'B'];

export function tileFaceCell(tile) {
  const code = String(tile || '');
  const match = /^([1-9])([mps])$/.exec(code);
  if (match) {
    const row = FACE_ROWS.indexOf(match[2]);
    if (row < 0) return null;
    return { col: Number(match[1]) - 1, row };
  }
  const honor = HONOR_ORDER.indexOf(code);
  if (honor >= 0) return { col: honor, row: 3 };
  return null;
}
