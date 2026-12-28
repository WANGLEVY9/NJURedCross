import { configFor } from './data.js';
// A seat gets exactly the same evidence as a player in a room. No state or
// identities from other seats are available to the decision functions.
const names = ['你', '南枝', '星野', '白露', '长风', '澄江', '墨言', '闻溪', '明澈', '青禾'];
export const practiceNames = (n) => names.slice(0, n);
const contains = (team, s) => team.includes(s);
const others = (v) => v.players.map((p) => p.seat).filter((s) => s !== v.viewer.seat);
const person = (s) => s + 1 + ' 号';
const known = (v) => v.viewer.knowledge.people?.map((p) => p.seat) || [];
const threat = (v) => v.viewer.camp === 'threat';
const temperament = (s) => [0.02, -0.08, 0.09, -0.04, 0.12, -0.15, 0.04, -0.1, 0.06, 0.07][s];
function evidence(v, s) {
  let score = 0;
  for (const m of v.history) {
    if (contains(m.team, s)) {
      if (m.failCount === 0) score += 0.68;
      else score -= (1.6 * m.failCount) / m.team.length + 0.21;
    }
    if (s === m.leader) score += m.failCount ? -0.23 : 0.13;
  }
  for (const m of v.proposals) {
    if (m.leader === s && !m.passed) score -= 0.07;
  }
  return score;
}
function score(v, s) {
  if (s === v.viewer.seat) return 3;
  const info = known(v);
  const e = evidence(v, s);
  if (!info.includes(s)) return e;
  switch (v.viewer.knowledge.kind) {
    case 'threats':
      return e - 2.45;
    case 'allies':
      return e - 0.57;
    case 'candidates':
      return e + 0.15;
    default:
      return e;
  }
}
// Evidence comes only from the configuration, private clue and sealed round totals.
// Enumerate small sets of plausible threat seats. Even a successful team may
// include a threat. A failure always requires a threat among the participants.
const masks = new Map();
function possibilities(n, k) {
  const key = n * 16 + k;
  if (!masks.has(key)) {
    const list = [];
    for (let a = 1; a < 1 << n; a++) if (bits(a) === k) list.push(a);
    masks.set(key, list);
  }
  return masks.get(key);
}
function bits(m) {
  let n = 0;
  for (; m; m &= m - 1) ++n;
  return n;
}
const asMask = (team) => team.reduce((m, i) => m | (1 << i), 0);
function reasoning(v) {
  const cfg = configFor(v.playerCount, v.variant);
  const clue = asMask(known(v)),
    self = 1 << v.viewer.seat;
  const entries = [];
  const facts = v.history.map((m) => ({
    mask: asMask(m.team),
    leader: 1 << m.leader,
    fail: m.failCount,
    threshold: m.threshold,
  }));
  let total = 0;
  for (const m of possibilities(v.playerCount, cfg.threat.length)) {
    if (m & self) continue;
    if (v.viewer.knowledge.kind === 'threats' && (m & clue) !== clue) continue;
    if (v.viewer.knowledge.kind === 'candidates' && bits(m & clue) !== 1) continue;
    let w = 1;
    for (const f of facts) {
      const n = bits(m & f.mask);
      if (n < f.fail) {
        w = 0;
        break;
      }
      if (!f.fail && n > 0) w *= f.threshold === 2 && n === 1 ? 0.77 : 0.239 / (0.46 + 0.63 * n);
      if (f.fail) w *= n === f.fail ? 1.12 : 0.7;
      if (f.fail && m & f.leader) w *= 1.31;
      if (!f.fail && !(m & f.leader)) w *= 1.09;
    }
    if (w > 0) {
      entries.push([m, w]);
      total += w;
    }
  }
  function safe(team) {
    let hit = 0;
    for (const [m, w] of entries) if (bits(m & team) < v.failThreshold) hit += w;
    return total ? hit / total : 0.46;
  }
  return { safe, self };
}
function propose(v, rand) {
  if (threat(v)) {
    const ranked = others(v)
      .map((s) => ({ s, w: score(v, s) + rand() * 1.58 }))
      .sort((a, b) => b.w - a.w);
    const team = [v.viewer.seat, ...ranked.slice(0, v.questSize - 1).map((p) => p.s)];
    if (v.failThreshold === 2 && !team.slice(1).some((s) => known(v).includes(s))) {
      const ally = ranked.find((p) => known(v).includes(p.s));
      if (ally) team[1] = ally.s;
    }
    return team.sort((a, b) => a - b);
  }
  const { safe, self } = reasoning(v);
  const rejected = v.proposals
    .filter((p) => !p.passed && p.index === v.missionIndex)
    .map((p) => asMask(p.team));
  let best = -Infinity,
    pick = 0;
  const uncertainty = v.viewer.role === 'epidemicExpert' ? 0.053 : 0.13;
  for (const t of possibilities(v.playerCount, v.questSize)) {
    if (!(t & self)) continue;
    const w = safe(t) + rand() * uncertainty - (rejected.includes(t) ? 0.14 : 0);
    if (w > best) {
      best = w;
      pick = t;
    }
  }
  return v.players.map((p) => p.seat).filter((s) => pick & (1 << s));
}
function vote(v, rand) {
  if (v.leader === v.viewer.seat) return true;
  const inside = contains(v.team, v.viewer.seat),
    mood = temperament(v.viewer.seat);
  if (threat(v)) {
    const allies = v.team.filter((s) => known(v).includes(s) || s === v.viewer.seat);
    const score = 0.39 + mood + (allies.length >= v.failThreshold ? 0.41 : 0.02) + (inside ? 0.1 : 0);
    return rand() < score;
  }
  const { safe } = reasoning(v);
  const q = safe(asMask(v.team));
  const avoid = v.history.some(
    (m) => m.failCount >= v.failThreshold && m.team.every((s) => v.team.includes(s))
  );
  if (avoid || q < 0.0001) return rand() < 0.028;
  let chance = 0.155 + Math.min(0.64, q * 1.88) + mood + (inside ? 0.178 : -0.048) + v.rejectStreak * 0.081;
  if (v.failThreshold === 2) chance = 0.12 + q * 0.78 + mood + (inside ? 0.19 : 0);
  if (!v.history.length && v.viewer.role === 'volunteer') chance += 0.15;
  return rand() < Math.min(0.98, Math.max(0.042, chance));
}
function task(v, rand) {
  if (!threat(v)) return true;
  const allies = v.team.filter((s) => s === v.viewer.seat || known(v).includes(s)).sort((a, b) => a - b);
  if (v.failThreshold === 2 && allies.length < 2) return rand() < 0.81;
  if (allies.indexOf(v.viewer.seat) >= v.failThreshold) return rand() < 0.83;
  if (v.fails === 2 || v.successes === 2 || v.failThreshold === 2) return false;
  // Sometimes establish trust, particularly if many allies can intervene later.
  const density = configFor(v.playerCount, v.variant).threat.length;
  const pressure = density / v.playerCount;
  const camouflage = 0.087 + 0.168 * (density - 2) + (density > 2 ? Math.max(0, pressure - 0.39) * 1.76 : 0);
  // On a crowded team several accomplices can afford to play a success card.
  return (
    rand() < Math.min(0.86, camouflage + (v.missionIndex === 0 ? 0.205 : 0) + (allies.length > 1 ? 0.047 : 0))
  );
}
function target(v, rand) {
  const choices = others(v).filter((s) => !known(v).includes(s));
  // Look for publicly cautious leaders. A successful mission is evidence, not proof.
  return choices
    .map((s) => ({
      s,
      weight:
        rand() * 2.3 +
        v.history.reduce((w, m) => w + (m.leader === s && !m.failCount ? 0.44 : 0), 0) +
        evidence(v, s) * 0.16,
    }))
    .sort((a, b) => b.weight - a.weight)[0].s;
}

