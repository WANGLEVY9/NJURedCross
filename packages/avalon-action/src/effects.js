export { soundscape } from './soundscape.js';
// A capped, low-resolution atmosphere layer. Effects are born at actual game
// controls. Stop painting entirely in low power mode or in a background tab.
export function glints(canvas, settings) {
  // Decorative particles are optional, including when canvas resources run out.
  const inactive = { apply() {}, burst() {}, dispose() {} };
  const pen = canvas.getContext('2d');
  if (!pen) return inactive;
  let w = 0,
    h = 0,
    raf = 0,
    next = 0,
    last = 0,
    low = false,
    slow = 0,
    quiet = false;
  const sparks = [],
    stars = [];
  for (let i = 0; i < 48; i++)
    stars.push([Math.random(), Math.random(), Math.random(), Math.random() * 6.28]);
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 44;
  const g = sprite.getContext('2d');
  if (!g) return inactive;
  const grad = g.createRadialGradient(22, 22, 0, 22, 22, 22);
  for (const [p, c] of [
    [0, '#fffde4'],
    [0.13, '#ffe89e'],
    [0.26, '#ffd8869c'],
    [0.64, '#f4c65330'],
    [1, '#ffad4800'],
  ])
    grad.addColorStop(p, c);
  g.fillStyle = grad;
  g.fillRect(0, 0, 44, 44);
  const disabled = () => !pen || settings.reduce || settings.quality === 'low' || document.hidden;
  function resize() {
    const b = canvas.getBoundingClientRect();
    const scale = Math.min(1, 1280 / Math.max(1, b.width));
    w = canvas.width = Math.max(1, Math.round(b.width * scale));
    h = canvas.height = Math.max(1, Math.round(b.height * scale));
  }
  function paint(t) {
    raf = 0;
    if (disabled() || (quiet && !sparks.length)) return;
    const fast = sparks.length > 0;
    if (t < next - 0.5) {
      raf = requestAnimationFrame(paint);
      return;
    }
    if (last && t - last > 102 && settings.quality === 'auto' && ++slow >= 5) low = true;
    last = t;
    next = t + (fast ? 15 : low ? 80 : 41);
    pen.clearRect(0, 0, w, h);
    if (!quiet) {
      const u = t * 0.00018;
      for (let i = 0; i < (low ? 18 : stars.length); i++) {
        const [x, y, k, a] = stars[i],
          z = 3.2 + 9 * k;
        const py = ((y + 1 - (((0.032 + 0.018 * k) * u) % 1)) % 1) * h;
        pen.globalAlpha = (0.17 + 0.58 * k) * (0.52 + 0.45 * Math.sin(u * 6 + a));
        pen.drawImage(sprite, x * w + Math.sin(u + k * 17) * 24, py, z, z);
      }
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const [x, y, vx, vy, birth, life, width] = sparks[i],
        age = (t - birth) / 1000;
      if (age >= life) {
        sparks.splice(i, 1);
        continue;
      }
      const k = 1 - age / life,
        travel = (1 - Math.exp(-2 * age)) / 2;
      pen.globalAlpha = Math.min(1, k * 2.25);
      const a = x + vx * travel,
        b = y + vy * travel + 184 * age * age,
        z = width * (0.5 + k);
      pen.drawImage(sprite, a - z * 0.5, b - z * 0.5, z, z);
    }
    if (!quiet || sparks.length) raf = requestAnimationFrame(paint);
    else pen.clearRect(0, 0, w, h);
  }
  function apply(pause = false) {
    quiet = pause;
    last = 0;
    next = 0;
    if (settings.quality === 'high') {
      low = false;
      slow = 0;
    }
    cancelAnimationFrame(raf);
    raf = 0;
    if (disabled() || quiet) {
      sparks.length = 0;
      pen?.clearRect(0, 0, w, h);
      return;
    }
    raf = requestAnimationFrame(paint);
  }
  function burst(target, large = false) {
    if (!target || disabled()) return;
    const b = target.getBoundingClientRect(),
      c = canvas.getBoundingClientRect();
    const x = ((b.x + 0.5 * b.width - c.x) / c.width) * w,
      y = ((b.y + 0.48 * b.height - c.y) / c.height) * h;
    for (let i = 0; i < (large ? 64 : 16) && sparks.length < 112; i++) {
      const a = Math.random() * 6.283,
        d = (100 + Math.random() * 285) * (large ? 1.65 : 0.57);
      sparks.push([
        x,
        y,
        Math.cos(a) * d,
        Math.sin(a) * d - 95,
        performance.now(),
        0.25 + Math.random() * 0.57,
        5 + Math.random() * 11,
      ]);
    }
    if (!raf) raf = requestAnimationFrame(paint);
  }
  const watcher = new ResizeObserver(resize);
  watcher.observe(canvas);
  return {
    apply,
    burst,
    dispose() {
      watcher.disconnect();
      cancelAnimationFrame(raf);
    },
  };
}

