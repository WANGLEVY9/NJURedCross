// The static graph keeps initial rendering in the page's module lifecycle.
// The offline builder calls the same mountTable() without loading a network observer.
import { observePageResources, timeBrowserPhase } from '../../../../../../public/app/core/telemetry.js';
import { requestBlob } from '../../../../../../public/app/core/api.js';
import { setVoiceTransport } from './voice-bank.js';
import { mountTable } from './ui.js';

observePageResources();
setVoiceTransport(async (path, options) => {
  const controller = new AbortController();
  const cancel = () => controller.abort(options.signal.reason);
  if (options.signal?.aborted) cancel();
  else options.signal?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(() => controller.abort(new DOMException('Voice timeout', 'TimeoutError')), 15000);
  try {
    const { blob } = await requestBlob(path, { method: 'GET', headers: options.headers, signal: controller.signal, retryCsrf: false });
    return await blob.arrayBuffer();
  } catch (error) {
    if (controller.signal.aborted) throw controller.signal.reason;
    throw error;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', cancel);
  }
});
try {
  await timeBrowserPhase('/games/uno', 'render', mountTable);
} catch (error) {
  // The first-hand loader already explains a failed image and offers retry.
  if (!document.getElementById('startup')?.dataset.error) throw error;
}
