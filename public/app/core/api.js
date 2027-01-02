import { isVerificationInputError } from './password-policy.js';
import { createPublicReadCache } from './public-read-cache.js';
import { reportTiming } from './telemetry.js';
import { UPLOAD_TIMEOUT_MS } from './upload-retry.js';
import { combineSignals, downloadBudget } from './abort-signals.js';
/* ==========================================================================
   api.js — the single network boundary.
   The browser never holds a SeaTable token: every call goes to this origin's
   /api/* surface, which performs authorisation, masking and validation.
   ========================================================================== */



// Only a usable state finishes the handshake. EventSource keeps its own
// reconnect policy. A slow stream can still deliver data after timing out.
export function openEventStream(path, {
  signal, timeoutMs = 8500, EventSourceImpl = globalThis.EventSource, onState,
} = {}) {
  signal?.throwIfAborted();
  let source, timer, started;
  const finish = (outcome, id) => {
    if (started == null) return;
    clearTimeout(timer);
    const durationMs = performance.now() - started;
    started = null;
    // Only forward a server UUID. Never send arbitrary SSE IDs or frame data.
    const requestId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ? id : undefined;
    reportTiming({ route: path, method: 'GET', status: outcome === 'success' || outcome === 'incomplete' ? 200 : 0,
      requestId, durationMs, outcome });
  };
  const begin = () => {
    started = performance.now();
    timer = setTimeout(() => finish('timeout'), timeoutMs);
  };
  begin();
  try {
    source = new EventSourceImpl(path);
    source.addEventListener('state', event => {
      if (signal?.aborted) return;
      let view;
      try { view = JSON.parse(event.data); }
      catch { finish('incomplete', event.lastEventId); return; }
      const valid = view && typeof view === 'object' && !Array.isArray(view) && onState?.(view) !== false;
      finish(valid ? 'success' : 'incomplete', event.lastEventId);
    });
    source.addEventListener('error', () => {
      if (signal?.aborted) return;
      finish('network');
      if (source.readyState === 0) begin(); // CONNECTING: browser will retry.
    });
    signal?.addEventListener('abort', () => {
      finish('aborted');
      source.close();
    }, { once: true });
    return source;
  } catch (error) {
    finish('network');
    source?.close();
    throw error;
  }
}

export class ApiError extends Error {
  constructor(message, { status = 0, detail = null, path = '', code = '' } = {}) {
    super(message || '请求失败');
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
    this.path = path;
    this.code = code;
  }

  get isAuth() {
    return this.status === 401 && !isVerificationInputError(this.path, this.code);
  }
  get isForbidden() {
    return this.status === 403;
  }
  get isConflict() {
    return this.status === 409;
  }
  get isRateLimited() {
    return this.status === 429;
  }
  get isOffline() {
    return this.status === 0;
  }
}

const state = {
  csrfToken: null,
  user: null,
  expiresAt: null,
};

const MEMBER_WORKFLOW = '/api/portal/workflow/me';
const listeners = new Set();
// Every session read competes with concurrent updates. Only a change of
// identity or cookie, or a logout, makes older 401 responses obsolete.
let sessionVersion = 0;
let sessionRevision = 0;
let profileVersion = 0;
let financeVersion = 0;
let profileCache = null;
let profilePending = null;
const PROFILE_CACHE_MS = 60_000;

function clearProfileCache() {
  profileVersion++;
  profileCache = null;
  profilePending = null;
  inflightGets.delete(MEMBER_WORKFLOW);
}

export function onSessionChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emitSession() {
  for (const listener of listeners) listener(getSessionState());
}

export function getSessionState() {
  return { user: state.user, csrfToken: state.csrfToken, expiresAt: state.expiresAt, authenticated: Boolean(state.user) };
}

export function patchSessionUser(patch) {
  if (!state.user) return;
  setSession({ ok: true, authenticated: true, user: { ...state.user, ...patch }, csrfToken: state.csrfToken, expiresAt: state.expiresAt });
}

/**
 * Whether the signed-in account may open the operations console. The server is
 * the authority; this only lets the router send people to the right surface
 * instead of showing them a wall of 403s.
 */
export function hasConsoleAccess() {
  return state.user?.consoleAccess === true;
}

export function hasPermission(scope) {
  if (!scope) return true;
  // 财务审核权由服务器按固定职责分配，独立于物资管理模块范围。
  // 这里只用于决定管理端导航是否可见，真正的读写仍由 /api/reimbursements 单独校验。
  if (scope === 'finance') {
    return hasConsoleAccess() && Array.isArray(state.user?.financePermissions) && state.user.financePermissions.length > 0;
  }
  return hasConsoleAccess() && Array.isArray(state.user?.permissions) && state.user.permissions.includes(scope);
}

function setSession(payload) {
  sessionVersion++;
  const replaced = !payload?.user || payload.user.username !== state.user?.username || (payload.csrfToken || null) !== state.csrfToken;
  if (replaced) sessionRevision++;
  const accessChanged = replaced || payload.user.consoleAccess !== state.user?.consoleAccess
    || JSON.stringify(payload.user.permissions) !== JSON.stringify(state.user?.permissions);
  if (accessChanged) {
    clearProfileCache();
    invalidateManagementReads();
  }
  if (accessChanged || JSON.stringify(payload.user.financePermissions) !== JSON.stringify(state.user?.financePermissions)) {
    financeVersion++;
    detachFinanceReads();
  }
  state.csrfToken = payload?.csrfToken || null;
  state.user = payload?.user || null;
  state.expiresAt = payload?.expiresAt || null;
  emitSession();
}

async function parse(response, path, onProgress) {
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    let payload;
    try {
      if(onProgress&&response.body?.getReader){
        const reader=response.body.getReader(),decoder=new TextDecoder(),chunks=[];
        try{
          while(true){const {done,value}=await reader.read();if(done)break;onProgress();chunks.push(decoder.decode(value,{stream:true}));}
          chunks.push(decoder.decode());payload=JSON.parse(chunks.join(''));
        }finally{reader.releaseLock();}
      }else payload = await response.json();
    }
    catch (error) {
      if(error?.name==='AbortError')throw error;
      throw new ApiError('响应未完整接收，请重新加载。',{status:0,path,code:'incomplete_response'});
    }
    if (!response.ok || payload?.ok === false) {
      throw new ApiError(payload?.message || `请求失败（${response.status}）`, {
        status: response.status,
        detail: payload,
        path,
        code: payload?.code || '',
      });
    }
    return payload;
  }
  if (!response.ok) {
    throw new ApiError(`请求失败（${response.status}）`, { status: response.status, path });
  }
  return response;
}

/**
 * Core request. Automatically attaches the session-bound CSRF token to
 * mutating verbs and refreshes it once if the server rejects a stale token.
 *
 * Concurrent identical GETs share a single network round trip, so several
 * regions on one page can each declare the data they need without the browser
 * issuing duplicate requests.
 */
