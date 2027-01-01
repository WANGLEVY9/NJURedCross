'use client';

/**
 * UNO table orchestrator — port of public/app/portal/pages/uno.js.
 *
 * State machine: one reducer holds the local game (pure, seeded, no module globals),
 * online play is a server projection delivered by UnoClient. The computer turn is a
 * timeout scheduled from an effect; the move is computed inside the callback and
 * dispatched as data so the reducer stays pure and StrictMode-safe.
 *
 * Not ported (see handoff): procedural BGM, WebRTC voice, Web Speech announcer.
 */
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/segmented';
import { cn } from '@/lib/cn';
import { observePageResources, timeBrowserPhase } from '@/lib/telemetry';
import { setCssVars } from '@/lib/use-css-vars';
import { chooseAiMove } from './ai';
import { Board, ChatPanel, type FloatingItem } from './board';
import { scoreHand, type UnoColor, type WinCondition } from './engine';
import type { HandSort } from './hand-sort';
import { localReducer } from './local-game';
import { Lobby } from './lobby';
import { UnoClient } from './online';
import { ColorDialog, ResultPanel, RotateHint, RulesDialog, ZoomOverlay } from './overlays';
import {
  AI_DELAY, avatarKeysFor, clampScale, emptyRoomView, localView,
  SCALE_STEP, WIN_CONDITIONS,
  type GameMode, type UnoMessage, type UnoView,
} from './view';

const MODE_ITEMS = [
  { value: 'local', label: '人机练习' },
  { value: 'online', label: '联机房间' },
];
const RULE_ITEMS = WIN_CONDITIONS.map((opt) => ({ value: opt.value, label: opt.label }));

type WebkitDocument = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> };
type WebkitElement = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };
type OrientationScreen = Screen & { orientation?: { lock?: (orientation: string) => Promise<void> } };

/** Phone portrait: fullscreen also nudges the player to rotate. */
function isNarrowPortrait(): boolean {
  return window.innerWidth <= 900 && window.innerHeight > window.innerWidth;
}

