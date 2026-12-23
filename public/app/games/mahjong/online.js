/* 同源房间。SSE 主通道，轮询兜底。房间版本和出牌序号分开，避免聊天打断选牌。 */
import { openEventStream, request } from '../../core/api.js';

const STORE_KEY = 'nhrc-mahjong-room';
const PREFIX = '/api/games/mahjong/';
const roomPath = session => 'rooms/' + encodeURIComponent(session.roomId) + '/';

function loadSession() {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(STORE_KEY));
    return saved?.roomId && saved.seat !== undefined && saved.token ? saved : null;
  } catch { return null; }
}
function saveSession(data) {
  try {
    if (data) window.sessionStorage.setItem(STORE_KEY, JSON.stringify(data));
    else window.sessionStorage.removeItem(STORE_KEY);
  } catch { /* 隐私模式下仍可用当前页。 */ }
}

export class MahjongClient {
  constructor({ onState, onError = () => {} } = {}) {
    this.onState = onState;
    this.onError = onError;
    this.session = loadSession();
    this.source = this.pollTimer = this.visibilityHandler = null;
    this.view = this.inFlight = this.read = null;
    this.closed = false;
    this.generation = 0;
    this.requests = new Set();
  }

  get joined() { return Boolean(this.session); }
  get query() {
    const { seat, token } = this.session;
    return 'seat=' + encodeURIComponent(seat) + '&token=' + encodeURIComponent(token);
  }

  async request(path, body) {
    const controller = new AbortController();
    this.requests.add(controller);
    const method = body === undefined ? 'GET' : 'POST';
    const timer = window.setTimeout(() => controller.abort(new DOMException('Room deadline exceeded', 'TimeoutError')), 8500);
    try {
      const data = await request(PREFIX + path, { method, body, signal: controller.signal });
      if (!data?.ok) throw new Error('房间响应异常，请重试。');
      return data;
    } catch (error) {
      if (controller.signal.aborted) {
        throw new Error('连接波动，正在自动重连…');
      }
      throw error;
    } finally {
      window.clearTimeout(timer);
      this.requests.delete(controller);
    }
  }

  async enter(path, body) {
    const generation = this.generation;
    const data = await this.request(path, body);
    if (this.closed || generation !== this.generation) return null;
    this.session = { roomId: data.roomId, seat: data.seat, token: data.token, name: body.name, mode: data.mode };
    this.view = null;
    saveSession(this.session);
    return this.session;
  }

  create(name, mode) { return this.enter('rooms', { name, mode }); }
  async join(roomId, name) {
    const id = String(roomId || '').trim().toUpperCase();
    if (!id) throw new Error('请填写房间码');
    return this.enter('rooms/' + encodeURIComponent(id) + '/join', { name });
  }

  async action(type, extra = {}) {
    if (!this.session || this.closed) return false;
    const isMove = type !== 'chat' && type !== 'ping';
    const revision = this.view?.revision;
    const generation = this.generation;
    if (isMove && (revision == null || this.inFlight === revision)) return false;
    if (isMove) this.inFlight = revision;
    try {
      const data = await this.request(roomPath(this.session) + 'action', {
        ...extra, type, seat: this.session.seat, token: this.session.token,
        ...(isMove ? { expectedRevision: revision } : {}),
      });
      if (generation !== this.generation) return false;
      if (isMove && this.view?.revision < data.revision) {
        // 代理可能缓冲事件流。等已开始的读取完成后，如有需要再取一次新快照。
        if (this.read) await this.read;
        if (generation === this.generation && this.view?.revision < data.revision) await this.poll();
      }
      return true;
    } catch (error) {
      if (generation === this.generation && !this.closed) {
        this.onError(error.message || '操作没有生效');
        void this.poll();
      }
      return false;
    } finally {
      if (isMove && generation === this.generation && this.inFlight === revision) this.inFlight = null;
    }
  }
  start() { return this.action('start'); }
  history() {
    if (!this.session || this.closed) return null;
    return this.request(roomPath(this.session)+'state?'+this.query+'&history=1');
  }
  rematch() { return this.action('rematch'); }
  sendChat(text) { return this.action('chat', { text }); }

  apply(view, generation) {
    if (!view || this.closed || generation !== this.generation || !this.session) return;
    if (view.roomId !== this.session.roomId || view.seat !== this.session.seat || !Number.isFinite(view.version)) return;
    if (this.view && view.version <= this.view.version) return;
    this.view = view;
    this.warned = false;
    this.onState(view);
  }

  poll() {
    if (!this.session || this.closed || document.hidden || this.read) return this.read;
    const gen = this.generation;
    const version = this.view ? '&version=' + encodeURIComponent(this.view.version) : '';
    const path = roomPath(this.session) + 'state?' + this.query + '&live=1' + version;
    this.read = this.request(path).then(data => {
      if (!data.unchanged) this.apply(data, gen);
      if (gen === this.generation) this.warned = false;
    }).catch(error => {
      if (gen !== this.generation || this.closed) return;
      if (error.status === 403 || error.status === 404) {
        this.disconnect();
        this.session = this.view = null;
        saveSession(null);
        this.onState(null);
        this.onError(error.message);
      } else if (!this.warned) {
        this.warned = true;
        this.onError('连接波动，正在自动重连…');
      }
    }).finally(() => { if (gen === this.generation) this.read = null; });
    return this.read;
  }

  connect() {
    if (!this.session || this.closed) return;
    this.disconnect();
    const gen = this.generation;
    const url = PREFIX + roomPath(this.session) + 'events?' + this.query;
    try {
      this.stream = new AbortController();
      this.source = openEventStream(url, { signal: this.stream.signal });
      this.source.addEventListener('state', event => {
        let data;
        try { data = JSON.parse(event.data); } catch { return; }
        this.apply(data, gen);
      });
      this.source.addEventListener('error', () => {
        if (gen === this.generation && !this.closed) tick();
      });
    } catch { this.source = null; }
    const tick = () => {
      if (!this.session || this.closed || gen !== this.generation) return;
      window.clearTimeout(this.pollTimer);
      void this.poll();
      this.pollTimer = window.setTimeout(tick, this.source?.readyState === 1 ? 10000 : 2400);
    };
    this.visibilityHandler = () => { if (!document.hidden) tick(); };
    document.addEventListener('visibilitychange', this.visibilityHandler);
    tick();
  }

  disconnect() {
    this.generation += 1;
    for (const request of this.requests) request.abort();
    this.read = this.inFlight = null;
    this.stream?.abort();
    this.stream = this.source = null;
    window.clearTimeout(this.pollTimer);
    this.pollTimer = null;
    if (this.visibilityHandler) document.removeEventListener('visibilitychange', this.visibilityHandler);
    this.visibilityHandler = null;
  }

  async leave() {
    let keepSeat = this.view?.phase === 'playing' || this.view?.phase === 'over';
    const session = this.session;
    this.disconnect();
    if (session) {
      try {
        const result = await this.request(roomPath(session) + 'leave', { seat: session.seat, token: session.token });
        keepSeat = result.keepSeat;
      } catch { /* 不阻止离开，本地保留进行中牌局的回桌凭证。 */ }
    }
    this.view = null;
    if (!keepSeat) {
      this.session = null;
      saveSession(null);
    }
    return keepSeat;
  }
  close() { this.closed = true; this.disconnect(); }
}
