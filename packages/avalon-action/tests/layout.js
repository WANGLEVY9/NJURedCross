import { table } from '../src/table.js';
import { project, createGame } from '../src/engine.js';
import { practiceNames } from '../src/practice.js';
import { configFor } from '../src/data.js';
const stage = document.querySelector('.av-stage'),
  page = stage.parentElement;
stage.replaceChildren();
page.dataset.scene = 'play';
page.classList.add('av-still');
const bounds = (o) => {
  const r = o.getBoundingClientRect();
  return [r.x, r.y, r.right, r.bottom];
};
const names = [
  '燕子矶',
  '风吹麦浪',
  '夏日的晚风轻轻吹过',
  '华山',
  'Arthur',
  '墨言',
  '雨声',
  '墨羽',
  '江东',
  '青禾',
];
const intersect = (a, b, t = 1.5) =>
  Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > t && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > t;
const trim = (a, x = 0, y = x) => [a[0] + x, a[1] + y, a[2] - x, a[3] - y];
function check(n, i, what, mode = 'shared', variant = 'rumor', round = 4) {
  const v = project(
    createGame({ playerCount: n, variant: n === 9 ? variant : 'standard', names, seed: 105 }),
    mode === 'solo' ? 0 : -1
  );
  const cfg = configFor(n, v.variant),
    qs = cfg.questSizes;
  Object.assign(v, {
    phase: what === 'deal' ? 'night' : what,
    nightStep: 0,
    leader: i,
    missionIndex: round,
    questSize: qs[round],
    failThreshold: cfg.failThreshold[round],
    team: Array.from({ length: qs[round] }, (_, j) => (i + j) % n),
    voteFlags: Array.from({ length: n }, (_, j) => ({ seat: j, hasVoted: j !== n - 1 })),
    missionCast: 0,
  });
  v.can.proposeTeam = mode === 'solo' && i === 0;
  v.can.teamVote = mode === 'solo' && what === 'vote';
  v.can.missionVote = mode === 'solo' && what === 'mission' && v.team.includes(0);
  v.history = [{ success: true }, { success: false }, { success: true }, { success: false }].slice(0, round);
  v.successes = v.history.filter((r) => r.success).length;
  v.fails = round - v.successes;
  if (what === 'over') {
    v.winner = 'guard';
    v.winReason = '守护阵营完成三次任务，高危行为者未能指认疾控专家。';
    v.reveal = Array.from({ length: n }, () => ({ camp: 'threat', role: 'undetectedInfected' }));
  }
  const ui = {
    v,
    mode,
    settings: {},
    method: 'host',
    picks: v.team,
    actor: 9,
    dealing: what === 'deal',
    deal: 2,
  };
  const board = table(ui);
  stage.replaceChildren(board);
  const root = bounds(board),
    issues = [];
  const add = (s) => issues.push(s);
  const rects = (sel) =>
    Array.from(board.querySelectorAll(sel))
      .map((el) => [el.className, bounds(el)])
      .filter((a) => a[1][0] !== a[1][2]);
  const first = (sel) => bounds(board.querySelector(sel));
  const elements = rects(
    '.c-plaque,.leader-note,.c-job,.c-joined,.c-voted,.press-key,.move-title,.move-text,.c-score,.milestone,.clear-team,.crown-rail button,.foot-rail button,.desk-title h1,.desk-status'
  );
  for (const [id, r] of elements) {
    if (r[0] < -1 || r[1] < -1 || r[2] > root[2] + 1 || r[3] > root[3] + 1) add('outside ' + id);
  }
  for (const pair of [
    ['.desk-title', '.desk-nav'],
    ['.desk-status', '.desk-controls'],
  ]) {
    if (intersect(first(pair[0]), first(pair[1]))) add('rail ' + pair.join('/'));
  }
  const main = rects('.press-key,.move-title,.move-text,.c-rail,.move-line,.clear-team,.counter-back');
  const spots = [...board.querySelectorAll('.place')];
  const frames = spots.map((a) => bounds(a)),
    tags = spots.map((a) => bounds(a.querySelector('.c-plaque')));
  const sprites = spots.map((a, j) => {
    const q = bounds(a.querySelector('.markbase')),
      w = q[2] - q[0],
      x = (q[2] + q[0]) / 2,
      y = (q[1] + q[3]) / 2;
    const l = a.classList.contains('leader');
    // Enclose the opaque head and base of both the 3D model and its static fallback.
    const spare = bounds(a.querySelector('.piece-fallback ' + (l ? '.mini-chief' : '.turned-pawn')));
    const top = Math.min(y - w * (l ? 0.705 : 0.976), spare[1] + (spare[3] - spare[1]) * (l ? 0.09 : 0.115));
    return [x - w * (l ? 0.455 : 0.4), top, x + w * (l ? 0.455 : 0.4), y + w * 0.28];
  });
  const extras = spots.map((a) =>
    [...a.querySelectorAll('.leader-note,.c-voted,.c-joined,.c-job')].map((o) => [o.className, bounds(o)])
  );
  for (let j = 0; j < n; j++) {
    const parts = [['name', tags[j]], ['figurine', sprites[j]], ...extras[j]];
    for (let k = j + 1; k < n; k++) if (intersect(frames[j], frames[k], 3)) add('targets ' + j + '-' + k);
    for (const [id, r] of parts) {
      if (r[1] < root[3] * 0.075 || r[3] > root[3] * 0.915) add('margin ' + j + id);
      for (const [q, t] of main) if (intersect(r, t, 2)) add(j + id + ' vs ' + q);
      for (let k = 0; k < n; k++)
        if (k !== j)
          for (const [o, u] of [['name', tags[k]], ['piece', sprites[k]], ...extras[k]]) {
            if (intersect(r, u, 1.7)) add(j + id + ' vs ' + k + o);
          }
    }
    for (const [q, t] of main)
      if ((q === 'press-key' || q.includes('clear-team')) && intersect(frames[j], t, 3))
        add('target ' + j + ' vs ' + q);
  }
  const name = board.querySelector('.move-title');
  if (name.scrollWidth > name.clientWidth + 4) add('title overflow');
  const rail = board.querySelector('.c-rail');
  if (rail && intersect(bounds(rail), first('.move-line'), 1)) add('rail vs caption');
  for (const el of board.querySelectorAll('button:enabled:not(.milestone)')) {
    const [x, y, r, b] = bounds(el);
    if (x === r || y === b) continue;
    const hit = document.elementFromPoint((x + r) / 2, (y + b) / 2);
    if (!el.contains(hit) && el !== hit) add('miss ' + el.dataset.do);
  }
  return [...new Set(issues)];
}
globalThis.oneTable = check;
globalThis.inspectTable = (full) => {
  const rows = [];
  let count = 0;
  for (const n of [5, 6, 7, 8, 9, 10]) {
    for (let i = 0; i < n; i++) {
      if (!full && n < 9 && i > 0) continue;
      const modes = full
        ? ['team', 'vote', ...(i === 0 ? ['night', 'deal', 'mission', 'over', 'assassination'] : [])]
        : [
            i % 2 ? 'vote' : 'team',
            ...(i === 0 && n >= 9 ? ['night', 'deal', 'mission', 'over', 'assassination'] : []),
          ];
      for (const phase of modes) {
        const defects = check(n, i, phase);
        count++;
        if (defects.length) rows.push({ n, i, phase, defects });
      }
    }
  }
  return { count, rows };
};