const inflightGets = new Map();
const publicReads = createPublicReadCache();
// Tab memory only; never localStorage. Auth changes and every write invalidate it.
// 与服务端展示窗口一致：模块之间往返时直接复用，刷新与写入仍真实回源。
// ttl 内直接复用；ttl 到 maxAge 之间先回旧值并在后台重取，写完仍立即回源。
const managementReads = createPublicReadCache({ttlMs:30_000,maxAgeMs:120_000});
const activityCatalogReads = createPublicReadCache({ttlMs:30_000,maxAgeMs:120_000});
// 审批人路由属于配置读取：写入会立即失效，GET 展示可复用，避免每次进入重取。
const isManagementProjection=path=>/^\/api\/volunteer\/workflow(?:\/(?:catalog|workspace|overview-activity|sources|directory|approval-routing|workspace-drafts(?:\/capabilities)?|events\/[^/]+\/(?:detail|workspace-content|running-review|final-hours|information)))?(?:\?.*)?$/.test(path);
const isOutreachOverview=path=>path==='/api/outreach/overview';
const isNotificationProjection=path=>path.split('?')[0]==='/api/notifications/overview';
const isFinancePath = path => /^\/api\/(?:preview\/)?reimbursements(?:[/?]|$)/.test(path);
function detachFinanceReads() {
  for (const path of inflightGets.keys()) if (isFinancePath(path)) inflightGets.delete(path);
}
const writeTags=path=>{
 const clean=String(path).split('?')[0];
 if(clean==='/api/auth/login'||clean==='/api/auth/logout'||clean.startsWith('/api/auth/account'))return [];
 if(clean.startsWith('/api/materials/')||isFinancePath(clean)||clean==='/api/public/materials/borrow')return ['materials'];
 if(clean.startsWith('/api/events/')||clean.startsWith('/api/volunteer/workflow/')||clean.startsWith('/api/public/events/')||clean.startsWith('/api/portal/workflow/'))return ['events'];
 if(clean.startsWith('/api/outreach/')||clean.startsWith('/api/public/submissions')||clean.startsWith('/api/public/attachments/')||clean.startsWith('/api/public/media')||clean.startsWith('/api/public/tasks/')||clean.startsWith('/api/console/showcase')||clean.startsWith('/api/console/media'))return ['outreach'];
 if(clean.startsWith('/api/community/')||clean.startsWith('/api/morning/')||clean.startsWith('/api/public/warmth'))return ['community'];
 // Untagged writes still clear every in-tab projection. A full clear is safer
 // than keeping a notification or management snapshot after an unknown write.
 return ['events','materials','outreach','community'];
};
function invalidateManagementReads(){managementReads.clear();activityCatalogReads.clear();for(const key of inflightGets.keys())if(isManagementProjection(key)||isNotificationProjection(key)||isOutreachOverview(key))inflightGets.delete(key);}
function invalidateWriteReads(tags){
 if (!tags.length || tags.includes('materials')) detachFinanceReads();
 if (!tags.length || tags.includes('events')) inflightGets.delete(MEMBER_WORKFLOW);
 if(!tags.length){invalidatePublicReads();invalidateManagementReads();return;}
 publicReads.invalidate(tags);
 managementReads.invalidate(tags);
 activityCatalogReads.invalidate(tags);
 // In-flight GETs are rare and may have started before the write; keeping the
 // historical conservative clear avoids a late response repopulating a stale
 // projection while still avoiding a full cache clear for normal writes.
 for(const key of inflightGets.keys())if(tags.length&&isPublicProjection(key))inflightGets.delete(key);
}
async function timedRead(path,options){
 if (isFinancePath(path)) {
  const version = financeVersion;
  options = { ...options, assertCurrent() {
   if (version !== financeVersion) throw new ApiError('登录状态或审核权限已变更，请重新加载报销页面。', { status: 409, path, code: 'finance_obsolete' });
  } };
 } else if (path === MEMBER_WORKFLOW) {
  // Pin the entire read, including retries, to the initiating account.
  const version = profileVersion;
  const assertCurrent = () => {
   if (version !== profileVersion) {
    throw new ApiError('登录状态已变更，请重新打开会员中心。', { status: 409, path, code: 'profile_obsolete' });
   }
  };
  options = { ...options, assertCurrent };
 }
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(new DOMException('Read deadline exceeded','TimeoutError')),12_000);
 try{
  const signal=options.signal?combineSignals([options.signal,controller.signal]):controller.signal;
  for(let attempt=0;attempt<2;attempt++){
   const attemptController=new AbortController();
   // Allow the server the overall budget before headers. Starting the stall
   // timer now cancels legitimate cold reads and repeats their database work.
   // After headers, recover a stalled body within the same overall deadline.
   let attemptTimer;
   // The six-second timer measures inactivity, not total transfer duration.
   // Headers and body chunks reset it; the outer 12-second budget never moves.
   const progress=()=>{if(attempt===0){clearTimeout(attemptTimer);attemptTimer=setTimeout(()=>attemptController.abort(new DOMException('Read attempt stalled','TimeoutError')),6_000);}};
   try{const result=await performRequest(path,{...options,onProgress:progress,signal:combineSignals([signal,attemptController.signal])});signal.throwIfAborted();return result;}
   catch(error){if(attempt||signal.aborted||(!attemptController.signal.aborted&&(!(error instanceof ApiError)||![0,502,504].includes(error.status))))throw error;}
   finally{clearTimeout(attemptTimer);}
  }
 }
 catch(error){if(controller.signal.aborted&&!options.signal?.aborted)throw new ApiError('数据加载超时，请重试。',{status:408,path,code:'read_timeout'});throw error;}
 finally{clearTimeout(timer);}
}
const isPublicProjection = path => ['/api/public/events','/api/public/overview','/api/public/workflow/events','/api/public/warmth/capabilities'].includes(path.split('?')[0]);
export function peekPublicResponse(path) { return isPublicProjection(path) ? publicReads.peek(path) : null; }
function invalidatePublicReads(){publicReads.clear();for(const key of inflightGets.keys())if(isPublicProjection(key))inflightGets.delete(key);}

export async function request(path, options = {}) {
  const method = options.method || 'GET';
  if (method !== 'GET') {
    const tags=writeTags(path);
    invalidateWriteReads(tags);
    return performRequest(path, options).finally(()=>{invalidateWriteReads(tags);});
  }
  // Abortable reads retain their caller's own cancellation rather than sharing.
  if(options.signal)return timedRead(path,options);
  if(isPublicProjection(path))return publicReads.get(path,()=>timedRead(path,options),{fresh:options.fresh});
  if(path==='/api/volunteer/workflow/catalog'&&hasPermission('events'))return activityCatalogReads.get(path,()=>timedRead(path,options),{fresh:options.fresh});
  if(isManagementProjection(path)&&hasPermission('events'))return managementReads.get(path,()=>timedRead(path,options),{fresh:options.fresh});
  if(isOutreachOverview(path)&&hasPermission('outreach'))return managementReads.get(path,()=>timedRead(path,options),{fresh:options.fresh});
  if(isNotificationProjection(path)&&getSessionState().authenticated)return managementReads.get(path,()=>timedRead(path,options),{fresh:options.fresh});
  const existing = inflightGets.get(path);
  if (existing) return existing;
  const promise = timedRead(path, options).finally(() => {
    // A write or session change may have detached this read and started another.
    if (inflightGets.get(path) === promise) inflightGets.delete(path);
  });
  inflightGets.set(path, promise);
  return promise;
}

/**
 * 导航预取：鼠标或键盘焦点落到某个管理模块时，先把它的第一屏数据取回来。
 * 结果留在读缓存里，真正进入页面时的非 fresh 读取会直接命中；
 * 预取失败静默忽略，页面仍按正常路径加载。
 */
export function prefetchRead(path){
  if(!getSessionState().authenticated)return;
  void request(path).catch(()=>{});
}

export async function downloadFile(path, filename) {
  // Validate the session and approved records through the shared error boundary.
  // A native HTTP attachment also works in embedded browsers that reject blob downloads.
  await request(path, { method: 'HEAD' });
  const link = document.createElement('a');
  link.href = path;
  link.download = filename;
  link.dataset.native = 'true';
  document.body.append(link);
  link.click();
  link.remove();
}

