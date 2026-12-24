// Measure the opaque area of the original fallback art, excluding transparent atlas padding.
// Used for both rendered tables and layout sweeps. Distances in CSS px. Negative = overlap.
async function readAtlas() {
  const atlas = [];
  for (const kind of ['pawns', 'hero']) {
    const img = new Image();
    img.src = globalThis.AVALON_ASSETS[kind + '.webp'];
    await img.decode();
    const w = img.width / (kind === 'hero' ? 1 : 2),
      h = img.height;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const c = canvas.getContext('2d', { willReadFrequently: true });
    for (let k = 0; k < img.width / w; k++) {
      c.clearRect(0, 0, w, h);
      c.drawImage(img, -k * w, 0);
      const a = c.getImageData(0, 0, w, h).data;
      let left = w,
        top = h,
        right = 0,
        bottom = 0;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          if (a[(x + y * w) * 4 + 3] < 128) continue;
          left = Math.min(left, x);
          right = Math.max(right, x + 1);
          top = Math.min(top, y);
          bottom = Math.max(bottom, y + 1);
        }
      atlas.push([left / w, top / h, right / w, bottom / h]);
    }
  }
  window.auditAtlas = atlas;
  return atlas;
}
function metrics(detail = false) {
  const q = (s, el = document) => el.querySelector(s);
  const rect = (el) => {
    const b = el.getBoundingClientRect();
    return [b.left, b.top, b.right, b.bottom];
  };
  const round = (x) => Math.round(x * 100) / 100;
  const dist = (a, b) => Math.max(b[0] - a[2], a[0] - b[2], b[1] - a[3], a[1] - b[3]);
  const pad = (r) => Math.min(r[0], r[1], innerWidth - r[2], innerHeight - r[3]);
  const rows = [],
    min = {},
    issues = [];
  const keep = (id, num, who) => {
    if (!min[id] || min[id].value > num) min[id] = { value: round(num), who };
  };
  const setting = q('.council [data-do=settings]');
  if (setting) {
    const s = rect(setting),
      icon = rect(q('svg', setting));
    keep('gearRight', innerWidth - s[2], 0);
    keep('gearTop', s[1], 0);
    keep('gearIconEdge', pad(icon), 0);
    keep('gearHeight', s[3] - s[1], 0);
  }
  for (const el of document.querySelectorAll('.place')) {
    const n = 1 + Number(el.dataset.seat),
      leader = el.classList.contains('leader');
    const p = rect(q('.mini-chief,.turned-pawn', el)),
      a = window.auditAtlas[leader ? 2 : el.classList.contains('chosen') ? 1 : 0];
    const piece = a.map((v, i) => p[i % 2] + v * (p[2 + (i % 2)] - p[i % 2]));
    const plaque = rect(q('.c-plaque', el));
    const parts = { piece, plaque };
    for (const id of ['leader-note', 'c-joined', 'c-voted', 'c-job']) {
      const part = q('.' + id, el);
      if (part) parts[id] = rect(part);
    }
    keep(leader ? 'knightToPlaque' : 'pawnToPlaque', plaque[1] - piece[3], n);
    for (const [id, r] of Object.entries(parts)) {
      keep(id + 'Edge', pad(r), n);
      if (['leader-note', 'c-joined', 'c-voted'].includes(id)) {
        keep(id + 'ToPlaque', dist(r, plaque), n);
        keep(id + 'ToPiece', dist(r, piece), n);
      }
    }
    if (parts['leader-note'] && parts['c-voted'])
      keep('flagToLock', dist(parts['leader-note'], parts['c-voted']), n);
    if (parts['c-joined'] && parts['c-voted'])
      keep('checkToLock', dist(parts['c-joined'], parts['c-voted']), n);
    rows.push({ n, parts, target: rect(el) });
  }
  const center = [
    ...document.querySelectorAll(
      '.press-key,.move-title,.move-text,.move-line,.milestone,.clear-team,.c-score,.counter-back,.crown-rail button,.foot-rail button'
    ),
  ]
    .filter((e) => e.offsetWidth)
    .map((e) => [e.classList[0], rect(e)]);
  for (const a of rows) {
    for (const [id, r] of Object.entries(a.parts)) {
      for (const [what, box] of center) keep('controls', dist(r, box), [a.n, id, what]);
      for (const b of rows)
        if (a.n < b.n) {
          for (const [key, box] of Object.entries(b.parts))
            keep('betweenSeats', dist(r, box), [a.n, id, b.n, key]);
        }
    }
    for (const b of rows) if (a.n < b.n) keep('targets', dist(a.target, b.target), [a.n, b.n]);
  }
  for (const [k, v] of Object.entries(min)) if (v.value < 0) issues.push([k, v.value, v.who]);
  return { min, issues, ...(detail ? { rows } : {}) };
}
function sheetMetrics() {
  const sheet = document.querySelector('dialog[open] .sheet');
  if (!sheet) return null;
  const b = sheet.getBoundingClientRect();
  const controls = [...sheet.querySelectorAll('button')]
    .filter((e) => e.offsetWidth > 0)
    .map((e) => {
      const q = e.getBoundingClientRect();
      return [
        e.dataset.do,
        Math.round(q.width),
        Math.round(q.height),
        Math.round(q.top - b.top),
        Math.round(b.bottom - q.bottom),
      ];
    });
  return {
    panel: sheet.parentElement.dataset.panel,
    scroll: sheet.scrollHeight - sheet.clientHeight,
    top: Math.round(b.top),
    bottom: Math.round(innerHeight - b.bottom),
    controls,
  };
}
module.exports = { readAtlas, metrics, sheetMetrics };
