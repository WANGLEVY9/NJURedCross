'use client';

/* eslint-disable @next/next/no-img-element -- 原生 public 资产（/assets/uno/*.webp），不经 Next 资产管线 */

/**
 * Table renderer — port of boardNode/seatNode/handNode/actionsNode/logPanel/chatNode
 * from public/app/portal/pages/uno.js. Pure presentation: every mutation is a callback.
 *
 * Animation baseline deviation (documented in the handoff): native diffed lastTopId /
 * lastHandIds / dealing across imperative renders. React keys cards by id (and round),
 * so a newly drawn card mounts fresh and plays its entry animation once, while existing
 * cards never replay. No render-phase ref reads are needed.
 */
import { Fragment, useLayoutEffect, useState, type RefObject } from 'react';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/segmented';
import { cn } from '@/lib/cn';
import { setCssVars, useCssVars } from '@/lib/use-css-vars';
import { cardImage, describeCard, COLOR_LABELS, type UnoCard, type UnoColor } from './engine';
import { sortHand, HAND_SORTS, type HandSort } from './hand-sort';
import {
  avatarImage, AVATARS, BACK_IMAGE, seatPosition, TURN_ANGLE,
  type GameMode, type UnoMessage, type UnoSeat, type UnoView,
} from './view';

export interface FloatingItem {
  key: string;
  msg: UnoMessage;
  track: number;
}

const SORT_ITEMS = HAND_SORTS.map((opt) => ({ value: opt.key, label: opt.label }));

function Swatch({ color }: { color: UnoColor }) {
  return <span className={`uno-swatch uno-swatch--${color}`} aria-hidden="true" />;
}

/** One card tile. `--uno-i` drives the deal stagger and the left-to-right stack order. */
function CardTile({ card, index = 0, extra = '', playable = false, onClick }: {
  card: UnoCard;
  index?: number;
  extra?: string;
  playable?: boolean;
  onClick?: (() => void) | null;
}) {
  const ref = useCssVars<HTMLElement>(index ? { 'uno-i': String(index) } : {});
  const label = describeCard(card);
  const classes = cn('uno-card', `uno-card--${card.kind}`, extra);
  const image = (
    <img className="uno-card__img" src={cardImage(card)} alt={label} loading="lazy" decoding="async" draggable={false} />
  );
  if (!onClick) {
    return <div ref={ref as RefObject<HTMLDivElement>} className={classes} title={label}>{image}</div>;
  }
  return (
    <button
      ref={ref as RefObject<HTMLButtonElement>}
      type="button"
      className={cn(classes, 'uno-card--button', playable ? 'is-playable' : 'is-locked')}
      disabled={!playable}
      aria-label={`${label}${playable ? '，可以打出' : '，现在不能打出'}`}
      title={label}
      onClick={onClick}
    >
      {image}
    </button>
  );
}

function BackFan({ count }: { count: number }) {
  const shown = Math.min(count, 7);
  return (
    <div className="uno-seat__backs" aria-hidden="true">
      {Array.from({ length: shown }, (_, index) => (
        <BackCard key={index} index={index} />
      ))}
    </div>
  );
}

function BackCard({ index }: { index: number }) {
  const ref = useCssVars<HTMLImageElement>({ 'uno-i': String(index) });
  return <img ref={ref} className="uno-back" src={BACK_IMAGE} alt="" loading="lazy" decoding="async" draggable={false} />;
}

