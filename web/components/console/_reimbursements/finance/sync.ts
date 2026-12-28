/**
 * Cross-tab refresh hints — port of public/app/shared/materials-sync.js.
 * Only a type string crosses the channel; no account or application data.
 */
const CHANNEL = 'nju-materials-changes';
const TYPE = 'reimbursement-created';

export function announceFinanceChange(): void {
  try {
    const channel = new BroadcastChannel(CHANNEL);
    channel.postMessage({ type: TYPE });
    channel.close();
  } catch {
    /* Focus refresh remains available when channels are unsupported. */
  }
}

export function watchFinanceChanges(refresh: () => void): () => void {
  let disposed = false;
  let refreshing = false;
  let channel: BroadcastChannel | null = null;
  const reload = () => {
    if (disposed || refreshing || document.visibilityState !== 'visible') return;
    refreshing = true;
    Promise.resolve()
      .then(refresh)
      .catch(() => {})
      .finally(() => {
        refreshing = false;
      });
  };
  window.addEventListener('focus', reload);
  document.addEventListener('visibilitychange', reload);
  try {
    channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = (event) => {
      if ((event.data as { type?: string })?.type === TYPE) reload();
    };
  } catch {
    /* A browser without channels refreshes when the console is revisited. */
  }
  return () => {
    disposed = true;
    window.removeEventListener('focus', reload);
    document.removeEventListener('visibilitychange', reload);
    channel?.close();
  };
}