/* ==========================================================================
   博爱之城 · 三献行动 —— 纯函数规则引擎
   - 浏览器与服务端共用同一份规则；服务端房间负责权威掷骰与答案判定。
   - 所有随机性来自 state.rngState（LCG），可复现、可序列化。
   - pending 只存可序列化描述，绝不存函数；project() 隐藏答案与牌堆内容。
   ========================================================================== */
import {
  BOARD, BOARD_SIZE, SPECIAL_INDEX, QUESTIONS, QUESTION_BY_ID,
  EVENT_CARDS, EVENT_BY_ID, FACILITY_CARDS, FACILITY_BY_ID, RULES,
} from './data.js';

export { RULES, BOARD, BOARD_SIZE };

const clone = (value) => JSON.parse(JSON.stringify(value));
const idxOf = (name) => SPECIAL_INDEX[name] ?? 0;
const START = idxOf('博爱之家');
const JS_RED = idxOf('江苏省红十字会');
const NJ_RED = idxOf('南京市红十字会');
const VOLUNTEER = idxOf('志愿者小屋');
const EXHIBIT = idxOf('三献展台');
const NJU = idxOf('南大红会');

const GROUP_CATEGORY = {
  '无偿献血': '无偿献血',
  '造血干细胞捐献': '造血',
  '遗体与器官捐献': '遗体器官',
};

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

function drawFrom(state, pile) {
  if (!state.decks[pile]?.length) return null;
  return state.decks[pile].shift();
}

function log(state, text, tone = '') {
  state.log.push({ round: state.round, turn: state.turn, text, tone });
  if (state.log.length > 240) state.log.shift();
}

function reject(state, message) {
  return { state, error: message };
}

function ok(state, message) {
  checkEnd(state);
  // 复测 4.1：答题/选择达成终局时清除残留弹窗，让终局画面接管界面。
  // 否则「继续」会被 phase==='over' 拒绝，弹窗永远关不掉。
  if (state.phase === 'over') state.pending = null;
  if (message) log(state, message);
  return { state, error: null };
}

function playerOf(state, id) {
  return state.players.find((p) => p.id === id) || null;
}

function current(state) {
  return playerOf(state, `p${state.turn}`);
}

function answerIndex(answer) {
  const match = /^([A-D])/i.exec(String(answer || '').trim());
  return match ? match[1].toUpperCase().charCodeAt(0) - 65 : -1;
}

function answerable(list) {
  // 保留待核原文及备注，设施、挑战、展台及回退池均不抽取。
  return list.filter((q) => q && !['BT-01-004', 'BT-01-017'].includes(q.id) && String(q.answer || '').trim());
}

function categoryQuestions(pattern) {
  return answerable(QUESTIONS.filter((q) => pattern.test(q.sheet) || pattern.test(q.category)));
}

function pickQuestion(state, kind, group = '') {
  let pool;
  if (kind === 'nju') pool = categoryQuestions(/南大红会/);
  else if (kind === 'facility') {
    const cat = GROUP_CATEGORY[group] || '';
    pool = answerable(QUESTIONS.filter((q) => q.category.includes(cat) && q.sheet.startsWith('博爱挑战')));
    if (!pool.length) pool = categoryQuestions(/博爱挑战/);
  } else pool = categoryQuestions(/博爱挑战/);
  if (!pool.length) pool = answerable(QUESTIONS);
  const id = pool[Math.floor(nextRandom(state) * pool.length)]?.id;
  return id ? QUESTION_BY_ID[id] : null;
}

function makePendingQuiz(state, { actor, responder, kind, question, purpose = {}, extra = {} }) {
  if (!question) return null;
  const single = question.kind === 'single';
  return {
    kind: 'quiz',
    actor,
    responder: responder || actor,
    title: extra.title || '博爱挑战',
    body: question.question,
    questionId: question.id,
    questionKind: question.kind,
    category: question.category,
    options: single
      ? question.options.map((text, i) => ({ id: String(i), label: text }))
      : [{ id: 'correct', label: '我答对了' }, { id: 'wrong', label: '我答错了' }],
    purpose,
    hint: single ? '选择答案后由系统判定。' : '简答题由作答者自评；提交后会公布参考答案。',
    note: question.notes || '',
  };
}

function makeInfo(state, { actor, title, body, tone = '', after = null }) {
  return { kind: 'info', actor, title, body, tone, after };
}

function makeChoice(state, { actor, title, body, options, purpose = {} }) {
  return { kind: 'choice', actor, title, body, options, purpose };
}

function makePromote(state, { actor, title, body, candidates, purpose = {} }) {
  return { kind: 'promote', actor, title, body, candidates, purpose };
}

function makeTarget(state, { actor, title, body, purpose = {} }) {
  return { kind: 'target', actor, title, body, purpose };
}

// 以引擎里实际发生的顺序记账。同回合的连掷、答题和后续救济共用一张账单。
const BILL_LIMIT = 80;

function record(state, type, player, details) {
  const bill = state.bills?.[0];
  if (!bill || bill.complete) return;
  const seq = state.actionSeq;
  const id = `${seq}.${bill.events.length + 1}`;
  bill.events.push({ id, seq, type, seat: player.seat, ...details });
}

