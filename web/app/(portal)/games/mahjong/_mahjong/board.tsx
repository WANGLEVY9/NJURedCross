import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import {
  actorSeat, canSelfDraw, claimOptions, gangChoices, tileLabel, tileSuit, tingTiles,
  type GameView, type Move,
} from '@njuredcross/shared/mahjong';
import { createTable, fitTableLayout } from '../../../../../../public/app/games/mahjong/table.js';
import { createMotion } from '../../../../../../public/app/games/mahjong/motion.js';
import { deskLog, face, verdict } from '../../../../../../public/app/games/mahjong/scenery.js';
import type { createAudio } from '../../../../../../public/app/games/mahjong/audio.js';

type Sound = ReturnType<typeof createAudio>;
type Send = (move: Move) => void;
type Layout = {
  node: HTMLElement; log: HTMLElement; table: ReturnType<typeof createTable>;
  motion: ReturnType<typeof createMotion>; forceAlign: boolean;
};

function Tile({ code }: { code: string }) {
  const slot = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => { slot.current?.replaceChildren(face(code, 'decoration')); }, [code]);
  return <span className="contents" ref={slot} aria-hidden="true" />;
}

function Result({ state, restart, disabled }: { state: GameView; restart: () => void; disabled?: boolean }) {
  const slot = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mj-btn mj-btn--primary';
    button.textContent = disabled == null ? '再来一局' : '再来一局（房主）';
    button.disabled = Boolean(disabled);
    button.onclick = restart;
    slot.current?.replaceChildren(verdict(state, button));
  }, [state, disabled, restart]);
  return <div className="contents" ref={slot} />;
}

const names = { hu: '和牌', gang: '杠', peng: '碰', chi: '吃' };
const suits = { m: '万', s: '条', p: '筒' };
type Actions = { state: GameView; me: number; send: Send };

function Choices({ state, me, send }: Actions) {
  const p = state.pending;
  if (!p) return null;
  const own = p.actor === me;
  const player = state.players[p.actor].name;
  if (p.kind === 'missing') {
    return <div className="mj-modal mj-choices">
      <span className="mj-kicker">血战到底 · 开局</span>
      <h2>请定缺</h2>
      <p className="mj-hint">{own ? '选择一门花色，须先打完，不能碰、杠这门牌。' : player + ' 正在定缺…'}</p>
      <div className="mj-options">
        {(['m', 's', 'p'] as const).map(suit => <button key={suit} className="mj-option" data-suit={suit}
          disabled={!own} onClick={() => send({ type: 'missing', suit })}>
          <Tile code={'5' + suit} />缺{suits[suit]}
        </button>)}
      </div>
    </div>;
  }
  return <div className="mj-modal mj-claim">
    <span className="mj-kicker">响应出牌</span><Tile code={p.tile} />
    <h2>{state.players[p.by].name} 打出 {tileLabel(p.tile)}</h2>
    <p className="mj-hint">{own ? '请选择响应，或点「过」继续。' : player + ' 正在考虑…'}</p>
    <div className="mj-options">
      {own && claimOptions(state, me).map(({ choice, combo, sequence }) =>
        <button key={combo ?? choice} data-choice={choice} data-combo={combo}
          className={'mj-option' + (choice === 'hu' ? ' mj-option--hu' : '')}
          onClick={() => send({ type: 'claim', choice, combo })}>
          {sequence ? names[choice] + ' ' + sequence : names[choice]}
        </button>)}
      <button className="mj-option mj-option--pass" disabled={!own} onClick={() => send({ type: 'claim', choice: 'pass' })}>过</button>
    </div>
  </div>;
}

function Controls({ state, me, send, ting }: Actions & { ting: string[] }) {
  const own = actorSeat(state) === me;
  const player = state.players[me];
  const self = canSelfDraw(state, me);
  const draw = own && !state.drew;
  const kongs = gangChoices(state, me);
  const must = player.hand.some(t => tileSuit(t) === player.missing);
  const tip = !own ? (player.won ? '已和牌' : state.players[state.turn].name + ' 正在出牌')
    : self ? '已成和牌' : draw ? '请摸牌' : must ? '先打完缺门牌' : '轮到你出牌';
  return <div className={'mj-actions' + (own ? ' is-active' : '')}>
    <span className="mj-turn-tip">{tip}</span>
    <button className="mj-btn mj-btn--primary" disabled={!draw} onClick={() => send({ type: 'draw', seat: me })}>摸牌</button>
    <button className="mj-btn mj-btn--primary" disabled={!self} onClick={() => send({ type: 'hu', seat: me })}>自摸和牌</button>
    {kongs.length > 1 ? <select className="mj-btn" aria-label="选择开杠的牌" value=""
      onChange={event => send({ type: 'gang', seat: me, tile: event.target.value })}>
      <option value="" disabled>选择开杠</option>
      {kongs.map(tile => <option key={tile} value={tile}>{tileLabel(tile)}</option>)}
    </select> : <button className="mj-btn" disabled={!kongs.length}
      onClick={() => send({ type: 'gang', seat: me, tile: kongs[0] })}>开杠</button>}
    <span className="mj-ting">{ting.length ? '打出可听　' + ting.map(tileLabel).join(' ') : ''}</span>
  </div>;
}

