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

/** @template View */
export class MahjongClient {
  /** @param {{ onState?: (view: View | null) => void, onError?: (message: string) => void }} [callbacks] */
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
  holdsSeat(roomId) {
    return Boolean(this.session && this.session.roomId === String(roomId || '').trim().toUpperCase());
  }
  confirmSwitch() {
    return !this.session || window.confirm('进入新房间后将无法回到原来的座位，原桌可能需要重新开局。确认切换房间？');
  }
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
      const data = await request(PREFIX + path, { method, body, signal: controller.signal, retryCsrf: false });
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

  // Only replace the saved seat after a successful reply. A full or expired
  // destination must not strand the player on the previous table.
  async enter(path, body) {
    const generation = this.generation;
    const data = await this.request(path, body);
    if (this.closed || generation !== this.generation) return null;
    this.disconnect();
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
    if (!view || this.closed || generation !== this.generation || !this.session) return false;
    if (view.roomId !== this.session.roomId || view.seat !== this.session.seat ||
        !Number.isSafeInteger(view.version) || !Array.isArray(view.seats) || !view.seats[view.seat] ||
        !['lobby', 'playing', 'over'].includes(view.phase) || (view.phase !== 'lobby' && !view.state)) return false;
    // 轮询可能先拿到同一版本，已接收的有效首帧无需再次渲染。
    if (this.view && view.version <= this.view.version) return true;
    this.view = view;
    this.warned = false;
    this.onState(view);
    return true;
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
    let streaming = false;
    try {
      this.stream = new AbortController();
      this.source = openEventStream(url, {
        signal: this.stream.signal,
        onState: view => {
          streaming = this.apply(view, gen);
          return streaming;
        },
      });
      this.source.addEventListener('error', () => {
        streaming = false;
        if (gen === this.generation && !this.closed) tick();
      });
    } catch { this.source = null; }
    const tick = () => {
      if (!this.session || this.closed || gen !== this.generation) return;
      window.clearTimeout(this.pollTimer);
      void this.poll();
      // 代理可能已放行响应头但缓冲正文，真正收到有效状态前仍按快速轮询兜底。
      this.pollTimer = window.setTimeout(tick, streaming ? 10000 : 2400);
    };
    this.visibilityHandler = () => { if (!document.hidden) tick(); };
    window.addEventListener?.('online', this.visibilityHandler);
    window.addEventListener?.('pageshow', this.visibilityHandler);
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
    if (this.visibilityHandler) {
      window.removeEventListener?.('online', this.visibilityHandler);
      window.removeEventListener?.('pageshow', this.visibilityHandler);
      document.removeEventListener('visibilitychange', this.visibilityHandler);
    }
    this.visibilityHandler = null;
  }

  async leave() {
    let keepSeat = this.view?.phase === 'playing' || this.view?.phase === 'over';
    const session = this.session;
    this.disconnect();
    const generation = this.generation;
    if (session) {
      try {
        const result = await this.request(roomPath(session) + 'leave', { seat: session.seat, token: session.token });
        keepSeat = result.keepSeat;
      } catch (error) {
        if (error.status === 403 || error.status === 404) keepSeat = false;
      }
    }
    // 旧房间的迟到回复不能覆盖已建立的新连接或回桌状态。
    if (generation !== this.generation || this.session !== session || this.closed) return false;
    this.view = null;
    if (!keepSeat) {
      this.session = null;
      saveSession(null);
    }
    return keepSeat;
  }
  close() { this.closed = true; this.disconnect(); }
}
