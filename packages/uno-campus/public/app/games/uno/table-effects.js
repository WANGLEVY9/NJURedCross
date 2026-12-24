const snapshots = new WeakMap();
const colors = { r: '红', g: '绿', b: '蓝', y: '黄' };

/** Use only public state. A refresh, round change or missed play must not be replayed. */
export function tableEvent(before, view) {
  if (!before?.top || !view?.top || before.roomId !== view.roomId ||
      before.round !== view.round || before.seat !== view.seat ||
      before.seats.length !== view.seats.length || before.phase === 'over' ||
      view.phase === 'choosing' || view.phase === 'lobby') return null;
  const deltas = view.seats.map((seat, i) => seat.handCount - before.seats[i].handCount);
  const changed = deltas.flatMap((delta, i) => delta ? [i] : []);
  if (changed.length !== 1) return null;
  const seat = changed[0];
  const delta = deltas[seat];
  if (before.top.id === view.top.id) {
    if (delta <= 0 || (!before.pendingDraw && (seat !== before.turn || delta !== 1))) return null;
    return { seat, play: false, draws: delta, label: before.pendingDraw ? '罚摸 ' + delta + ' 张' : '' };
  }
  if (view.secondTop?.id !== before.top.id || seat !== before.turn ||
      ![-1, 1].includes(delta) || (delta === 1 && before.seats[seat].handCount !== 2)) return null;
  const color = colors[view.currentColor];
  const penalty = view.pendingDraw ? '待抽 ' + view.pendingDraw + ' 张' : '';
  const labels = {
    reverse: before.seats.filter(s => !s.finished).length === 2 ? '反转 · 再出一次' : '反转方向',
    skip: '跳过下家', wild: color ? '换成' + color + '色' : '换色',
    draw2: penalty, wild4: [color && color + '色', penalty].filter(Boolean).join(' · '),
  };
  return { seat, play: true, draws: delta + 1,
    label: view.phase === 'over' ? '' : labels[view.top.kind] || '' };
}

function animateTemp(parent, node, frames, timing) {
  node.setAttribute('aria-hidden', 'true');
  parent.append(node);
  const motion = node.animate(frames, timing);
  motion.onfinish = motion.oncancel = () => node.remove();
}

/** @param {HTMLElement | null} root @param {any} view */
export function updateTableEffects(root, view) {
  if (!root) return;
  const previous = snapshots.get(root);
  if (!view?.top) { snapshots.delete(root); return; }
  const now = performance.now();
  const stamp = previous?.view === view ? previous.time : now;
  snapshots.set(root, { view, time: stamp });
  if (!previous || now - previous.time > 60000 || previous.view === view ||
      document.hidden || !root.animate || root.closest('[data-motion="reduced"]') ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const event = tableEvent(previous.view, view);
  const felt = root.querySelector('.uno-board__felt');
  if (!event || !felt?.offsetWidth) return;
  const frame = felt.getBoundingClientRect();
  const scale = frame.width / felt.offsetWidth;
  if (!scale) return;
  const center = node => {
    if (!node) return null;
    const r = node.getBoundingClientRect();
    return { x: (r.left + r.width / 2 - frame.left) / scale,
      y: (r.top + r.height / 2 - frame.top) / scale };
  };
  const seat = center(root.querySelector(`.uno-seat__avatar[data-uno-seat="${event.seat}"]`));
  const hand = event.seat === view.seat && center(root.querySelector('.uno-hand__cards'));
  const origin = hand || seat;
  const top = root.querySelector('.uno-pile--discard .uno-card');
  const target = center(top);
  if (!origin || !target) return;
  if (event.play) {
    const x = origin.x - target.x, y = origin.y - target.y;
    top.animate([
      { transform: `translate(${x}px,${y}px) rotate(${x > 0 ? 15 : -15}deg) scale(.56)`, opacity: .55 },
      { transform: `translate(${x * .35}px,${y * .35 - 20}px) scale(1.08)`, opacity: 1, offset: .6 },
      { transform: 'none', opacity: 1 },
    ], { duration: 300, easing: 'cubic-bezier(.22,.68,.34,1)' });
  }
  const back = root.querySelector('.uno-pile--draw .uno-pile__img');
  const draw = center(back);
  if (event.draws && draw) {
    for (let i = 0; i < Math.min(4, event.draws); i++) {
      const card = document.createElement('img');
      card.src = back.src;
      card.className = 'uno-flight';
      animateTemp(felt, card, [
        { transform: `translate(${draw.x}px,${draw.y}px) translate(-50%,-50%) rotate(-8deg)`, opacity: 1 },
        { transform: `translate(${origin.x + i * 4}px,${origin.y}px) translate(-50%,-50%) rotate(12deg) scale(.65)`, opacity: 0 },
      ], { duration: 360, delay: i * 65 + (event.play ? 240 : 0), easing: 'ease-in' });
    }
  }
  const feedback = (text, anchor, delay) => {
    const node = document.createElement('span');
    node.className = 'uno-effect-label';
    node.textContent = text;
    const x = Math.max(75, Math.min(felt.offsetWidth - 75, anchor.x));
    const y = Math.max(46, anchor.y - 24);
    const at = dy => `translate(${x}px,${y + dy}px) translate(-50%,-50%)`;
    animateTemp(felt, node, [
      { transform: at(8), opacity: 0 }, { transform: at(0), opacity: 1, offset: .15 },
      { transform: at(-4), opacity: 1, offset: .78 }, { transform: at(-16), opacity: 0 },
    ], { duration: 950, delay });
  };
  if (event.label) feedback(event.label, event.play ? target : origin, 180);
  if (event.play && event.draws) feedback('漏喊 UNO · 罚摸 2 张', origin, 360);
}
