'use client';

import { useCallback, useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { BookOpen, History, House, PanelsTopLeft, Volume2, VolumeOff, X } from 'lucide-react';
import { aiAction, FAN_TUODAO, FAN_XUECAN, MODES, type Mode, type Move } from '@njuredcross/shared/mahjong';
import { observePageResources, timeBrowserPhase } from '@/lib/telemetry';
import { createAudio } from '../../../../../../public/app/games/mahjong/audio.js';
import { MahjongClient } from '../../../../../../public/app/games/mahjong/online.js';
import { deskLog } from '../../../../../../public/app/games/mahjong/scenery.js';
import { Board } from './board';
import { Lobby, RoomBar, WaitingRoom } from './lobby';
import { practice, type Room } from './practice';

type Sound = ReturnType<typeof createAudio>;
type Panel = '玩法与该模式番种' | '出牌记录' | '结束单机练习';
const path = '/games/mahjong';

function Sheet({ title, close, children }: { title: Panel; close: () => void; children: ReactNode }) {
  const sheet = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = sheet.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={sheet} className="mj-sheet" aria-label={title} onCancel={close}>
    <button className="mj-tool" aria-label="关闭" onClick={close}><X className="mj-icon" /></button>
    {children}
  </dialog>;
}

function Rules({ mode }: { mode: Mode }) {
  return <section className="mj-rules">
    <h2>{MODES[mode].fullName}</h2>
    <p className="mj-hint">{MODES[mode].desc}</p>
    <p className="mj-hint">{MODES[mode].note}</p>
    <ul className="mj-rule-list">
      {(mode === 'xuecan' ? FAN_XUECAN : FAN_TUODAO).map(f => <li key={f.id}>
        <span className="mj-fan">{f.fan} 番</span><strong>{f.name}</strong> — {f.desc}
      </li>)}
    </ul>
  </section>;
}

function loadArt(ready: (name: string) => void) {
  const files = ['faces.svg', 'jade-back.svg', 'relief.webp'];
  const images = files.map((file, i) => {
    const image = new Image();
    image.onload = () => {
      if (i === 2 && (image.naturalWidth !== 2880 || image.naturalHeight !== 1712)) return;
      ready(['mj-faces-ready', 'mj-backs-ready', 'mj-relief-ready'][i]);
    };
    image.src = '/assets/mahjong/' + file;
    return image;
  });
  return () => { for (const img of images) img.onload = null; };
}

export function MahjongView() {
  const root = useRef<HTMLDivElement>(null);
  const client = useRef<MahjongClient<Room> | null>(null);
  const [sound, setSound] = useState<Sound | null>(null);
  const [art, setArt] = useState<string[]>([]);
  const [muted, setMuted] = useState(false);
  const [mode, setMode] = useState<Mode>('tuodao');
  const [name, setName] = useState('');
  const [local, change] = useReducer(practice, null);
  const [room, setRoom] = useState<Room | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [notice, notify] = useState('');
  const [history, setHistory] = useState<{ revision: number; log: { text: string }[] } | null>(null);
  const [round, setRound] = useState(0);
  const state = room?.state ?? local?.state;
  const me = room?.seat ?? 0;
  const revision = room?.revision;
  const modeId = room?.mode ?? mode;

  useEffect(() => {
    const element = root.current!;
    const stop = observePageResources();
    const release = loadArt(item => setArt(current => current.includes(item) ? current : current.concat(item)));
    const audio = createAudio(element);
    const sync = () => setMuted(audio.muted);
    element.addEventListener('mj-audiochange', sync);
    const connection = new MahjongClient<Room>({
      onState(view: Room | null) {
        if (client.current !== connection) return;
        setBusy(false);
        setSaved(connection.joined);
        if (view) setMode(view.mode);
        setRoom(old => old?.roomId === view?.roomId && old?.state && view?.state && old.revision === view.revision
          ? { ...view, state: old.state, river: old.river } : view);
      },
      onError(message = '连接房间失败，请重试。') {
        if (client.current === connection) { setBusy(false); notify(message); }
      },
    });
    client.current = connection;

    void timeBrowserPhase(path, 'render', () => {
      setSound(audio);
      sync();
      setSaved(connection.joined);
      if (connection.joined) { setBusy(true); connection.connect(); }
    });
    void timeBrowserPhase(path, 'paint', () => new Promise<void>(resolve => {
      requestAnimationFrame(() => resolve());
    }));
    return () => {
      client.current = null;
      connection.close();
      element.removeEventListener('mj-audiochange', sync);
      audio.dispose();
      release();
      stop();
    };
  }, []);

  useEffect(() => {
    if (!local || local.state.phase !== 'playing' || panel) return;
    const move = aiAction(local.state);
    if (!move) return;
    const timer = setTimeout(() => change({ previous: local.state, move }),
      move.type === 'discard' || move.type === 'claim' ? 515 : 320);
    return () => clearTimeout(timer);
  }, [local, panel]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => notify(''), 3200);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (panel !== '出牌记录' || revision == null) return;
    let active = true;
    void client.current?.history()?.then(data => {
      if (active && data?.revision === revision) setHistory({ revision, log: data.log });
    }).catch(() => { if (active) notify('暂时只能查看最近几条记录。'); });
    return () => { active = false; };
  }, [panel, revision]);

  const start = useCallback(() => {
    if (busy) return;
    if (room) { void client.current?.rematch(); return; }
    client.current?.disconnect();
    setRound(n => n + 1);
    notify('');
    change({ start: mode, name: name.trim(), seed: Date.now() % 2147483647 });
  }, [busy, room, mode, name]);

  function send(move: Move) {
    if (move.type === 'missing') sound?.cue('switch');
    if (move.type === 'claim' && move.choice === 'pass') sound?.cue('pass');
    if (room) void client.current?.action(move.type, move);
    else if (local) change({ previous: local.state, move });
  }

  async function enter(code?: string) {
    const connection = client.current;
    if (!connection || busy) return;
    if (code !== undefined && !/^[A-HJ-NP-Z2-9]{4}$/.test(code)) { notify('请填写四位房间码。'); return; }
    if (code && connection.holdsSeat(code)) { setBusy(true); connection.connect(); return; }
    if (!connection.confirmSwitch()) return;
    setBusy(true);
    try {
      const session = code ? await connection.join(code, name.trim()) : await connection.create(name.trim(), mode);
      if (connection === client.current && session) connection.connect();
    } catch (error) {
      if (connection !== client.current) return;
      setBusy(false);
      const message = error instanceof Error ? error.message : '连接房间失败，请重试。';
      notify(message + (connection.joined ? ' 原座位仍保留。' : ''));
    }
  }

  async function leave() {
    const connection = client.current;
    if (busy || !connection) return;
    setBusy(true);
    const keep = await connection.leave();
    if (client.current !== connection) return;
    setRoom(null);
    setPanel(null);
    setBusy(false);
    setSaved(Boolean(keep));
    notify(keep ? '已离席，点击「返回牌局」可回到原座位。' : '已离开房间。');
  }

  function home() {
    setPanel(null);
    change({ end: true });
  }

  return (
    <div ref={root} className={'mj-page ' + art.join(' ') + (state ? ' is-playing' : '') + (room ? ' is-room' : '')}
      data-mode={modeId} onKeyDownCapture={e => {
        if (state && e.repeat && ['Enter', ' '].includes(e.key)) e.preventDefault();
      }}>
      <div className="mj-evening" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <i key={i} />)}</div>
      <header className="mj-top">
        <div className="mj-brand">
          <PanelsTopLeft className="mj-icon" aria-hidden="true" />
          <span className="mj-top__title">南大红会 · 胡言乱语</span>
          <span className="mj-brand__game">南小红麻将</span>
          {state && <span className="mj-top__mode">{state.modeName}</span>}
        </div>
        <div className="mj-tools">
          {local && <button className="mj-tool" aria-label="回大厅"
            onClick={() => local.state.phase === 'over' ? home() : setPanel('结束单机练习')}>
            <House className="mj-icon" /><span>回大厅</span>
          </button>}
          {state && <button className="mj-tool" aria-label="出牌记录" onClick={() => { setHistory(null); setPanel('出牌记录'); }}>
            <History className="mj-icon" /><span>出牌记录</span>
          </button>}
          <button className="mj-tool" aria-label="玩法番种" onClick={() => setPanel('玩法与该模式番种')}>
            <BookOpen className="mj-icon" /><span>玩法番种</span>
          </button>
          <button className="mj-tool" aria-label="音效" aria-pressed={!muted} aria-keyshortcuts="M"
            title={(muted ? '打开' : '关闭') + '音效 (M)'} onClick={() => sound?.toggle()}>
            {muted ? <VolumeOff className="mj-icon" /> : <Volume2 className="mj-icon" />}<span>音效</span>
          </button>
        </div>
      </header>
      {state && sound ? <Board key={room?.roomId ?? round} state={state} me={me} sound={sound} send={send}
        rows={room?.river ?? local?.river.rows ?? [[], [], [], []]} warn={notify}
        busy={() => Boolean(room && client.current?.inFlight === room.revision)}
        restart={start} cannotRematch={room ? !room.canRematch : undefined}
        roomBar={room && <RoomBar room={room} leave={leave} />} />
        : room ? <WaitingRoom room={room} leave={leave} start={() => void client.current?.start()}
          send={text => client.current?.sendChat(text) ?? Promise.resolve(false)} />
        : <Lobby mode={mode} select={next => { setMode(next); sound?.cue('switch'); }}
          busy={busy || !sound} name={name} onName={setName} saved={saved}
          practice={start} enter={enter} resume={() => { setBusy(true); client.current?.connect(); }} />}
      {panel && <Sheet title={panel} close={() => setPanel(null)}>
        {panel === '玩法与该模式番种' ? <Rules mode={modeId} /> : panel === '结束单机练习' ?
          <section className="mj-confirm">
            <h2>返回大厅</h2><p>本局练习会结束，是否返回大厅？</p>
            <div className="mj-action-row">
              <button className="mj-btn" onClick={() => setPanel(null)}>继续对局</button>
              <button className="mj-btn mj-btn--primary" onClick={home}>结束练习</button>
            </div>
          </section> :
          <section className="mj-record"><h2>出牌记录</h2>
            <ol>{(history && history.revision === revision ? history.log : state?.log ?? []).slice().reverse().map((row, i) => <li key={i}>{deskLog(row.text)}</li>)}</ol>
          </section>}
      </Sheet>}
      {(notice || local?.error) && <div className="mj-toast" role="status">{notice || local?.error}</div>}
    </div>
  );
}