function addLove(state, player, amount, reason) {
  // BOAI-14：爱心值不得为负。扣分先把余额压到 0，再由归零救济统一处理。
  const before = player.love;
  player.love = Math.max(0, before + amount);
  const delta = player.love - before;
  record(state, amount < 0 ? 'charge' : 'reward', player, { reason, before, delta, after: player.love });
  return delta;
}

function transferLove(state, from, to, amount, reason) {
  const paid = Math.min(from.love, amount);
  addLove(state, from, -paid, `${reason} · 付给 ${to.seat + 1} 号`);
  addLove(state, to, paid, `${reason} · 收自 ${from.seat + 1} 号`);
  return paid;
}

function titleOf(player) {
  return player.title || '';
}

function setWinner(state, player, type, reason) {
  if (state.winners.some((w) => w.id === player.id)) return;
  state.winners.push({ id: player.id, name: player.name, type, reason });
  state.winner = player.id;
  state.winnerType = type;
  state.winReason = reason;
  log(state, `${player.name} 以「${type}」获胜：${reason}`, 'win');
}

function checkEnd(state) {
  const heroes = state.players.filter((p) => p.love >= RULES.winLove && !p.retired);
  for (const p of heroes) setWinner(state, p, '热血英雄', `爱心值达到 ${RULES.winLove}`);
  const allFacilities = BOARD.filter((t) => t.kind === 'facility');
  let hasGuardian = false;
  if (allFacilities.every((t) => state.facilities[t.index]?.level === 'formal')) {
    const ranked = state.players.slice().sort((a, b) => formalCount(state, b.id) - formalCount(state, a.id));
    if (ranked[0] && formalCount(state, ranked[0].id) > 0) {
      setWinner(state, ranked[0], '热血守护', '全部设施均有正式志愿者，且本人正式志愿者最多');
      hasGuardian = true;
    }
  }
  const need = Math.ceil(state.players.length * RULES.winShare);
  // BOAI-01/03：以「累计胜者」判定终局，首位热血英雄不提前结束对局；
  // 胜者即使跌回 30 点以下，其胜者身份仍保留在 winners 中。
  // BOAI-04：热血守护为独立胜利条件，产生即触发终局（两类条件的终止顺序待拍板）。
  if (hasGuardian || state.winners.length >= need) state.phase = 'over';
}

function formalCount(state, playerId) {
  return Object.values(state.facilities).filter((f) => f.owner === playerId && f.level === 'formal').length;
}

function traineeCount(state, playerId) {
  return Object.values(state.facilities).filter((f) => f.owner === playerId && f.level === 'trainee').length;
}

function hasService(player, group) {
  return Boolean(player.services?.[group]);
}

function allTypesServed(player) {
  return ['无偿献血', '造血干细胞捐献', '遗体与器官捐献'].every((g) => hasService(player, g));
}

function allTypesFormal(state, playerId) {
  return ['无偿献血', '造血干细胞捐献', '遗体与器官捐献'].every((g) =>
    BOARD.some((t) => t.kind === 'facility' && t.group === g && state.facilities[t.index]?.owner === playerId && state.facilities[t.index]?.level === 'formal'));
}

function moveTo(state, player, targetIndex, { collectStart = true, reason = '前进' } = {}) {
  const from = player.position;
  const steps = (targetIndex - from + BOARD_SIZE) % BOARD_SIZE;
  // BOAI-08：终点恰好停在起点时，奖励由 resolveTile(start) 统一发放，
  // moveTo 不再重复计一次「经过」，否则普通掷骰停起点会 +2。
  const landingOnStart = targetIndex % BOARD_SIZE === 0;
  let crossed = false;
  for (let i = 1; i <= steps; i += 1) {
    if ((from + i) % BOARD_SIZE === 0) crossed = true;
  }
  player.position = targetIndex % BOARD_SIZE;
  record(state, 'move', player, { from, to: player.position, steps, jump: !collectStart, reason });
  if (collectStart && crossed && !landingOnStart) {
    addLove(state, player, 1, '经过博爱之家');
    log(state, `${player.name} 经过博爱之家，获得 1 点爱心值。`);
  }
  return crossed && !landingOnStart;
}

function advance(state, player, steps) {
  return moveTo(state, player, player.position + steps);
}

function nearestSpecial(targetIndex) {
  for (let i = 1; i <= BOARD_SIZE; i += 1) {
    const index = (targetIndex + i) % BOARD_SIZE;
    const tile = BOARD[index];
    if (tile.kind === 'special' || tile.kind === 'start') return index;
  }
  return targetIndex;
}

/* -------------------------------------------------------------------------- */
/* 格子结算                                                                    */
/* -------------------------------------------------------------------------- */
function resolveTile(state, player, tileIndex, { trigger = true } = {}) {
  const tile = BOARD[tileIndex];
  if (!tile || !trigger) return null;
  if (tile.kind === 'start') {
    addLove(state, player, 1, '停在博爱之家');
    log(state, `${player.name} 停留在博爱之家，获得 1 点爱心值。`);
    return null;
  }
  if (tile.kind === 'facility') return resolveFacility(state, player, tile);
  if (tile.kind === 'event') return resolveEventTile(state, player, tile);
  return resolveSpecial(state, player, tile);
}