async function performRequest(path, options = {}) {
  const start=performance.now(),clientTrace=globalThis.crypto?.randomUUID?.();
  let status=0,requestId=null,headersMs,outcome='success';
  try{return await executeRequest(path,{...options,headers:{...options.headers,...(clientTrace?{'X-Client-Trace-ID':clientTrace}:{})},onResponse:response=>{status=response.status;headersMs=performance.now()-start;requestId=response.headers.get('x-request-id');options.onProgress?.();}});}
  catch(error){outcome=options.signal?.aborted?(options.signal?.reason?.name==='TimeoutError'?'timeout':'aborted'):error?.code==='incomplete_response'?'incomplete':status?'http':'network';throw error;}
  finally{reportTiming({route:path,method:options.method||'GET',status,requestId,clientTrace,headersMs,durationMs:performance.now()-start,outcome:outcome==='success'&&status>=400?'http':outcome});}
}

async function executeRequest(path, { method = 'GET', body, form, headers = {}, signal, retryCsrf = true, onResponse, onProgress, assertCurrent } = {}) {
  assertCurrent?.();
  const revision = sessionRevision;
  const username = state.user?.username;
  const init = { method, headers: { Accept: 'application/json', ...headers }, credentials: 'same-origin', signal };
  if (form) {
    init.body = form;
  } else if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  if (method !== 'GET' && method !== 'HEAD' && state.csrfToken) {
    init.headers['X-CSRF-Token'] = state.csrfToken;
  }

  let response;
  try {
    response = await fetch(path, init);
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ApiError('网络连接中断，请检查网络后重试。', { status: 0, path, code: 'offline' });
  }

  onResponse?.(response);
  assertCurrent?.();
  const csrfRejected = response.status === 403 && retryCsrf && method !== 'GET'
    && (await response.clone().json().catch(() => null))?.code === 'csrf_failed';
  if (csrfRejected && revision === sessionRevision) {
    const refreshed = await refreshSession().catch(() => null);
    if (refreshed?.authenticated && refreshed.user?.username === username) {
      return performRequest(path, { method, body, form, headers, signal, retryCsrf: false });
    }
  }
  if (response.status === 401) {
    const code = method === 'POST' && path.startsWith('/api/auth/')
      ? (await response.clone().json().catch(() => null))?.code
      : undefined;
    if (revision === sessionRevision && !isVerificationInputError(path, code)) setSession(null);
  }
  const data = await parse(response, path, onProgress);
  assertCurrent?.();
  return data;
}

/**
 * Binary request (zip download). Mirrors performRequest but resolves the raw
 * blob plus the Content-Disposition header, so callers can save it with a
 * server-chosen filename. Errors still surface as ApiError (JSON body).
 */
export async function requestBlob(path, options = {}) {
  const start=performance.now(),clientTrace=globalThis.crypto?.randomUUID?.();
  let status=0,requestId,outcome='success';
  const budget = downloadBudget(options.signal, options.onProgress);
  try{
    return await executeBlob(path, { ...options, signal: budget.signal }, clientTrace, budget, response=>{
      budget.progress();
      status=response.status;
      requestId=response.headers.get('x-request-id');
    });
  }catch(error){
    if (budget.signal.aborted && budget.signal.reason?.name === 'TimeoutError' && !options.signal?.aborted) {
      outcome = 'timeout';
      throw new ApiError('文件下载超时，请检查网络后重试。', { status: 408, path, code: 'download_timeout' });
    }
    outcome=options.signal?.aborted?(options.signal.reason?.name==='TimeoutError'?'timeout':'aborted'):status>=400?'http':status?'incomplete':error?.name==='AbortError'?'aborted':'network';
    throw error;
  }finally{
    budget.dispose();
    reportTiming({route:path,phase:'binary',method:options.method||(options.body===undefined?'GET':'POST'),status,requestId,clientTrace,durationMs:performance.now()-start,outcome:status>=400?'http':outcome});
  }
}

async function executeBlob(path, { method, body, headers = {}, retryCsrf = true, signal } = {}, clientTrace, budget, onResponse) {
 const revision = sessionRevision;
 const username = state.user?.username;
 const verb = method || (body === undefined ? 'GET' : 'POST');
 const init = { method: verb, headers: { ...headers, ...(clientTrace?{'X-Client-Trace-ID':clientTrace}:{}) }, credentials: 'same-origin', signal };
  if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  if (method !== 'GET' && method !== 'HEAD' && state.csrfToken) {
    init.headers['X-CSRF-Token'] = state.csrfToken;
  }
  let response;
  try {
    response = await fetch(path, init);
    onResponse(response);
  } catch (error) {
    if (signal?.aborted || error?.name === 'AbortError') throw error;
    throw new ApiError('网络连接中断，请检查网络后重试。', { status: 0, path, code: 'offline' });
  }
  if (response.status === 403 && retryCsrf) {
    const payload = await response.clone().json().catch(() => null);
    if (payload?.code === 'csrf_failed' && revision === sessionRevision) {
      const refreshed = await refreshSession().catch(() => null);
      if (refreshed?.authenticated && refreshed.user?.username === username) {
        return requestBlob(path, { method, body, headers, retryCsrf: false, signal, onProgress: budget.progress });
      }
    }
  }
  if (response.status === 401 && revision === sessionRevision) setSession(null);
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new ApiError(payload?.message || `请求失败（${response.status}）`, {
      status: response.status, path, code: payload?.code || 'request_failed', payload,
    });
  }
  const blob = await budget.read(response);
  signal?.throwIfAborted();
  return { blob, disposition: response.headers.get('Content-Disposition') || '' };
}

/* --------------------------------------------------------------------------
   Authentication
   -------------------------------------------------------------------------- */
export async function refreshSession() {
  const version = sessionVersion;
  const payload = await request('/api/auth/session');
  if (version !== sessionVersion) return { ok: true, ...getSessionState() };
  if (payload.authenticated) setSession(payload);
  else setSession(null);
  return payload;
}

export async function login(username, password) {
  const payload = await request('/api/auth/login', { method: 'POST', body: { username, password } });
  setSession(payload);
  return payload;
}

/* --------------------------------------------------------------------------
   Identity: self-registration with e-mail verification (smail-bound)
   -------------------------------------------------------------------------- */
export async function getRegistrationConfig() {
  return request('/api/auth/registration-config');
}

export async function registerAccount(body) {
  return request('/api/auth/register', { method: 'POST', body });
}

export async function resendEmailCode(email, purpose = 'register') {
  return request('/api/auth/email-codes', { method: 'POST', body: { email, purpose } });
}

/** Verifying an e-mail signs the account in, so the session is adopted here. */
export async function verifyEmail(email, code, password) {
  const payload = await request('/api/auth/verify-email', { method: 'POST', body: { email, code, password } });
  setSession(payload);
  return payload;
}

export async function resetPassword(email, code, password) {
  const payload = await request('/api/auth/reset-password', { method: 'POST', body: { email, code, password } });
  setSession(null);
  return payload;
}

export async function sendPasswordChangeCode() {
  return request('/api/auth/change-password/code', {method:'POST',body:{}});
}

export async function changePassword(code, password) {
  const payload = await request('/api/auth/change-password', {method:'POST',body:{code,password}});
  setSession(null);
  return payload;
}