interface Props extends Actions {
  sound: Sound;
  rows: string[][];
  roomBar?: ReactNode;
  busy: () => boolean;
  warn: (text: string) => void;
  restart: () => void;
  cannotRematch?: boolean;
}

export function Board({ sound, rows, state, me, send, roomBar, busy, warn, restart, cannotRematch }: Props) {
  const board = useRef<HTMLDivElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const surface = useRef<Layout | null>(null);
  const latest = useRef({ send, busy, warn });
  const over = state.phase === 'over';
  const pending = state.pending;
  const dialog = over || Boolean(pending);
  const waiting = !over && pending && pending.actor !== me;
  const ting = useMemo(() => !dialog && state.drew && state.turn === me && !canSelfDraw(state, me)
    ? tingTiles(state, me) : [], [dialog, me, state]);
  const modeName = state.modeName;

  useLayoutEffect(() => { latest.current = { send, busy, warn }; });
  // Keep the actual tile nodes, focus, press gestures and motion origins alive between turns.
  useLayoutEffect(() => {
    const node = board.current!;
    const host = slot.current!;
    const root = node.closest<HTMLElement>('.mj-page')!;
    const top = root.querySelector<HTMLElement>('.mj-top')!;
    const motion = createMotion(node, sound);
    const table = createTable({
      me, modeName, motion, audio: sound, busy: () => latest.current.busy(),
      warn: (text: string) => latest.current.warn(text),
      discard: (tile: string) => latest.current.send({ type: 'discard', seat: me, tile }),
    });
    host.replaceChildren(table.node);
    const game: Layout = { node, log: log.current!, motion, table, forceAlign: true };
    surface.current = game;
    let frame = 0;
    function resize() {
      game.forceAlign = true;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => fitTableLayout(root, top, game));
    }
    const observer = new ResizeObserver(resize);
    observer.observe(top);
    for (const el of document.querySelectorAll('.phead,.mobile-dock')) observer.observe(el);
    window.addEventListener('resize', resize);
    return () => {
      surface.current = null;
      observer.disconnect();
      window.removeEventListener('resize', resize);
      cancelAnimationFrame(frame);
      motion.dispose();
      table.dispose();
      host.replaceChildren();
    };
  }, [sound, me, modeName]);

  const previous = useRef<GameView | null>(null);
  useLayoutEffect(() => {
    const game = surface.current!;
    const { node, table } = game;
    const root = node.closest<HTMLElement>('.mj-page')!;
    const top = root.querySelector<HTMLElement>('.mj-top')!;
    if (state !== previous.current || game.forceAlign) {
      game.log.scrollTop = game.log.scrollHeight;
      table.update(state, rows, ting);
      fitTableLayout(root, top, game);
      const modal = node.querySelector<HTMLElement>('.mj-modal-wrap');
      if (modal && (!waiting || !previous.current?.pending)) {
        (modal.querySelector<HTMLElement>('button:enabled') ?? modal).focus({ preventScroll: true });
      }
      if (over && previous.current?.phase !== 'over') {
        game.motion.salute(node.querySelector('h2'), state.result?.type === 'win' ? 'win' : 'drawGame');
      }
      previous.current = state;
    }
    const frame = requestAnimationFrame(() => fitTableLayout(root, top, game));
    return () => cancelAnimationFrame(frame);
  }, [state, rows, ting, over, waiting]);

  return <div ref={board} className={'mj-game' + (dialog ? ' has-modal' : '') + (over ? ' is-finale' : '')}>
    {roomBar}
    <div ref={log} className="mj-log" role="log" aria-live="polite">
      {state.log.slice(-4).map((item, i) => <p key={i}>{deskLog(item.text)}</p>)}
    </div>
    <div className="contents" ref={slot} />
    {dialog ? <div className={'mj-modal-wrap' + (waiting ? ' is-waiting' : '') + (pending?.kind === 'missing' ? ' is-missing' : '')}
      role="dialog" aria-modal={!waiting} aria-label={over ? '本局结算' : pending?.kind === 'missing' ? '定缺' : '响应出牌'}
      tabIndex={-1} onKeyDown={event => {
        if (event.key !== 'Tab') return;
        const active = event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled');
        if (!active.length) return;
        const first = active[0], last = active[active.length - 1];
        if (event.target === (event.shiftKey ? first : last)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        }
      }}>
      {over ? <Result state={state} restart={restart} disabled={cannotRematch} />
        : <Choices state={state} me={me} send={send} />}
    </div> : <Controls state={state} me={me} send={send} ting={ting} />}
  </div>;
}