function Seat({ entry, index, position, view, avatarKey }: {
  entry: UnoSeat; index: number; position: string; view: UnoView; avatarKey: string;
}) {
  const isTurn = view.turn === index && view.phase === 'playing';
  const isMe = index === view.seat;
  const isElim = view.winCondition === 'elimination';
  const rank = isElim && entry.finished ? (view.finishedOrder || []).indexOf(index) + 1 : 0;
  const isLoser = isElim && view.phase === 'over' && index === view.loser;
  const name = String(entry.name || '');
  return (
    <div className={cn('uno-seat', `uno-seat--${position}`, isTurn && 'is-active', isMe && 'is-me', entry.finished && 'is-out', isLoser && 'is-loser')}>
      <div className="uno-seat__identity">
        <img
          className="uno-seat__avatar"
          src={avatarImage(avatarKey)}
          alt={`${name} 的头像`}
          data-uno-seat={String(index)}
          data-uno-pos={position}
          decoding="async"
          draggable={false}
        />
        <div className="uno-seat__plate">
          <span className={cn('uno-seat__name', name.length > 14 && 'is-long')} title={name}>{name}</span>
          {isTurn ? <span className="uno-tag uno-tag--turn">出牌中</span> : null}
          {entry.kind === 'ai' ? <span className="uno-tag uno-tag--ai">电脑</span> : null}
          {entry.auto ? <span className="uno-tag uno-tag--auto">托管</span> : null}
          {!entry.connected && entry.kind === 'human' && !isMe ? <span className="uno-tag uno-tag--off">离线</span> : null}
          {entry.isHost ? <span className="uno-tag uno-tag--host">房主</span> : null}
          {entry.saidUno ? <span className="uno-uno">UNO!</span> : null}
          {entry.finished && rank > 0 ? <span className="uno-tag uno-tag--out">{`已出完 · 第 ${rank} 名`}</span> : null}
          {isLoser ? <span className="uno-tag uno-tag--loser">垫底</span> : null}
          <span className="uno-seat__count">{`${entry.handCount} 张`}</span>
        </div>
      </div>
      {isMe ? null : <BackFan count={entry.handCount} />}
      <span className="uno-seat__score">{`累计 ${entry.score} 分`}</span>
    </div>
  );
}

function TurnIndicator({ view }: { view: UnoView }) {
  const name = String(view.seats?.[view.turn]?.name || '—');
  const mine = view.turn === view.seat;
  const position = seatPosition(view.seats?.length || 4, view.seat, view.turn);
  const full = `轮到 ${name} 出牌`;
  const ref = useCssVars<HTMLDivElement>({ 'uno-turn-angle': `${TURN_ANGLE[position] ?? 0}deg` });
  if (view.phase !== 'playing') return null;
  return (
    <div ref={ref} className={cn('uno-turn', mine && 'is-mine')} aria-live="polite" title={full}>
      <span className="uno-turn__arrow" aria-hidden="true">➤</span>
      <span className={cn('uno-turn__text', name.length > 14 && 'is-long')} title={full}>
        {mine ? '轮到你出牌' : full}
      </span>
    </div>
  );
}

function DrawPile({ view, canDraw, onDraw }: { view: UnoView; canDraw: boolean; onDraw: () => void }) {
  return (
    <button
      type="button"
      className="uno-pile uno-pile--draw"
      disabled={!canDraw}
      aria-label={`抽牌 · ${view.drawPileCount} 张，${canDraw ? '点击抽牌' : '现在不能抽'}`}
      onClick={() => { if (canDraw) onDraw(); }}
    >
      <span className="uno-pile__stack" aria-hidden="true">
        {[0, 1, 2].map((i) => <img key={i} className="uno-pile__ghost" src={BACK_IMAGE} alt="" decoding="async" />)}
      </span>
      <img className="uno-pile__img" src={BACK_IMAGE} alt="" decoding="async" />
      <span className="uno-pile__label">{`抽牌 · ${view.drawPileCount} 张`}</span>
    </button>
  );
}

function DiscardPile({ view }: { view: UnoView }) {
  const top = view.top;
  const ghosts = Math.min(3, Math.max(1, view.discardCount - 1));
  return (
    <div className="uno-pile uno-pile--discard">
      <div className="uno-pile__stack" aria-hidden="true">
        {Array.from({ length: ghosts }, (_, i) => <img key={i} className="uno-pile__ghost" src={BACK_IMAGE} alt="" decoding="async" />)}
      </div>
      {/* Keyed by card id: a new top card mounts and flips once. */}
      {top ? <CardTile key={top.id} card={top} extra="is-dealt" /> : null}
      <span className="uno-pile__label">出牌堆</span>
    </div>
  );
}

