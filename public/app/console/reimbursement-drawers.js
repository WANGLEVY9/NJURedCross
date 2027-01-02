/** Keep imperative finance overlays tied to the last authorised page load. */
export function createFinanceDrawers() {
  const open = new Map();
  return {
    track(drawer, allowed = () => true) {
      open.set(drawer, allowed);
      drawer.signal.addEventListener('abort', () => open.delete(drawer), { once: true });
      return drawer;
    },
    reconcile() {
      for (const [drawer, allowed] of open) if (!allowed()) drawer.close();
    },
    closeAll() {
      for (const drawer of open.keys()) drawer.close();
    },
  };
}
