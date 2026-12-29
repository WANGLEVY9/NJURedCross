// Injected only by the website build, before the game starts. The offline
// document keeps its embedded bytes and never imports the network layer.
import { requestBlob } from '../../../public/app/core/api.js';
import { combineSignals } from '../../../public/app/core/abort-signals.js';

export async function loadSiteAudio(url, signal) {
  const deadline = new AbortController();
  const timer = setTimeout(() => deadline.abort(new DOMException('Audio download timed out', 'TimeoutError')), 30_000);
  try {
    const { blob } = await requestBlob(url, {
      method: 'GET',
      retryCsrf: false,
      signal: combineSignals([signal, deadline.signal]),
    });
    return blob.arrayBuffer();
  } finally {
    clearTimeout(timer);
  }
}