function resolveFacility(state, player, tile) {
  const rec = state.facilities[tile.index];
  const cost = tile.cost;
  if (!rec.owner) {
    // BOAI-14 复测：首次进设施付费也必须钳制到 0，不能出现负余额。
    const paid = Math.min(player.love, cost);
    addLove(state, player, -cost, '首访服务费');
    rec.owner = player.id;
    rec.level = 'trainee';
    rec.visits[player.id] = 1;
    rec.totalVisits = 1;
    player.services[tile.group] = true;
    log(state, `${player.name} 首次来到${tile.name}，支付 ${paid} 点爱心值，成为见习志愿者。`);
    const q = pickQuestion(state, 'facility', tile.group);
    return makePendingQuiz(state, {
      actor: player.id, kind: 'facility', question: q,
      title: '志愿服务问答',
      purpose: { type: 'facilityRefund', tile: tile.index, amount: paid },
      extra: { title: `${tile.name} · 志愿服务` },
    });
  }
  if (rec.owner === player.id) {
    rec.visits[player.id] = (rec.visits[player.id] || 0) + 1;
    rec.totalVisits += 1;
    if (rec.level === 'trainee' && rec.visits[player.id] >= 2) {
      rec.level = 'formal';
      addLove(state, player, cost, '转正奖励');
      log(state, `${player.name} 第二次服务${tile.name}，升级为正式志愿者并收获 ${cost} 点爱心值。`, 'win');
    } else if (rec.level === 'formal') {
      addLove(state, player, cost, '正式服务奖励');
      log(state, `${player.name} 作为${tile.name}的正式志愿者，收获 ${cost} 点爱心值。`);
    } else {
      log(state, `${player.name} 再次服务${tile.name}，尚未满足转正条件。`);
    }
    player.services[tile.group] = true;
    return null;
  }
  const owner = playerOf(state, rec.owner);
  const paid = transferLove(state, player, owner, cost, '设施服务费');
  rec.visits[player.id] = (rec.visits[player.id] || 0) + 1;
  rec.totalVisits += 1;
  log(state, `${player.name} 停留${tile.name}，向${owner?.name || '原志愿者'}支付 ${paid} 点爱心值。`);
  // BOAI-09：首次到此只付款、原见习身份不变；来访者第二次停留且原见习者
  // 尚未转正时，才允许「抢先转正」。
  if (rec.level === 'trainee' && (rec.visits[player.id] || 0) >= 2 && (rec.visits[rec.owner] || 0) < 2) {
    rec.owner = player.id;
    rec.level = 'formal';
    player.services[tile.group] = true;
    record(state, 'status', player, { reason: '先于原见习志愿者转正' });
    log(state, `${player.name} 先于见习志愿者再次到此，直接成为正式志愿者。`, 'win');
  }
  return null;
}

function resolveEventTile(state, player, tile) {
  if (tile.deck === 'challenge') {
    return makeChoice(state, {
      actor: player.id,
      title: '博爱挑战',
      body: '答对奖励 1 点爱心值，答错扣除 2 点；也可以支付 1 点爱心值直接放弃。',
      options: [
        { id: 'pay', label: '支付 1 点放弃' },
        { id: 'answer', label: '接受挑战' },
      ],
      purpose: { type: 'challengeEntry' },
    });
  }
  const id = drawFrom(state, 'events') || EVENT_CARDS[Math.floor(nextRandom(state) * EVENT_CARDS.length)].id;
  const card = EVENT_BY_ID[id];
  if (!card) return null;
  // BOAI-17：每完成一次热血事件计 1，累计 10 次授予「南小红」。
  player.eventCount += 1;
  grantTitle(state, player);
  state.lastEventCard = { id: card.id, name: card.name, text: `${card.description}。${card.effect}` };
  log(state, `${player.name} 抽取热血事件「${card.name}」：${card.effect}`);
  record(state, 'event', player, { card: state.lastEventCard });
  return applyEventCard(state, player, card);
}

