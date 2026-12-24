// Keep this tiny script independent of the game module graph so a missing
// module still leaves an actionable screen. The offline builder inlines it.
(() => {
  try {
    if (localStorage.getItem('wutong-uno.v1.cloth') === '"green"') {
      document.documentElement.dataset.cloth = 'green';
    }
    if (localStorage.getItem('wutong-uno.v1.motion') === '"still"') {
      document.documentElement.dataset.motion = 'still';
    }
  } catch { /* A private window may have disabled storage. */ }
  function onError(event) {
    if (event.target !== window && event.target?.tagName !== 'SCRIPT') return;
    const launch = document.getElementById('startup');
    if (!launch || launch.hidden || launch.dataset.error) return;
    launch.dataset.error = 'module';
    document.getElementById('startupStatus').textContent = '游戏没有加载完整，请重试';
  }
  const slow = setTimeout(() => {
    const launch = document.getElementById('startup');
    if (launch && !launch.hidden) launch.dataset.slow = 'true';
  }, 9000);
  window.addEventListener('error', onError, true);
  window.addEventListener('uno:ready', () => {
    clearTimeout(slow);
    window.removeEventListener('error', onError, true);
  }, { once: true });
})();
