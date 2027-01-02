import assert from 'node:assert/strict';
import test from 'node:test';
import { createSubmissionDraft } from '@njuredcross/shared/submission-draft';
import { createSubmissionDraft as native } from '../../../public/app/portal/submission-draft.js';

function fixture() {
  const timers = new Set();
  const writes = [];
  let saved = null;
  const page = new EventTarget();
  const doc = new EventTarget();
  const host = Object.assign(page, {
    document: doc,
    setTimeout(fn, ms) { assert.equal(ms, 800); timers.add(fn); return fn; },
    clearTimeout(fn) { timers.delete(fn); },
    localStorage: {
      getItem: () => saved,
      setItem(key, value) {
        assert.equal(key, 'nju-rc-submit-draft-v2');
        writes.push(JSON.parse(value));
        saved = value;
      },
      removeItem() { saved = null; },
    },
  });
  const visibility = name => {
    doc.visibilityState = name;
    doc.dispatchEvent(new Event('visibilitychange'));
  };
  return { host, timers, writes, visibility, draft: createSubmissionDraft(host) };
}

test('both submission forms use one draft lifecycle and only persist form fields', () => {
  assert.equal(createSubmissionDraft, native);
  const { draft, timers, writes } = fixture();
  draft.schedule(() => ({ title: 'older' }));
  draft.schedule(() => ({ title: 'latest', articleCategory: '活动预热', activity: '合成活动', consents: true, id: 3 }));
  assert.equal(timers.size, 1);
  assert.equal(writes.length, 0);
  [...timers][0]();
  assert.equal(timers.size, 0);
  assert.ok(Number.isFinite(writes[0].savedAt));
  assert.deepEqual(draft.load(), { title: 'latest', articleCategory: '活动预热', activity: '合成活动' });
});

test('flush the final pending edit once on backgrounding, pagehide or route disposal', () => {
  const { host, draft, timers, writes, visibility } = fixture();
  for (const reason of ['hidden', 'pagehide', 'dispose']) {
    const before = writes.length;
    draft.schedule(() => ({ content: reason }));
    visibility('visible');
    assert.equal(writes.length, before);
    if (reason === 'hidden') visibility('hidden');
    if (reason === 'pagehide') host.dispatchEvent(new Event('pagehide'));
    if (reason === 'dispose') draft.flush();
    assert.equal(writes.length, before + 1);
    assert.equal(draft.load().content, reason);
    assert.equal(timers.size, 0);
    visibility('hidden');
    host.dispatchEvent(new Event('pagehide'));
    draft.flush();
    assert.equal(writes.length, before + 1);
  }
});

test('a receipt cancels outstanding saves and does not resurrect a submitted draft', () => {
  const { host, draft, timers, writes, visibility } = fixture();
  draft.schedule(() => ({ title: 'saved' }));
  draft.flush();
  draft.schedule(() => ({ title: 'pending' }));
  draft.clear();
  visibility('hidden');
  host.dispatchEvent(new Event('pagehide'));
  assert.equal(draft.load(), null);
  assert.equal(writes.length, 1);
  assert.equal(timers.size, 0);
  draft.schedule(() => ({ designContent: 'next' }));
  draft.cancel();
  draft.flush();
  assert.equal(draft.load(), null);
});

test('malformed drafts and unavailable storage do not break the editor', () => {
  const { host, draft, timers } = fixture();
  host.localStorage.getItem = () => '{';
  assert.equal(draft.load(), null);
  host.localStorage.getItem = () => '{"title":"ready","activity":[],"designContent":null,"center":false}';
  assert.deepEqual(draft.load(), { title: 'ready' });
  Object.defineProperty(host, 'localStorage', { get() { throw new Error('Blocked'); } });
  assert.equal(draft.load(), null);
  draft.schedule(() => ({ title: 'local' }));
  draft.flush();
  draft.clear();
  assert.equal(timers.size, 0);
});
