import assert from 'node:assert/strict';
import { test } from 'node:test';
import { refreshSession, request, requestBlob, uploadAttachment, prefetchRead, getSessionState, getAccountProfile, updateAccountProfile, peekAccountProfile, logout, login, consoleApi } from '../public/app/core/api.js';

test('upstream outage/permission denial retain session; only CSRF rejection retries; 401 clears session', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const session = { ok: true, authenticated: true, csrfToken: 'synthetic', user: { username: 'fixture' } };
  let calls = [];
  const response = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  globalThis.fetch = async path => { calls.push(path); return path === '/api/auth/session' ? response(session) : response({ ok: false, code: 'seatable_auth_failed' }, 503); };
  await refreshSession();
  await assert.rejects(request('/synthetic-outage'));
  assert.equal(getSessionState().user.username, 'fixture');
  calls = [];
  globalThis.fetch = async path => { calls.push(path); return response({ ok: false, code: 'scope_denied' }, 403); };
  await assert.rejects(request('/synthetic-denied', { method: 'POST', body: {} }));
  assert.equal(calls.length, 1); assert.equal(getSessionState().user.username, 'fixture');
  calls = []; let writes = 0;
  globalThis.fetch = async path => {
    calls.push(path);
    if (path === '/api/auth/session') return response(session);
    return ++writes === 1 ? response({ ok: false, code: 'csrf_failed' }, 403) : response({ ok: true });
  };
  assert.equal((await request('/synthetic-csrf', { method: 'POST', body: {} })).ok, true);
  assert.equal(writes, 2); assert.equal(calls.filter(path => path === '/api/auth/session').length, 1);
  globalThis.fetch = async () => response({ ok: false }, 401);
  await assert.rejects(request('/synthetic-expired'));
  assert.equal(getSessionState().authenticated, false);
});

test('verification form rejections preserve the session; other 401s still expire it', async t => {
  const session = { authenticated: true, csrfToken: 'synthetic', user: { username: 'synthetic-form' } };
  let code = 'invalid_code';
  t.mock.method(globalThis, 'fetch', async path => path === '/api/auth/session'
    ? Response.json(session)
    : Response.json({ ok: false, code }, { status: 401 }));
  await refreshSession();
  const submit = path => request('/api/auth/' + path, { method: 'POST', body: {} });
  for (const path of ['verify-email', 'reset-password', 'change-password']) {
    await assert.rejects(submit(path), error => error.status === 401 && !error.isAuth);
    assert.equal(getSessionState().user.username, session.user.username);
  }
  code = 'registration_password_mismatch';
  await assert.rejects(submit('verify-email'), error => !error.isAuth);
  assert.equal(getSessionState().authenticated, true);
  await assert.rejects(submit('change-password'), error => error.isAuth);
  assert.equal(getSessionState().authenticated, false);
  await refreshSession();
  code = 'login_required';
  await assert.rejects(submit('change-password'), error => error.isAuth);
  assert.equal(getSessionState().authenticated, false);
  await refreshSession();
  code = 'invalid_code';
  await assert.rejects(request('/synthetic-read'), error => error.isAuth);
  assert.equal(getSessionState().authenticated, false);
});

test('only the issuing session can be cleared by a late JSON, download or upload response', async t => {
  let username = 'synthetic-a';
  const pending = [];
  t.mock.method(globalThis, 'fetch', async path => path === '/api/auth/session'
    ? Response.json({ authenticated: true, csrfToken: username, user: { username } })
    : new Promise(resolve => pending.push(() => resolve(Response.json({ ok: false }, { status: 401 })))));
  const previous = globalThis.XMLHttpRequest;
  t.after(() => {
    if (previous === undefined) delete globalThis.XMLHttpRequest;
    else globalThis.XMLHttpRequest = previous;
  });
  globalThis.XMLHttpRequest = class extends EventTarget {
    upload = new EventTarget();
    open() {}
    setRequestHeader() {}
    getResponseHeader() { return null; }
    send() {
      pending.push(() => {
        this.status = 401;
        this.responseText = '{}';
        this.dispatchEvent(new Event('load'));
      });
    }
  };
  const upload = () => uploadAttachment('synthetic', new File(['sample'], 'sample.txt'));
  for (const start of [() => request('/synthetic-json'), () => requestBlob('/synthetic-download'), upload]) {
    for (const change of [true, false]) {
      await refreshSession();
      const rejected = assert.rejects(start(), { status: 401 });
      assert.equal(pending.length, 1);
      if (change) username = username === 'synthetic-a' ? 'synthetic-b' : 'synthetic-a';
      await refreshSession();
      pending.shift()();
      await rejected;
      assert.equal(getSessionState().user?.username, change ? username : undefined);
    }
  }
});

