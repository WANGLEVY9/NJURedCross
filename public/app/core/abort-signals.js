/** Combine abort signals without requiring the newer AbortSignal.any API. */
export function combineSignals(signals) {
  const inputs = signals.filter(Boolean);
  if (!inputs.length) return new AbortController().signal;
  if (inputs.length === 1) return inputs[0];
  if (typeof AbortSignal?.any === 'function') return AbortSignal.any(inputs);
  const controller = new AbortController();
  const listeners = [];
  const cancel = () => {
    const aborted = inputs.find(signal => signal.aborted);
    if (aborted && !controller.signal.aborted) controller.abort(aborted.reason);
    for (const [signal, listener] of listeners) signal.removeEventListener('abort', listener);
  };
  for (const signal of inputs) {
    if (signal.aborted) { cancel(); break; }
    const listener = () => cancel();
    listeners.push([signal, listener]);
    signal.addEventListener('abort', listener, { once: true });
  }
  return controller.signal;
}

/**
 * Allow the server to assemble an export. After headers, only an idle
 * transfer times out. Large downloads may keep making progress for minutes.
 * Never retry a binary POST automatically after a timeout.
 */
export function downloadBudget(caller, onProgress) {
  const controller = new AbortController();
  let timer;
  const cancel = () => controller.abort(caller.reason);
  const timeout = () => controller.abort(new DOMException('Download stalled', 'TimeoutError'));
  const progress = () => {
    clearTimeout(timer);
    if (!controller.signal.aborted) {
      timer = setTimeout(timeout, 30_000);
      onProgress?.();
    }
  };
  if (caller?.aborted) cancel();
  else {
    caller?.addEventListener('abort', cancel, { once: true });
    timer = setTimeout(timeout, 60_000);
  }
  return {
    signal: controller.signal,
    progress,
    async read(response) {
      controller.signal.throwIfAborted();
      if (!response.body?.pipeThrough || typeof TransformStream !== 'function') return response.blob();
      // Pass bytes straight through. Avoid a second full-size array of
      // chunks, and cancel the underlying reader if the caller leaves.
      const stream = response.body.pipeThrough(new TransformStream({
        transform(chunk, destination) {
          if (chunk.byteLength) progress();
          destination.enqueue(chunk);
        },
      }), { signal: controller.signal });
      return new Response(stream, { headers: { 'Content-Type': response.headers.get('Content-Type') || '' } }).blob();
    },
    dispose() {
      clearTimeout(timer);
      caller?.removeEventListener('abort', cancel);
    },
  };
}
