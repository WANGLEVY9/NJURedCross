/* global EventSource, document, fetch, location, window */
/* ==========================================================================
   博爱之城 · 联机客户端
   同源 SSE 推状态 + 普通 POST 提交动作；低频轮询兜底防代理缓冲。
   ========================================================================== */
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
  constructor({ onState, onError = () => {}, onExpired = () => {} } = {}) {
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
  }

  get joined() { return Boolean(this.session); }
  get query() {
    const { seat, token } = this.session;
    return `seat=${encodeURIComponent(seat)}&token=${encodeURIComponent(token)}`;
  }

  async request(path, body) {
    const response = await fetch(`${PREFIX}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {}),
      cache: 'no-store',
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok === false) throw new Error(data.message || `请求失败（${response.status}）`);
    return data;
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
    if (!this.session) return;
    try {
      await this.request(`rooms/${encodeURIComponent(this.session.roomId)}/action`, {
        type, ...extra, seat: this.session.seat, token: this.session.token,
        gameId: this.view?.gameId, actionSeq: this.view?.state?.actionSeq,
      });
    } catch (error) {
      this.onError(error.message || '操作没有生效');
    }
  }

  start(seed) { return this.action('start', { seed }); }
  rematch(seed) { return this.action('rematch', { seed }); }
  setPlayerCount(playerCount) { return this.action('setPlayerCount', { playerCount }); }
  sendChat(text) { return this.action('chat', { text }); }

  apply(view) {
    if (!view || this.closed || !this.session || view.roomId !== this.session.roomId) return;
    if ((view.sessionSeat ?? view.seat) !== this.session.seat) return;
    if (this.view && Number(view.version) <= Number(this.view.version)) return;
    this.view = view;
    this.onState(view);
  }

  connect() {
    if (!this.session || this.closed) return;
    this.disconnect();
    const active = this.session;
    const url = `${PREFIX}rooms/${encodeURIComponent(this.session.roomId)}/events?${this.query}`;
    try {
      this.source = new EventSource(url);
      this.source.addEventListener('state', (event) => {
        try { if (this.session === active) this.apply(JSON.parse(event.data)); } catch { /* 忽略坏帧 */ }
      });
      this.source.addEventListener('error', () => { if (this.session === active) this.onError('连接波动，正在自动重连…'); });
    } catch { this.source = null; }

    const poll = async () => {
      if (!this.session || this.closed || document.hidden) return;
      try {
        const version = this.view ? `&version=${encodeURIComponent(this.view.version)}` : '';
        const response = await fetch(`${PREFIX}rooms/${encodeURIComponent(this.session.roomId)}/state?${this.query}${version}`, { cache: 'no-store' });
        if (this.session !== active || this.closed) return;
        if (response.status === 403 || response.status === 404) {
          this.forget();
          this.onExpired('房间已关闭或座位已失效，请重新加入。');
          return;
        }
        if (response.ok) {
          const data = await response.json();
          if (this.session === active && data.ok && !data.unchanged) this.apply(data);
        }
      } catch { /* 交给下一次轮询 */ }
    };
    const sseOk = () => this.source && this.source.readyState === 1;
    const tick = () => {
      if (!this.session || this.closed) return;
      void poll();
      this.pollTimer = window.setTimeout(tick, sseOk() ? 10000 : 3000);
    };
    this.pollTimer = window.setTimeout(tick, 0);
    this.heartbeat = window.setInterval(() => { if (!document.hidden) void this.action('ping'); }, 30000);
    this.visibilityHandler = () => { if (!document.hidden) void poll(); };
    document.addEventListener('visibilitychange', this.visibilityHandler);
  }

  disconnect() {
    if (this.source) { this.source.close(); this.source = null; }
    if (this.pollTimer) { window.clearTimeout(this.pollTimer); this.pollTimer = null; }
    if (this.heartbeat) { window.clearInterval(this.heartbeat); this.heartbeat = null; }
    if (this.visibilityHandler) {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
    }
  }

  leave() {
    // BOAI-06：主动离开须通知服务端释放席位并触发房主交接（fire-and-forget）。
    if (this.session) {
      const snapshot = this.session;
      void this.request(`rooms/${encodeURIComponent(snapshot.roomId)}/leave`, {
        seat: snapshot.seat, token: snapshot.token,
      }).catch(() => { /* 离线也要清理本地 */ });
    }
    this.forget();
  }

  forget() {
    this.disconnect();
    this.session = null;
    this.view = null;
    try { window.sessionStorage.removeItem(STORE_KEY); } catch { /* 忽略 */ }
  }

  close() { this.closed = true; this.disconnect(); }
}