function HandArea({ view, handSort, onSortChange, onPlay, round }: {
  view: UnoView; handSort: HandSort; onSortChange: (value: HandSort) => void; onPlay: (cardId: string) => void; round: number;
}) {
  const hand = sortHand(view.selfHand || [], handSort);
  const myTurn = Boolean(view.myTurn) && view.phase === 'playing';
  const legal = new Set(view.legal || []);
  const ref = useCssVars<HTMLElement>({ 'uno-hand-n': String(Math.max(1, hand.length)) });
  return (
    <section ref={ref} className={cn('uno-hand uno-hand--table', myTurn && 'is-my-turn')}>
      <div className="uno-hand__head">
        <h2>{`你的手牌 · ${hand.length} 张`}</h2>
        <Segmented
          items={SORT_ITEMS}
          value={handSort}
          onChange={(value) => onSortChange(value as HandSort)}
          ariaLabel="手牌排序"
          role="radiogroup"
          className="uno-sort"
        />
      </div>
      <div className="uno-hand__cards" role="group" aria-label="你的手牌" tabIndex={0}>
        {hand.map((card, index) => (
          <CardTile
            key={`${round}:${card.id}`}
            card={card}
            index={index + 1}
            extra={cn('is-dealing', card.id === view.drewCard && 'is-drawn')}
            playable={myTurn && legal.has(card.id) && !view.needColor}
            onClick={() => {
              if (!(myTurn && legal.has(card.id)) || view.needColor) return;
              onPlay(card.id);
            }}
          />
        ))}
      </div>
    </section>
  );
}

function ActionsArea({ view, busy, onDraw, onPass, onUno, onChallenge }: {
  view: UnoView; busy: boolean;
  onDraw: () => void; onPass: () => void; onUno: () => void; onChallenge: () => void;
}) {
  const hand = view.selfHand || [];
  const myTurn = Boolean(view.myTurn) && view.phase === 'playing';
  const needUno = myTurn && hand.length === 2 && !view.selfSaidUno;
  const hint = needUno
    ? '还剩 2 张：先喊 UNO!'
    : view.needColor ? '先选一个颜色'
      : view.canChallenge ? '可质疑上一张 +4，或继续出牌'
        : myTurn
          ? (view.drewCard
            ? '摸到可出的牌：出掉或过'
            : ((view.legal || []).length ? '点亮的牌可以打出' : '没有可出的牌，去抽一张'))
          : '等待其他玩家出牌';
  return (
    <div className="uno-actions" aria-label="本回合操作">
      <span className={cn('uno-actions__hint', (needUno || view.canChallenge) && 'is-warning')}>{hint}</span>
      <div className="uno-actions__buttons">
        {needUno ? (
          <Button
            size="sm"
            className="uno-btn uno-btn--small uno-btn--uno"
            disabled={busy}
            aria-label="喊 UNO! 避免出到剩一张时罚抽两张"
            onClick={onUno}
          >
            喊 UNO!
          </Button>
        ) : (view.selfSaidUno && hand.length <= 2 ? <span className="uno-uno-called">UNO! 已喊</span> : null)}
        {view.canChallenge ? (
          <Button
            size="sm"
            className="uno-btn uno-btn--small uno-btn--challenge"
            disabled={busy}
            aria-label="质疑 +4，对方有出牌前的当前色牌则对方罚抽，否则你罚抽 6 张"
            onClick={onChallenge}
          >
            质疑 +4
          </Button>
        ) : null}
        {view.drewCard ? (
          <Button size="sm" className="uno-btn uno-btn--small uno-btn--pass" disabled={busy} aria-label="过，不出这张，结束回合" onClick={onPass}>
            过
          </Button>
        ) : (
          <Button
            size="sm"
            className="uno-btn uno-btn--small uno-btn--draw"
            disabled={busy || !(myTurn && !view.needColor)}
            onClick={() => { if (!(busy || !(myTurn && !view.needColor))) onDraw(); }}
          >
            {view.pendingDraw > 0 ? `抽 ${view.pendingDraw} 张` : '抽一张'}
          </Button>
        )}
      </div>
    </div>
  );
}

function BoardLog({ view }: { view: UnoView }) {
  const lines = (view.log || []).slice(-6).reverse();
  return (
    <aside className="uno-boardlog" aria-label="出牌记录">
      <h2 className="uno-boardlog__title">出牌记录</h2>
      <ol className="uno-boardlog__list">
        {lines.map((line, i) => (
          <li key={`${i}:${line}`} className={cn('uno-boardlog__line', i === 0 && 'is-latest')}>{line}</li>
        ))}
      </ol>
      {lines.length ? null : <p className="uno-boardlog__empty">等待第一手牌…</p>}
    </aside>
  );
}

