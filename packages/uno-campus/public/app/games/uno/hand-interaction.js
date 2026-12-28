/** Shared table prompts. Only use information already visible to this seat. */
export function turnPrompt(view) {
  const amount = view.pendingDraw;
  const moves = view.legal?.length || 0;
  if (amount > 0) {
    const kinds = new Set((view.selfHand || []).filter(c=>view.legal?.includes(c.id)).map(c=>c.kind));
    // 没有席位手牌的旧版摘要仍按旧方式显示；完整牌桌只信任实有牌种。
    if (!Array.isArray(view.selfHand) && moves) kinds.add(view.top?.kind==='wild4'?'wild4':'draw2');
    const options = [view.canChallenge && '质疑', kinds.has('draw2') && '叠+2',
      kinds.has('wild4') && '叠+4', kinds.has('wild') && '变色转罚', '抽' + amount + '张'];
    return options.filter(Boolean).join(' / ');
  }
  if (view.drewCard) return '打出新牌或过';
  if (!moves) return '无牌可出，摸一张';
  if (view.selfHand?.length === 2 && !view.selfSaidUno) return '出牌前先喊 UNO';
  return '轮到你 · ' + moves + ' 张可出';
}

/**
 * Capture clicks before the UI framework. A fresh pointerdown always starts a
 * new gesture, so inspecting a card never locks out the following quick tap.
 * @param {HTMLElement} root
 * @param {(src: string | null) => void} preview
 */
export function bindHandGestures(root, preview) {
  const selector = '.uno-hand__cards .uno-card--button';
  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  let press = null;
  let blocked = false;

  function end(cancel = false) {
    if (!press) return;
    clearTimeout(press.timer);
    blocked = cancel || press.shown;
    if (press.shown) preview(null);
    press = null;
  }
  function moved(e) {
    return Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10;
  }
  root.addEventListener('pointerdown', e => {
    if (press) { end(true); return; }
    if (!e.isPrimary || e.button !== 0) return;
    blocked = false;
    const card = e.target.closest?.(selector);
    const img = card?.querySelector('.uno-card__img');
    if (!img) return;
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, shown: false, card };
    press.timer = setTimeout(() => {
      if (!root.contains(card)) { end(true); return; }
      press.shown = true;
      preview(img.currentSrc || img.src);
    }, 420);
  }, options);
  window.addEventListener('pointermove', e => {
    if (press?.id === e.pointerId && moved(e)) end(true);
  }, options);
  window.addEventListener('pointerup', e => {
    if (press?.id === e.pointerId) end(moved(e) || !root.contains(press.card));
  }, options);
  const cancel = () => end(true);
  window.addEventListener('pointercancel', cancel, options);
  // 切换按钮焦点也会在 window 捕获阶段冒出 blur。只有窗口真正失焦才中止手势。
  window.addEventListener('blur', e => { if (e.target===window) cancel(); }, options);
  window.addEventListener('pagehide', cancel, options);
  root.addEventListener('scroll', e => {
    if (press && e.target.contains?.(press.card)) cancel();
  }, options);
  root.addEventListener('contextmenu', e => {
    if (e.target.closest?.(selector)) e.preventDefault();
  }, options);
  root.addEventListener('click', e => {
    if (blocked && e.detail !== 0 && e.target.closest?.(selector)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, options);
  return () => { controller.abort(); cancel(); };
}

/** Reveal a playable draw without scrolling the entire board or moving a visible hand. */
export function revealDraw(root) {
  const box = root?.querySelector('.uno-hand__cards');
  const card = box?.querySelector('.is-drawn.is-playable');
  if (!card || box.scrollWidth <= box.clientWidth) return;
  const frame = box.getBoundingClientRect();
  const rect = card.getBoundingClientRect();
  if (!frame.width || (rect.left >= frame.left && rect.right <= frame.right)) return;
  const scale = frame.width / box.offsetWidth;
  box.scrollLeft += (rect.left + rect.right - frame.left - frame.right) / (2 * scale);
}
