'use client';

/**
 * 昼夜流程控制：原生 climate.js phaseControl / firstNightControl / dayControl / nightControl。
 * 所有口令、按钮文案与提示逐字照搬；引擎调用顺序与「静默拒绝」判据保持一致。
 */
import type { Dispatch } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Panel } from '@/components/ui/panel';
import { PlayerSelect } from './bits';
import { NIGHT_ORDER, ROLES, WEATHER } from './data';
import {
  ballotOpen, ballotSummary, ballotCandidates, threshold, dayWarning, firstProgress, nightStatus,
  canRunoff,
  claimPreach,
  claimSupport,
  dawn,
  declareEvacuate,
  endFirstNight,
  finishDay,
  firstNightAction,
  flipWeather,
  nightAction,
  nightStepInfo,
  nominate,
  resolveVote,
  setPartner,
  setVotes,
  startRunoff,
  type GameState,
} from './engine';
import type { ClimateAction, ClimateState, FirstNightPick } from './page-state';

/** 夜曲每一步该由哪个角色执行；按角色定位本人，不依赖协调员是否点选过座位。 */
const STEP_ACTOR_ROLE: Record<string, string> = {
  repairer: 'repairer',
  disruptor: 'disruptor',
  reinforce: 'reinforce',
  guardian: 'guardian',
  puppeteer: 'puppeteer',
  preacher: 'preacher',
  observer: 'observer',
  inspector: 'inspector',
  recorder: 'recorder',
  psychologist: 'psychologist',
  reviewer: 'reviewer',
  intel: 'puppeteer',
};

const NEED_TARGET = ['disruptor', 'reinforce', 'guardian', 'puppeteer', 'inspector', 'reviewer', 'leader'];

function actorIdFor(game: GameState, key: string): string | undefined {
  const role = STEP_ACTOR_ROLE[key];
  if (!role) return undefined;
  return game.players.find((p) => p.role === role && !p.left)?.id;
}

function nameOf(game: GameState, id: string | null | undefined): string {
  return game.players.find((p) => p.id === id)?.name || '?';
}

/* -------------------------------------------------------------------------- */
/* 终局                                                                        */
/* -------------------------------------------------------------------------- */

