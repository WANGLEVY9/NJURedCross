'use client';

/** 魔典主持：原生 climate.js statusStripFixed / seatRing / selectedPanel / logNode / grimoireNode。 */
import type { Dispatch } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import { Art, CategoryChip } from './bits';
import { CATEGORY, ICON, PORTRAIT, ROLES, WEATHER } from './data';
import { eliminate, type GameState, type PlayerState } from './engine';
import type { ClimateAction, ClimateState } from './page-state';
import { PhaseControl } from './phase-controls';

function StatusStrip({ game }: { game: GameState }) {
  const w = game.weather.current ? WEATHER[game.weather.current] : null;
  const leader = game.leader ? game.players.find((p) => p.id === game.leader) : null;
  const phaseText = game.winner ? '已终局' : game.phase === 'firstNight' ? '首夜' : game.phase === 'night' ? `第 ${game.day} 夜` : `第 ${game.day} 天`;
  return (
    <div className="cl-status">
      <div className="cl-status__cell">
        <span className="cl-status__label">阶段</span>
        <strong>{phaseText}</strong>
      </div>
      <div className="cl-status__cell">
        <span className="cl-status__label">韧性</span>
        <div className="cl-resilience" aria-hidden>
          {[0, 1, 2, 3].map((i) => (
            <i key={i} className={i < game.resilience ? 'cl-res-pip is-on' : 'cl-res-pip'} />
          ))}
        </div>
        <strong>{`${game.resilience}/4`}</strong>
      </div>
      <div className="cl-status__cell">
        <span className="cl-status__label">天气</span>
        <strong>{w ? `${w.icon} ${w.name}` : '首夜无天气'}</strong>
        {w ? <Badge tone={w.type === 'extreme' ? 'error' : 'neutral'}>{w.type === 'extreme' ? '极端日' : '常规'}</Badge> : null}
      </div>
      <div className="cl-status__cell">
        <span className="cl-status__label">存活</span>
        <strong>{`${game.players.filter((p) => !p.left).length}/${game.playerCount}`}</strong>
      </div>
      <div className="cl-status__cell">
        <span className="cl-status__label">现任首领</span>
        <strong>{leader && !leader.left ? `${leader.name}（${ROLES[game.leaderType].name}）` : '—'}</strong>
      </div>
    </div>
  );
}

function Seat({ player, game, selected, dispatch }: { player: PlayerState; game: GameState; selected: boolean; dispatch: Dispatch<ClimateAction> }) {
  const r = ROLES[player.role];
  const leader = game.leader === player.id && !player.left;
  const cls = ['cl-seat', player.left ? 'is-left' : null, selected ? 'is-selected' : null, leader ? 'is-leader' : null].filter(Boolean).join(' ');
  return (
    <button type="button" className={cls} aria-pressed={selected} onClick={() => dispatch({ type: 'toggleSeat', id: player.id })}>
      <div className="cl-seat__no">{player.seat}</div>
      <Art className="cl-seat__icon" src={ICON(player.role)} alt="" />
      <div className="cl-seat__body">
        <strong className="cl-seat__name">{player.name}</strong>
        <span className="cl-seat__role">{r ? r.name : '?'}</span>
        <span className="cl-seat__cat">{r ? CATEGORY[r.category].label : ''}</span>
      </div>
      <div className="cl-seat__flags">
        {player.left ? <Badge tone="neutral">已离队</Badge> : null}
        {player.poisoned ? <Badge tone="warning">中毒</Badge> : null}
        {player.marked ? <Badge tone="error">标记</Badge> : null}
        {leader ? <Badge tone="error">首领</Badge> : null}
      </div>
    </button>
  );
}