test('profile memory reuse expires, saves replace it, and changed sessions reject late responses', async t => {
  const originalFetch = globalThis.fetch, originalNow = Date.now;
  t.after(() => { globalThis.fetch = originalFetch; Date.now = originalNow; });
  let now = 1000, reads = 0, writes = 0;
  Date.now = () => now;
  let session = { ok:true, authenticated:true, csrfToken:'profile-a', user:{username:'synthetic-a'} };
  const response = body => new Response(JSON.stringify(body), {headers:{'Content-Type':'application/json'}});
  let slow = null;
  globalThis.fetch = async (path, init) => {
    if(path === '/api/auth/session') return response(session);
    if(path === '/api/auth/logout') return response({ok:true});
    if(init.method === 'PATCH') { writes++; return response({ok:true, account:{realName:'Updated synthetic'}}); }
    reads++;
    if(slow) return new Promise(resolve => { slow.resolve = () => resolve(response({ok:true,account:{realName:'Late old account'}})); });
    return response({ok:true,account:{realName:'Synthetic',username:session.user.username}});
  };
  await refreshSession();
  const [first,second] = await Promise.all([getAccountProfile(),getAccountProfile()]);
  assert.equal(reads,1); assert.deepEqual(first,second);
  first.account.realName = 'Changed browser copy';
  assert.equal((await getAccountProfile()).account.realName,'Synthetic');
  assert.equal(reads,1);
  now += 60_001;
  await getAccountProfile(); assert.equal(reads,2);
  await updateAccountProfile({realName:'Updated synthetic'});
  assert.equal((await getAccountProfile()).account.realName,'Updated synthetic');
  assert.equal(writes,1); assert.equal(reads,2);
  now += 60_001; slow = {};
  const obsolete = assert.rejects(getAccountProfile(),error => error.code === 'profile_obsolete');
  session = {...session,csrfToken:'profile-b',user:{username:'synthetic-b'}};
  await refreshSession();
  assert.equal(peekAccountProfile(),null);
  slow.resolve(); await obsolete; slow = null;
  assert.equal((await getAccountProfile()).account.username,'synthetic-b');
  await logout(); assert.equal(peekAccountProfile(),null);
  await assert.rejects(getAccountProfile(),error => error.status === 401);
});

test('catalog cache refreshes and invalidates on permission changes; overviews stay live',async t=>{
 const original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});
 let reads=0,permissions=['events'];
 globalThis.fetch=async path=>Response.json(path==='/api/auth/session'?{ok:true,authenticated:true,csrfToken:'overview-user',user:{username:'overview-user',consoleAccess:true,permissions}}:{ok:true,version:++reads});
 await refreshSession();
 assert.equal((await request('/api/volunteer/workflow/catalog')).version,1);
 assert.equal((await request('/api/volunteer/workflow/catalog')).version,1);
 assert.equal((await request('/api/volunteer/workflow/catalog',{fresh:true})).version,2);
 permissions=['events','outreach'];await refreshSession();
 assert.equal((await request('/api/volunteer/workflow/catalog')).version,3);
 assert.equal((await consoleApi.outreach.overview()).version,4);
 assert.equal((await consoleApi.outreach.overview({fresh:true})).version,5);
});