function WinPanel({ game, dispatch }: { game: GameState; dispatch: Dispatch<ClimateAction> }) {
  return (
    <div className="cl-win">
      <h3 className="t-h3">{game.winner === 'community' ? '社区阵营获胜' : '灾谣阵营获胜'}</h3>
      <p className="t-body">{game.winReason}</p>
      <Button
        variant="primary"
        onClick={() => {
          dispatch({ type: 'view', view: 'rules' });
          dispatch({ type: 'toast', message: '终局已公开全部身份，可在日志中复盘。' });
        }}
      >
        复盘本局
      </Button>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 首夜                                                                        */
/* -------------------------------------------------------------------------- */

function FirstNightControl({ game, fnPick, dispatch }: { game: GameState; fnPick: FirstNightPick; dispatch: Dispatch<ClimateAction> }) {
  const has = (role: string) => game.players.some((p) => p.role === role && !p.left);
  const swap = game.secret.hoarderSwap;
  const { records, current, pending } = firstProgress(game);
  const steps = [
    '灾谣互认：灾谣阵营睁眼，确认初始首领与同伴。',
    has('hoarder') ? '囤积者：秘密展示被换走的旧哨兵牌。' : '囤积者：本局无。',
    has('disruptor') ? '干扰者：选择一名未离队玩家施加中毒。' : '干扰者：本局无。',
    has('puppeteer') ? '推手：查看两名不同玩家的真实角色。' : '推手：本局无。',
    has('evaluator') ? '评估员：查验一名其他玩家是否为灾谣者。' : '评估员：本局无。',
    '结束首夜：宣布黎明，第一日开始翻天气。',
  ];
  const pick = (patch: Partial<FirstNightPick>) => dispatch({ type: 'draft', patch: { fnPick: { ...fnPick, ...patch } } });
  const evaluatorId = game.players.find((p) => p.role === 'evaluator')?.id;

  return (
    <Panel title="首夜夜曲" description="按固定顺序唤醒；没有对应角色也保留口令，不通过省略暴露名单。">
      <ol className="cl-steps">
        {steps.map((t, i) => (
          <li key={t} className={i === current ? 'is-now' : undefined}>
            {records[i - 1] ? "已完成 · " + records[i - 1]?.text : t}
          </li>
        ))}
      </ol>
      {has('hoarder') || has('disruptor') || has('puppeteer') || has('evaluator') ? (
        <div className="cl-fn-acts">
          {has('hoarder') && !records[0] ? (
            <div className="cl-fn-act">
              <span className="cl-fn-act__label">囤积者</span>
              <span className="cl-fn-act__hint t-secondary">
                {swap ? `被换走「${ROLES[swap.removed].name}」，换入「${ROLES[swap.added].name}」` : '本局未发生替换'}
              </span>
              <Button size="sm" onClick={() => dispatch({ type: 'act', run: (st) => firstNightAction(st, { type: 'hoarder' }), message: '已登记展示' })}>
                登记已展示
              </Button>
            </div>
          ) : null}
          {has('disruptor') && !records[1] ? (
            <div className="cl-fn-act">
              <span className="cl-fn-act__label">干扰者</span>
              <PlayerSelect
                label="干扰者中毒目标"
                players={game.players}
                value={fnPick.disruptor}
                onPick={(v) => pick({ disruptor: v })}
              />
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  if (!fnPick.disruptor) {
                    dispatch({ type: 'toast', message: '请先选择中毒目标。' });
                    return;
                  }
                  dispatch({ type: 'act', run: (st) => firstNightAction(st, { type: 'disruptor', targetId: fnPick.disruptor }), message: '中毒已施加' });
                }}
              >
                施加中毒
              </Button>
            </div>
          ) : null}
          {has('puppeteer') && !records[2] ? (
            <div className="cl-fn-act">
              <span className="cl-fn-act__label">推手（看两名）</span>
              <PlayerSelect
                label="推手查验第一人"
                players={game.players}
                placeholder="（第一人）"
                value={fnPick.puppeteerA}
                onPick={(v) => pick({ puppeteerA: v })}
              />
              <PlayerSelect
                label="推手查验第二人"
                players={game.players}
                placeholder="（第二人）"
                exclude={fnPick.puppeteerA}
                value={fnPick.puppeteerB}
                onPick={(v) => pick({ puppeteerB: v })}
              />
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  if (!fnPick.puppeteerA || !fnPick.puppeteerB) {
                    dispatch({ type: 'toast', message: '请选择两名不同的玩家。' });
                    return;
                  }
                  dispatch({
                    type: 'act',
                    run: (st) => firstNightAction(st, { type: 'puppeteerFirst', targetId: fnPick.puppeteerA, targetId2: fnPick.puppeteerB }),
                    message: '已告知',
                  });
                }}
              >
                告知真实角色
              </Button>
            </div>
          ) : null}
          {has('evaluator') && !records[3] ? (
            <div className="cl-fn-act">
              <span className="cl-fn-act__label">评估员</span>
              <PlayerSelect
                label="评估员查验对象"
                players={game.players}
                placeholder="（选择查验对象）"
                exclude={evaluatorId ?? null}
                value={fnPick.evaluator}
                onPick={(v) => pick({ evaluator: v })}
              />
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  if (!fnPick.evaluator) {
                    dispatch({ type: 'toast', message: '请先选择查验对象。' });
                    return;
                  }
                  dispatch({ type: 'act', run: (st) => firstNightAction(st, { type: 'evaluator', targetId: fnPick.evaluator }), message: '已查验' });
                }}
              >
                查验是否灾谣者
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      <div className="cl-day-actions cl-flow__foot">
        <Button variant="primary" onClick={() => window.confirm((pending.length ? '尚未处理：' + pending.join('、') + '。' : '') + '确认已完成互认和首夜口令，进入第一日？') && dispatch({ type: 'act', run: endFirstNight, message: '首夜结束，进入第一日' })}>
          完成首夜 → 进入第一日
        </Button>
      </div>
    </Panel>
  );
}

/* -------------------------------------------------------------------------- */
/* 白天                                                                        */
/* -------------------------------------------------------------------------- */

