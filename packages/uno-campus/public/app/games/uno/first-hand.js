// The initial deal can be a resumed game. Inspect its real images instead of
// preloading all 54 faces or assuming a seven-card hand.
async function ready(image) {
  if (typeof image.decode === 'function') {
    try {
      await image.decode();
    } catch {
      // A source change while the browser decodes (e.g. an avatar) can abort
      // the earlier decode even when the visible replacement is valid.
    }
  }
  if (!image.complete) {
    await new Promise(resolve => {
      const finish = () => {
        image.removeEventListener('load', finish);
        image.removeEventListener('error', finish);
        resolve();
      };
      image.addEventListener('load', finish);
      image.addEventListener('error', finish);
      if (image.complete) finish();
    });
  }
  if (!image.naturalWidth) throw new Error('牌桌图片未就绪');
}

export async function revealFirstHand(app, launch) {
  const images = app.querySelectorAll('#deckBack, #topCard, #priorCard:not([hidden]), #portrait, #hand img, #foes .avatar img');
  try {
    await Promise.all(Array.from(images, ready));
  } catch (error) {
    launch.dataset.error = 'artwork';
    launch.querySelector('[role="status"]').textContent = '牌桌图片加载失败，请重试';
    throw error;
  }
  app.removeAttribute('inert');
  app.removeAttribute('aria-busy');
  launch.hidden = true;
  window.dispatchEvent(new Event('uno:ready'));
}
