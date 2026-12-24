'use client';

/** 开局设置：原生 climate.js setupNode()。人数 / 剧本 / 种子 / 囤积者替换 → 发牌。 */
import type { Dispatch } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Field } from '@/components/ui/field';
import { Panel } from '@/components/ui/panel';
import { timeBrowserPhase } from '@/lib/telemetry';
import { PLAYER_SETUP, ROLES, SCRIPTS } from './data';
import { createGame } from './engine';
import type { ClimateAction, ClimateState } from './page-state';

const COUNTS = [5, 6, 7, 8, 9, 10, 11, 12, 13];

export function SetupPanel({ state, dispatch, route }: { state: ClimateState; dispatch: Dispatch<ClimateAction>; route: string }) {
  const { playerCount, scriptId, useHoarder, seed } = state;
  const script = SCRIPTS[scriptId];
  const cfg = PLAYER_SETUP[playerCount];
  const roster = script.rosters?.[playerCount];

  const start = () => {
    if (state.game && !state.game.winner && !window.confirm('当前对局尚未结束，开始新局会清除全部进度。确认重新发牌？')) return;
    // 发牌是本页唯一的实计算：按 render 阶段观测一次，不随主持操作重复上报。
    void timeBrowserPhase(route, 'render', () => {
      dispatch({ type: 'start', game: createGame({ playerCount, scriptId, seed, useHoarder }) });
    });
  };

  return (
    <div className="cl-wrap">
      <div className="cl-hero">
        <h2 className="t-h2">一局防灾与人道的社交推理</h2>
        <p className="t-body">5–13 名玩家 + 1 名协调员，约 50–70 分钟。社区阵营核实线索、表决终结灾谣首领；灾谣阵营靠误导与韧性崩溃瓦解社区。本工具由协调员操作，玩家围桌线下。</p>
      </div>

      <Panel title="① 选择人数" description="按人数自动配牌；每个真实角色最多一张，恰好一名初始首领。">
        <div className="cl-count-grid">
          {COUNTS.map((n) => (
            <button
              key={n}
              type="button"
              className={playerCount === n ? 'cl-count is-active' : 'cl-count'}
              aria-pressed={playerCount === n}
              onClick={() => dispatch({ type: 'setup', patch: { playerCount: n } })}
            >
              <strong>{n}</strong>
              <span>人</span>
            </button>
          ))}
        </div>
      </Panel>

      <Panel title="② 选择剧本" description={script.name}>
        <div className="cl-script-grid">
          {Object.values(SCRIPTS).map((sc) => (
            <button
              key={sc.id}
              type="button"
              className={scriptId === sc.id ? 'cl-script is-active' : 'cl-script'}
              aria-pressed={scriptId === sc.id}
              onClick={() => dispatch({ type: 'setup', patch: { scriptId: sc.id } })}
            >
              <strong>{sc.name}</strong>
              <span className="cl-script__level">{sc.level}</span>
              <p>{sc.intro}</p>
            </button>
          ))}
        </div>
        <div className="cl-note">
          <strong>可用变体（发牌前秘密选择）</strong>
          <ul>
            {(script.variants ?? []).map((v) => (
              <li key={v}>{v}</li>
            ))}
          </ul>
        </div>
      </Panel>

      <Panel title="③ 开局参数" description="种子可复现同一副牌；囤积者替换会秘密换走一名哨兵。">
        <div className="cl-form">
          <Field
            className="cl-field"
            name="climate-seed"
            label="随机种子"
            type="number"
            min={1}
            value={String(seed)}
            onInput={(event) => dispatch({ type: 'setup', patch: { seed: Math.max(1, Number(event.target.value) || 1) } })}
          />
          <Checkbox
            className="cl-check"
            label="启用囤积者替换（若剧本含囤积者）"
            checked={useHoarder}
            onCheckedChange={(checked) => dispatch({ type: 'setup', patch: { useHoarder: checked === true } })}
          />
        </div>
        <div className="cl-note">
          <p>{`本局配牌：气候哨兵 ${cfg.sentinel} · 协助者 ${cfg.assistant} · 灾谣者 ${cfg.minion} · 首领 ${cfg.leader}（合计 ${playerCount}）。`}</p>
          {roster ? (
            <p>{`固定名单：哨兵 ${roster.sentinel.map((r) => ROLES[r].name).join('、')}；灾谣 ${roster.minion.map((r) => ROLES[r].name).join('、')}／${roster.leader.map((r) => ROLES[r].name).join('、')}。`}</p>
          ) : null}
        </div>
      </Panel>

      <div className="cl-start-row">
        <Button variant="primary" size="lg" onClick={start}>
          开始新局 →
        </Button>
      </div>
    </div>
  );
}