// Geometry is measured once, before any visual nodes are mounted. All public
// transitions use the compositor and finish without changing the game clock.
export function choreography(stage, settings) {
  const enabled = () => !settings.reduce && settings.quality !== 'low' && !document.hidden && !!stage.animate;
  const center = (node) => {
    const b = node.getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width };
  };
  const temp = new Set();
  function animateTransient(node, frames, options) {
    temp.add(node);
    const a = node.animate(frames, options);
    const tidy = () => {
      temp.delete(node);
      node.remove();
    };
    a.oncancel = tidy;
    a.onfinish = tidy;
  }
  function deal(back) {
    const frame = stage.querySelector('.board-frame');
    if (!enabled() || !frame) return;
    const source = center(frame);
    const targets = [...frame.querySelectorAll('.place')].map(center);
    const tray = document.createElement('div');
    tray.className = 'flight-layer';
    tray.setAttribute('aria-hidden', 'true');
    stage.querySelector('.table-page').append(tray);
    const size = Math.max(32, Math.min(70, source.w * 0.071));
    targets.forEach((p, i) => {
      const card = document.createElement('img');
      card.src = back;
      card.alt = '';
      card.className = 'flying-card';
      card.style.width = size + 'px';
      tray.append(card);
      const dx = p.x - source.x,
        dy = p.y - source.y;
      const at = (u, z, r, s) =>
        'translate3d(' +
        (source.x + dx * u) +
        'px,' +
        (source.y + dy * u - z) +
        'px,0) translate(-50%,-50%) rotateZ(' +
        r +
        'deg) scale(' +
        s +
        ')';
      const tilt = (Math.atan2(-dx, dy) * 180) / Math.PI;
      animateTransient(
        card,
        [
          { offset: 0, transform: at(0, 0, -7, 0.82), opacity: 0 },
          { offset: 0.13, transform: at(0.08, 18, 4, 1), opacity: 1 },
          { offset: 0.54, transform: at(0.69, Math.min(45, size * 0.6), tilt * 0.7, 1.05), opacity: 1 },
          { offset: 0.78, transform: at(1, 1, tilt, 0.88), opacity: 1 },
          { offset: 1, transform: at(1, 0, tilt, 0.62), opacity: 0 },
        ],
        { duration: 466, delay: i * 45, fill: 'both' }
      );
    });
    // The stage may already have changed when the transition ends.
    animateTransient(tray, [{ opacity: 1 }, { opacity: 1 }], { duration: 510 + targets.length * 45 });
  }
  function transfer(from) {
    if (!enabled()) return;
    const newSeat = stage.querySelector('.leader'),
      oldSeat = stage.querySelector('[data-seat="' + from + '"]');
    const knight = newSeat?.querySelector('.mini-chief');
    if (!knight || !oldSeat || oldSeat === newSeat) return;
    const a = center(oldSeat),
      b = center(newSeat),
      dx = a.x - b.x,
      dy = a.y - b.y;
    const lift = Math.min(66, Math.hypot(dx, dy) * 0.24);
    const frames = Array.from({ length: 23 }, (_, i) => {
      const u = i / 22,
        x = (1 - u) * dx,
        y = (1 - u) * dy - 4 * lift * u * (1 - u);
      return {
        transform:
          'translate3d(' + x + 'px,' + y + 'px,0) scale(' + (1 + 0.085 * Math.sin(Math.PI * u)) + ')',
        offset: u,
      };
    });
    knight.animate(frames, { duration: 470, easing: 'cubic-bezier(.25,.25,.2,1)' });
    newSeat
      .querySelector('.leader-note')
      ?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 190, delay: 305, fill: 'backwards' });
  }
  function reveal(dialog) {
    if (!enabled()) return;
    const root = dialog.querySelector('.award-stage');
    const width = root?.clientWidth;
    if (!width) return;
    const count = settings.quality === 'high' ? 42 : 25;
    for (let i = 0; i < count; i++) {
      const mote = document.createElement('i');
      mote.className = 'award-particle';
      root.append(mote);
      const a = ((i + Math.random() * 0.8) / count) * 2 * Math.PI;
      const speed = width * (0.39 + Math.random() * 0.38),
        g = width * 0.36;
      const frames = Array.from({ length: 15 }, (_, j) => {
        const t = j / 14,
          d = width * 0.32 + speed * (1 - Math.exp(-1.95 * t));
        return {
          offset: t,
          opacity: Math.min(1, t * 9, (1 - t) * 2),
          transform:
            'translate(' +
            Math.cos(a) * d +
            'px,' +
            (Math.sin(a) * d + g * t * t) +
            'px) rotate(' +
            (a * 57.295 + t * 220) +
            'deg) scale(' +
            (1.22 - 0.9 * t) +
            ')',
        };
      });
      animateTransient(mote, frames, {
        duration: 560 + Math.random() * 555,
        delay: 430 + Math.random() * 180,
        fill: 'both',
      });
    }
  }
  function clear() {
    for (const e of temp) {
      for (const a of e.getAnimations()) a.cancel();
      e.remove();
    }
    temp.clear();
  }
  return { deal, transfer, reveal, clear };
}
