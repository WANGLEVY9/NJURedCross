/* global setTimeout, clearTimeout, AbortSignal */
// Use the existing instrumented transport. A connection reset can replay a
// POST below the fetch layer, so each user gesture gets its own random ID.
export async function roomRequest(send, rooms, url, body, controller) {
  const { signal } = controller;
  if (body === undefined) return send(url, { method: 'GET', signal, retryCsrf: false });
  const deliveryId = Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)),
    n => n.toString(16).padStart(2, '0')).join('');
  const posted = send(url, { method: 'POST', body: { ...body, deliveryId }, signal, retryCsrf: false });
  if (url !== rooms && !url.endsWith('/join')) return posted;

  // Never send the admission again. If the reply stalls, look for the seat
  // already allocated to this request. A miss leaves the original POST alive.
  async function read(readSignal) {
    const data = await send(rooms, {
      method: 'GET', headers: { 'X-Room-Admission': deliveryId }, signal: readSignal, retryCsrf: false,
    });
    if (!data?.roomId || !data.token || !Number.isInteger(data.seat)) throw new Error('尚未收到入座确认。');
    return data;
  }
  let timer, checking;
  const early = new Promise(resolve => {
    timer = setTimeout(() => {
      if (signal.aborted) return;
      checking = read(signal);
      checking.then(resolve, () => { checking = null; });
    }, 1800);
  });
  try {
    const session = await Promise.race([posted, early]);
    if (checking) controller.abort(); // release whichever request is still outstanding
    return session;
  } catch (error) {
    const timedOut = signal.reason?.name === 'TimeoutError';
    if (signal.aborted && !timedOut) throw error;
    if (error.code !== 'incomplete_response' && ![502, 504].includes(error.status) &&
        !(globalThis.navigator?.onLine === true && (error.code === 'offline' || timedOut))) throw error;
    return timedOut ? read(AbortSignal.timeout(2000)) : checking || read(signal);
  } finally {
    clearTimeout(timer);
  }
}
