'use client';

/* eslint-disable @next/next/no-img-element -- 原生 public 资产（/assets/uno/*.webp），不经 Next 资产管线 */

/**
 * Lobby + waiting room — port of lobbyNode() in uno.js. Create/join forms use the frozen
 * Field/Button/Notice primitives; the room code is a real button (native used a div with
 * role=button) so keyboard activation and focus rings come for free.
 */
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Segmented } from '@/components/ui/segmented';
import { cn } from '@/lib/cn';
import type { Difficulty } from './ai';
import type { WinCondition } from './engine';
import {
  avatarImage, AVATARS, DIFFICULTIES, DIFFICULTY_LABELS, WIN_CONDITIONS, type UnoView,
} from './view';

function RuleSelector({ value, onChange, disabled }: {
  value: WinCondition; onChange: (value: WinCondition) => void; disabled: boolean;
}) {
  return (
    <div className="uno-rule">
      <span className="uno-rule__label">胜负判定</span>
      <Segmented
        items={WIN_CONDITIONS.map((opt) => ({ value: opt.value, label: opt.label }))}
        value={value}
        onChange={(next) => { if (!disabled && next !== value) onChange(next as WinCondition); }}
        ariaLabel="胜负判定方式"
        role="radiogroup"
        className="uno-rule__opts"
      />
    </div>
  );
}

function DifficultySelector({ value, onChange, disabled }: {
  value: Difficulty; onChange: (value: Difficulty) => void; disabled: boolean;
}) {
  return (
    <div className="uno-rule">
      <span className="uno-rule__label">电脑难度</span>
      <Segmented
        items={DIFFICULTIES.map((opt) => ({ value: opt.value, label: opt.label }))}
        value={value}
        onChange={(next) => { if (!disabled && next !== value) onChange(next as Difficulty); }}
        ariaLabel="电脑难度"
        role="radiogroup"
        className="uno-rule__opts"
      />
    </div>
  );
}

export interface LobbyProps {
  joined: boolean;
  view: UnoView;
  busy: boolean;
  error: string;
  nameDraft: string;
  codeDraft: string;
  copyHint: string;
  codeCopyHint: string;
  avatarKeys: string[];
  onNameDraft: (value: string) => void;
  onCodeDraft: (value: string) => void;
  onCreate: () => void;
  onJoin: () => void;
  onBack: () => void;
  onLeave: () => void;
  onCopyCode: () => void;
  onCopyLink: () => void;
  onSend: (type: string, extra?: Record<string, unknown>) => void;
}