function SelectedPanel({ game, selectedSeat, dispatch }: { game: GameState; selectedSeat: string | null; dispatch: Dispatch<ClimateAction> }) {
  if (!selectedSeat) return <p className="cl-empty">点选席位查看详情与执行角色动作。</p>;
  const p = game.players.find((x) => x.id === selectedSeat);
  if (!p) return <p className="cl-empty">点选席位查看详情与执行角色动作。</p>;
  const r = ROLES[p.role];
  const isLeader = game.leader === p.id && !p.left;
  return (
    <div className="cl-detail">
      <div className="cl-detail__top">
        <Art className="cl-detail__portrait" src={PORTRAIT(p.role)} alt={p.name} />
        <div className="cl-detail__text">
          <h3 className="t-h3">{`${p.name} · ${r?.name || '?'}`}</h3>
          <CategoryChip roleId={p.role} />
          <p className="cl-detail__ability t-body">{r?.ability || ''}</p>
          {p.role === 'intern' ? <p className="cl-detail__secret">{`假面：${ROLES[game.secret.internMask ?? '']?.name || '?'}（仅协调员可见）`}</p> : null}
          {isLeader ? <p className="cl-detail__secret">现任灾谣首领（仅协调员可见）</p> : null}
        </div>
      </div>
      <div className="cl-detail__actions">
        {!p.left ? (
          <Button
            size="sm"
            variant="danger"
            onClick={() => dispatch({ type: 'act', run: (st) => eliminate(st, p.id, 'night'), message: `${p.name} 已离队` })}
          >
            设为离队（夜间）
          </Button>
        ) : null}
        <Button
          size="sm"
          onClick={() =>
            dispatch({
              type: 'act',
              // 原生同样不写日志：act() 据日志长度判为「没有生效」，但座位确实已恢复。
              run: (st) => {
                const q = st.players.find((x) => x.id === p.id);
                if (q) {
                  q.left = false;
                  q.leftReason = null;
                  q.leftDay = null;
                }
                return st;
              },
              message: `${p.name} 恢复未离队`,
            })
          }
        >
          设为未离队
        </Button>
      </div>
    </div>
  );
}

function LogPanel({ game }: { game: GameState }) {
  const logs = game.log.slice(-40).reverse();
  return (
    <Panel title="主持日志" description="提交与实际生效分别登记；此处按时间倒序。">
      <div className="cl-log">
        {logs.map((l, i) => (
          <div key={`${l.day}-${l.kind}-${i}`} className={`cl-log__row cl-log__row--${l.kind}`}>
            <span className="cl-log__day">{`D${l.day}`}</span>
            <span className="cl-log__text">{l.text}</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function SideCards({ game }: { game: GameState }) {
  const nameOf = (id: string | null | undefined) => game.players.find((p) => p.id === id)?.name || '?';
  const { secret } = game;
  return (
    <>
      <Panel title="本局秘密记录" className="cl-side-card">
        <p className="t-secondary">{`站长误报对象：${secret.misreport ? nameOf(secret.misreport) : '本局无站长'}`}</p>
        {secret.internSeat ? <p className="t-secondary">{`实习生：${nameOf(secret.internSeat)}，假面 ${ROLES[secret.internMask ?? '']?.name}`}</p> : null}
        {secret.hoarderSwap ? <p className="t-secondary">{`囤积者换走 ${ROLES[secret.hoarderSwap.removed]?.name}，换成 ${ROLES[secret.hoarderSwap.added]?.name}`}</p> : null}
        {game.intel4 ? <p className="cl-side-card__intel t-secondary">{game.intel4}</p> : null}
      </Panel>
      <Panel title="接任与次数" className="cl-side-card">
        <p className="t-secondary">{`掮客接任：${game.brokerQualified ? '已用' : '未用'} · 推手后备资格：${game.pusherQualified ? '已获' : '未获'}`}</p>
        <p className="t-secondary">{`首领自爆：${game.leaderSelfBombUsed ? '已用' : '未用'}`}</p>
      </Panel>
    </>
  );
}

export function Grimoire({ state, dispatch }: { state: ClimateState; dispatch: Dispatch<ClimateAction> }) {
  const game = state.game;
  if (!game) {
    return (
      <div className="cl-wrap">
        <p className="cl-empty">请先开局。</p>
      </div>
    );
  }
  return (
    <div className="cl-wrap">
      <StatusStrip game={game} />
      <div className="cl-grimoire-grid">
        <div className="cl-grimoire-main">
          <Panel title="魔典座位" description="真实身份与秘密仅协调员可见；点选席位查看详情。">
            <div className="cl-seat-ring">
              {game.players.map((p) => (
                <Seat key={p.id} player={p} game={game} selected={state.selectedSeat === p.id} dispatch={dispatch} />
              ))}
            </div>
          </Panel>
          <SelectedPanel game={game} selectedSeat={state.selectedSeat} dispatch={dispatch} />
          <PhaseControl state={state} game={game} dispatch={dispatch} />
          <LogPanel game={game} />
        </div>
        <aside className="cl-grimoire-side">
          <SideCards game={game} />
        </aside>
      </div>
    </div>
  );
}