export function ChatPanel({ messages, mode, seat, avatarKeys, draft, onDraft, onSubmit, docked = false }: {
  messages: UnoMessage[]; mode: GameMode; seat: number; avatarKeys: string[];
  draft: string; onDraft: (value: string) => void; onSubmit: (text: string) => void; docked?: boolean;
}) {
  const shown = messages.slice(-50);
  const isLocal = mode === 'local';
  return (
    <aside className={cn('uno-chat', docked && 'uno-chat--corner')}>
      <h2 className="uno-chat__title">{isLocal ? '牌桌弹幕 · 仅本机可见' : '房间聊天'}</h2>
      <div className="uno-chat__list" aria-live="polite">
        {shown.map((m) => (
          <div key={m.id} className={cn('uno-chat__msg', m.seat === seat && 'is-me')}>
            <img className="uno-chat__avatar" src={avatarImage(avatarKeys[Number(m.seat) || 0] || AVATARS[0])} alt="" decoding="async" />
            <span className="uno-chat__name">{m.name}</span>
            <span className="uno-chat__text">{m.text}</span>
          </div>
        ))}
        {shown.length === 0 ? (
          <p className="uno-chat__empty">
            {isLocal
              ? '牌桌弹幕：打字试试，消息会从头像冒泡并飘过牌桌（仅本机可见）。'
              : '房间聊天：约同学一起打牌，随时招呼。消息也会出现在牌桌上。'}
          </p>
        ) : null}
      </div>
      <form
        className="uno-chat__form"
        onSubmit={(event) => { event.preventDefault(); onSubmit(draft); }}
      >
        <input
          className="uno-chat__input"
          type="text"
          value={draft}
          maxLength={200}
          placeholder={isLocal ? '发条弹幕…' : '说点什么…'}
          aria-label="聊天内容"
          onChange={(event) => onDraft(event.target.value)}
        />
        <Button size="sm" variant="primary" className="uno-btn uno-btn--small uno-btn--primary" type="submit">发送</Button>
      </form>
    </aside>
  );
}

/** A chat bubble anchored to the speaker's avatar; coordinates are measured post-mount. */
function Bubble({ rootRef, msg, avatarKey, mine }: {
  rootRef: RefObject<HTMLElement | null>; msg: UnoMessage; avatarKey: string; mine: boolean;
}) {
  const [pos, setPos] = useState({ x: 0, y: 0 });
  useLayoutEffect(() => {
    const root = rootRef.current;
    const board = root?.querySelector('.uno-board');
    const seatIndex = Number(msg.seat) || 0;
    const avatar = root?.querySelector(`.uno-seat__avatar[data-uno-seat="${seatIndex}"]`);
    const boardRect = board?.getBoundingClientRect();
    const aRect = avatar?.getBoundingClientRect();
    const bw = Math.round(boardRect?.width || 900);
    const bh = Math.round(boardRect?.height || 320);
    const width = 214;
    const anchorX = aRect && boardRect ? aRect.left - boardRect.left + aRect.width / 2 : bw / 2;
    const anchorY = aRect && boardRect ? aRect.top - boardRect.top : bh * 0.3;
    const x = Math.round(Math.max(8, Math.min(bw - width - 8, anchorX - width / 2)));
    const rawY = avatar?.getAttribute('data-uno-pos') === 'top'
      ? anchorY + (aRect?.height || 34) + 6
      : anchorY - 76;
    setPos({ x, y: Math.round(Math.max(6, Math.min(bh - 82, rawY))) });
  }, [rootRef, msg.seat]);
  const ref = useCssVars<HTMLDivElement>({ 'uno-bx': `${pos.x}px`, 'uno-by': `${pos.y}px` });
  return (
    <div ref={ref} className={cn('uno-bubble', mine && 'is-me')}>
      <img className="uno-bubble__avatar" src={avatarImage(avatarKey)} alt="" decoding="async" />
      <div className="uno-bubble__body">
        <span className="uno-bubble__name">{msg.name}</span>
        <span className="uno-bubble__text">{msg.text}</span>
      </div>
    </div>
  );
}

function Danmaku({ rootRef, msg, avatarKey, mine, track }: {
  rootRef: RefObject<HTMLElement | null>; msg: UnoMessage; avatarKey: string; mine: boolean; track: number;
}) {
  const [span, setSpan] = useState(1160);
  useLayoutEffect(() => {
    const board = rootRef.current?.querySelector('.uno-board');
    setSpan(Math.round(board?.getBoundingClientRect().width || 900) + 260);
  }, [rootRef]);
  const ref = useCssVars<HTMLDivElement>({ 'uno-track': `${8 + (track % 3) * 30}px`, 'uno-span': `${span}px` });
  return (
    <div ref={ref} className={cn('uno-danmaku', mine && 'is-me')}>
      <img className="uno-danmaku__avatar" src={avatarImage(avatarKey)} alt="" decoding="async" />
      <span className="uno-danmaku__name">{msg.name}</span>
      <span className="uno-danmaku__text">{msg.text}</span>
    </div>
  );
}

