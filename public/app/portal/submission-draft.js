// One browser-local draft for the two submission forms. Never persist the
// account identity, attachments, consents or server responses.
const KEY = 'nju-rc-submit-draft-v2';
const DELAY = 800;
const fields = [
  'kind', 'title', 'content', 'designTitle', 'designCategory', 'designContent',
  'penName', 'articleCategory', 'center', 'activity',
];

function draftFields(value) {
  return Object.fromEntries(fields.filter(key => typeof value[key] === 'string').map(key => [key, value[key]]));
}

// Construction is inert during server rendering. Listen for page lifecycle
// events only while a user edit is pending. A route change calls flush too.
export function createSubmissionDraft(host = globalThis) {
  let pending = null;
  let timer;

  function load() {
    try {
      const draft = JSON.parse(host.localStorage.getItem(KEY));
      return draft && typeof draft === 'object' && !Array.isArray(draft) ? draftFields(draft) : null;
    } catch { return null; }
  }

  function cancel() {
    if (!pending) return;
    host.clearTimeout(timer);
    pending = null;
    host.removeEventListener('pagehide', flush);
    host.document.removeEventListener('visibilitychange', onVisibility);
  }

  function flush() {
    if (!pending) return;
    const read = pending;
    cancel();
    const draft = draftFields(read());
    try {
      host.localStorage.setItem(KEY, JSON.stringify({ ...draft, savedAt: Date.now() }));
    } catch { /* Private mode and full storage must not block submission. */ }
  }

  function onVisibility() {
    if (host.document.visibilityState === 'hidden') flush();
  }

  function schedule(read) {
    if (pending) host.clearTimeout(timer);
    else {
      host.addEventListener('pagehide', flush);
      host.document.addEventListener('visibilitychange', onVisibility);
    }
    pending = read;
    timer = host.setTimeout(flush, DELAY);
  }

  function clear() {
    cancel();
    try { host.localStorage.removeItem(KEY); } catch { /* best effort */ }
  }

  return { load, schedule, flush, cancel, clear };
}