test('a late startup session response cannot overwrite a newer login or logout',async t=>{
 const original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});
 const session={ok:true,authenticated:true,csrfToken:'new-login',user:{username:'new-login'}};
 let finish;
 globalThis.fetch=async path=>path==='/api/auth/session'?new Promise(resolve=>{finish=()=>resolve(Response.json({ok:true,authenticated:false}));}):Response.json(session);
 const startup=refreshSession();
 await login('new-login','synthetic-password');
 finish();await startup;
 assert.equal(getSessionState().user.username,'new-login');
 assert.equal(getSessionState().csrfToken,'new-login');
 globalThis.fetch=async path=>path==='/api/auth/session'?new Promise(resolve=>{finish=()=>resolve(Response.json(session));}):Response.json({ok:true});
 const obsolete=refreshSession();
 await logout();finish();await obsolete;
 assert.equal(getSessionState().authenticated,false);
});

test('renewing a session never retries a pending operation as a different account', async t => {
  const session = username => Response.json({ ok: true, authenticated: true, csrfToken: username, user: { username } });
  const attempted = [], pending = Promise.withResolvers();
  let username = 'synthetic-first', refreshes = 0;
  t.mock.method(globalThis, 'fetch', async path => {
    if (path === '/api/auth/session') {
      refreshes++;
      return session(username);
    }
    attempted.push(path);
    if (path === '/slow') return pending.promise;
    return Response.json({ ok: false, code: 'csrf_failed' }, { status: 403 });
  });
  await refreshSession();
  username = 'synthetic-second';
  await assert.rejects(request('/change', { method: 'POST', body: {} }), { status: 403 });
  assert.deepEqual(attempted, ['/change']);
  assert.equal(getSessionState().user.username, username);
  const slow = request('/slow', { method: 'POST', form: new FormData() });
  username = 'synthetic-third';
  await refreshSession();
  pending.resolve(Response.json({ ok: false, code: 'csrf_failed' }, { status: 403 }));
  await assert.rejects(slow, { status: 403 });
  assert.deepEqual(attempted, ['/change', '/slow']);
  assert.equal(refreshes, 3);
  assert.equal(getSessionState().user.username, username);
});

test('finance queues start a new read after writes, including a failed or ambiguous write', async t => {
  const reads = [];
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    if (init.method === 'POST') return Response.json({ ok: false }, { status: 503 });
    const pending = Promise.withResolvers();
    reads.push(pending);
    return pending.promise;
  });
  for (const root of ['/api/reimbursements', '/api/preview/reimbursements']) {
    for (const [view, post] of [['/mine', ''], ['', '/requests/one/review'], ['/finance', '/finance/move']]) {
      const before = reads.length;
      const old = request(root + view);
      await assert.rejects(request(root + post, { method: 'POST', body: {} }), { status: 503 });
      const latest = request(root + view);
      assert.equal(reads.length, before + 2);
      reads[before].resolve(Response.json({ ok: true, version: 1 }));
      await old;
      const joined = request(root + view);
      assert.equal(reads.length, before + 2);
      reads[before + 1].resolve(Response.json({ ok: true, version: 2 }));
      assert.equal((await latest).version, 2);
      assert.equal((await joined).version, 2);
    }
  }
});

test('a finance response cannot follow a change of reviewer grants or account', async t => {
  let username = 'synthetic-reviewer', financePermissions = ['initial'];
  const reads = [];
  t.mock.method(globalThis, 'fetch', async path => {
    if (path === '/api/auth/session') return Response.json({
      ok: true, authenticated: true, csrfToken: 'fixture', user: { username, financePermissions },
    });
    const pending = Promise.withResolvers();
    reads.push(pending);
    return pending.promise;
  });
  await refreshSession();
  const oldRole = assert.rejects(request('/api/reimbursements'), { code: 'finance_obsolete' });
  financePermissions = ['final'];
  await refreshSession();
  const oldUser = assert.rejects(request('/api/reimbursements'), { code: 'finance_obsolete' });
  username = 'synthetic-other';
  await refreshSession();
  const latest = request('/api/reimbursements');
  assert.equal(reads.length, 3);
  reads[0].resolve(Response.json({ ok: true, queue: 'old' }));
  reads[1].reject(new TypeError('offline'));
  reads[2].resolve(Response.json({ ok: true, queue: 'current' }));
  await Promise.all([oldRole, oldUser]);
  assert.equal((await latest).queue, 'current');
  assert.equal(reads.length, 3);
});

