import loadAvalonPage from './controller.js';

// Keep the inherited properties short on both the controller and its popup.
// The URLs live as long as this document, including a back/forward cache visit.
const assets = globalThis.AVALON_ASSETS;
for (const key of ['wide', 'folio', 'tall', 'hero', 'pawns']) {
  const path = key + '.webp';
  if (!assets[path].startsWith('data:')) {
    document.documentElement.style.setProperty('--view-' + key, 'url(' + assets[path] + ')');
    continue;
  }
  const source = assets[path].split(',')[1];
  const bytes = Uint8Array.fromBase64
    ? Uint8Array.fromBase64(source)
    : Uint8Array.from(atob(source), (ch) => ch.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: 'image/webp' }));
  assets[path] = url;
  document.documentElement.style.setProperty('--view-' + key, 'url(' + url + ')');
}
const app = loadAvalonPage();
document.body.append(app.node);
window.frameElement?.dispatchEvent(new Event('avalon-ready'));
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) app.dispose();
});
