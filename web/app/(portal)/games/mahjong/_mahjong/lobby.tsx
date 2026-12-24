import { useRef, useState } from 'react';
import { Check, Link2, LogIn, Paintbrush } from 'lucide-react';
import { MODES, PLAYER_COUNT, type Mode } from '@njuredcross/shared/mahjong';
import type { Room } from './practice';

interface EntryProps {
  mode: Mode;
  name: string;
  busy: boolean;
  saved: boolean;
  onName: (name: string) => void;
  select: (mode: Mode) => void;
  practice: () => void;
  enter: (code?: string) => void;
  resume: () => void;
}

export function Lobby({ mode, name, busy, saved, onName, select, practice, enter, resume }: EntryProps) {
  const [code, setCode] = useState('');
  return (
    <div className="mj-lobby">
      <div className="mj-lobby__hero">
        <h1 aria-label="南小红麻将 · 双模式">
          <span className="mj-inscription"><span>南小红</span><span>麻将</span></span>
          <span className="mj-seal">双模式</span>
        </h1>
        <p>推倒胡与血战到底，一桌两玩，开局前自由选择。</p>
      </div>
      <div className="mj-still-life" aria-hidden="true" />
      <section className="mj-card mj-entry" aria-busy={busy}>
        <h2 className="mj-legend">选择玩法</h2>
        <div className="mj-modes">
          {Object.values(MODES).map(m => (
            <button key={m.id} type="button" disabled={busy} aria-pressed={m.id === mode} data-mode={m.id}
              className={`mj-mode${m.id === mode ? ' is-active' : ''}`} onClick={() => select(m.id)}>
              <span className="mj-mode__art" aria-hidden="true" />
              <span className="mj-mode__tick" aria-hidden="true"><Check className="mj-icon" /></span>
              <span className="mj-mode__name">{m.name}</span>
              <span className="mj-mode__sub">{m.tileCount} 张 · {m.canChi ? '可吃' : '定缺不可吃'}</span>
            </button>
          ))}
        </div>
        <div className="mj-intro" aria-live="polite" aria-atomic="true">
          {Object.values(MODES).map(m => (
            <div key={m.id} aria-hidden={m.id !== mode}>
              <p className="mj-hint">{m.desc}</p>
              <p className="mj-hint mj-hint--muted">{m.note}</p>
            </div>
          ))}
        </div>
        <label className="mj-nick">
          <Paintbrush className="mj-icon" /><span>你的昵称</span>
          <input className="mj-input" type="text" maxLength={16} value={name} aria-label="你的昵称"
            placeholder="南小红" onChange={e => onName(e.target.value)} />
        </label>
        <div className="mj-action-row mj-play">
          <button className="mj-btn mj-btn--primary" disabled={busy} onClick={practice}>单机练习</button>
          <button className="mj-btn" disabled={busy} onClick={() => enter()}>创建联机房间</button>
        </div>
        <form className="mj-action-row mj-code" onSubmit={event => { event.preventDefault(); enter(code.trim()); }}>
          <label><Link2 className="mj-icon" />
            <input className="mj-input" type="text" autoComplete="off" spellCheck={false} maxLength={4}
              aria-label="房间码" placeholder="4 位房间码" value={code} onChange={e => setCode(e.target.value.toUpperCase())} />
          </label>
          <button className="mj-btn" disabled={busy}><LogIn className="mj-icon" />加入房间</button>
        </form>
        {saved && <button className="mj-btn mj-return" disabled={busy} onClick={resume}>返回牌局</button>}
      </section>
    </div>
  );
}

type RoomProps = { room: Room; leave: () => void };
export function RoomBar({ room, leave }: RoomProps) {
  return <div className="mj-roombar">
    <span className="mj-roombar__code">房间 {room.roomId}</span>
    <span>{room.seats.filter(s => s.connected).length}/{PLAYER_COUNT} 人 · {room.modeName}</span>
    <button className="mj-btn mj-btn--tiny" onClick={leave}>离开</button>
  </div>;
}

export function WaitingRoom({ room, leave, start, send }: RoomProps & {
  start: () => void; send: (text: string) => Promise<boolean>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [sending, setSending] = useState(false);
  return <div className="mj-lobby mj-room">
    <section className="mj-card mj-room__hall">
      <RoomBar room={room} leave={leave} />
      <h1 className="mj-legend">房间码 {room.roomId}</h1>
      <p className="mj-hint">{room.modeName} · 把房间码发给同学，凑齐 {PLAYER_COUNT} 人后由房主开局。</p>
      <div className="mj-seatlist" aria-label="座位">
        {Array.from({ length: PLAYER_COUNT }, (_, i) => {
          const seat = room.seats[i];
          return (
            <div key={i} className={`mj-seatlist__row${!seat ? ' is-empty' : !seat.connected ? ' is-offline' : ''}`}>
              <span className="mj-portrait" aria-hidden="true" data-seat={i} />
              <span title={seat?.name}>{seat?.name || `${i + 1}. 空位`}</span>
              {seat && (seat.isHost || !seat.connected) && <small>{seat.isHost && '房主'}{!seat.connected && ' 离线'}</small>}
            </div>
          );
        })}
      </div>
      <button className="mj-btn mj-btn--primary" disabled={!room.canStart} onClick={start}>开始牌局</button>
      <div className="mj-chatlog" role="log" ref={node => { if (node) node.scrollTop = node.scrollHeight; }}>
        {room.messages.map((m, i) => <p key={i}>{m.name}：{m.text}</p>)}
      </div>
      <form className="mj-chat" onSubmit={async e => {
        e.preventDefault();
        const el = input.current;
        const text = el?.value;
        if (sending || !el || !text?.trim()) return;
        setSending(true);
        try { if (await send(text.trim()) && el.value === text) el.value = ''; }
        finally { setSending(false); }
      }}>
        <input className="mj-input" ref={input} maxLength={120} aria-label="说点什么…" placeholder="说点什么…" />
        <button className="mj-btn" disabled={sending}>发送</button>
      </form>
    </section>
  </div>;
}
