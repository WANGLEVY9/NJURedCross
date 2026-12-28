// Chromium may defer :active for taps until after touchend. Reflect only
// the key's physical state. Native click, scrolling and voting stay untouched.
export function watchKeys(root, observe) {
  const controls =
    '.hall-key,.hall-piece,.av-glyph,.av-solid,.av-dark,.av-pill,.av-person,.entry-role,.ticket,.place,.milestone,.press-key,.clear-team';
  let held = null;
  function release() {
    if (!held) return;
    held.key.removeAttribute('data-key-down');
    held = null;
  }
  observe(root, 'pointerdown', (e) => {
    if (e.pointerType === 'mouse' || !e.isPrimary || e.button !== 0) return;
    release();
    const key = e.target.closest('button:enabled');
    if (!key?.matches(controls) || !root.contains(key)) return;
    held = { key, id: e.pointerId, rect: key.getBoundingClientRect() };
    key.setAttribute('data-key-down', '');
  });
  observe(window, 'pointermove', (e) => {
    if (held?.id !== e.pointerId) return;
    const r = held.rect;
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) release();
  });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    observe(window, event, (e) => {
      if (e.pointerId === held?.id) release();
    });
  }
  for (const event of ['blur', 'pagehide', 'resize']) observe(window, event, release);
  observe(document, 'visibilitychange', release);
}