export function Lobby(props: LobbyProps) {
  const { view, busy, error, avatarKeys } = props;
  if (!props.joined) {
    return (
      <section className="uno-lobby">
        <div className="uno-lobby__intro">
          <h2>开一桌牌</h2>
          <p>创建房间后把 4 位房间码发给同学，或用房间码加入别人的桌。2–4 人，人数不够可以让电脑补位。</p>
        </div>
        <div className="uno-lobby__form">
          <Field
            name="uno-name"
            label="你的昵称"
            type="text"
            value={props.nameDraft}
            maxLength={48}
            placeholder="例如：金大夫"
            autoComplete="nickname"
            onInput={(event) => props.onNameDraft(event.target.value)}
            className="uno-field"
          />
          <div className="uno-lobby__actions">
            <Button variant="primary" className="uno-btn uno-btn--primary" disabled={busy} onClick={props.onCreate}>
              {busy ? '请稍候…' : '创建房间'}
            </Button>
          </div>
        </div>
        <div className="uno-lobby__form uno-lobby__form--join">
          <Field
            name="uno-room-code"
            label="房间码"
            type="text"
            value={props.codeDraft}
            maxLength={4}
            placeholder="ABCD"
            onInput={(event) => props.onCodeDraft(event.target.value.toUpperCase())}
            className="uno-field uno-field--code"
          />
          <div className="uno-lobby__actions">
            <Button className="uno-btn" disabled={busy} onClick={props.onJoin}>
              {busy ? '请稍候…' : '加入房间'}
            </Button>
          </div>
        </div>
        {error ? <Notice tone="error" className="uno-lobby__error">{error}</Notice> : null}
        <Button variant="ghost" className="uno-lobby__back" onClick={props.onBack}>← 返回人机练习</Button>
      </section>
    );
  }

  const isHost = view.seat === view.hostSeat;
  const isLobby = view.phase === 'lobby';
  const seats = view.seats || [];
  const lastIsAi = seats.length > 1 && seats[seats.length - 1]?.kind === 'ai';
  return (
    <section className="uno-lobby uno-lobby--waiting">
      <div className="uno-room-code">
        <div className="uno-room-code__label">房间码 · 点一下即可复制，发给同学加入</div>
        <button type="button" className="uno-room-code__value" aria-label={`${view.roomId || '----'}，点击复制房间码`} onClick={props.onCopyCode}>
          {view.roomId || '----'}
        </button>
        <div className="uno-room-code__actions">
          <Button size="sm" className="uno-btn uno-btn--small" onClick={props.onCopyCode}>复制房间码</Button>
          <Button size="sm" className="uno-btn uno-btn--small" onClick={props.onCopyLink}>复制邀请链接</Button>
          <Button size="sm" className="uno-btn uno-btn--small" onClick={props.onLeave}>退出房间</Button>
        </div>
      </div>
      {props.copyHint ? <p className="uno-lobby__hint">{props.copyHint}</p> : null}
      {props.codeCopyHint ? <p className="uno-lobby__hint">{props.codeCopyHint}</p> : null}
      {isLobby ? (
        <div className="uno-waiting">
          <h2>{`等待玩家加入 · ${seats.length}/4`}</h2>
          <div className="uno-waiting__seats">
            {seats.map((entry, index) => (
              <div key={index} className="uno-waiting__seat">
                <img className="uno-waiting__avatar" src={avatarImage(avatarKeys[index] || AVATARS[0])} alt="" decoding="async" />
                <span className="uno-waiting__name">{entry.name}</span>
                {entry.kind === 'ai' ? <span className="uno-tag uno-tag--ai">电脑</span> : null}
                {index === view.hostSeat ? <span className="uno-tag uno-tag--host">房主</span> : null}
              </div>
            ))}
            {Array.from({ length: Math.max(0, 4 - seats.length) }, (_, i) => (
              <div key={`empty-${i}`} className="uno-waiting__seat is-empty"><span>空位</span></div>
            ))}
          </div>
          <div className="uno-waiting__rule">
            {isHost ? (
              <RuleSelector
                value={view.winCondition || 'first'}
                disabled={busy}
                onChange={(value) => props.onSend('rule', { winCondition: value })}
              />
            ) : (
              <p className="uno-lobby__hint">
                {`胜负判定：${view.winCondition === 'elimination' ? '玩到倒数第二位出完' : '有人先出完即结束'}（房主设定）`}
              </p>
            )}
            {isHost ? (
              <DifficultySelector
                value={view.difficulty || 'normal'}
                disabled={busy}
                onChange={(value) => props.onSend('difficulty', { difficulty: value })}
              />
            ) : (
              <p className="uno-lobby__hint">{`电脑难度：${DIFFICULTY_LABELS[view.difficulty || 'normal']}（房主设定）`}</p>
            )}
          </div>
          {isHost ? (
            <div className="uno-waiting__actions">
              <Button className="uno-btn" disabled={busy || !view.canAddAi} onClick={() => props.onSend('addAi')}>＋ 添加电脑</Button>
              <Button className="uno-btn" disabled={busy || !lastIsAi} onClick={() => props.onSend('removeAi')}>－ 移除电脑</Button>
              <Button variant="primary" className="uno-btn uno-btn--primary" disabled={busy || !view.canStart} onClick={() => props.onSend('start')}>
                开始游戏
              </Button>
            </div>
          ) : <p className="uno-lobby__hint">等房主开局…</p>}
        </div>
      ) : null}
      {error ? <Notice tone="error" className={cn('uno-lobby__error')}>{error}</Notice> : null}
    </section>
  );
}