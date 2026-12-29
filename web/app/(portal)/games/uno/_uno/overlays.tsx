'use client';

/* eslint-disable @next/next/no-img-element -- 原生 public 资产（/assets/uno/*.webp），不经 Next 资产管线 */

/**
 * Dialogs, result panel, rotate hint and long-press card zoom — port of
 * colorModal/rulesModal/resultNode/rotateHint and the zoom overlay in uno.js.
 *
 * Overlay deviation (documented in the handoff): the frozen Modal/Drawer primitives are
 * projected by OverlayHost in the root layout, i.e. OUTSIDE the element that goes
 * fullscreen. A colour choice must stay reachable while the table is fullscreen, so the
 * two game dialogs render in-page (with a real focus trap, Esc and focus restore) when
 * immersive/fullscreen is active; the rules preview uses the frozen Modal otherwise.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/overlay';
import { cn } from '@/lib/cn';
import { COLORS, COLOR_LABELS, COLOR_NAMES, rankingOf, type UnoColor } from './engine';
import { RULE_LINES, type GameMode, type UnoView } from './view';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/** In-page dialog with the same a11y guarantees the frozen overlay host provides. */
function GameDialog({ label, onClose, dismissible = true, panelClass, children }: {
  label: string;
  onClose?: (() => void) | null;
  dismissible?: boolean;
  panelClass?: string;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const panel = panelRef.current;
    const list = () => Array.from(panel?.querySelectorAll<HTMLElement>(FOCUSABLE) || []);
    list()[0]?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && dismissible && onClose) { event.preventDefault(); onClose(); return; }
      if (event.key !== 'Tab') return;
      const items = list();
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      previous?.focus();
    };
  }, [dismissible, onClose]);
  return (
    <div className="uno-modal" role="dialog" aria-modal="true" aria-label={label}>
      <div ref={panelRef} className={cn('uno-modal__panel', panelClass)}>{children}</div>
    </div>
  );
}

export function ColorDialog({ onChoose }: { onChoose: (color: UnoColor) => void }) {
  return (
    <GameDialog label="选择颜色" dismissible={false} onClose={null} panelClass="uno-modal__panel--color">
      <h2 className="uno-modal__title">接下来跟什么颜色？</h2>
      <p className="uno-modal__hint">打出变色 / 加四后，由你指定下一位必须跟的颜色。</p>
      <div className="uno-colors">
        {COLORS.map((color) => (
          <button
            key={color}
            type="button"
            className={`uno-color-choice uno-swatch--${color}`}
            aria-label={`${COLOR_NAMES[color]}，选择${COLOR_LABELS[color]}色`}
            onClick={() => onChoose(color)}
          >
            <span className={`uno-swatch uno-swatch--${color}`} aria-hidden="true" />
            <span>{COLOR_NAMES[color]}</span>
          </button>
        ))}
      </div>
    </GameDialog>
  );
}

export function RulesDialog({ onClose, inPage }: { onClose: () => void; inPage: boolean }) {
  const body = (
    <ul className="uno-rules">
      {RULE_LINES.map((line) => <li key={line.slice(0, 24)}>{line}</li>)}
    </ul>
  );
  if (inPage) {
    return (
      <GameDialog label="玩法说明" onClose={onClose}>
        <h2 className="uno-modal__title">玩法与规则口径</h2>
        {body}
        <Button variant="primary" className="uno-btn uno-btn--primary" onClick={onClose}>知道了</Button>
      </GameDialog>
    );
  }
  return (
    <Modal
      open
      title="玩法与规则口径"
      description="南小红UNO 的完整规则口径与联机说明。"
      onOpenChange={(open) => { if (!open) onClose(); }}
      footer={<Button variant="primary" onClick={onClose}>知道了</Button>}
    >
      {body}
    </Modal>
  );
}

