/* ==========================================================================
   博爱之城 · 联机客户端
   同源 SSE 推状态 + 普通 POST 提交动作；低频轮询兜底防代理缓冲。
   ========================================================================== */
import { roomRequest } from '../room-request.js';

const STORE_KEY = 'nhrc-boai-room';
const PREFIX = '/api/games/boai/';

function loadSession() {
  try {
    const raw = window.sessionStorage.getItem(STORE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    return data?.roomId && data.seat !== undefined && data.token ? data : null;
  } catch { return null; }
}

function saveSession(data) {
  try { window.sessionStorage.setItem(STORE_KEY, JSON.stringify(data)); } catch { /* 隐私模式忽略 */ }
}

export class BoaiClient {
  constructor({ transport, onState, onError = () => {}, onExpired = () => {} } = {}) {
    this.transport = transport;
    this.onState = onState;
    this.onError = onError;
    this.onExpired = onExpired;
    this.session = location.protocol === 'file:' ? null : loadSession();
    this.source = null;
    this.pollTimer = null;
    this.heartbeat = null;
    this.visibilityHandler = null;
    this.view = null;
    this.closed = false;
    this.parked = false;
  }

  get joined() { return Boolean(this.session) && !this.parked; }
  get query() {
    const { seat, token } = this.session;
    return `seat=${encodeURIComponent(seat)}&token=${encodeURIComponent(token)}`;
  }

  async request(path, body) {
    // Never replay a write after a timeout. The next room view is authoritative.
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(new DOMException('Timeout','TimeoutError')), 12000);
    try {
      return await roomRequest(this.transport.request.bind(this.transport), PREFIX + 'rooms', PREFIX + path, body, controller);
    } catch (error) {
      if (controller.signal.aborted) throw new Error('请求超时，请先核对房间状态。');
      throw error;
    } finally {
      window.clearTimeout(timer);
    }
  }

  async create(name, playerCount) {
    const data = await this.request('rooms', { name, playerCount });
    this.session = { roomId: data.roomId, seat: data.seat, token: data.token, name };
    saveSession(this.session);
    return this.session;
  }

  async join(roomId, name) {
    const id = String(roomId || '').trim().toUpperCase();
    if (!id) throw new Error('请填写房间码');
    const data = await this.request(`rooms/${encodeURIComponent(id)}/join`, { name });
    this.session = { roomId: data.roomId, seat: data.seat, token: data.token, name };
    saveSession(this.session);
    return this.session;
  }

  async action(type, extra = {}) {
    if (!this.joined || this.closed) return;
    const active = this.session;
    try {
      const result = await this.request(`rooms/${encodeURIComponent(this.session.roomId)}/action`, {
        type, ...extra, seat: this.session.seat, token: this.session.token,
        gameId: this.view?.gameId, actionSeq: this.view?.state?.actionSeq,
      });
      if (this.session !== active || !this.joined || this.closed) return;
      // An open stream can be buffered. Confirm an acknowledged board change
      // immediately instead of waiting for the next periodic read.
      if (result?.version > (this.view?.version ?? -1)) this.refresh?.();
      return result;
    } catch (error) {
      if (this.session !== active || !this.joined || this.closed) return;
      this.refresh?.();
      this.onError(error.message || '操作没有生效');
    }
  }

  start(seed) { return this.action('start', { seed }); }
  rematch(seed) { return this.action('rematch', { seed }); }
  setPlayerCount(playerCount) { return this.action('setPlayerCount', { playerCount }); }
  sendChat(text) { return this.action('chat', { text }); }

  apply(view) {
    if (!view || this.closed || !this.joined || view.roomId !== this.session.roomId) return false;
    if ((view.sessionSeat ?? view.seat) !== this.session.seat || !Number.isSafeInteger(view.version)
        || view.version < 0 || !Array.isArray(view.seats) || !Array.isArray(view.messages)) return false;
    if (!this.view || view.version > this.view.version) {
      this.view = view;
      this.onState(view);
    }
    return true;
  }

  connect() {
    if (!this.joined || this.closed) return;
    this.disconnect();
    const active = this.session;
    let streaming = false, queued = false;
    const url = `${PREFIX}rooms/${encodeURIComponent(this.session.roomId)}/events?${this.query}`;
    // Only time the handshake through the first usable state, not every frame.
    // A reconnect gets its own server request ID in the first SSE event.
    let started, deadline;
    const finish = (outcome, requestId) => {
      if (started == null) return;
      window.clearTimeout(deadline);
      const durationMs = performance.now() - started;
      started = null;
      this.transport.reportTiming({route:url.split('?')[0],method:'GET',phase:'api',
        requestId, status:requestId ? 200 : 0, durationMs, outcome});
    };
    const begin = () => {
      started = performance.now();
      deadline = window.setTimeout(() => finish('timeout'), 12000);
    };
    this.cancelStream = () => finish('aborted');
    begin();
    try {
      const source = this.source = new EventSource(url);
      source.addEventListener('state', event => {
        if (this.source !== source || this.session !== active) return;
        let view;
        try { view = JSON.parse(event.data); }
        catch { /* malformed frame: keep polling */ }
        streaming = this.apply(view);
        finish(streaming ? 'success' : 'incomplete', event.lastEventId);
        if (!streaming) this.refresh?.();
      });
      source.addEventListener('error', () => {
        if (this.source !== source || this.session !== active) return;
        finish('network');
        if (source.readyState === EventSource.CONNECTING) begin();
        if (streaming) this.onError('连接波动，正在自动重连…');
        streaming = false;
        this.refresh?.();
      });
    } catch { finish('network'); this.source = null; }

    const poll = async () => {
      if (this.session !== active || this.closed || this.parked || document.hidden || this.pollController) return;
      const controller = this.pollController = new AbortController();
      const deadline = window.setTimeout(() => controller.abort(new DOMException('Timeout', 'TimeoutError')), 5000);
      try {
        const version = this.view ? `&version=${encodeURIComponent(this.view.version)}` : '';
        const path = `${PREFIX}rooms/${encodeURIComponent(active.roomId)}/state?${this.query}${version}`;
        const data = await this.transport.request(path,{signal:controller.signal});
        if (this.pollController === controller && data.ok && !data.unchanged) this.apply(data);
      } catch (error) {
        if (this.pollController === controller && (error.status === 403 || error.status === 404)) {
          this.forget();
          this.onExpired('房间已关闭或座位已失效，请重新加入。');
        }
      } finally {
        window.clearTimeout(deadline);
        if (this.pollController === controller) {
          this.pollController = null;
          if (queued) { queued = false; void poll(); }
        }
      }
    };
    this.refresh = () => {
      if (this.pollController) queued = true;
      else void poll();
    };
    const tick = () => {
      if (!this.session || this.closed) return;
      void poll();
      this.pollTimer = window.setTimeout(tick, streaming ? 10000 : 1800);
    };
    this.pollTimer = window.setTimeout(tick, 0);
    this.heartbeat = window.setInterval(() => { if (!document.hidden) void this.action('ping'); }, 30000);
    this.visibilityHandler = () => { if (!document.hidden) this.refresh?.(); };
    window.addEventListener('online', this.visibilityHandler);
    window.addEventListener('pageshow', this.visibilityHandler);
    document.addEventListener('visibilitychange', this.visibilityHandler);
  }

  disconnect() {
    this.cancelStream?.();
    this.cancelStream = null;
    this.refresh = null;
    this.pollController?.abort();
    this.pollController = null;
    if (this.source) { this.source.close(); this.source = null; }
    if (this.pollTimer) { window.clearTimeout(this.pollTimer); this.pollTimer = null; }
    if (this.heartbeat) { window.clearInterval(this.heartbeat); this.heartbeat = null; }
    if (this.visibilityHandler) {
      window.removeEventListener('online', this.visibilityHandler);
      window.removeEventListener('pageshow', this.visibilityHandler);
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
    }
  }

  async leave() {
    if (!this.joined) return;
    const snapshot = this.session;
    this.disconnect();
    this.parked = true;
    let keep = this.view?.phase !== 'over';
    try {
      // The host can start between our last lobby snapshot and the leave.
      const result = await this.request(`rooms/${encodeURIComponent(snapshot.roomId)}/leave`, {
        seat: snapshot.seat, token: snapshot.token,
      });
      keep = result.keepSeat ?? (this.view?.phase === 'playing');
    } catch (error) {
      if (error.status === 403 || error.status === 404) keep = false;
    }
    if (this.session !== snapshot || !this.parked) return;
    this.view = null;
    if (!keep) this.forget();
  }

  resume() {
    if (!this.parked || !this.session || this.closed) return;
    this.parked = false;
    this.view = null;
    this.connect();
  }

  forget() {
    this.disconnect();
    this.session = null;
    this.parked = false;
    this.view = null;
    try { window.sessionStorage.removeItem(STORE_KEY); } catch { /* 忽略 */ }
  }

  close() { this.closed = true; this.disconnect(); }
}