function applyEventCard(state, player, card) {
  const id = card.id;
  const gain = (n) => addLove(state, player, n, card.name);
  // BOAI-14 复测：热血事件的扣款同样走钳制，避免负余额。
  const lose = (n) => { addLove(state, player, -n, card.name); };
  const skip = (n = 1) => { player.skippedTurns += n; };
  const go = (name, trigger) => {
    moveTo(state, player, idxOf(name), { collectStart: false, reason: '事件转移' });
    log(state, `${player.name} 移动到${name}${trigger ? '并触发效果' : '（不触发效果）'}。`);
    if (!trigger) return null;
    return resolveTile(state, player, player.position);
  };
  switch (id) {
    case 'EV-001': gain(1); break;
    case 'EV-002': if (hasService(player, '无偿献血')) gain(1); break;
    case 'EV-003': gain(1); player.extraTurns += 1; break;
    case 'EV-004': if (player.love > 20) player.extraSteps += 2; break;
    case 'EV-005': gain(1); break;
    case 'EV-006': skip(1); break;
    case 'EV-007': lose(1); break;
    case 'EV-008': lose(2); return go('南大红会', false);
    case 'EV-009': if (hasService(player, '造血干细胞捐献')) gain(1); break;
    case 'EV-010': gain(1); skip(1); break;
    case 'EV-011': {
      const candidates = BOARD.filter((t) => t.kind === 'facility' && state.facilities[t.index]?.owner === player.id && state.facilities[t.index]?.level === 'trainee').map((t) => t.index);
      if (!candidates.length) break;
      return makePromote(state, {
        actor: player.id, title: '神秘馈赠', body: '选择一处见习志愿者设施，升级为正式志愿者。', candidates,
        purpose: { type: 'promoteTrainee' },
      });
    }
    case 'EV-012': gain(2); break;
    case 'EV-013': return go('南大红会', true);
    case 'EV-014': lose(1); skip(1); break;
    case 'EV-015': skip(1); break;
    case 'EV-016': lose(1); return go('三献展台', true);
    case 'EV-017': if (allTypesFormal(state, player.id)) gain(3); break;
    case 'EV-018': if (allTypesServed(player)) gain(2); break;
    case 'EV-019': gain(1); break;
    case 'EV-020': if (hasService(player, '遗体与器官捐献')) gain(1); break;
    case 'EV-021': return go('博爱之家', true);
    case 'EV-022': lose(2); skip(1); break;
    case 'EV-023': lose(1); return go('志愿者小屋', true);
    case 'EV-024': lose(2); return go('博爱之家', false);
    default: break;
  }
  return null;
}