export function ResultPanel({ view, mode, busy, onNewRound, onRestart, onRematch }: {
  view: UnoView; mode: GameMode; busy: boolean;
  onNewRound: () => void; onRestart: () => void; onRematch: () => void;
}) {
  if (view.phase !== 'over' || view.winner === null || view.winner === undefined) return null;
  const winner = view.seats[view.winner];
  const isMe = view.winner === view.seat;
  const isHost = view.seat === view.hostSeat;
  const isElim = view.winCondition === 'elimination';
  const order = view.ranking?.length ? view.ranking : rankingOf(view);
  const ranking = order.map((seat, i) => ({ seat, rank: i + 1 }));
  const votes = view.rematchVotes || [];
  const need = view.rematchNeeded || 0;
  const voted = votes.includes(view.seat);
  return (
    <div className="uno-result" role="status">
      <div className={cn('uno-result__panel', isElim && 'uno-result__panel--elim')}>
        <p className="uno-result__eyebrow">{isMe ? '恭喜！' : `第 ${view.round} 局结束`}</p>
        <h2>{isElim ? `淘汰赛结束 · ${winner?.name || '玩家'} 夺冠` : `${winner?.name || '玩家'} 出完了所有牌`}</h2>
        <p>
          {isElim
            ? '一直玩到只剩最后一人：最先出完者夺冠，最后留在手上的垫底。'
            : `${winner?.name || '玩家'} 累计 ${view.scores?.[view.winner] ?? 0} 分。计分只保存在当前对局，服务器重启即清零。`}
        </p>
        {isElim && ranking.length ? (
          <ol className="uno-result__ranks">
            {ranking.map(({ seat, rank }) => (
              <li key={seat} className={cn('uno-result__rank', seat === view.seat && 'is-me', seat === view.loser && 'is-loser')}>
                <span className="uno-result__rank-no">{`第 ${rank} 名`}</span>
                <span>{view.seats[seat]?.name || '玩家'}</span>
                {seat === view.winner ? <span className="uno-tag uno-tag--out">冠军</span> : null}
                {seat === view.loser ? <span className="uno-tag uno-tag--loser">垫底</span> : null}
              </li>
            ))}
          </ol>
        ) : null}
        {mode === 'local' ? (
          <Button variant="primary" className="uno-btn uno-btn--primary" onClick={onNewRound}>再来一局</Button>
        ) : isHost ? (
          <Button variant="primary" className="uno-btn uno-btn--primary" disabled={busy} onClick={onRestart}>再来一局</Button>
        ) : (
          <div className="uno-result__rematch">
            <p className="uno-result__hint">{`再来一局投票：${votes.length}/${need}`}</p>
            {voted ? (
              <Button variant="primary" className="uno-btn uno-btn--primary" disabled>已投票 · 等全员</Button>
            ) : (
              <Button variant="primary" className="uno-btn uno-btn--primary" disabled={busy} onClick={onRematch}>投票再来一局</Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function RotateHint({ onLandscape, onDismiss }: { onLandscape: () => void; onDismiss: () => void }) {
  return (
    <div className="uno-rotate" role="dialog" aria-label="请横置手机">
      <div className="uno-rotate__card">
        <div className="uno-rotate__icon" aria-hidden="true">⟳</div>
        <h2 className="uno-rotate__title">请把手机横过来</h2>
        <p className="uno-rotate__text">
          横屏后全屏游玩，牌桌、手牌和按钮才能完整显示。点下方按钮自动全屏并尝试锁定横屏；iPhone 请手动把手机转成横向。
        </p>
        <div className="uno-rotate__actions">
          <Button variant="primary" className="uno-btn uno-btn--primary" onClick={onLandscape}>全屏并横置</Button>
          <Button className="uno-btn" onClick={onDismiss}>仍用竖屏</Button>
        </div>
      </div>
    </div>
  );
}

export function ZoomOverlay({ src }: { src: string | null }) {
  return (
    <div className={cn('uno-zoom', src && 'is-show')} aria-hidden="true">
      <img className="uno-zoom__img" src={src || undefined} alt="" decoding="async" />
    </div>
  );
}