/** Private, short-lived memory only; never persisted in browser storage. */
export function peekAccountProfile() {
  if (!state.user || !profileCache || Date.now() - profileCache.at >= PROFILE_CACHE_MS) return null;
  return structuredClone(profileCache.payload);
}
export async function getAccountProfile({fresh=false}={}) {
  const cached = fresh?null:peekAccountProfile();
  if (cached) return cached;
  if (!state.user) throw new ApiError('请先登录。', { status: 401 });
  if (profilePending) {const payload=structuredClone(await profilePending);if(fresh&&typeof window!=='undefined')window.dispatchEvent(new Event('account-profile-updated'));return payload;}
  if(fresh)profileCache=null;
  const version = profileVersion;
  const pending = performRequest('/api/auth/account').then(payload => {
    if (version !== profileVersion || !state.user) throw new ApiError('登录状态已变更，请重新打开个人中心。', { code: 'profile_obsolete' });
    profileCache = { payload, at: Date.now() };
    return payload;
  }).finally(() => { if (profilePending === pending) profilePending = null; });
  profilePending = pending;
  const payload=structuredClone(await pending);
  if(fresh&&typeof window!=='undefined')window.dispatchEvent(new Event('account-profile-updated'));
  return payload;
}
export async function updateAccountProfile(body) {
  clearProfileCache();
  const version = profileVersion;
  const payload = await request('/api/auth/account', {method:'PATCH',body});
  if (version !== profileVersion || !state.user) throw new ApiError('登录状态已变更。', { code: 'profile_obsolete' });
  // The PATCH already returns the synchronized profile; avoid a second sync GET.
  profileCache = { payload, at: Date.now() };
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('account-profile-updated'));
  return payload;
}

export async function logout() {
  try {
    await request('/api/auth/logout', { method: 'POST' });
  } finally {
    setSession(null);
  }
}

/* --------------------------------------------------------------------------
   Console (authenticated) surface
   -------------------------------------------------------------------------- */
export const materialManagementApiRoot = () => getSessionState().user?.localPreview === true ? '/api/preview/materials' : '/api/materials';