export function FloatingLayer({ rootRef, items, avatarKeys, seat }: {
  rootRef: RefObject<HTMLElement | null>; items: FloatingItem[]; avatarKeys: string[]; seat: number;
}) {
  return (
    <div className="uno-bubbles" aria-hidden="true">
      {items.map((item) => {
        const key = avatarKeys[Number(item.msg.seat) || 0] || AVATARS[0];
        const mine = item.msg.seat === seat;
        return (
          <Fragment key={item.key}>
            <Bubble rootRef={rootRef} msg={item.msg} avatarKey={key} mine={mine} />
            <Danmaku rootRef={rootRef} msg={item.msg} avatarKey={key} mine={mine} track={item.track} />
          </Fragment>
        );
      })}
    </div>
  );
}

export interface BoardProps {
  view: UnoView;
  avatarKeys: string[];
  busy: boolean;
  handSort: HandSort;
  onSortChange: (value: HandSort) => void;
  onPlay: (cardId: string) => void;
  onDraw: () => void;
  onPass: () => void;
  onUno: () => void;
  onChallenge: () => void;
  messages: UnoMessage[];
  chatDraft: string;
  onChatDraft: (value: string) => void;
  onChatSubmit: (text: string) => void;
  floating: FloatingItem[];
  rootRef: RefObject<HTMLElement | null>;
  mode: GameMode;
}

export function Board(props: BoardProps) {
  const { view, avatarKeys, busy, handSort, onSortChange, onPlay, onDraw, onPass, onUno, onChallenge } = props;
  const canDraw = Boolean(view.myTurn) && !view.needColor && view.phase === 'playing' && !view.drewCard && !busy;
  const seats = view.seats || [];
  return (
    <section className="uno-board" aria-label="牌桌">
      <div className="uno-board__felt">
        {seats.map((entry, index) => (
          <Seat
            key={index}
            entry={entry}
            index={index}
            position={seatPosition(seats.length, view.seat, index)}
            view={view}
            avatarKey={avatarKeys[index] || AVATARS[0]}
          />
        ))}
        <div className="uno-center">
          <TurnIndicator view={view} />
          <div className="uno-center__piles">
            <DrawPile view={view} canDraw={canDraw} onDraw={onDraw} />
            <DiscardPile view={view} />
          </div>
          <div className="uno-center__meta">
            <span className="uno-center__color">
              当前颜色
              {view.currentColor ? <Swatch color={view.currentColor} /> : <span>—</span>}
              <span>{view.currentColor ? COLOR_LABELS[view.currentColor] : ''}</span>
            </span>
            <span className={cn('uno-center__dir', view.direction !== 1 && 'is-reverse')} aria-hidden="true"><span>↻</span></span>
            <span>{`第 ${view.round} 局`}</span>
          </div>
          {view.top ? <span className="uno-center__top-name">{describeCard(view.top)}</span> : null}
        </div>
        <HandArea view={view} handSort={handSort} onSortChange={onSortChange} onPlay={onPlay} round={view.round} />
        <ActionsArea view={view} busy={busy} onDraw={onDraw} onPass={onPass} onUno={onUno} onChallenge={onChallenge} />
      </div>
      <ChatPanel
        messages={props.messages}
        mode={props.mode}
        seat={view.seat}
        avatarKeys={avatarKeys}
        draft={props.chatDraft}
        onDraft={props.onChatDraft}
        onSubmit={props.onChatSubmit}
        docked
      />
      <BoardLog view={view} />
      <FloatingLayer rootRef={props.rootRef} items={props.floating} avatarKeys={avatarKeys} seat={view.seat} />
    </section>
  );
}

/** Re-exported so the view can reset measured layout without reaching into child refs. */
export function clearHandFit(node: HTMLElement | null): void {
  if (!node) return;
  setCssVars(node, { 'uno-card-w': null, 'uno-card-overlap': null });
}