test('member warmup is authenticated, in flight only and isolated from a late 401', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const path = '/api/portal/workflow/me';
  const reads = [];
  let username = null;
  globalThis.fetch = async target => {
    if (target === '/api/auth/session') return Response.json({
      ok: true, authenticated: !!username, csrfToken: username, user: username && { username },
    });
    assert.equal(target, path);
    const deferred = Promise.withResolvers();
    reads.push(deferred);
    return deferred.promise;
  };
  await refreshSession();
  prefetchRead(path);
  assert.equal(reads.length, 0);
  username = 'synthetic-first';
  await refreshSession();
  prefetchRead(path);
  const old = assert.rejects(request(path), { code: 'profile_obsolete' });
  assert.equal(reads.length, 1);
  username = 'synthetic-second';
  await refreshSession();
  const current = request(path);
  assert.equal(reads.length, 2);
  reads[0].resolve(Response.json({ ok: false }, { status: 401 }));
  await old;
  assert.equal(getSessionState().user.username, username);
  const joined = request(path);
  assert.equal(reads.length, 2);
  reads[1].resolve(Response.json({ ok: true, current: true }));
  assert.deepEqual(await current, await joined);
  const fresh = request(path);
  assert.equal(reads.length, 3);
  reads[2].resolve(Response.json({ ok: true }));
  await fresh;
});

test('member records finishing after an account change cannot deliver a stale body or retry', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const path = '/api/portal/workflow/me';
  let version = 0, reads = 0;
  const started = Promise.withResolvers(), failure = Promise.withResolvers();
  globalThis.fetch = async target => {
    if (target === '/api/auth/session') return Response.json({
      ok: true, authenticated: true, csrfToken: String(version++), user: { username: 'synthetic-member' },
    });
    assert.equal(target, path);
    if (++reads > 1) return failure.promise;
    const body = new ReadableStream({
      pull(controller) { started.resolve(controller); },
    }, { highWaterMark: 0 });
    return new Response(body, { headers: { 'content-type': 'application/json' } });
  };
  await refreshSession();
  const late = assert.rejects(request(path), { code: 'profile_obsolete' });
  // Deliver the response headers in the old session, the body in the new one.
  const controller = await started.promise;
  await refreshSession();
  controller.enqueue(new TextEncoder().encode('{"ok":true,"registrations":["obsolete"]}'));
  controller.close();
  await late;
  const offline = assert.rejects(request(path), { code: 'profile_obsolete' });
  await refreshSession();
  failure.reject(new TypeError('network offline'));
  await offline;
  assert.equal(reads, 2);
});

test('a registration write detaches a pending member warmup without evicting newer reads', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const reads = [], path = '/api/portal/workflow/me';
  globalThis.fetch = async (target, init) => {
    if (init.method === 'POST') return Response.json({ ok: true });
    assert.equal(target, path);
    const deferred = Promise.withResolvers();
    reads.push(deferred);
    return deferred.promise;
  };
  const old = request(path);
  await request('/api/portal/workflow/register', { method: 'POST', body: {} });
  const updated = request(path);
  assert.equal(reads.length, 2);
  reads[0].resolve(Response.json({ ok: true, count: 0 }));
  await old;
  const joined = request(path);
  assert.equal(reads.length, 2);
  reads[1].resolve(Response.json({ ok: true, count: 1 }));
  assert.equal((await updated).count, 1);
  assert.equal((await joined).count, 1);
});

test('a profile read racing a save cannot replace the saved profile', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const response = body => new Response(JSON.stringify(body), {headers:{'Content-Type':'application/json'}});
  let finishRead;
  globalThis.fetch = async (path, init) => {
    if(path === '/api/auth/session') return response({ok:true,authenticated:true,csrfToken:'race',user:{username:'synthetic-race'}});
    if(init.method === 'PATCH') return response({ok:true,account:{realName:'Saved synthetic'}});
    return new Promise(resolve => { finishRead = () => resolve(response({ok:true,account:{realName:'Old synthetic'}})); });
  };
  await refreshSession();
  const obsolete = assert.rejects(getAccountProfile(),error => error.code === 'profile_obsolete');
  await updateAccountProfile({realName:'Saved synthetic'});
  finishRead(); await obsolete;
  assert.equal((await getAccountProfile()).account.realName,'Saved synthetic');
});