function DayControl({ state, game, dispatch }: { state: ClimateState; game: GameState; dispatch: Dispatch<ClimateAction> }) {
  const w = game.weather.current ? WEATHER[game.weather.current] : null;
  const ds = game.dayState;
  const nominees = ballotCandidates(game);
  const open = ballotOpen(game) && nominees.length > 0;
  const alivePlayers = game.players.filter((p) => !p.left);
  const need = ds.result?.round === ds.voteRound ? ds.result.need : threshold(game);
  const vagrant = game.players.find((p) => p.role === 'vagrant' && !p.left);
  const { voteDraft, nomFrom, nomTo, evacTarget, partnerTarget } = state;

  const submitVotes = () => {
    const payload: Record<string, string> = {};
    for (const p of alivePlayers) {
      const v = voteDraft[p.id];
      payload[p.id] = v && nominees.includes(v) ? v : 'abstain';
    }
    if (!Object.values(payload).some((v) => v !== 'abstain')) {
      dispatch({ type: 'toast', message: '请先在上方填写选票。' });
      return;
    }
    if (!open || !window.confirm(ballotSummary(game, voteDraft) + '\n待录选票按弃权处理。确认结算？')) return;
    dispatch({ type: 'act', run: (st) => ballotOpen(st) ? resolveVote(setVotes(st, payload)) : st, message: '表决已结算' });
    dispatch({ type: 'draft', patch: { voteDraft: {} } });
  };

  return (
    <div className="cl-flow">
      <Panel title="白天流程" description={w ? `${w.icon} ${w.name}：${w.effect}` : '先翻天气再开始。'}>
        <div className="cl-day-actions">
          {!w ? (
            <Button variant="primary" onClick={() => dispatch({ type: 'act', run: flipWeather, message: '天气已翻开' })}>
              翻天气
            </Button>
          ) : null}
          {w ? (
            <Button size="sm" disabled={ds.voteRound !== 1} onClick={() => dispatch({ type: 'act', run: claimPreach, message: '宣讲窗口已处理' })}>
              宣讲发动
            </Button>
          ) : null}
          {w ? (
            <Button size="sm" disabled={ds.voteRound !== 1} onClick={() => dispatch({ type: 'act', run: claimSupport, message: '支援窗口已处理' })}>
              后勤支援
            </Button>
          ) : null}
        </div>
        {ds.noNominate ? <p className="cl-warn">寒潮次日：今日不得提名或表决。</p> : null}

        {w && ballotOpen(game) && ds.voteRound === 1 ? (
          <div className="cl-sub">
            <h3 className="cl-sub__title t-title">疏散宣称</h3>
            <p className="cl-sub__hint t-secondary">整局一次，提名开始前公开身份并指定一人；被指定者当日不能被提名。协调员不当场认证。</p>
            <div className="cl-inline">
              <PlayerSelect
                label="被疏散者"
                players={game.players}
                placeholder="（选择被疏散者）"
                value={evacTarget}
                onPick={(v) => dispatch({ type: 'draft', patch: { evacTarget: v } })}
              />
              <Button
                size="sm"
                disabled={Boolean(ds.evacuate)}
                onClick={() => {
                  if (!evacTarget) {
                    dispatch({ type: 'toast', message: '请先选择疏散目标。' });
                    return;
                  }
                  dispatch({ type: 'act', run: (st) => declareEvacuate(st, evacTarget), message: `已登记疏散：${nameOf(game, evacTarget)}` });
                }}
              >
                登记疏散
              </Button>
              {ds.evacuate ? <Badge tone="neutral">{`已登记：${nameOf(game, ds.evacuate)}`}</Badge> : null}
            </div>
          </div>
        ) : null}

        {w && vagrant ? (
          <div className="cl-sub">
            <h3 className="cl-sub__title t-title">流浪汉结对</h3>
            <p className="cl-sub__hint t-secondary">每日讨论开始时指定一人；只有该对象投出有效非弃权票，流浪汉本人的票才计入。当日不得改选。</p>
            <div className="cl-inline">
              <PlayerSelect
                label="流浪汉结对对象"
                players={game.players}
                placeholder="（选择结对对象）"
                exclude={vagrant.id}
                value={partnerTarget ?? vagrant.claims?.partner ?? null}
                onPick={(v) => dispatch({ type: 'draft', patch: { partnerTarget: v } })}
              />
              <Button
                size="sm"
                onClick={() => {
                  // 原生只校验草稿，不校验回填的 claims.partner：保留同一判据。
                  if (!partnerTarget) {
                    dispatch({ type: 'toast', message: '请先选择结对对象。' });
                    return;
                  }
                  dispatch({ type: 'act', run: (st) => setPartner(st, vagrant.id, partnerTarget), message: `已与 ${nameOf(game, partnerTarget)} 结对` });
                }}
              >
                登记结对
              </Button>
              {vagrant.claims?.partner ? <Badge tone="neutral">{`今日结对：${nameOf(game, vagrant.claims.partner)}`}</Badge> : null}
            </div>
          </div>
        ) : null}

        {w && ballotOpen(game) && ds.voteRound === 1 ? (
          <div className="cl-sub">
            <h3 className="cl-sub__title t-title">提名</h3>
            <p className="cl-sub__hint t-secondary">每人每日最多提名一人；不能提名自己，也不能提名已被疏散保护的人。</p>
            <div className="cl-nom__form">
              <PlayerSelect
                label="提名者"
                players={game.players}
                placeholder="（提名者）"
                value={nomFrom}
                onPick={(v) => dispatch({ type: 'draft', patch: { nomFrom: v } })}
              />
              <span className="cl-nom__arrow" aria-hidden>
                →
              </span>
              <PlayerSelect
                label="被提名者"
                players={game.players}
                placeholder="（被提名者）"
                exclude={nomFrom}
                value={nomTo}
                onPick={(v) => dispatch({ type: 'draft', patch: { nomTo: v } })}
              />
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  if (!nomFrom || !nomTo) {
                    dispatch({ type: 'toast', message: '请先选择提名者与被提名者。' });
                    return;
                  }
                  dispatch({ type: 'act', run: (st) => nominate(st, nomFrom, nomTo), message: '提名已登记' });
                  dispatch({ type: 'draft', patch: { nomTo: null } });
                }}
              >
                提交提名
              </Button>
            </div>
            {ds.nominations.length ? (
              <div className="cl-nom__list">
                {ds.nominations.map((n, i) => (
                  <Badge key={`${n.from}-${n.to}-${i}`} tone="neutral">{`${nameOf(game, n.from)}→${nameOf(game, n.to)}`}</Badge>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </Panel>

      <Panel title="表决计票" description={`门槛 ${need} 票（存活 ${alivePlayers.length} 人）。每位未离队玩家一票。`}>
        {!ds.noNominate && !nominees.length ? <p className="cl-sub__hint t-secondary">尚无候选人：先在上方登记提名，选票才会出现候选项。</p> : null}
        {open && <p aria-live="polite">{ballotSummary(game, voteDraft)}</p>}
        <div className="cl-vote-grid">
          {open && alivePlayers.map((p) => {
            const draft = voteDraft[p.id];
            const current = draft === 'abstain' || nominees.includes(draft) ? draft : '';
            return (
              <div key={p.id} className="cl-vote-row">
                <span className="cl-vote-row__name">{p.name}</span>
                <Field
                  className="cl-select"
                  name={`climate-vote-${p.id}`}
                  label={`${p.name} 的选票`}
                  labelHidden
                  options={[{ value: '', label: '待录入' }, { value: 'abstain', label: '弃权' }, ...nominees.map((id) => ({ value: id, label: nameOf(game, id) }))]}
                  value={current}
                  onInput={(event) => dispatch({ type: 'vote', voterId: p.id, value: event.target.value })}
                />
              </div>
            );
          })}
        </div>
        <div className="cl-vote-actions">
          <Button variant="primary" disabled={!open} onClick={submitVotes}>
            提交表决并结算
          </Button>
          {canRunoff(game) ? (
            <Button
              size="sm"
              onClick={() => {
                dispatch({ type: 'draft', patch: { voteDraft: {} } });
                dispatch({ type: 'act', run: startRunoff, message: '进入复表决' });
              }}
            >
              进入复表决
            </Button>
          ) : null}
        </div>
        {ds.result ? (
          <div className="cl-vote-result">
            <strong>{`第 ${ds.result.round} 轮：门槛 ${ds.result.need}，最高 ${ds.result.top} 票`}</strong>
            <span className="t-secondary">{ds.result.executed ? `处决 ${nameOf(game, ds.result.executed)}` : ds.result.tied.length > 1 ? '最高票并列，无人处决' : '未达门槛，无人处决'}</span>
          </div>
        ) : null}
      </Panel>

      <Panel title="进入夜晚" description="结算大使损失、宣讲、天气扣减与到期标记后进入普通夜。">
        <div className="cl-day-actions">
          <Button variant="primary" disabled={Boolean(game.winner)} onClick={() => window.confirm(dayWarning(game)) && dispatch({ type: 'act', run: finishDay, message: '白天结算完成，进入夜晚' })}>
            {game.winner ? '游戏已结束' : '结束白天 → 入夜'}
          </Button>
        </div>
      </Panel>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 普通夜                                                                      */
/* -------------------------------------------------------------------------- */

function NightControl({ state, game, dispatch }: { state: ClimateState; game: GameState; dispatch: Dispatch<ClimateAction> }) {
  const info = nightStepInfo(game);
  if (!info) return null;
  const leader = game.leader ? game.players.find((p) => p.id === game.leader) : null;
  const actorId = actorIdFor(game, info.key);
  const { targetDraft, targetDraft2 } = state;
  const setTarget = (v: string | null) => dispatch({ type: 'draft', patch: { targetDraft: v } });
  const setTarget2 = (v: string | null) => dispatch({ type: 'draft', patch: { targetDraft2: v } });
  const sub = `${info.who} —— ${info.cancelled ? '（受天气影响，本窗口取消/受限）' : info.weather ? `天气：${WEATHER[game.weather.current ?? '']?.name}` : ''}`;

  return (
    <div className="cl-flow">
      <Panel title={`第 ${game.day} 夜 · 夜曲 ${info.index}/${info.total}`} description={sub}>
        <p>当前：{info.label} · 下一步：{NIGHT_ORDER[game.step + 1]?.label ?? "进入白天"}</p>
        <div className="cl-night-grid">
          <div className="cl-night-main">
            {info.key === 'stationchief' ? (
              <div className="cl-target">
                <span className="cl-target__label">两名目标：</span>
                <PlayerSelect label="站长查验第一人" players={game.players} value={targetDraft} onPick={setTarget} />
                <PlayerSelect label="站长查验第二人" players={game.players} exclude={targetDraft} value={targetDraft2} onPick={setTarget2} />
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    if (!targetDraft || !targetDraft2) {
                      dispatch({ type: 'toast', message: '请选择两名不同的玩家。' });
                      return;
                    }
                    dispatch({
                      type: 'act',
                      run: (st) => nightAction(st, { type: 'station', actorId, targetId: targetDraft, targetId2: targetDraft2 }),
                      message: '站长已查验',
                    });
                  }}
                >
                  站长查验
                </Button>
              </div>
            ) : NEED_TARGET.includes(info.key) ? (
              <div className="cl-target">
                <span className="cl-target__label">目标：</span>
                <PlayerSelect label={`${info.label} 的目标`} players={game.players} value={targetDraft} onPick={setTarget} />
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    if (!targetDraft) {
                      dispatch({ type: 'toast', message: '请先选择目标。' });
                      return;
                    }
                    const choice = info.key === 'leader' ? (leader?.role === 'thunder' ? 'mark' : 'convert') : undefined;
                    dispatch({
                      type: 'act',
                      run: (st) => nightAction(st, { type: info.key, actorId, targetId: targetDraft, choice }),
                      message: `${info.label} 动作已提交`,
                    });
                  }}
                >
                  提交动作
                </Button>
              </div>
            ) : null}

            {info.key === 'repairer' ? (
              <Button size="sm" onClick={() => dispatch({ type: 'act', run: (st) => nightAction(st, { type: 'repair', actorId }), message: '抢修已发动' })}>
                发动抢修
              </Button>
            ) : null}
            {info.key === 'preacher' ? (
              <Button size="sm" onClick={() => dispatch({ type: 'act', run: (st) => nightAction(st, { type: 'preach', actorId }), message: '宣讲已预告' })}>
                预告宣讲（整局 3 次）
              </Button>
            ) : null}
            {info.key === 'observer' ? (
              <Button size="sm" onClick={() => dispatch({ type: 'act', run: (st) => nightAction(st, { type: 'observe', actorId, swap: true }), message: '观测员已查看天气' })}>
                查看天气并交换（若有两张）
              </Button>
            ) : null}
            {info.key === 'empath' ? (
              <Button size="sm" onClick={() => dispatch({ type: 'act', run: (st) => nightAction(st, { type: 'empath' }), message: '已处理共情者信息' })}>
                告知共情者邻座灾谣数
              </Button>
            ) : null}
            {info.key === 'recorder' ? (
              <>
                <Button size="sm" onClick={() => dispatch({ type: 'act', run: (st) => nightAction(st, { type: 'record', choice: 'execution', actorId }), message: '记录员已查' })}>
                  查处决者
                </Button>
                <Button size="sm" onClick={() => dispatch({ type: 'act', run: (st) => nightAction(st, { type: 'record', choice: 'other', actorId }), message: '记录员已查' })}>
                  查非处决离队者
                </Button>
              </>
            ) : null}
            {info.key === 'psychologist' ? (
              <Button size="sm" onClick={() => dispatch({ type: 'act', run: (st) => nightAction(st, { type: 'psych', actorId }), message: '心理师已获取' })}>
                心理师获取能力
              </Button>
            ) : null}
            {info.key === 'intel' ? (
              <Button size="sm" onClick={() => dispatch({ type: 'act', run: (st) => nightAction(st, { type: 'intel', actorId, guess: [] }), message: '情报递交已受理' })}>
                受理情报递交
              </Button>
            ) : null}
            {info.key === 'leader' && leader?.role === 'panicseed' ? (
              <>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => dispatch({ type: 'act', run: (st) => nightAction(st, { type: 'bomb', actorId: leader.id, choice: 'bomb' }), message: '首领自爆' })}
                >
                  自爆（替代蛊惑）
                </Button>
                <Button
                  size="sm"
                  disabled={!targetDraft}
                  onClick={() =>
                    dispatch({
                      type: 'act',
                      run: (st) => nightAction(st, { type: 'mark', actorId: leader.id, choice: 'mark', targetId: targetDraft }),
                      message: '首领已标记',
                    })
                  }
                >
                  标记目标
                </Button>
              </>
            ) : null}
          </div>
          <ol className="cl-night-order">
            {NIGHT_ORDER.map((n, i) => (
              <li key={n.key} className={i === game.step ? 'is-now' : i < game.step ? 'is-done' : undefined}>
                {`${i + 1}. ${n.label} ${nightStatus(game, i)}`}
              </li>
            ))}
          </ol>
        </div>
        <div className="cl-night-actions">
          <Button size="sm" disabled={info.key === "dawn"} onClick={() => dispatch({ type: 'act', run: (st) => nightAction(st, { type: 'ack' }) })}>
            跳过本窗口 →
          </Button>
          <Button variant="primary" onClick={() => window.confirm(info.key === 'dawn' ? '确认进入黎明？' : '将跳过当前及后续夜间窗口，确认直接进入黎明？') && dispatch({ type: 'act', run: dawn, message: '天亮了' })}>
            黎明 → 进入白天
          </Button>
        </div>
      </Panel>
    </div>
  );
}

export function PhaseControl({ state, game, dispatch }: { state: ClimateState; game: GameState; dispatch: Dispatch<ClimateAction> }) {
  if (game.winner) return <WinPanel game={game} dispatch={dispatch} />;
  if (game.phase === 'firstNight') return <FirstNightControl game={game} fnPick={state.fnPick} dispatch={dispatch} />;
  if (game.phase === 'day') return <DayControl state={state} game={game} dispatch={dispatch} />;
  if (game.phase === 'night') return <NightControl state={state} game={game} dispatch={dispatch} />;
  return null;
}
