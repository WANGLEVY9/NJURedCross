/**
 * Online room client — port of public/app/games/uno/client.js.
 *
 * Same-origin SSE pushes the authoritative projection, POST submits actions, and a
 * version-gated poll is only a fallback for dropped/buffered frames. Transport goes
 * through the shared `request()` helper (CSRF, trace id, single `api` telemetry phase);
 * EventSource has no shared equivalent and stays raw, exactly like native.
 */
import { request } from '@/lib/api';
import type { RoomSession, UnoView } from './view';

const STORE_KEY = 'nhrc-uno-room';
const PREFIX = '/api/games/uno/';

export interface UnoClientHooks {
  onState: (view: UnoView) => void;
  onError: (message: string) => void;
  /** Mirrors `joined` into React state — render must never read the instance. */
  onSession: (session: RoomSession | null) => void;
}

interface RoomPayload {
  ok?: boolean;
  roomId?: string;
  seat?: number;
  token?: string;
  message?: string;
}

interface StatePayload extends Partial<UnoView> {
  ok?: boolean;
  unchanged?: boolean;
  version?: number;
}

function loadSession(): RoomSession | null {
  try {
    const raw = window.sessionStorage.getItem(STORE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as RoomSession;
    return data && data.roomId && data.token ? data : null;
  } catch { return null; }
}

function saveSession(data: RoomSession | null): void {
  try {
    if (data) window.sessionStorage.setItem(STORE_KEY, JSON.stringify(data));
    else window.sessionStorage.removeItem(STORE_KEY);
  } catch { /* private mode */ }
}

export class UnoClient {
  private hooks: UnoClientHooks;
  private session: RoomSession | null;
  private source: EventSource | null = null;
  private pollTimer: number | null = null;
  private heartbeat: number | null = null;
  private visibilityHandler: (() => void) | null = null;
  private view: UnoView | null = null;
  private closed = false;

  constructor(hooks: UnoClientHooks) {
    this.hooks = hooks;
    this.session = loadSession();
  }

  get joined(): boolean { return Boolean(this.session); }

  get currentSession(): RoomSession | null { return this.session; }

  private get query(): string {
    const { seat, token } = this.session as RoomSession;
    return `seat=${encodeURIComponent(seat)}&token=${encodeURIComponent(token)}`;
  }

  private post<T>(path: string, body: unknown): Promise<T> {
    return request<T>(`${PREFIX}${path}`, { method: 'POST', body: body ?? {} });
  }

  async create(name: string): Promise<RoomSession> {
    const data = await this.post<RoomPayload>('rooms', { name });
    const session: RoomSession = {
      roomId: String(data.roomId || ''), seat: Number(data.seat) || 0, token: String(data.token || ''), name,
    };
    this.session = session;
    saveSession(session);
    this.hooks.onSession(session);
    return session;
  }

  async join(roomId: string, name: string): Promise<RoomSession> {
    const id = String(roomId || '').trim().toUpperCase();
    if (!id) throw new Error('请填写房间码');
    const data = await this.post<RoomPayload>(`rooms/${encodeURIComponent(id)}/join`, { name });
    const session: RoomSession = {
      roomId: String(data.roomId || id), seat: Number(data.seat) || 0, token: String(data.token || ''), name,
    };
    this.session = session;
    saveSession(session);
    this.hooks.onSession(session);
    return session;
  }

  /** Submit an action; failures only surface a message — the server stays authoritative. */
  async action(type: string, extra: Record<string, unknown> = {}): Promise<void> {
    if (!this.session) return;
    try {
      // Credentials ride in the body so the token never lands in URLs/access logs.
      await this.post(`rooms/${encodeURIComponent(this.session.roomId)}/action`, {
        type, ...extra, seat: this.session.seat, token: this.session.token,
      });
    } catch (error) {
      this.hooks.onError((error as Error)?.message || '操作没有生效');
    }
  }

  sendChat(text: string): Promise<void> { return this.action('chat', { text }); }

  sendSignal(signal: unknown): Promise<void> { return this.action('rtc', { signal }); }

  /** Production may ship self-hosted STUN/TURN; fall back to the built-in public STUN. */
  async loadIce(): Promise<RTCIceServer[]> {
    try {
      const data = await request<{ iceServers?: RTCIceServer[] }>(`${PREFIX}config`);
      return Array.isArray(data?.iceServers) ? data.iceServers : [];
    } catch { return []; }
  }

  apply(view: UnoView | null): void {
    if (!view || this.closed) return;
    // version increases monotonically server-side; SSE and polling often deliver the
    // same frame twice and a duplicate would rebuild the whole table.
    if (this.view && Number(view.version) <= Number(this.view.version)) return;
    this.view = view;
    this.hooks.onState(view);
  }

  connect(): void {
    if (!this.session || this.closed) return;
    this.disconnect();
    const url = `${PREFIX}rooms/${encodeURIComponent(this.session.roomId)}/events?${this.query}`;
    try {
      const source = new EventSource(url);
      source.addEventListener('state', (event) => {
        try { this.apply(JSON.parse((event as MessageEvent<string>).data) as UnoView); } catch { /* bad frame */ }
      });
      source.addEventListener('error', () => {
        // EventSource reconnects on its own; the poll keeps state aligned meanwhile.
        this.hooks.onError('连接波动，正在自动重连…');
      });
      this.source = source;
    } catch {
      this.source = null;
    }

    const poll = async (): Promise<void> => {
      if (!this.session || this.closed || document.hidden) return;
      try {
        const version = this.view ? `&version=${encodeURIComponent(this.view.version)}` : '';
        const data = await request<StatePayload>(
          `${PREFIX}rooms/${encodeURIComponent(this.session.roomId)}/state?${this.query}${version}`,
        );
        if (data?.ok && !data.unchanged) this.apply(data as UnoView);
      } catch { /* next tick retries */ }
    };

    const sseOk = () => Boolean(this.source && this.source.readyState === 1);
    const tick = () => {
      if (!this.session || this.closed) return;
      void poll();
      // Healthy SSE => 10s fallback poll; dropped SSE => 3s to realign quickly.
      this.pollTimer = window.setTimeout(tick, sseOk() ? 10000 : 3000);
    };
    this.pollTimer = window.setTimeout(tick, 0);

    this.heartbeat = window.setInterval(() => {
      if (!document.hidden) void this.action('ping');
    }, 30000);

    this.visibilityHandler = () => { if (!document.hidden) void poll(); };
    document.addEventListener('visibilitychange', this.visibilityHandler);
  }

  disconnect(): void {
    if (this.source) { this.source.close(); this.source = null; }
    if (this.pollTimer) { window.clearTimeout(this.pollTimer); this.pollTimer = null; }
    if (this.heartbeat) { window.clearInterval(this.heartbeat); this.heartbeat = null; }
    if (this.visibilityHandler) {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
    }
  }

  leave(): void {
    this.disconnect();
    this.session = null;
    this.view = null;
    saveSession(null);
    this.hooks.onSession(null);
  }

  close(): void {
    this.closed = true;
    this.disconnect();
  }
}