function resolveSpecial(state, player, tile) {
  if (tile.name === '志愿者小屋') {
    player.skippedTurns += 1;
    addLove(state, player, 1, '志愿服务培训 · 暂停一回合');
    log(state, `${player.name} 参加志愿服务培训，获得 1 点爱心值，暂停一回合。`);
    return null;
  }
  if (tile.name === '三献展台') {
    // 复测 4.1：只剩一名在场玩家时没有合法科普对象，直接跳过该格效果并
    // 正常结束回合，避免弹出无选项的目标选择框导致卡局。
    const others = state.players.filter((p) => !p.retired && p.id !== player.id);
    if (!others.length) {
      record(state, 'status', player, { reason: '没有其他在场玩家，跳过科普' });
      log(state, `${player.name} 停留三献展台，但已无其他在场玩家，跳过科普效果。`);
      return null;
    }
    return makeTarget(state, {
      actor: player.id, title: '三献展台', body: '选择一位玩家进行科普，由对方回答一题。',
      purpose: { type: 'exhibitTarget' },
    });
  }
  if (tile.name === '南大红会') {
    if (player.njuUses >= 2) {
      // BOAI-18：问答用尽后不再提问，但「南小红」称号的 2 点奖励照常发放。
      if (titleOf(player) === '南小红') {
        addLove(state, player, 2, '南小红称号奖励');
        log(state, `${player.name} 持「南小红」称号停留南大红会，获得 2 点爱心值。`, 'win');
      } else {
        record(state, 'status', player, { reason: '南大红会问答次数已用完' });
        log(state, `${player.name} 本局已两次触发南大红会，不再提问。`);
      }
      return null;
    }
    player.njuUses += 1;
    const q = pickQuestion(state, 'nju');
    return makePendingQuiz(state, {
      actor: player.id, kind: 'nju', question: q, title: '南大红会',
      purpose: { type: 'njuPromote' },
      extra: { title: '南大红会 · 三献问答' },
    });
  }
  if (tile.name === '江苏省红十字会') {
    addLove(state, player, 1, '省红会 · 下回合额外行动');
    player.extraTurns += 1;
    log(state, `${player.name} 停留江苏省红十字会，获得 1 点爱心值，下回合额外行动一次。`);
    return null;
  }
  if (tile.name === '南京市红十字会') {
    addLove(state, player, 1, '市红会 · 下回合加 3 格');
    player.extraSteps += 3;
    log(state, `${player.name} 停留南京市红十字会，获得 1 点爱心值，下回合额外前进三格。`);
    return null;
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/* 归零、称号与胜利                                                            */
/* -------------------------------------------------------------------------- */
function handleZero(state, player) {
  if (player.love > 0 || player.retired) return null;
  player.zeroCount += 1;
  log(state, `${player.name} 的爱心值归零（第 ${player.zeroCount} 次）。`, 'danger');
  if (player.zeroCount === 1) {
    moveTo(state, player, JS_RED, { collectStart: false, reason: '归零救济' });
    if (!player.relief.jiangsu) {
      player.relief.jiangsu = true;
      addLove(state, player, 3, '省红会救济');
      log(state, `${player.name} 领取江苏省红十字会救济金 3 点爱心值。`);
    }
  } else if (player.zeroCount === 2) {
    moveTo(state, player, NJ_RED, { collectStart: false, reason: '归零救济' });
    if (!player.relief.nanjing) {
      player.relief.nanjing = true;
      addLove(state, player, 1, '市红会救济');
      log(state, `${player.name} 领取南京市红十字会救济金 1 点爱心值。`);
    }
  } else {
    const formal = BOARD.filter((t) => t.kind === 'facility' && state.facilities[t.index]?.owner === player.id && state.facilities[t.index]?.level === 'formal');
    if (!formal.length) {
      player.retired = true;
      record(state, 'status', player, { reason: '无正式设施可折算，退场' });
      log(state, `${player.name} 已无正式志愿者设施，遗憾退出游戏。`, 'danger');
    } else {
      const points = formal.reduce((sum, t) => sum + Math.max(1, Math.ceil((t.cost || 1) * 0.5)), 0);
      addLove(state, player, points, '正式设施折算');
      // BOAI-15：折算后应释放所有权并清空访问记录，供他人重新做服务成为见习。
      for (const t of formal) {
        const rec = state.facilities[t.index];
        rec.owner = null;
        rec.level = 'trainee';
        rec.visits = {};
        rec.totalVisits = 0;
      }
      log(state, `${player.name} 将 ${formal.length} 处正式志愿者按 50% 折算，获得 ${points} 点爱心值。`, 'win');
    }
  }
  return makeInfo(state, {
    actor: player.id, title: '爱心值归零', tone: 'danger',
    body: player.retired ? '你已无正式志愿者设施，遗憾退出游戏。' : `当前爱心值：${player.love}。已按规则移动到相应红十字会。`,
  });
}

function grantTitle(state, player) {
  if (player.eventCount >= 10 && !player.title) {
    player.title = '南小红';
    record(state, 'status', player, { reason: '完成 10 次热血事件，获得「南小红」称号' });
    log(state, `${player.name} 完成 10 次热血事件，获得「南小红」称号。`, 'win');
  }
}

function afterTile(state, player) {
  checkEnd(state);
  if (state.phase === 'over') return null;
  return handleZero(state, player);
}

/** 行动顺序：启用开局排序时按公示顺序轮转，否则按座位顺序。 */
function turnOrder(state) {
  if (state.orderResult?.length === state.players.length) {
    const seats = state.orderResult.map((r) => Number(String(r.id).slice(1)));
    if (seats.every((s) => Number.isInteger(s) && s >= 0 && s < state.players.length)) return seats;
  }
  return state.players.map((_, i) => i);
}

function endTurnCleanup(state) {
  const player = current(state);
  if (!player) return;
  // 复测 4.1 / BOAI-07：严格按公示顺序轮转，绕回时才加轮。
  // 旧实现按座位 +1，并用 next<=previous 判加轮，导致公示顺序与轮次不符。
  const previous = state.turn;
  const order = turnOrder(state);
  const span = order.length;
  const again = player.immediateAgain && !player.retired;
  player.chainedRoll = false;
  let next = null;
  let wrapped = false;
  if (again) {
    next = previous; // 双点原地连动，仍属同一回合
  } else {
    const start = Math.max(0, order.indexOf(previous));
    for (let k = 1; k <= span * 2; k += 1) {
      if (start + k >= span) wrapped = true;
      const seat = order[(start + k) % span];
      if (!state.players[seat]?.retired) { next = seat; break; }
    }
  }
  player.immediateAgain = false;
  // BOAI-02：回合绝不落在已退出玩家身上；无人可用时直接终局。
  if (next === null || state.players[next]?.retired) {
    state.phase = 'over';
    checkEnd(state);
    return;
  }
  // BOAI-16：净收入口径——本回合结束爱心值未高于回合开始，累计一次。
  // 双点连动属于同一回合，不重复统计。
  if (!again) {
    if (player.turnStartLove !== undefined && player.love <= player.turnStartLove) player.noGainStreak += 1;
    else player.noGainStreak = 0;
    player.turnStartLove = undefined;
  }
  // 下次掷骰是否仍为同一回合的连动，决定 beginTurn() 是否消费延后效果。
  // 只剩一人在场时，轮转回本人也是新回合。
  state.immediateChain = again;
  state.turn = next;
  if (wrapped) state.round += 1;
  state.phase = state.phase === 'over' ? 'over' : 'roll';
  state.pending = null;
  state.lastRoll = null;
  checkEnd(state);
}

/** 玩家在自己回合开始时消费上一回合积累的暂停 / 额外行动。 */
function beginTurn(state) {
  const player = current(state);
  if (!player || player.retired) return null;
  player.turnStartLove = player.love;
  if (player.skippedTurns > 0) {
    player.skippedTurns -= 1;
    record(state, 'status', player, { reason: '暂停一回合' });
    log(state, `${player.name} 本回合暂停（志愿服务培训 / 事件效果）。`);
    return makeInfo(state, {
      actor: player.id, title: '暂停一回合',
      body: `${player.name} 因志愿服务培训或事件效果暂停一回合。`, tone: 'warn',
    });
  }
  if (player.extraTurns > 0) {
    player.extraTurns -= 1;
    record(state, 'status', player, { reason: '本回合获得额外行动' });
    player.immediateAgain = true;
    log(state, `${player.name} 本回合获得额外行动一次（江苏省红十字会 / 紧急支援）。`);
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/* 对外 API                                                                    */
/* -------------------------------------------------------------------------- */
export function createGame({ playerCount = 4, names = [], seed = 1, orderRoll = false } = {}) {
  const count = Math.max(3, Math.min(7, Number(playerCount) || 4));
  const rng = { value: (Number(seed) || 1) >>> 0 };
  const rngView = { get rngState() { return rng.value; }, set rngState(v) { rng.value = v; } };
  const state = {
    version: 1,
    actionSeq: 0,
    bills: [],
    rngState: rng.value,
    playerCount: count,
    players: Array.from({ length: count }, (_, i) => ({
      id: `p${i}`, seat: i, name: String(names[i] || `玩家${i + 1}`).slice(0, 16),
      love: RULES.initialLove, position: START, retired: false,
      skippedTurns: 0, extraTurns: 0, extraSteps: 0, immediateAgain: false, chainedRoll: false,
      zeroCount: 0, relief: { jiangsu: false, nanjing: false },
      njuUses: 0, eventCount: 0, title: '', noGainTurns: 0,
      // BOAI-16：连续两回合未获爱心值可申请一次大保底（2 点）。
      noGainStreak: 0, safetyNetUsed: false,
      services: {}, facilitiesOwned: {},
    })),
    facilities: Object.fromEntries(BOARD.filter((t) => t.kind === 'facility').map((t) => [t.index, { owner: null, level: 'trainee', visits: {}, totalVisits: 0 }])),
    decks: {
      events: shuffle(EVENT_CARDS.map((c) => c.id), rngView),
    },
    turn: 0,
    round: 1,
    phase: 'roll',
    // BOAI-07：开局排序掷骰结果（按双骰合计点数降序）；未启用排序时为 null。
    orderResult: null,
    // 复测 BOAI-10~12：双点原地连动标记，避免连动提前消费下一回合的暂停/额外行动。
    immediateChain: false,
    pending: null,
    winners: [],
    winner: null,
    winnerType: null,
    winReason: '',
    lastRoll: null,
    lastEventCard: null,
    log: [],
  };
  state.rngState = rng.value;
  log(state, `新局开始：${count} 人，初始爱心值 ${RULES.initialLove}，从博爱之家出发。`);
  if (orderRoll) {
    // BOAI-07：开局排序掷骰。每人掷双骰，按合计点数从高到低决定行动顺序；
    // 点数并列者重掷，直到每人点数互不相同（守卫上限避免极端死循环）。
    const ids = state.players.map((p) => p.id);
    const totals = new Map();
    const rollTwo = () => (1 + Math.floor(nextRandom(state) * 6)) + (1 + Math.floor(nextRandom(state) * 6));
    for (const id of ids) totals.set(id, rollTwo());
    for (let guard = 0; guard < 60; guard += 1) {
      const groups = new Map();
      for (const id of ids) {
        const total = totals.get(id);
        if (!groups.has(total)) groups.set(total, []);
        groups.get(total).push(id);
      }
      const tied = [...groups.values()].filter((g) => g.length > 1);
      if (!tied.length) break;
      for (const group of tied) for (const id of group) totals.set(id, rollTwo());
    }
    const seatOf = (id) => state.players.findIndex((p) => p.id === id);
    const ordered = ids.slice().sort((a, b) => (totals.get(b) - totals.get(a)) || (seatOf(a) - seatOf(b)));
    state.orderResult = ordered.map((id) => ({ id, total: totals.get(id) }));
    state.turn = seatOf(ordered[0]);
    log(state, `排序掷骰：${state.orderResult.map((r) => `${state.players.find((p) => p.id === r.id).name}(${r.total})`).join(' → ')}，由 ${state.players[state.turn].name} 先行动。`, 'win');
  }
  return state;
}

export function applyAction(input, action) {
  // 只复制仍在写入的账单，已封账的历史记录不再修改。
  const { bills = [], ...rest } = input;
  const state = clone(rest);
  const player = current(state);
  if (!player || state.phase === 'over') return reject(input, '本局已经结束');
  state.actionSeq = (state.actionSeq || 0) + 1;
  const prior = bills[0];
  const continuing = prior && !prior.complete && prior.seat === state.turn && prior.round === state.round;
  const bill = continuing ? clone(prior) : {
    id: state.actionSeq, round: state.round, seat: player.seat,
    start: player.position, before: player.love, events: [],
  };
  state.bills = continuing ? bills.slice() : [bill, ...bills.slice(0, BILL_LIMIT - 1)];
  state.bills[0] = bill;
  const result = resolveAction(state, action);
  if (result.error) return reject(input, result.error);
  bill.end = player.position;
  bill.after = player.love;
  bill.complete = state.phase === 'over' || (!state.pending && !state.immediateChain);
  return result;
}

function resolveAction(state, action) {
  const type = String(action?.type || '');
  const player = current(state);
  const pending = state.pending;

  if (type === 'roll') {
    if (pending) return reject(state, '请先完成当前弹窗');
    if (!player || player.retired) return reject(state, '当前无法行动');
    // 延后效果在「本次自己回合开始时」结算（BOAI-10/11/12）。
    // 复测 BOAI-10~12：双点带来的原地连动仍属同一回合，不得提前消费
    // 本应留到下一回合的暂停、额外行动或加步。
    player.chainedRoll = Boolean(state.immediateChain);
    if (player.chainedRoll) state.immediateChain = false;
    else {
      const turnPending = beginTurn(state);
      if (turnPending) { state.pending = turnPending; return ok(state); }
    }
    const d1 = 1 + Math.floor(nextRandom(state) * 6);
    const d2 = 1 + Math.floor(nextRandom(state) * 6);
    const total = d1 + d2;
    state.lastRoll = { d1, d2, total, doubles: d1 === d2 };
    log(state, `${player.name} 掷出 ${d1} + ${d2} = ${total}。`);
    // 只有本次确实按点数行进才扣掉加步。双六直达不丢失未用的步数。
    const extraSteps = player.chainedRoll || total === 12 ? 0 : player.extraSteps;
    player.extraSteps -= extraSteps;
    const steps = total + extraSteps;
    record(state, 'roll', player, { dice: state.lastRoll, extraSteps, chained: player.chainedRoll });
    if (total === 12) {
      const target = nearestSpecial(player.position);
      log(state, '六六大顺：自动移动到最近的特殊格子，仅触发最终格效果。', 'win');
      moveTo(state, player, target, { collectStart: false, reason: '六六大顺' });
      state.pending = resolveTile(state, player, target);
    } else {
      if (d1 === d2) {
        // 双点为「立即再行动一次」，与省红会 / EV-003 的「下回合额外行动」不同：
        // 前者用 immediateAgain 在本回合末原地连动，后者用 extraTurns 延到下回合。
        player.immediateAgain = true;
        log(state, '成双成对：额外行动一次（仅触发最终格效果）。', 'win');
      }
      advance(state, player, steps);
      state.pending = resolveTile(state, player, player.position);
    }
    state.pending ||= afterTile(state, player);
    if (!state.pending) state.pending = makeInfo(state, {
      actor: player.id, title: '回合结算', body: `${player.name} 完成行动。当前爱心值 ${player.love}。`,
    });
    return ok(state);
  }

  if (type === 'continue') {
    if (pending?.kind !== 'info') return reject(state, '当前没有需要确认的提示');
    if (pending.after === 'endTurn') {
      endTurnCleanup(state);
      return ok(state);
    }
    state.pending = afterTile(state, player) || null;
    if (!state.pending) endTurnCleanup(state);
    return ok(state);
  }

  if (type === 'safetyNet') {
    // BOAI-16：连续两个自己的回合未获得爱心值，可主动申请一次大保底 2 点。
    if (pending) return reject(state, '请先完成当前弹窗');
    if (!player || player.retired) return reject(state, '当前无法行动');
    if (state.immediateChain) return reject(state, '本回合尚未结束');
    if (player.safetyNetUsed) return reject(state, '本局大保底已使用');
    if (player.noGainStreak < 2) return reject(state, '需连续两回合未获得爱心值才可申请');
    player.safetyNetUsed = true;
    player.noGainStreak = 0;
    addLove(state, player, 2, '大保底');
    log(state, `${player.name} 申请大保底，获得 2 点爱心值。`, 'win');
    state.pending = makeInfo(state, {
      actor: player.id, title: '大保底', tone: 'win',
      body: `${player.name} 连续两回合未获爱心值，领取大保底 2 点。`,
    });
    return ok(state);
  }

  if (!pending) return reject(state, '当前没有待处理事项');
  const actor = playerOf(state, pending.responder || pending.actor);

  if (type === 'choose') {
    if (pending.kind !== 'choice') return reject(state, '当前不是选择事项');
    const id = String(action.optionId ?? '');
    if (!pending.options.some((o) => o.id === id)) return reject(state, '选项无效');
    if (pending.purpose.type === 'challengeEntry') {
      if (id === 'pay') {
        addLove(state, actor, -1, '放弃博爱挑战');
        log(state, `${actor.name} 支付 1 点爱心值放弃博爱挑战。`);
        state.pending = null;
      } else {
        const q = pickQuestion(state, 'challenge');
        state.pending = makePendingQuiz(state, {
          actor: actor.id, kind: 'challenge', question: q, title: '博爱挑战',
          purpose: { type: 'challengeAnswer' },
        });
        return ok(state);
      }
    }
    state.pending ||= afterTile(state, actor);
    if (!state.pending) endTurnCleanup(state);
    return ok(state);
  }

  if (type === 'answer') {
    if (pending.kind !== 'quiz') return reject(state, '当前不是答题事项');
    const q = QUESTION_BY_ID[pending.questionId];
    if (!q) return reject(state, '题目不存在');
    let correct = false;
    let answerText = '';
    if (q.kind === 'single') {
      const choice = Number(action.optionId);
      if (!Number.isInteger(choice) || choice < 0 || choice >= q.options.length) return reject(state, '请选择答案');
      correct = choice === answerIndex(q.answer);
      answerText = q.options[choice];
    } else {
      const grade = String(action.optionId || '');
      if (!['correct', 'wrong'].includes(grade)) return reject(state, '请选择作答结果');
      correct = grade === 'correct';
      answerText = '简答题自评';
    }
    const purpose = pending.purpose || {};
    log(state, `${actor.name} 作答「${q.id}」：${correct ? '正确' : '未答对'}。`, correct ? 'win' : '');
    // 投影在提交前隐藏题号，作答后账单再公开卡号与判定。
    record(state, 'question', actor, { questionId: q.id, correct });
    if (purpose.type === 'facilityRefund') {
      if (correct) addLove(state, actor, purpose.amount ?? 1, '答对返还');
    } else if (purpose.type === 'challengeAnswer') {
      addLove(state, actor, correct ? 1 : -2, correct ? '挑战奖励' : '挑战扣费');
    } else if (purpose.type === 'exhibitQuiz') {
      const asker = playerOf(state, purpose.asker);
      const responder = actor;
      if (correct) transferLove(state, asker, responder, 1, '展台奖励');
      else transferLove(state, responder, asker, 1, '展台学费');
      // BOAI-13：答题者付 1 点归零后，须立即按救济规则移动到对应红会领救济。
      const zeroPending = handleZero(state, responder);
      if (zeroPending) { state.pending = zeroPending; return ok(state); }
    } else if (purpose.type === 'njuPromote') {
      if (correct) {
        const candidates = BOARD.filter((t) => t.kind === 'facility' && state.facilities[t.index]?.owner === actor.id && state.facilities[t.index]?.level === 'trainee').map((t) => t.index);
        if (candidates.length) {
          state.pending = makePromote(state, {
            actor: actor.id, title: '升级正式志愿者', body: '选择一处见习志愿者设施升级为正式志愿者。', candidates,
            purpose: { type: 'njuPromotePick' },
          });
          return ok(state);
        }
      }
      if (titleOf(actor) === '南小红') addLove(state, actor, 2, '南小红称号奖励');
    }
    state.pending = makeInfo(state, {
      actor: actor.id,
      title: correct ? '回答正确' : '回答未通过',
      tone: correct ? 'win' : 'danger',
      body: `${q.question}\n参考答案：${q.answer}${q.explanation ? `\n解析：${q.explanation}` : ''}${q.notes ? `\n备注：${q.notes}` : ''}`,
    });
    return ok(state);
  }

  if (type === 'promote') {
    if (pending.kind !== 'promote') return reject(state, '当前不是选择设施事项');
    const tile = Number(action.tile);
    if (!pending.candidates.includes(tile)) return reject(state, '设施无效');
    state.facilities[tile].level = 'formal';
    record(state, 'status', actor, { reason: `${BOARD[tile].name} · 转正` });
    log(state, `${actor.name} 将${BOARD[tile].name}升级为正式志愿者。`, 'win');
    if (pending.purpose.type === 'njuPromotePick' && titleOf(actor) === '南小红') addLove(state, actor, 2, '南小红称号奖励');
    state.pending = null;
    state.pending ||= afterTile(state, actor);
    if (!state.pending) endTurnCleanup(state);
    return ok(state);
  }

  if (type === 'target') {
    if (pending.kind !== 'target') return reject(state, '当前不是选择玩家事项');
    const target = playerOf(state, `p${Number(action.target)}`);
    if (!target || target.retired || target.id === actor.id) return reject(state, '请选择其他在场玩家');
    const q = pickQuestion(state, 'challenge');
    state.pending = makePendingQuiz(state, {
      actor: actor.id, responder: target.id, kind: 'exhibit', question: q,
      title: '三献展台 · 科普问答',
      purpose: { type: 'exhibitQuiz', asker: actor.id },
      extra: { title: `${target.name}，请回答` },
    });
    return ok(state);
  }

  return reject(state, `暂不支持的操作：${type}`);
}

/** 前端/广播用投影：隐藏答案、牌堆、RNG 与服务端专用字段。 */
export function project(state, viewSeat = null) {
  const out = clone(state);
  delete out.rngState;
  delete out.decks;
  if (out.pending) {
    delete out.pending.questionId;
    if (out.pending.options?.length && out.pending.questionKind === 'single') {
      // 选项保留，答案不保留；answer 分支用 optionId 提交。
    }
  }
  out.lastEventCard = out.lastEventCard || null;
  out.you = viewSeat == null ? null : `p${Number(viewSeat)}`;
  return out;
}

/**
 * 测试钩子：暴露格子结算纯函数，便于定点回归（设置棋子/骰点后直接结算），
 * 与测试报告的「定点」方法一致。生产页面与服务端均不调用这些导出。
 */
export const __test = { moveTo, resolveFacility, resolveSpecial, resolveEventTile, applyEventCard, handleZero, beginTurn };

export function publicQuestion(questionId) {
  const q = QUESTION_BY_ID[questionId];
  if (!q) return null;
  return {
    id: q.id, kind: q.kind, category: q.category,
    question: q.question, options: q.options,
  };
}

export function actorSeat(state) {
  if (!state?.pending) return state?.turn ?? -1;
  const id = state.pending.responder || state.pending.actor;
  const match = /^p(\d+)$/.exec(String(id || ''));
  return match ? Number(match[1]) : -1;
}

export function actionOptions(state) {
  if (!state?.pending) {
    const cur = state?.players?.[state?.turn];
    const opts = ['roll'];
    // BOAI-16：满足大保底条件时提示可用动作（口径：净收入 / 限一次）。
    if (!state.immediateChain && cur && !cur.retired && !cur.safetyNetUsed && cur.noGainStreak >= 2) opts.push('safetyNet');
    return opts;
  }
  return state.pending.kind === 'info' ? ['continue'] : [state.pending.kind === 'quiz' ? 'answer' : state.pending.kind === 'choice' ? 'choose' : state.pending.kind];
}