export const console_ = {
  search: (query) => {
    const params = new URLSearchParams({ q: query });
    return request(`/api/console/search?${params.toString()}`);
  },
  morning: {
    cards: ({ status = '', q = '' } = {}) => {
      const search = new URLSearchParams();
      if (status) search.set('status', status);
      if (q) search.set('q', q);
      const query = search.toString();
      return request(`/api/community/morning/cards${query ? `?${query}` : ''}`);
    },
    card: (id) => request(`/api/community/morning/cards/${encodeURIComponent(id)}`),
    review: (id, body) => request(`/api/community/morning/cards/${encodeURIComponent(id)}/review`, { method: 'POST', body }),
    invitations: () => request('/api/community/morning/invitations'),
    revisions: ({ status = '' } = {}) => request(`/api/community/morning/revisions${status ? `?status=${encodeURIComponent(status)}` : ''}`),
    revision: (id) => request(`/api/community/morning/revisions/${encodeURIComponent(id)}`),
    reviewRevision: (id, body) => request(`/api/community/morning/revisions/${encodeURIComponent(id)}/review`, { method: 'POST', body }),
    reports: ({ status = '' } = {}) => {
      const query = status ? `?status=${encodeURIComponent(status)}` : '';
      return request(`/api/community/morning/reports${query}`);
    },
    decideReport: (id, action, body) => request(`/api/community/morning/reports/${encodeURIComponent(id)}/${action}`, { method: 'POST', body }),
    members: () => request('/api/community/morning/members'),
    blacklist: ({ status = '' } = {}) => {
      const query = status ? `?status=${encodeURIComponent(status)}` : '';
      return request(`/api/community/morning/blacklist${query}`);
    },
    blacklistAccount: (body) => request('/api/community/morning/blacklist', { method: 'POST', body }),
    releaseBlacklist: (id) => request(`/api/community/morning/blacklist/${encodeURIComponent(id)}/release`, { method: 'POST', body: {} }),
  },

  health: ({ summary = false } = {}) => request(summary ? '/api/health?summary=true' : '/api/health'),
  updateAvatar: (form) => request('/api/auth/avatar', { method: 'POST', form }),
  // 服务端对总览有 15 秒缓存；显式刷新必须带查询参数才能绕过。
  notifications: (options = {}) => request(`/api/notifications/overview${options.fresh ? '?fresh=1' : ''}`, options),
  audit: (limit = 60) => request(`/api/audit/recent?limit=${encodeURIComponent(limit)}`),
  auditLogs: (query = '') => request(`/api/audit/logs${query ? `?${query}` : ''}`),

  materials: {
    overview: (options = {}) => request('/api/materials/overview', options),
    scan: (code) => request(`/api/materials/scan?code=${encodeURIComponent(code)}`),
    qrUrl: (id) => `/api/materials/inventory/${encodeURIComponent(id)}/qr`,
    createApplication: (body) => request('/api/materials/applications', { method: 'POST', body }),
    approve: (id) => request(`/api/materials/applications/${encodeURIComponent(id)}/approve`, { method: 'POST', body: {} }),
    reject: (id, reason) => request(`/api/materials/applications/${encodeURIComponent(id)}/reject`, { method: 'POST', body: { reason } }),
    checkout: (id, form) => request(`/api/materials/applications/${encodeURIComponent(id)}/checkout`, { method: 'POST', form }),
    returnItems: (id, form) => request(`/api/materials/applications/${encodeURIComponent(id)}/return`, { method: 'POST', form }),
    transaction: (body) => request('/api/materials/transactions', { method: 'POST', body }),
    schema: () => request('/api/materials/schema'),
    updateInventory: (id, body) => request(`/api/materials/inventory/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
    createInventoryDemo: (body) => request(`${materialManagementApiRoot()}/inventory`, { method: 'POST', body }),
    movementDemo: (form) => request(`${materialManagementApiRoot()}/movements`, { method: 'POST', form }),
    updateAvailabilityDemo: (id, body) => request(`${materialManagementApiRoot()}/inventory/${encodeURIComponent(id)}/availability`, { method: 'PATCH', body }),
    flows: (filters = {}) => {
      const query = new URLSearchParams();
      for (const [key, value] of Object.entries(filters)) if (value !== '' && value !== null && value !== undefined) query.set(key, String(value));
      return request(`/api/materials/flows?${query}`);
    },
    retrySync: (id) => request(`/api/materials/flows/${encodeURIComponent(id)}/retry-sync`, { method: 'POST', body: {} }),
    reviewFlow: (id, note) => request(`/api/materials/flows/${encodeURIComponent(id)}/review`, { method: 'PATCH', body: { note } }),
    capacity: () => request('/api/materials/capacity'),
    archivePreview: (before, options) => request(`/api/materials/archive?before=${encodeURIComponent(before)}`, options),
    archive: (before, confirm, previewToken) => request(`/api/materials/archive?before=${encodeURIComponent(before)}`, { method: 'POST', retryCsrf: false, body: { confirm, previewToken } }),
    restoreFlows: (flowIds) => request('/api/materials/archive/restore', { method: 'POST', retryCsrf: false, body: { flowIds } }),
  },

  venues: {
    rooms: (options) => request('/api/venues', options),
    workspace: (options) => request('/api/venues?view=workspace', options),
    createRoom: (body, { signal } = {}) => request('/api/venues/rooms', { signal, method: 'POST', body }),
    updateRoom: (id, body, { signal } = {}) => request(`/api/venues/rooms/${encodeURIComponent(id)}`, { signal, method: 'PATCH', body }),
    applications: (filters = {}, options) => {
      const query = new URLSearchParams();
      for (const [key, value] of Object.entries(filters)) if (value !== '' && value !== null && value !== undefined) query.set(key, String(value));
      return request(`/api/venues/applications${query.toString() ? `?${query}` : ''}`, options);
    },
    review: (id, body, { signal } = {}) => request(`/api/venues/applications/${encodeURIComponent(id)}/review`, { signal, method: 'POST', body }),
    cancel: (id, { signal } = {}) => request(`/api/venues/applications/${encodeURIComponent(id)}/cancel`, { signal, method: 'POST', body: {} }),
    calendar: (options) => request('/api/venues/calendar', options),
  },

  events: {
    overview: (options = {}) => request('/api/events/overview', options),
    schemaPreview: () => request('/api/events/schema-preview'),
    create: (body) => request('/api/events', { method: 'POST', body }),
    addSession: (eventId, body) => request(`/api/events/${encodeURIComponent(eventId)}/sessions`, { method: 'POST', body }),
    publish: (eventId) => request(`/api/events/${encodeURIComponent(eventId)}/publish`, { method: 'POST', body: {} }),
    close: (eventId) => request(`/api/events/${encodeURIComponent(eventId)}/close`, { method: 'POST', body: {} }),
    register: (eventId, body) => request(`/api/events/${encodeURIComponent(eventId)}/registrations`, { method: 'POST', body }),
    cancel: (registrationId) => request(`/api/events/registrations/${encodeURIComponent(registrationId)}/cancel`, { method: 'POST', body: {} }),
    checkIn: (registrationId, token) => request(`/api/events/registrations/${encodeURIComponent(registrationId)}/check-in`, { method: 'POST', body: { token } }),
  },

  notices: {
    list: (eventId) => request(`/api/event-notices${eventId ? `?eventId=${encodeURIComponent(eventId)}` : ''}`),
    preview: (body) => request('/api/event-notices/preview', { method: 'POST', body }),
    create: (body) => request('/api/event-notices', { method: 'POST', body }),
    publish: (noticeId) => request(`/api/event-notices/${encodeURIComponent(noticeId)}/publish`, { method: 'POST', body: {} }),
    archive: (noticeId) => request(`/api/event-notices/${encodeURIComponent(noticeId)}/archive`, { method: 'POST', body: {} }),
  },

  attachments: {
    list: (eventId) => request(`/api/event-attachments${eventId ? `?eventId=${encodeURIComponent(eventId)}` : ''}`),
    njuboxStatus: () => request('/api/event-attachments/njubox-status'),
    upload: (form) => request('/api/event-attachments', { method: 'POST', form }),
    reference: (body) => request('/api/event-attachments', { method: 'POST', body }),
  },

  volunteer: {
    overview: (options = {}) => request('/api/volunteer/overview', options),
    activityOverview: (options = {}) => request('/api/volunteer/workflow/overview-activity', options),
    hoursPreview: (registrationIds, exportConfigId) => request('/api/volunteer/hours-preview', { method: 'POST', body: { registrationIds, ...(exportConfigId ? { exportConfigId } : {}) } }),
  },

  outreach: {
    overview: (options = {}) => request('/api/outreach/overview', options),
    schemaPreview: () => request('/api/outreach/schema-preview'),
    review: (contentId, body) => request(`/api/outreach/reviews/${encodeURIComponent(contentId)}`, { method: 'POST', body }),
    schedule: (contentId, body) => request(`/api/outreach/publications/${encodeURIComponent(contentId)}/schedule`, { method: 'POST', body }),
    result: (contentId, body) => request(`/api/outreach/publications/${encodeURIComponent(contentId)}/result`, { method: 'POST', body }),
    publicSubmissions: () => request('/api/outreach/public-submissions'),
    submissionAttachments: (id) => request(`/api/outreach/public-submissions/${encodeURIComponent(id)}/attachments`),
    // v3 多级审核工作流（按栏目选人 / 清单 / 审核链 / 逐级推进 / 意见 Word）
    assignees: (category = '') => request(`/api/outreach/assignees${category ? `?category=${encodeURIComponent(category)}` : ''}`),
    checklist: () => request('/api/outreach/checklist'),
    // 初审「含美编招募」：按姓名或学号精确检索名册（只返回 姓名/学号/院系/邮箱）
    members: (query) => request(`/api/outreach/members?q=${encodeURIComponent(String(query || '').trim())}`),
    reviewChain: (contentId) => request(`/api/outreach/reviews/${encodeURIComponent(contentId)}/chain`),
    reviewStep: (contentId, body) => request(`/api/outreach/reviews/${encodeURIComponent(contentId)}/step`, { method: 'POST', body }),
    // 意见 Word：走 requestBlob 以自动注入会话 CSRF（不可用裸 fetch 读 meta[name="csrf-token"]
    // ——该标签从未被注入，token 会是空串，导致 403 csrf_failed）。
    opinion: (contentId, body) => requestBlob(`/api/outreach/reviews/${encodeURIComponent(contentId)}/opinion`, { method: 'POST', body }),
    // 重发同一轮退回意见（不新增退回次数）：投稿人没收到邮件时的补救入口。
    resendOpinion: (contentId, body) => request(`/api/outreach/reviews/${encodeURIComponent(contentId)}/opinion/resend`, { method: 'POST', body }),
  },

  community: {
    overview: (options = {}) => request('/api/community/overview', options),
    matchingPreview: () => request('/api/community/matching-preview'),
    submissions: ({ view = '', fresh = false } = {}) => {
      const query = view ? `?view=${encodeURIComponent(view)}` : '';
      return request(`/api/community/submissions${query}`, { fresh });
    },
    submit: (body) => request('/api/community/submissions', { method: 'POST', body }),
    reviewSubmission: (id, body) => request(`/api/community/submissions/${encodeURIComponent(id)}/review`, { method: 'POST', body }),
    consent: (body) => request('/api/community/consent', { method: 'POST', body }),
    withdraw: (program) => request(`/api/community/consent/${encodeURIComponent(program)}/withdraw`, { method: 'POST', body: {} }),
    interests: () => request('/api/community/interests'),
    warmthReports: () => request('/api/community/warmth-reports'),
    decideWarmthReport: (id, action, body) => request(`/api/community/warmth-reports/${encodeURIComponent(id)}/${action}`, { method: 'POST', body }),
    decideInterest: (id, action) => request(`/api/community/interests/${encodeURIComponent(id)}/${action}`, { method: 'POST', body: {} }),
    kickInterest: (id) => request(`/api/community/interests/${encodeURIComponent(id)}/kick`, { method: 'POST', body: {} }),
    blacklistInterest: (id, body) => request(`/api/community/interests/${encodeURIComponent(id)}/blacklist`, { method: 'POST', body }),
    warmthBlacklist: () => request('/api/community/warmth-blacklist'),
    warmthMember: (ref) => request(`/api/community/warmth-members/${encodeURIComponent(ref)}`),
    blessingLibrary: () => request('/api/community/blessing-library'),
    blacklistParticipant: (body) => request('/api/community/warmth-blacklist', { method: 'POST', body }),
    releaseBlacklist: (id) => request(`/api/community/warmth-blacklist/${encodeURIComponent(id)}/release`, { method: 'POST', body: {} }),
    releaseBlacklistByRef: (body) => request('/api/community/warmth-blacklist/release', { method: 'POST', body }),
  },

  // v3 S5 任务与技能（控制台）
  tasks: {
    publish: (body) => request('/api/console/tasks', { method: 'POST', body }),
    // v3.1：任务申领审核队列与审核
    claims: () => request('/api/console/tasks/claims'),
    reviewClaim: (claimId, body) => request(`/api/console/tasks/claims/${encodeURIComponent(claimId)}/review`, { method: 'POST', body }),
  },
  skills: {
    queue: () => request('/api/console/skills'),
    review: (skillId, body) => request(`/api/console/skills/${encodeURIComponent(skillId)}/review`, { method: 'POST', body }),
  },

  // v3 N1 影像审核（控制台）：精选确认队列 + 删除审核队列。
  media: {
    picksQueue: () => request('/api/console/media/picks'),
    pickConfirm: (ids) => request('/api/console/media/picks/confirm', { method: 'POST', body: { ids } }),
    deleteQueue: () => request('/api/console/media/deletes'),
    deleteReview: (photoId, decision) => request(`/api/console/media/${encodeURIComponent(photoId)}/delete-review`, { method: 'POST', body: { decision } }),
    // 审核端预览：缩略图直接给 <img src>，原图直链用于「查看原图」。
    thumbUrl: (photoId) => `/api/console/media/${encodeURIComponent(photoId)}/thumb`,
    // 同源代理原图：浏览器 canvas 需要读像素，跨域直链会污染画布。
    rawUrl: (photoId) => `/api/console/media/${encodeURIComponent(photoId)}/raw`,
    originalLink: (photoId) => request(`/api/console/media/${encodeURIComponent(photoId)}/link`),
    // 回填缩略图：审核端浏览器压好后以 multipart 回存（CSRF 由 request 自动带）。
    saveThumbnail: (photoId, blob) => {
      const form = new FormData();
      form.append('thumbnail', blob, 'thumb.jpg');
      return request(`/api/console/media/${encodeURIComponent(photoId)}/thumb`, { method: 'POST', form });
    },
  },

  // v3 S7 宣传展示维护（控制台）：半自动导入 + 列表管理。
  showcase: {
    items: () => request('/api/console/showcase/items'),
    extract: (body) => request('/api/console/showcase/extract', { method: 'POST', body }),
    // 抓取被公众号反爬拦下时的手动补全：标题 + 封面图地址照样落库。
    manual: (body) => request('/api/console/showcase/manual', { method: 'POST', body }),
    update: (itemId, patch) => request(`/api/console/showcase/items/${encodeURIComponent(itemId)}`, { method: 'PATCH', body: patch }),
    remove: (itemId) => request(`/api/console/showcase/items/${encodeURIComponent(itemId)}`, { method: 'DELETE' }),
  },

  data: {
    rows: (table) => request(`/api/rows?table=${encodeURIComponent(table)}`),
    appendRow: (table, row) => request('/api/rows', { method: 'POST', body: { table, row } }),
    updateRow: (table, rowId, row) => request(`/api/rows/${encodeURIComponent(rowId)}`, { method: 'PUT', body: { table, row } }),
    deleteRow: (table, rowId) => request(`/api/rows/${encodeURIComponent(rowId)}?table=${encodeURIComponent(table)}`, { method: 'DELETE' }),
  },

  state: {
    schemaPreview: () => request('/api/state/schema-preview'),
  },
};

/* --------------------------------------------------------------------------
   Public (unauthenticated reads, login-gated writes) surface
   -------------------------------------------------------------------------- */
export const portal = {
  me: () => request('/api/portal/me'),
  warmthState: () => request('/api/portal/me?view=warmth'),
};

export const morningApi = {
  invitations: () => request('/api/morning/invitations/mine'),
  card: () => request('/api/morning/card'),
  plaza: () => request('/api/morning/cards'),
  plazaCard: (id) => request(`/api/morning/cards/${encodeURIComponent(id)}`),
  favorites: () => request('/api/morning/favorites'),
  addFavorite: (id) => request(`/api/morning/favorites/${encodeURIComponent(id)}`, { method: 'POST', body: {} }),
  removeFavorite: (id) => request(`/api/morning/favorites/${encodeURIComponent(id)}`, { method: 'DELETE', body: {} }),
  tags: () => request('/api/morning/tags'),
  createTag: (tag) => request('/api/morning/tags', { method: 'POST', body: { tag } }),
  invite: (id, body) => request(`/api/morning/cards/${encodeURIComponent(id)}/invitations`, { method: 'POST', body }),
  inviteFeedback: (token) => request(`/api/morning/invitations/feedback/${encodeURIComponent(token)}`),
  confirmInviteFeedback: (token, body = {}) => request(`/api/morning/invitations/feedback/${encodeURIComponent(token)}`, { method: 'POST', body }),
  submitCard: (body) => request('/api/morning/card', { method: 'POST', body }),
  withdrawCard: () => request('/api/morning/card/withdraw', { method: 'POST', body: {} }),
};

export const publicApi = {
  craneMessages: () => request('/api/public/cranes'),
  submitCraneMessage: body => request('/api/public/cranes', { method: 'POST', body }),
  overview: () => request('/api/public/overview'),
  // v3 第 3/12 项：笔名绑定（GET 读状态 / POST 首次绑定）。
  penName: () => request('/api/portal/pen-name'),
  bindPenName: (penName) => request('/api/portal/pen-name', { method: 'POST', body: { penName } }),
  // v3 第 5/15 项：文创类型/栏目/展示分类字典下发。
  writingTypes: () => request('/api/public/writing-types'),
  events: (params = {}, options = {}) => {
    const search = new URLSearchParams();
    if (params.status) search.set('status', params.status);
    if (params.campus) search.set('campus', params.campus);
    if (params.q) search.set('q', params.q);
    const query = search.toString();
    return request(`/api/public/events${query ? `?${query}` : ''}`,options);
  },
  event: (eventId) => request(`/api/public/events/${encodeURIComponent(eventId)}`),
  register: (eventId, body) => request(`/api/public/events/${encodeURIComponent(eventId)}/registrations`, { method: 'POST', body }),
  lookup: (body) => request('/api/public/registrations/lookup', { method: 'POST', body }),
  materialRequest: (body) => request('/api/public/materials/requests', { method: 'POST', body }),
  // v2：文字稿件（实名）与文创设计（笔名匿名）分端点提交。
  submissionArticle: (body) => request('/api/public/submissions/article', { method: 'POST', body }),
  submissionDesign: (body) => request('/api/public/submissions/design', { method: 'POST', body }),
  attachmentSlot: (body) => request('/api/public/attachments', { method: 'POST', body }),
  attachmentTicket: (id, body) => request(`/api/public/attachments/${encodeURIComponent(id)}/upload-ticket`, { method: 'POST', body }),
  attachmentConfirm: (id, ticketId) => request(`/api/public/attachments/${encodeURIComponent(id)}/confirm`, { method: 'POST', body: { ticketId } }),
  myAttachments: () => request('/api/public/attachments/mine'),
  attachmentDelete: (attachmentId) => request(`/api/public/attachments/${encodeURIComponent(attachmentId)}`, { method: 'DELETE' }),
  warmthInterest: (body) => request('/api/public/warmth/interest', { method: 'POST', body }),

  materialCatalog: () => request('/api/public/materials/catalog'),
  materialBorrowEligibility: () => request('/api/public/materials/borrow-eligibility'),
  materialLoans: () => request('/api/public/materials/loans'),
  materialReturn: form => request('/api/public/materials/returns', { method: 'POST', form }),
  materialReturnsMine: () => request('/api/public/materials/returns'),
  venueRooms: (options) => request('/api/public/venues', options),
  venueMyApplications: (options) => request('/api/public/venues/my-applications', options),
  venueApply: (roomId, body, { signal } = {}) => request(`/api/public/venues/${encodeURIComponent(roomId)}/applications`, { signal, method: 'POST', body }),
  venueCancel: (id, { signal } = {}) => request(`/api/public/venues/applications/${encodeURIComponent(id)}/cancel`, { signal, method: 'POST', body: {} }),
  reimbursements: () => request(getSessionState().user?.localPreview === true ? '/api/preview/reimbursements/mine' : '/api/reimbursements/mine'),
  reimbursementCreate: body => request(getSessionState().user?.localPreview === true ? '/api/preview/reimbursements' : '/api/reimbursements', { method: 'POST', body }),

  // v2 影像模块：中心+活动候选、上传、直链、留用、删除、批量更名。
  // v3 第 16 项：mediaActivities 支持 ?center= 过滤（先选中心 → 活动下拉联动）。
  mediaActivities: ({ center = '' } = {}) => request(`/api/public/media/activities${center ? `?center=${encodeURIComponent(center)}` : ''}`),
  // v3.3 直传（2026-11-12）：票据 → 浏览器直传 Box → 复核落表。
  mediaUploadTicket: (body) => request('/api/public/media/upload-ticket', { method: 'POST', body }),
  mediaConfirm: (ticketId) => request('/api/public/media/confirm', { method: 'POST', body: { ticketId } }),
  myPhotos: ({ center = '', activity = '', showPicked = false } = {}) => {
    const params = new URLSearchParams();
    if (center) params.set('center', center);
    if (activity) params.set('activity', activity);
    if (showPicked) params.set('showPicked', '1');
    const qs = params.toString();
    return request(`/api/public/media${qs ? `?${qs}` : ''}`);
  },
  mediaLink: (photoId) => request(`/api/public/media/${encodeURIComponent(photoId)}/link`),
  mediaKeep: (photoId, keep) => request(`/api/public/media/${encodeURIComponent(photoId)}`, { method: 'PATCH', body: { keep } }),
  mediaDelete: (photoId) => request(`/api/public/media/${encodeURIComponent(photoId)}`, { method: 'DELETE' }),
  mediaBatchRename: (ids) => request('/api/public/media/batch-rename', { method: 'POST', body: { ids } }),
  // v3 N1 双库精选（复制模式）+ 删除审核 + 批量下载
  mediaPickRequest: (ids) => request('/api/public/media/picks', { method: 'POST', body: { ids } }),
  myPicks: () => request('/api/public/media/picks'),
  mediaDeleteRequest: (photoId, reason) => request(`/api/public/media/${encodeURIComponent(photoId)}/delete-request`, { method: 'POST', body: { reason } }),
  // 批量下载：服务端打 zip，返回 { blob, disposition }。
  // 不能走 <a href> 提交（CSP form-action 'self' 且要带 CSRF），故用 fetch + blob 下载。
  mediaDownloadZip: (ids) => requestBlob('/api/public/media/download-zip', { method: 'POST', body: { ids } }),
  // v3 S5 任务申领（心愿清单）
  tasks: () => request('/api/public/tasks'),
  myClaims: () => request('/api/public/tasks/mine'),
  claimTask: (taskId, note = '') => request(`/api/public/tasks/${encodeURIComponent(taskId)}/claim`, { method: 'POST', body: { note } }),
  // v3 S5 会员技能（提交 + 查看本人）
  mySkills: () => request('/api/portal/skills'),
  submitSkill: (body) => request('/api/portal/skills', { method: 'POST', body }),
  // v2 宣传展示板块：公开卡片流。
  showcaseFeed: () => request('/api/public/showcase'),
  // main：温暖连接（生日祝福 / 早安晚安）公开接口。
  warmthBlessing: (body) => request('/api/public/warmth/blessings', { method: 'POST', body }),
  myWarmthBlessings: () => request('/api/public/warmth/blessings/mine'),
  deliveredWarmthBlessings: () => request('/api/public/warmth/blessings/delivered'),
  sentWarmthBlessings: () => request('/api/public/warmth/blessings/sent'),
  reportWarmthBlessing: (id, body) => request(`/api/public/warmth/blessings/${encodeURIComponent(id)}/report`, { method: 'POST', body }),
  acknowledgeWarmthReport: (id) => request(`/api/public/warmth/reports/${encodeURIComponent(id)}/acknowledge`, { method: 'POST', body: {} }),
  resubmitWarmthBlessing: (id, body) => request(`/api/public/warmth/blessings/${encodeURIComponent(id)}/resubmit`, { method: 'POST', body }),
  deleteWarmthBlessing: (id) => request(`/api/public/warmth/blessings/${encodeURIComponent(id)}/delete`, { method: 'POST', body: {} }),
  withdrawWarmthInterest: (id) => request(`/api/public/warmth/interests/${encodeURIComponent(id)}/withdraw`, { method: 'POST', body: {} }),
  updateWarmthInterest: (id, body) => request(`/api/public/warmth/interests/${encodeURIComponent(id)}/update`, { method: 'POST', body }),
};

/**
 * Attachment relay upload. Uses XHR instead of fetch for one reason only:
 * upload progress events, which matter once videos (≤200MB) enter the flow.
 * The request still targets this origin (server relays bytes to OSS), so the
 * CSP stays locked to connect-src 'self'.
 */
function traceUpload(xhr, route, sameOrigin=true) {
  if (sameOrigin) {
    const revision = sessionRevision;
    xhr.addEventListener('load', () => {
      if (xhr.status === 401 && revision === sessionRevision) setSession(null);
    }, { once: true });
  }
  const start=performance.now();
  const clientTrace=sameOrigin?globalThis.crypto?.randomUUID?.():undefined;
  if(clientTrace)xhr.setRequestHeader('X-Client-Trace-ID',clientTrace);
  const outcomes={load:'success',error:'network',abort:'aborted',timeout:'timeout'};
  for(const [event,outcome] of Object.entries(outcomes)){
    xhr.addEventListener(event,()=>reportTiming({
      route,phase:'upload',method:'POST',clientTrace,
      requestId:xhr.getResponseHeader('X-Request-ID'),status:xhr.status,
      durationMs:Math.min(30*60*1000,performance.now()-start),
      outcome:xhr.status>=400?'http':outcome,
    }),{once:true});
  }
}

export function uploadAttachment(attachmentId, file, { onProgress = null, signal = null, timeoutMs = UPLOAD_TIMEOUT_MS } = {}) {
  return new Promise((resolve, reject) => {
    const path = `/api/public/attachments/${encodeURIComponent(attachmentId)}`;
    const xhr = new XMLHttpRequest();
    xhr.open('POST', path);
    traceUpload(xhr,path);
    xhr.withCredentials = true;
    xhr.responseType = 'text';
    xhr.timeout = timeoutMs;
    if (state.csrfToken) xhr.setRequestHeader('X-CSRF-Token', state.csrfToken);
    const form = new FormData();
    form.append('file', file, file.name);
    const onUploadProgress = (event) => {
      if (event.lengthComputable && typeof onProgress === 'function') {
        onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    };
    const onAbort = () => reject(new ApiError('上传已取消。', { status: 0, path, code: 'aborted' }));
    xhr.upload.addEventListener('progress', onUploadProgress);
    xhr.addEventListener('abort', onAbort);
    xhr.addEventListener('error', () => reject(new ApiError('网络连接中断，请检查网络后重试。', { status: 0, path, code: 'offline' })));
    xhr.addEventListener('timeout', () => reject(new ApiError('上传超时，请检查网络后重试。', { status: 0, path, code: 'timeout' })));
    xhr.addEventListener('load', () => {
      let payload = null;
      try { payload = JSON.parse(xhr.responseText); } catch { payload = null; }
      if (xhr.status >= 200 && xhr.status < 300 && payload?.ok) {
        resolve(payload);
        return;
      }
      reject(new ApiError(payload?.message || `上传失败（${xhr.status}）`, {
        status: xhr.status,
        detail: payload,
        path,
        code: payload?.code || '',
      }));
    });
    if (signal) {
      if (signal.aborted) { onAbort(); return; }
      signal.addEventListener('abort', () => xhr.abort(), { once: true });
    }
    xhr.send(form);
  });
}

/**
 * v2 影像模块批量上传（multipart：center + activity + files 多值）。与
 * uploadAttachment 同样走本源中转（服务端转存 NJU Box），CSP 不变。
 * 摄影师名由服务端从账号实名强制取，前端不传。
 */
export function mediaUpload({ center, activity, files, thumbnails = [], clientUploadId = '', onProgress = null, signal = null, timeoutMs = UPLOAD_TIMEOUT_MS } = {}) {
  return new Promise((resolve, reject) => {
    const path = '/api/public/media';
    const xhr = new XMLHttpRequest();
    xhr.open('POST', path);
    traceUpload(xhr,path);
    xhr.withCredentials = true;
    xhr.responseType = 'text';
    if (state.csrfToken) xhr.setRequestHeader('X-CSRF-Token', state.csrfToken);
    const form = new FormData();
    form.append('center', center);
    form.append('activity', activity);
    // 幂等键：网关 504 后重试同一张，服务端据此返回上次结果而不是再传一遍。
    if (clientUploadId) form.append('clientUploadId', clientUploadId);
    // 预览缩略图（480px JPEG，约 30KB）：跟着主文件一起走，省一次独立请求。
    for (const thumb of thumbnails) {
      if (thumb) form.append('thumbnails', thumb, `${thumb.name || 'thumb'}.jpg`);
    }
    let total = 0;
    for (const file of files) {
      form.append('files', file, file.name);
      total += file.size || 0;
    }
    let loaded = 0;
    const onUploadProgress = (event) => {
      if (event.lengthComputable && typeof onProgress === 'function') {
        onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      } else if (total && typeof onProgress === 'function') {
        // 分批上传时逐文件累计进度。
        onProgress(Math.min(100, Math.round((loaded / total) * 100)));
      }
    };
    const onAbort = () => reject(new ApiError('上传已取消。', { status: 0, path, code: 'aborted' }));
    xhr.upload.addEventListener('progress', onUploadProgress);
    xhr.addEventListener('abort', onAbort);
    xhr.addEventListener('error', () => reject(new ApiError('网络连接中断，请检查网络后重试。', { status: 0, path, code: 'offline' })));
    // 弱网下连接可能长时间挂住，既不成功也不报错：给个上限，把「一直转圈」
    // 变成明确的超时，前端才好判断这张要不要自动重试。
    xhr.timeout = timeoutMs;
    xhr.addEventListener('timeout', () => reject(new ApiError('上传超时，网络太慢或已断开。', { status: 0, path, code: 'timeout' })));
    xhr.addEventListener('load', () => {
      let payload = null;
      try { payload = JSON.parse(xhr.responseText); } catch { payload = null; }
      // 单张失败不否定整批：payload.ok=false 且带 failed 明细时仍走 resolve。
      if (xhr.status >= 200 && xhr.status < 300 && payload) {
        resolve(payload);
        return;
      }
      reject(new ApiError(payload?.message || `上传失败（${xhr.status}）`, {
        status: xhr.status,
        detail: payload,
        path,
        code: payload?.code || '',
      }));
    });
    if (signal) {
      if (signal.aborted) { onAbort(); return; }
      signal.addEventListener('abort', () => xhr.abort(), { once: true });
    }
    xhr.send(form);
  });
}

/**
 * 影像直传（2026-11-12）：先领票据，再由浏览器把字节直接 POST 到 NJU Box。
 *
 * 为什么要绕过本机中转：原链路是「浏览器 → 新加坡服务器 → 南京 Box」两段跨境，
 * 5MB 单张端到端 60～90 秒；直传走校园网直连 Box，实测 3～8 秒。
 * 直链自带短期凭据，跨源请求不需要也不应该带 CSRF 与 cookie。
 */
export function mediaUploadDirect({ uploadUrl, parentDir, file, filename = '', onProgress = null, signal = null, timeoutMs = UPLOAD_TIMEOUT_MS } = {}) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', uploadUrl);
    traceUpload(xhr,'/api/public/media/direct-upload',false);
    xhr.withCredentials = false;
    xhr.responseType = 'text';
    const form = new FormData();
    form.append('parent_dir', parentDir);
    form.append('replace', '1');
    form.append('file', file, filename || file.name);
    xhr.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable && typeof onProgress === 'function') {
        onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    });
    const onAbort = () => reject(new ApiError('上传已取消。', { status: 0, path: uploadUrl, code: 'aborted' }));
    xhr.addEventListener('abort', onAbort);
    xhr.addEventListener('error', () => reject(new ApiError('连接云盘失败，请检查网络后重试。', { status: 0, path: uploadUrl, code: 'offline' })));
    xhr.timeout = timeoutMs;
    xhr.addEventListener('timeout', () => reject(new ApiError('直传云盘超时，请重试这张。', { status: 0, path: uploadUrl, code: 'timeout' })));
    xhr.addEventListener('load', () => {
      // seafhttp 对上传接口回 Access-Control-Allow-Origin: *（2026-11-12 实测），
      // 所以这里能读到真实状态码；非 2xx 一律当这张失败。
      if (xhr.status >= 200 && xhr.status < 300) { resolve({ ok: true }); return; }
      reject(new ApiError(`云盘拒绝了这次上传（HTTP ${xhr.status}）`, { status: xhr.status, path: uploadUrl, code: 'njubox_upload_failed' }));
    });
    if (signal) {
      if (signal.aborted) { onAbort(); return; }
      signal.addEventListener('abort', () => xhr.abort(), { once: true });
    }
    xhr.send(form);
  });
}

/**
 * 批量上传展示封面图（2026-10-28）。
 *
 * 场景：运营用本机的《公众号推文图片提取器》抓到封面（以文章标题命名），
 * 直接把这些图片拖进来入库。标题取文件名，封面由服务端转存 NJU Box。
 * 与 mediaUpload 同一套 XHR 形态（带 CSRF、可报进度、可取消）。
 */
export function showcaseBatchUpload({ category = '', files = [], onProgress = null, signal = null, timeoutMs = UPLOAD_TIMEOUT_MS } = {}) {
  return new Promise((resolve, reject) => {
    const path = '/api/console/showcase/batch';
    const xhr = new XMLHttpRequest();
    xhr.open('POST', path);
    traceUpload(xhr,path);
    xhr.withCredentials = true;
    xhr.responseType = 'text';
    if (state.csrfToken) xhr.setRequestHeader('X-CSRF-Token', state.csrfToken);
    const form = new FormData();
    if (category) form.append('category', category);
    for (const file of files) form.append('files', file, file.name);
    const onUploadProgress = (event) => {
      if (event.lengthComputable && typeof onProgress === 'function') {
        onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    };
    xhr.upload.addEventListener('progress', onUploadProgress);
    xhr.addEventListener('abort', () => reject(new ApiError('上传已取消。', { status: 0, path, code: 'aborted' })));
    xhr.addEventListener('error', () => reject(new ApiError('网络连接中断，请检查网络后重试。', { status: 0, path, code: 'offline' })));
    // 与影像库上传同一套保护：封面批量转存也要跨境，别让请求无限挂着。
    xhr.timeout = timeoutMs;
    xhr.addEventListener('timeout', () => reject(new ApiError('上传超时，网络太慢或已断开。', { status: 0, path, code: 'timeout' })));
    xhr.addEventListener('load', () => {
      let payload = null;
      try { payload = JSON.parse(xhr.responseText); } catch { payload = null; }
      // 部分成功也 resolve：payload.ok=false 时带 failed 明细，由调用方逐条回显。
      if (xhr.status >= 200 && xhr.status < 300 && payload) {
        resolve(payload);
        return;
      }
      reject(new ApiError(payload?.message || `上传失败（${xhr.status}）`, {
        status: xhr.status,
        detail: payload,
        path,
        code: payload?.code || '',
      }));
    });
    if (signal) {
      if (signal.aborted) { reject(new ApiError('上传已取消。', { status: 0, path, code: 'aborted' })); return; }
      signal.addEventListener('abort', () => xhr.abort(), { once: true });
    }
    xhr.send(form);
  });
}

export { console_ as consoleApi };