export function UnoView() {
  const route = usePathname();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const clientRef = useRef<UnoClient | null>(null);
  const serialRef = useRef(0);
  const trackRef = useRef(0);
  const seenRoomRef = useRef<string | null>(null);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const suppressClickRef = useRef(0);
  const floatTimersRef = useRef<number[]>([]);

  const [mode, setMode] = useState<GameMode>('local');
  const [localState, dispatch] = useReducer(localReducer, null);
  const [winCondition, setWinCondition] = useState<WinCondition>('first');
  const [onlineView, setOnlineView] = useState<UnoView | null>(null);
  const [joined, setJoined] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lobbyError, setLobbyError] = useState('');
  const [nameDraft, setNameDraft] = useState('');
  const [codeDraft, setCodeDraft] = useState('');
  const [copyHint, setCopyHint] = useState('');
  const [codeCopyHint, setCodeCopyHint] = useState('');
  const [chatDraft, setChatDraft] = useState('');
  const [localMessages, setLocalMessages] = useState<UnoMessage[]>([]);
  const [floatingChatOn, setFloatingChatOn] = useState(true);
  const [floating, setFloating] = useState<FloatingItem[]>([]);
  const [handSort, setHandSort] = useState<HandSort>('default');
  const [uiScale, setUiScale] = useState(1);
  const [rotateDismissed, setRotateDismissed] = useState(false);
  const [immersive, setImmersive] = useState(false);
  const [nativeFullscreen, setNativeFullscreen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [zoomSrc, setZoomSrc] = useState<string | null>(null);

  // ---- derived table view ------------------------------------------------
  const view = useMemo(
    () => (mode === 'local' ? (localState ? localView(localState) : null) : onlineView),
    [mode, localState, onlineView],
  );
  const roomId = view?.roomId ?? null;
  const seats = useMemo(() => view?.seats ?? [], [view]);
  const avatarKeys = avatarKeysFor(seats);
  const messages = useMemo(
    () => (mode === 'local' ? localMessages : (view?.messages ?? [])),
    [mode, localMessages, view],
  );
  const showLobby = mode === 'online' && (!joined || !roomId || view?.phase === 'lobby');
  const inGame = mode === 'local' ? Boolean(localState) : Boolean(joined && view && view.phase !== 'lobby' && seats.length);
  const showTable = Boolean(inGame && !showLobby && view);
  const fullscreenActive = nativeFullscreen || immersive;
  const showColor = Boolean(view?.needColor) && !showLobby && !rulesOpen;
  const handCount = view?.selfHand?.length ?? 0;
  const round = view?.round ?? 0;
  const pendingDraw = view?.pendingDraw ?? 0;
  const myTurn = Boolean(view?.myTurn);
  const direction = view?.direction ?? 1;
  const drawPileCount = view?.drawPileCount ?? 0;
  const turnName = String(seats[view?.turn ?? 0]?.name || '—');
  const message = view?.flash || view?.status || '';
  const selfScore = view?.scores?.[view?.seat ?? 0] ?? 0;
  const handPoints = view?.selfHand?.length ? scoreHand(view.selfHand) : 0;

  // ---- layout measurement (native fitBoard / fitHand) --------------------
  const fitBoard = useCallback(() => {
    const root = rootRef.current;
    const board = root?.querySelector('.uno-board');
    const felt = root?.querySelector<HTMLElement>('.uno-board__felt');
    if (!board || !felt) return;
    const rect = board.getBoundingClientRect();
    if (!rect.height) return;
    const foot = root?.querySelector('.uno-foot');
    const footH = foot ? foot.getBoundingClientRect().height : 22;
    const avail = window.innerHeight - rect.top - footH - 16;
    const raw = Number.parseFloat(window.getComputedStyle(root as HTMLElement).zoom);
    const zoom = Number.isFinite(raw) && raw > 0.2 && raw < 3 ? raw : 1;
    const usable = Math.round((avail - 12) / zoom);
    const shortLandscape = window.innerWidth > window.innerHeight
      && window.innerWidth <= 950 && window.innerHeight <= 560;
    const floor = shortLandscape ? 190 : (window.innerWidth < 901 ? 420 : 300);
    const height = Math.max(floor, Math.min(Math.round(760 / zoom), usable));
    setCssVars(felt, { 'uno-board-h': `${height}px` });
    felt.classList.add('is-fitted');
  }, []);

  const fitHand = useCallback(() => {
    const box = rootRef.current?.querySelector<HTMLElement>('.uno-hand--table .uno-hand__cards');
    if (!box) return;
    const count = box.children.length;
    if (!count) {
      setCssVars(box, { 'uno-card-w': null, 'uno-card-overlap': null });
      return;
    }
    const compact = window.matchMedia('(orientation: landscape) and (max-width: 950px) and (max-height: 560px)').matches;
    const cardW = compact
      ? Math.max(40, Math.min(52, Math.floor(window.innerHeight * 0.13)))
      : window.innerWidth <= 900 ? 52 : 72;
    const gap = Number.parseFloat(window.getComputedStyle(box).columnGap) || 3;
    let overlap = 0;
    // Even the opening hand can exceed a narrow phone or a split desktop board.
    if (count > 1) {
      const avail = box.clientWidth - 8;
      const natural = count * cardW + (count - 1) * gap;
      const need = (natural - avail) / Math.max(1, count - 1);
      const maxOverlap = cardW / 2 + gap;
      overlap = Math.max(0, Math.min(need, maxOverlap));
    }
    setCssVars(box, { 'uno-card-w': `${cardW}px`, 'uno-card-overlap': `${overlap.toFixed(2)}px` });
  }, []);

  const fit = useCallback(() => { fitBoard(); fitHand(); }, [fitBoard, fitHand]);

  useEffect(() => {
    if (!showTable) return;
    const raf = window.requestAnimationFrame(fit);
    return () => window.cancelAnimationFrame(raf);
  }, [fit, showTable, handCount, round, uiScale, mode, fullscreenActive]);

  useEffect(() => {
    const onResize = () => fit();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [fit]);

  useEffect(() => {
    setCssVars(rootRef.current, { 'uno-ui-scale': String(uiScale) });
  }, [uiScale]);

  // ---- boot: telemetry, first deal, invite prefill -----------------------
  useEffect(() => {
    const stop = observePageResources();
    void timeBrowserPhase(route, 'paint', () => new Promise<void>((resolve) => {
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()));
    }));
    return stop;
  }, [route]);

  useEffect(() => {
    void timeBrowserPhase(route, 'render', () => {
      dispatch({ type: 'new-game', seed: Date.now(), winCondition: 'first' });
    });
  }, [route]);

  useEffect(() => {
    const invited = new URLSearchParams(window.location.search).get('room');
    if (invited) {
      setCodeDraft(invited.toUpperCase());
      setMode('online');
    }
  }, []);

  // ---- online client -----------------------------------------------------
  useEffect(() => {
    const client = new UnoClient({
      onState: (next) => setOnlineView({ ...next, mode: 'online' }),
      onError: (text) => setLobbyError(text),
      onSession: (session) => setJoined(Boolean(session)),
    });
    clientRef.current = client;
    setJoined(client.joined);
    const session = client.currentSession;
    if (session) setOnlineView(emptyRoomView(session));
    return () => { client.close(); clientRef.current = null; };
  }, []);

  useEffect(() => {
    const client = clientRef.current;
    if (!client || mode !== 'online' || !joined) return;
    client.connect();
    return () => client.disconnect();
  }, [mode, joined]);

  useEffect(() => () => {
    for (const timer of floatTimersRef.current) window.clearTimeout(timer);
    floatTimersRef.current = [];
  }, []);

  // ---- computer turns ----------------------------------------------------
  useEffect(() => {
    if (mode !== 'local' || !localState) return;
    if (localState.phase !== 'playing' || localState.players[localState.turn].isHuman) return;
    const index = localState.turn;
    const snapshot = localState;
    const timer = window.setTimeout(() => {
      const move = chooseAiMove(snapshot, index, 'normal');
      dispatch({ type: 'ai', index, move });
    }, AI_DELAY);
    return () => window.clearTimeout(timer);
  }, [localState, mode]);

  // ---- floating chat bubbles / danmaku -----------------------------------
  useEffect(() => {
    const key = mode === 'local' ? 'local' : (roomId || 'online');
    const ids = messages.map((msg) => msg.id);
    if (key !== seenRoomRef.current) {
      seenRoomRef.current = key;
      seenIdsRef.current = new Set(ids);
      return;
    }
    const fresh = messages.filter((msg) => msg.id && !seenIdsRef.current.has(msg.id));
    seenIdsRef.current = new Set(ids);
    if (!showTable || !floatingChatOn || !fresh.length) return;
    const items: FloatingItem[] = fresh.map((msg) => {
      const track = trackRef.current;
      trackRef.current += 1;
      return { key: `${msg.id}:${track}`, msg, track };
    });
    setFloating((prev) => [...prev, ...items]);
    for (const item of items) {
      const timer = window.setTimeout(() => {
        setFloating((prev) => prev.filter((entry) => entry.key !== item.key));
      }, 10800);
      floatTimersRef.current.push(timer);
    }
  }, [messages, mode, roomId, showTable, floatingChatOn]);

  // ---- fullscreen / immersive -------------------------------------------
  useEffect(() => {
    const onChange = () => {
      const doc = document as WebkitDocument;
      const active = Boolean(document.fullscreenElement || doc.webkitFullscreenElement);
      setNativeFullscreen(active);
      if (!active) setImmersive(false);
      window.requestAnimationFrame(fit);
    };
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('webkitfullscreenchange', onChange);
    };
  }, [fit]);

  const requestGameFullscreen = useCallback(async (): Promise<boolean> => {
    const root = rootRef.current as WebkitElement | null;
    if (!root) return false;
    try {
      const request = root.requestFullscreen || root.webkitRequestFullscreen;
      if (request) { await request.call(root); return true; }
    } catch { /* browser refused: fall back to the CSS immersive layer */ }
    setImmersive(true);
    return false;
  }, []);

  const enterLandscape = useCallback(async () => {
    await requestGameFullscreen();
    try { await (window.screen as OrientationScreen)?.orientation?.lock?.('landscape'); } catch { /* unsupported */ }
  }, [requestGameFullscreen]);

  const toggleFullscreen = useCallback(async () => {
    const doc = document as WebkitDocument;
    if (nativeFullscreen || immersive) {
      try {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
      } catch { /* ignored */ }
      setImmersive(false);
      return;
    }
    if (isNarrowPortrait()) { await enterLandscape(); return; }
    await requestGameFullscreen();
  }, [nativeFullscreen, immersive, enterLandscape, requestGameFullscreen]);

  // ---- long-press card zoom ---------------------------------------------
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let pressTimer: number | null = null;
    let startX = 0;
    let startY = 0;
    let shown = false;
    const clearPress = () => {
      if (pressTimer) { window.clearTimeout(pressTimer); pressTimer = null; }
      // Swallow the click that follows a long press so reading a card never plays it.
      if (shown) suppressClickRef.current = Date.now() + 500;
      shown = false;
      setZoomSrc(null);
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      const card = target?.closest?.('.uno-hand__cards .uno-card--button');
      if (!card) return;
      const img = card.querySelector<HTMLImageElement>('.uno-card__img');
      if (!img) return;
      startX = event.clientX;
      startY = event.clientY;
      pressTimer = window.setTimeout(() => { shown = true; setZoomSrc(img.src); }, 420);
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!pressTimer) return;
      if (Math.abs(event.clientX - startX) > 12 || Math.abs(event.clientY - startY) > 12) clearPress();
    };
    const zoom = root.querySelector('.uno-zoom');
    root.addEventListener('pointerdown', onPointerDown);
    root.addEventListener('pointermove', onPointerMove);
    zoom?.addEventListener('pointerdown', clearPress);
    window.addEventListener('pointerup', clearPress);
    window.addEventListener('pointercancel', clearPress);
    return () => {
      if (pressTimer) window.clearTimeout(pressTimer);
      root.removeEventListener('pointerdown', onPointerDown);
      root.removeEventListener('pointermove', onPointerMove);
      zoom?.removeEventListener('pointerdown', clearPress);
      window.removeEventListener('pointerup', clearPress);
      window.removeEventListener('pointercancel', clearPress);
    };
  }, []);

  // ---- actions -----------------------------------------------------------
  const send = useCallback((type: string, extra?: Record<string, unknown>) => {
    const client = clientRef.current;
    if (!client || busy) return;
    setBusy(true);
    setLobbyError('');
    void client.action(type, extra).finally(() => setBusy(false));
  }, [busy]);

  const closeRules = useCallback(() => setRulesOpen(false), []);

  const handlePlay = useCallback((cardId: string) => {
    if (Date.now() < suppressClickRef.current) return;
    if (mode === 'local') dispatch({ type: 'play', cardId });
    else send('play', { cardId });
  }, [mode, send]);

  const handleDraw = useCallback(() => {
    if (mode === 'local') dispatch({ type: 'draw' });
    else send('draw');
  }, [mode, send]);

  const handlePass = useCallback(() => {
    if (mode === 'local') dispatch({ type: 'pass' });
    else send('pass');
  }, [mode, send]);

  const handleUno = useCallback(() => {
    if (mode === 'local') dispatch({ type: 'uno' });
    else send('uno');
  }, [mode, send]);

  const handleChallenge = useCallback(() => {
    if (mode === 'local') dispatch({ type: 'challenge' });
    else send('challenge');
  }, [mode, send]);

  const handleColor = useCallback((color: UnoColor) => {
    if (mode === 'local') dispatch({ type: 'color', color });
    else send('color', { color });
  }, [mode, send]);

  const newLocalRound = useCallback(() => {
    dispatch({ type: 'next-round', seed: Date.now() });
  }, []);

  const changeWinCondition = useCallback((value: WinCondition) => {
    if (value === winCondition) return;
    setWinCondition(value);
    dispatch({ type: 'new-game', seed: Date.now(), winCondition: value });
  }, [winCondition]);

  const switchMode = useCallback((next: GameMode) => {
    if (next === mode) return;
    setRulesOpen(false);
    setLobbyError('');
    setCopyHint('');
    setCodeCopyHint('');
    setFloating([]);
    seenRoomRef.current = null;
    seenIdsRef.current = new Set();
    if (next === 'local') clientRef.current?.disconnect();
    setMode(next);
  }, [mode]);

  const createRoom = useCallback(async () => {
    const client = clientRef.current;
    if (!client || busy) return;
    setBusy(true);
    setLobbyError('');
    try {
      const session = await client.create(nameDraft.trim());
      setOnlineView(emptyRoomView(session));
      setLobbyError('');
    } catch (error) {
      setLobbyError((error as Error)?.message || '创建房间失败');
    } finally {
      setBusy(false);
    }
  }, [busy, nameDraft]);

  const joinRoom = useCallback(async () => {
    const client = clientRef.current;
    if (!client || busy) return;
    setBusy(true);
    setLobbyError('');
    try {
      const session = await client.join(codeDraft.trim(), nameDraft.trim());
      setOnlineView(emptyRoomView(session));
      setLobbyError('');
    } catch (error) {
      setLobbyError((error as Error)?.message || '加入房间失败');
    } finally {
      setBusy(false);
    }
  }, [busy, codeDraft, nameDraft]);

  const leaveRoom = useCallback(() => {
    clientRef.current?.leave();
    setOnlineView(null);
    setLobbyError('');
  }, []);

  const copyText = useCallback((value: string, ok: string, onHint: (text: string) => void) => {
    if (!value) return;
    void navigator.clipboard?.writeText(value)
      .then(() => onHint(ok))
      .catch(() => onHint(`手动复制：${value}`));
  }, []);

  const copyRoomCode = useCallback(() => {
    copyText(String(roomId || '').trim(), '房间码已复制', setCodeCopyHint);
  }, [copyText, roomId]);

  const copyInviteLink = useCallback(() => {
    copyText(`${window.location.origin}/games/uno?room=${roomId || ''}`, '链接已复制', setCopyHint);
  }, [copyText, roomId]);

  const submitChat = useCallback((raw: string) => {
    const text = String(raw || '').trim().slice(0, 200);
    if (!text) return;
    setChatDraft('');
    if (mode === 'local') {
      serialRef.current += 1;
      const entry: UnoMessage = {
        id: `local-${serialRef.current}`,
        seat: view?.seat ?? 0,
        name: String(seats[view?.seat ?? 0]?.name || '你'),
        text,
        ts: Date.now(),
      };
      setLocalMessages((prev) => [...prev, entry].slice(-50));
    } else {
      void clientRef.current?.sendChat(text);
    }
  }, [mode, view, seats]);

  const changeScale = useCallback((next: number) => {
    setUiScale((prev) => {
      const value = clampScale(next);
      return value === prev ? prev : value;
    });
  }, []);

  const dismissRotate = useCallback(() => setRotateDismissed(true), []);
  const toggleFloating = useCallback(() => setFloatingChatOn((prev) => !prev), []);
  const openRules = useCallback(() => setRulesOpen(true), []);

  // ---- render ------------------------------------------------------------
  const subtitle = mode === 'local'
    ? '同学手绘的一副牌，休息时来一局。当前为人机练习，不记录成绩、不联网。'
    : `联机房间 ${roomId || ''} · 服务端判定，你看不到别人的手牌。房间数据只在内存，重启即清空。`;
  const isElim = view?.winCondition === 'elimination';

  return (
    <div ref={rootRef} className={cn('view uno-page shell-container', immersive && 'uno-page--immersive')}>
      <header className="uno-head">
        <div className="uno-head__copy">
          <p className="uno-eyebrow">NJU RED CROSS · 内建桌游</p>
          <h1 className="uno-title">南小红UNO</h1>
          <p className="uno-subtitle">{subtitle}</p>
        </div>
        <div className="uno-head__actions">
          <Segmented
            items={MODE_ITEMS}
            value={mode}
            onChange={(value) => switchMode(value as GameMode)}
            ariaLabel="游戏模式"
            role="tablist"
            className="uno-tabs"
          />
          <Button className="uno-btn" onClick={openRules}>玩法说明</Button>
          {mode === 'local' ? (
            <Button variant="primary" className="uno-btn uno-btn--primary" onClick={newLocalRound}>开新一局</Button>
          ) : null}
          <div className="uno-viewctl" role="group" aria-label="页面尺寸">
            <Button
              size="sm"
              className="uno-btn uno-btn--small uno-viewctl__btn"
              aria-pressed={fullscreenActive}
              title="手机竖屏＝全屏并引导横置；桌面端为纯全屏"
              onClick={() => { void toggleFullscreen(); }}
            >
              {fullscreenActive ? '退出全屏' : '全屏'}
            </Button>
            <Button size="sm" className="uno-btn uno-btn--small uno-viewctl__btn" aria-label="A− 缩小页面" title="缩小牌桌" onClick={() => changeScale(uiScale - SCALE_STEP)}>A−</Button>
            <span className="uno-viewctl__label">{`${Math.round(uiScale * 100)}%`}</span>
            <Button size="sm" className="uno-btn uno-btn--small uno-viewctl__btn" aria-label="A+ 放大页面" title="放大牌桌" onClick={() => changeScale(uiScale + SCALE_STEP)}>A+</Button>
          </div>
        </div>
      </header>

      {showLobby ? (
        <Lobby
          joined={joined}
          view={view ?? emptyRoomView({ roomId: '', seat: 0, token: '', name: nameDraft })}
          busy={busy}
          error={lobbyError}
          nameDraft={nameDraft}
          codeDraft={codeDraft}
          copyHint={copyHint}
          codeCopyHint={codeCopyHint}
          avatarKeys={avatarKeys}
          onNameDraft={setNameDraft}
          onCodeDraft={setCodeDraft}
          onCreate={() => { void createRoom(); }}
          onJoin={() => { void joinRoom(); }}
          onBack={() => switchMode('local')}
          onLeave={leaveRoom}
          onCopyCode={copyRoomCode}
          onCopyLink={copyInviteLink}
          onSend={send}
        />
      ) : null}

      {showTable ? (
        <div className="uno-rulebar">
          <span className="uno-rulebar__label">本局规则</span>
          {mode === 'local' ? (
            <Segmented
              items={RULE_ITEMS}
              value={winCondition}
              onChange={(value) => changeWinCondition(value as WinCondition)}
              ariaLabel="胜负判定方式"
              role="radiogroup"
              className="uno-rule__opts"
            />
          ) : (
            <span className={cn('uno-rulebar__value', isElim && 'is-elim')}>
              {isElim ? '淘汰赛 · 玩到倒数第二位出完，最后一人垫底' : '标准 · 有人先出完即结束'}
            </span>
          )}
          {mode === 'local' ? <span className="uno-rulebar__note">切换规则会重开一局</span> : null}
          <Button
            size="sm"
            className={cn('uno-btn uno-btn--small uno-float-toggle', floatingChatOn && 'is-on')}
            aria-pressed={floatingChatOn}
            title="切换牌桌聊天气泡与弹幕"
            onClick={toggleFloating}
          >
            {floatingChatOn ? '牌桌弹幕 · 开' : '牌桌弹幕 · 关'}
          </Button>
        </div>
      ) : null}

      {showTable && view ? (
        <section className={cn('uno-status', pendingDraw > 0 && 'is-penalty', myTurn && 'is-mine')} aria-live="polite">
          <div className="uno-status__main">
            <span className={cn('uno-status__dot', direction !== 1 && 'is-reverse')} aria-hidden="true" />
            <strong>{message}</strong>
          </div>
          <div className="uno-status__meta">
            <span>{myTurn ? '你的回合' : `等待 ${turnName} 出牌`}</span>
            <span>{`牌堆 ${drawPileCount} 张`}</span>
            <span>{`第 ${round} 局`}</span>
            {pendingDraw > 0 ? <span className="uno-status__penalty">{`待罚 ${pendingDraw} 张`}</span> : null}
          </div>
        </section>
      ) : null}

      {showTable && view ? (
        <Board
          view={view}
          avatarKeys={avatarKeys}
          busy={busy}
          handSort={handSort}
          onSortChange={setHandSort}
          onPlay={handlePlay}
          onDraw={handleDraw}
          onPass={handlePass}
          onUno={handleUno}
          onChallenge={handleChallenge}
          messages={messages}
          chatDraft={chatDraft}
          onChatDraft={setChatDraft}
          onChatSubmit={submitChat}
          floating={floating}
          rootRef={rootRef}
          mode={mode}
        />
      ) : null}

      {!showTable && !showLobby ? (
        <section className="uno-loading" aria-live="polite">
          <p>正在洗牌…</p>
        </section>
      ) : null}

      {showLobby ? (
        <ChatPanel
          messages={messages}
          mode={mode}
          seat={view?.seat ?? 0}
          avatarKeys={avatarKeys}
          draft={chatDraft}
          onDraft={setChatDraft}
          onSubmit={submitChat}
        />
      ) : null}

      <footer className="uno-foot">
        <span>{handPoints ? `你手里剩余牌面值 ${handPoints} 分 · 累计 ${selfScore} 分` : '原创牌面 · 非官方 · 仅内部娱乐'}</span>
        <span>{mode === 'online' ? '同源 SSE 实时同步 · 无需登录' : '原创牌面 · 非官方 · 仅内部娱乐'}</span>
      </footer>

      {showTable && view ? (
        <ResultPanel
          view={view}
          mode={mode}
          busy={busy}
          onNewRound={newLocalRound}
          onRestart={() => send('restart')}
          onRematch={() => send('rematch')}
        />
      ) : null}

      {rulesOpen ? <RulesDialog onClose={closeRules} inPage={fullscreenActive} /> : null}
      {showColor ? <ColorDialog onChoose={handleColor} /> : null}
      {rotateDismissed ? null : <RotateHint onLandscape={() => { void enterLandscape(); }} onDismiss={dismissRotate} />}
      <ZoomOverlay src={zoomSrc} />
    </div>
  );
}