export function decide(v, rand = Math.random) {
  const { seat } = v.viewer;
  if (v.can.proposeTeam) return { seat, type: 'proposeTeam', team: propose(v, rand) };
  if (v.can.teamVote) return { seat, type: 'teamVote', approve: vote(v, rand) };
  if (v.can.missionVote) return { seat, type: 'missionVote', success: task(v, rand) };
  if (v.can.assassinate) return { seat, type: 'assassinate', target: target(v, rand) };
  return null;
}
// Deduction prompts are composed strictly from the public record, with no
// hidden vote, predicted outcome or inference about the human player's role.
export function discuss(v) {
  const candidates = [];
  const last = v.history.at(-1);
  const previous = v.proposals.at(-1);
  const members = v.team;
  const current = v.missionIndex;
  if (previous && previous.index === current && !previous.passed) {
    const eq = previous.approve === previous.reject;
    const changed = members.filter((s) => !previous.team.includes(s));
    const count = previous.approve;
    candidates.push(eq ? '刚刚平票，离过半就差一票。' : '上队只拿到 ' + count + ' 票同意。换一名队员试试？');
    if (members.length)
      candidates.push(
        changed.length
          ? '这次换上了' + changed.map(person).join('、') + '。留心新队伍的结果。'
          : '这队和被否决的名单一样。你有新理由吗？'
      );
  }
  if (last) {
    const retained = members.filter((s) => last.team.includes(s));
    const added = members.filter((s) => !last.team.includes(s));
    if (!last.failCount) {
      candidates.push('上轮没有失败票。我倾向保留原队员，但也有人可能故意投成功。');
      if (added.length)
        candidates.push('和上一队相比，' + added.map(person).join('、') + '是新加入的。先听听他们的理由。');
    } else {
      candidates.push(
        '上轮出现 ' + last.failCount + ' 张失败票。那支队伍里至少有 ' + last.failCount + ' 名威胁阵营玩家。'
      );
      if (retained.length)
        candidates.push('上轮的' + retained.map(person).join('、') + '又入队了。为什么保留这些人？');
      else if (members.length) candidates.push('这队和上轮没有重合。如果再出失败票，得分开查这两队。');
    }
    const repeated = v.players.find(
      (p) => v.history.filter((m) => m.failCount && m.team.includes(p.seat)).length >= 2
    );
    if (repeated)
      candidates.unshift(person(repeated.seat) + '参加的任务中，有两轮以上出现了失败票。我想先听听解释。');
  }
  if (v.failThreshold === 2) candidates.unshift('第四轮要两张失败票才算失败。即使任务成功，也要看清票数。');
  if (v.forcedTeam) candidates.unshift('这次不再表决。队长，选定前先核对前几轮名单。');
  if (!current && !last && !previous) {
    candidates.push(
      members.includes(v.leader)
        ? '队长把自己也选进来了。首轮可以先用这队探路。'
        : members.length
          ? '队长自己没有入队。我想先听听选这几个人的理由。'
          : '第一轮还没有票数可比。队长想和谁一起出发？'
    );
    candidates.push('我想记下首轮名单。下轮只换一个人，比较起来更清楚。');
  }
  if (v.successes === 2 && !v.forcedTeam) candidates.push('再成功一次就到最终指认。别急着公开自己的底牌。');
  const seats = v.players.map((p) => p.seat).filter((s) => s !== 0 && s !== v.leader);
  if (v.leader !== 0) seats.push(v.leader);
  return candidates
    .slice(0, 3)
    .map((text, i) => ({ seat: seats[(current + v.rejectStreak + i) % seats.length], text }));
}
