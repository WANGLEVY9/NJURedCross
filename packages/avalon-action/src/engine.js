// 本机对局共用的纯规则。只将公开投影交给投屏窗口，电脑按自身视野行动。
import { ROLES, CAMP, configFor, NIGHT_ORDER, PHASE_LABEL } from './data.js';

export const RULES = {
  minPlayers: 5,
  maxPlayers: 10,
  missionsToWinGuard: 3,
  missionsToWinThreat: 3,
  forceAfterRejects: 2,
  maxMessages: 50,
  maxLog: 140,
};

function clone(state) {
  return JSON.parse(JSON.stringify(state));
}
function draw(next) {
  next.rngState = (Math.imul(next.rngState, 1664525) + 1013904223) >>> 0;
  return next.rngState / 4294967296;
}
function shuffle(items, next, randomInt) {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = randomInt ? randomInt(i + 1) : Math.floor(draw(next) * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
function pushLog(state, text) {
  state.log.push(text);
  if (state.log.length > RULES.maxLog) state.log.shift();
}
function cleanText(value, limit = 120) {
  return String(value || '')
    .replace(/[\r\n<>]/g, '')
    .trim()
    .slice(0, limit);
}
function nextSeat(seat, count) {
  return (Number(seat) + 1) % count;
}
function seatOfRole(state, roleId) {
  return state.players.find((p) => p.role === roleId)?.seat ?? -1;
}
function cfgOf(state) {
  return configFor(state.playerCount, state.variant);
}

export function createGame({
  playerCount = 8,
  variant = 'standard',
  names = [],
  seed = 1,
  randomInt = null,
} = {}) {
  const cfg = configFor(playerCount, variant);
  const state = {
    seed: Number(seed) || 1,
    rngState: (Number(seed) || 1) >>> 0,
    playerCount: cfg.playerCount,
    variant: cfg.variant,
    configKey: cfg.key,
    phase: 'night',
    nightStep: 0,
    leader: 0,
    missionIndex: 0,
    team: [],
    teamVotes: {},
    missionVotes: {},
    rejectStreak: 0,
    forcedTeam: false,
    successes: 0,
    fails: 0,
    lastMission: null,
    history: [],
    proposals: [],
    teamVoteSummary: null,
    players: [],
    messages: [],
    log: [],
    winner: null,
    winReason: '',
  };
  state.leader = randomInt ? randomInt(cfg.playerCount) : Math.floor(draw(state) * cfg.playerCount);
  const deck = [...cfg.guard, ...cfg.threat].map((id) => ({ id, camp: ROLES[id].camp }));
  const dealt = shuffle(deck, state, randomInt);
  state.players = dealt.map((role, seat) => ({
    id: seat,
    seat,
    name: cleanText(names[seat], 16) || `玩家 ${seat + 1}`,
    role: role.id,
    camp: role.camp,
  }));
  pushLog(state, '发牌完成，主持人开始闭眼环节。');
  return state;
}

function setWinner(state, winner, reason) {
  state.winner = winner;
  state.winReason = reason;
  state.phase = 'over';
  pushLog(state, reason);
}

function nextMission(state) {
  state.missionIndex += 1;
  state.team = [];
  state.teamVotes = {};
  state.missionVotes = {};
  state.rejectStreak = 0;
  state.forcedTeam = false;
  state.leader = nextSeat(state.leader, state.playerCount);
  state.phase = 'team';
}

function resolveTeam(state) {
  const votes = Object.values(state.teamVotes);
  const approve = votes.filter(Boolean).length;
  const reject = votes.length - approve;
  const need = Math.floor(state.playerCount / 2) + 1;
  state.proposals.push({
    index: state.missionIndex,
    leader: state.leader,
    team: [...state.team],
    approve,
    reject,
    forced: false,
    passed: approve >= need,
  });
  if (approve >= need) {
    pushLog(state, `第 ${state.missionIndex + 1} 次组队通过（${approve} 同意，${reject} 反对）。`);
    state.teamVoteSummary = { approve, reject, forced: false };
    state.phase = 'mission';
    state.missionVotes = {};
    return;
  }
  state.rejectStreak += 1;
  pushLog(state, `第 ${state.missionIndex + 1} 次组队被否决（${approve} 同意，${reject} 反对）。`);
  state.teamVoteSummary = { approve, reject, forced: false };
  state.team = [];
  state.teamVotes = {};
  state.leader = nextSeat(state.leader, state.playerCount);
  if (state.rejectStreak >= RULES.forceAfterRejects) {
    state.forcedTeam = true;
    pushLog(state, '连续两次未获通过，本轮下一支队伍直接执行任务。');
  }
  state.phase = 'team';
}

function resolveMission(state) {
  const cfg = cfgOf(state);
  const threshold = cfg.failThreshold[state.missionIndex] ?? 1;
  const failCount = state.team.reduce((n, seat) => n + (state.missionVotes[seat] === false ? 1 : 0), 0);
  const success = failCount < threshold;
  state.lastMission = {
    index: state.missionIndex,
    leader: state.leader,
    team: state.team.slice(),
    failCount,
    threshold,
    success,
  };
  state.history.push(state.lastMission);
  state.teamVotes = {};
  state.missionVotes = {};
  if (success) {
    state.successes += 1;
    pushLog(state, `第 ${state.missionIndex + 1} 次关艾守护成功（${failCount}/${threshold} 张任务失败）。`);
  } else {
    state.fails += 1;
    pushLog(state, `第 ${state.missionIndex + 1} 次关艾守护失败（${failCount}/${threshold} 张任务失败）。`);
  }
  if (state.fails >= RULES.missionsToWinThreat) {
    setWinner(state, 'threat', '累计三次任务失败，健康威胁阵营获胜。');
    return;
  }
  if (state.successes >= RULES.missionsToWinGuard) {
    state.phase = 'assassination';
    pushLog(state, '三次任务成功，高危行为者可以进行最终指认。');
    return;
  }
  nextMission(state);
}

export function applyAction(inputState, action = {}) {
  if (!action || typeof action !== 'object') return { state: inputState, error: '请重新选择操作。' };
  const state = clone(inputState);
  const { seat, type } = action;
  if (type !== 'advanceNight' && (!Number.isInteger(action.seat) || !state.players[seat]))
    return { state: inputState, error: '座位无效。' };

  if (type === 'chat') {
    const text = cleanText(action.text);
    if (!text) return { state: inputState, error: '发言不能为空。' };
    state.messages.push({ seat, name: state.players[seat]?.name || '玩家', text, at: state.messages.length });
    if (state.messages.length > RULES.maxMessages) state.messages.shift();
    return { state, error: null };
  }

  if (type === 'advanceNight') {
    if (state.phase !== 'night') return { state: inputState, error: '当前不是闭眼环节。' };
    state.nightStep += 1;
    if (state.nightStep >= NIGHT_ORDER.length) {
      state.phase = 'team';
      pushLog(state, '天亮了，由队长开始组队。');
    }
    return { state, error: null };
  }

  if (type === 'chooseLeader') {
    if (state.phase !== 'team' || state.missionIndex !== 0 || state.rejectStreak || state.team.length) {
      return { state: inputState, error: '仅可在首次组队前任命队长。' };
    }
    const target = Number.isInteger(action.target) ? action.target : -1;
    if (!state.players[target]) return { state: inputState, error: '队长座位无效。' };
    state.leader = target;
    pushLog(state, `主持人任命 ${state.players[target].name} 为首个队长。`);
    return { state, error: null };
  }

  if (type === 'proposeTeam') {
    if (state.phase !== 'team') return { state: inputState, error: '当前不是组队阶段。' };
    if (seat !== state.leader) return { state: inputState, error: '只有当前队长可以组队。' };
    const cfg = cfgOf(state);
    const size = cfg.questSizes[state.missionIndex];
    // Copy via the array iterator so that an empty slot is checked as undefined.
    const team = Array.isArray(action.team) && action.team.length === size ? [...action.team] : [];
    if (new Set(team).size !== size || team.some((s) => !Number.isInteger(s) || !state.players[s])) {
      return { state: inputState, error: `第 ${state.missionIndex + 1} 次任务需要 ${size} 名队员。` };
    }
    state.team = team;
    state.teamVotes = {};
    state.teamVoteSummary = null;
    if (state.forcedTeam) {
      state.teamVoteSummary = { approve: null, reject: null, forced: true };
      state.proposals.push({
        index: state.missionIndex,
        leader: state.leader,
        team: [...team],
        ...state.teamVoteSummary,
        passed: true,
      });
      pushLog(state, `强制组队通过：${team.map((s) => state.players[s].name).join('、')}。`);
      state.phase = 'mission';
      state.missionVotes = {};
    } else {
      state.phase = 'vote';
      pushLog(
        state,
        `队长 ${state.players[seat].name} 提交组队：${team.map((s) => state.players[s].name).join('、')}。`
      );
    }
    return { state, error: null };
  }

  if (type === 'teamVote') {
    if (state.phase !== 'vote') return { state: inputState, error: '当前不是组队表决。' };
    if (!state.players[seat]) return { state: inputState, error: '座位无效。' };
    if (state.teamVotes[seat] !== undefined) return { state: inputState, error: '你已经投过票。' };
    if (typeof action.approve !== 'boolean') return { state: inputState, error: '请选择同意或反对。' };
    state.teamVotes[seat] = action.approve;
    if (Object.keys(state.teamVotes).length === state.playerCount) resolveTeam(state);
    return { state, error: null };
  }

  if (type === 'missionVote') {
    if (state.phase !== 'mission') return { state: inputState, error: '当前不是任务执行。' };
    if (!state.team.includes(seat)) return { state: inputState, error: '只有小队成员可以投任务牌。' };
    if (state.missionVotes[seat] !== undefined) return { state: inputState, error: '你已经投过任务牌。' };
    const player = state.players[seat];
    if (typeof action.success !== 'boolean') return { state: inputState, error: '请选一张任务牌。' };
    const wantSuccess = action.success;
    state.missionVotes[seat] = player.camp === 'guard' ? true : wantSuccess;
    if (Object.keys(state.missionVotes).length === state.team.length) resolveMission(state);
    return { state, error: null };
  }

  if (type === 'assassinate') {
    if (state.phase !== 'assassination') return { state: inputState, error: '当前不是最终指认。' };
    if (seat !== seatOfRole(state, 'highRisk'))
      return { state: inputState, error: '只有高危行为者可以指认。' };
    const target = Number.isInteger(action.target) ? action.target : -1;
    if (!state.players[target] || target === seat) return { state: inputState, error: '指认对象无效。' };
    state.accusation = { seat, target };
    const isExpert = state.players[target].role === 'epidemicExpert';
    setWinner(
      state,
      isExpert ? 'threat' : 'guard',
      isExpert
        ? `高危行为者成功指认 ${state.players[target].name} 为疾控专家，健康威胁阵营获胜。`
        : `高危行为者指认 ${state.players[target].name} 失败，健康守护阵营获胜。`
    );
    return { state, error: null };
  }

  return { state: inputState, error: '未知操作。' };
}

function knowledgeOf(state, seat) {
  const me = state.players[seat];
  if (!me) return {};
  const brief = (p) => ({ seat: p.seat, name: p.name });
  if (me.role === 'epidemicExpert') {
    return {
      kind: 'threats',
      text: '你看到以下威胁者（未检测感染者不在其中）；必须隐藏自己。',
      people: state.players.filter((p) => p.camp === 'threat' && p.role !== 'undetectedInfected').map(brief),
    };
  }
  if (me.role === 'redCrossLead') {
    return {
      kind: 'candidates',
      text: '以下两人是疾控专家与伪疾控专家，但你无法分辨谁是谁。',
      people: state.players.filter((p) => p.role === 'epidemicExpert' || p.role === 'fakeExpert').map(brief),
    };
  }
  if (me.camp === 'threat' && me.role !== 'rumorSpreader') {
    return {
      kind: 'allies',
      text: '以下为可互认的同阵营成员（谣言传播者不在其中）。',
      people: state.players.filter((p) => p.camp === 'threat' && p.role !== 'rumorSpreader').map(brief),
    };
  }
  if (me.role === 'rumorSpreader') {
    return { kind: 'none', text: '你与队友互不相认；疾控专家能看到你。' };
  }
  return { kind: 'none', text: '你只知道自己的身份，需要通过发言与投票推理。' };
}

export function project(inputState, viewerSeat = -1) {
  const state = inputState;
  // Missing or invalid seat is a public view, never the host's private roster.
  const seat = Number.isInteger(viewerSeat) && state.players[viewerSeat] ? viewerSeat : -1;
  const cfg = cfgOf(state);
  const base = {
    configKey: state.configKey,
    playerCount: state.playerCount,
    variant: state.variant,
    phase: state.phase,
    phaseLabel: PHASE_LABEL[state.phase] || state.phase,
    nightStep: state.nightStep,
    nightTotal: NIGHT_ORDER.length,
    missionIndex: state.missionIndex,
    questSize: cfg.questSizes[state.missionIndex] ?? null,
    failThreshold: cfg.failThreshold[state.missionIndex] ?? null,
    leader: state.leader,
    team: state.team.slice(),
    successes: state.successes,
    fails: state.fails,
    rejectStreak: state.rejectStreak,
    forcedTeam: state.forcedTeam,
    lastMission: state.lastMission ? { ...state.lastMission, team: state.lastMission.team.slice() } : null,
    history: state.history.map((m) => ({ ...m, team: [...m.team] })),
    proposals: state.proposals.map((m) => ({ ...m, team: [...m.team] })),
    missionCast: state.phase === 'mission' ? Object.keys(state.missionVotes).length : 0,
    accusation: state.accusation ? { ...state.accusation } : null,
    messages: state.messages.map((message) => ({ ...message })),
    log: state.log.slice(),
    winner: state.winner,
    winReason: state.winReason,
  };

  const me = state.players[seat];
  const ownTeamVote = state.teamVotes[seat];
  const ownMissionVote = state.missionVotes[seat];
  const teamVoteSummary =
    state.phase !== 'vote' && state.teamVoteSummary ? { ...state.teamVoteSummary } : null;
  const can = {
    chooseLeader: false,
    proposeTeam: state.phase === 'team' && seat === state.leader,
    teamVote: seat >= 0 && state.phase === 'vote' && ownTeamVote === undefined,
    missionVote: state.phase === 'mission' && state.team.includes(seat) && ownMissionVote === undefined,
    assassinate: state.phase === 'assassination' && me?.role === 'highRisk',
    advanceNight: false,
  };

  return {
    ...base,
    isOrganizer: false,
    viewer: me
      ? {
          seat,
          name: me.name,
          role: me.role,
          camp: me.camp,
          campLabel: CAMP[me.camp].label,
          roleName: ROLES[me.role].name,
          roleAlias: ROLES[me.role].alias,
          ability: ROLES[me.role].ability,
          knowledge: knowledgeOf(state, seat),
        }
      : null,
    players: state.players.map((p) => ({
      seat: p.seat,
      name: p.name,
      isSelf: p.seat === seat,
      isLeader: p.seat === state.leader,
      inTeam: state.team.includes(p.seat),
      role: p.seat === seat ? p.role : null,
      camp: p.seat === seat ? p.camp : null,
    })),
    voteFlags:
      state.phase === 'vote'
        ? state.players.map((p) => ({ seat: p.seat, hasVoted: state.teamVotes[p.seat] !== undefined }))
        : [],
    submitted:
      (state.phase === 'vote' && ownTeamVote !== undefined) ||
      (state.phase === 'mission' && ownMissionVote !== undefined),
    teamVoteSummary,
    can,
    reveal: state.winner
      ? state.players.map((p) => ({ seat: p.seat, name: p.name, role: p.role, camp: p.camp }))
      : null,
  };
}

export function actorSeat(state) {
  if (!state) return -1;
  if (state.phase === 'team') return state.leader;
  if (state.phase === 'vote') {
    const miss = state.players.find((p) => state.teamVotes[p.seat] === undefined);
    return miss ? miss.seat : -1;
  }
  if (state.phase === 'mission') {
    const miss = state.team.find((s) => state.missionVotes[s] === undefined);
    return miss ?? -1;
  }
  if (state.phase === 'assassination') return seatOfRole(state, 'highRisk');
  return -1;
}

export { configFor, ROLES, CAMP, NIGHT_ORDER };
