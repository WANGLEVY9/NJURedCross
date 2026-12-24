'use client';
import { guide } from '../../../../../../packages/shared/src/climate-session.js';

/** 图鉴与玩法说明：原生 climate.js roleCard / rolesNode / weatherNode / rulesNode。科普文案逐字照搬。 */
import { Badge } from '@/components/ui/badge';
import { Panel } from '@/components/ui/panel';
import { useCssVars } from '@/lib/use-css-vars';
import { Art } from './bits';
import { CATEGORY, ICON, ROLES, WEATHER, WEATHER_ART, WEATHER_IDS, rolesByCategory, type CategoryId } from './data';

const GROUPS: [CategoryId, string][] = [
  ['sentinel', '气候哨兵 · 社区'],
  ['assistant', '社区协助者'],
  ['minion', '灾谣者'],
  ['leader', '灾谣首领'],
];

const DAY_FLOW = [
  '翻天气与讨论（私聊 3 分钟 + 逐人发言）',
  '疏散宣称与提名（每人每日最多提名一人）',
  '首轮表决前窗口：宣讲发动、后勤支援',
  '秘密表决（门槛 = 存活人数一半向上取整）',
  '首轮无人处决且 ≥2 候选得票 → 复表决',
  '白天结束八步结算：处决 → 接任 → 阵雨交付 → 宣讲 → 天气扣减 → 韧性判定 → 到期标记 → 清中毒',
  '普通夜：抢修 → 干扰 → 加固 → 守护 → 推手 → 首领 → 宣讲 → 查验 → 心理师 → 复核 → 情报递交 → 黎明',
];

function RoleCard({ id }: { id: string }) {
  const r = ROLES[id];
  const c = CATEGORY[r.category];
  const ref = useCssVars<HTMLElement>({ 'cl-cat-color': c.color });
  return (
    <article ref={ref} className="cl-role">
      <Art className="cl-role__icon" src={ICON(id)} alt={r.name} lazy />
      <div className="cl-role__body">
        <div className="cl-role__head">
          <h3 className="t-title">{r.name}</h3>
          <span className="t-caption">{r.title}</span>
        </div>
        <div className="cl-role__cat t-caption">{c.label}</div>
        <p className="cl-role__ability t-secondary">{r.ability}</p>
        {r.alias.length ? <p className="cl-role__alias t-caption">{`别名：${r.alias.join('、')}`}</p> : null}
        <p className="cl-role__slogan t-caption">{`科普：${r.slogan}`}</p>
      </div>
    </article>
  );
}

export function RolesView() {
  return (
    <div className="cl-wrap">
      <div className="cl-hero">
        <h2 className="t-h2">24 角色图鉴</h2>
        <p className="t-body">能力以规则书与策划案为准；小标识素材中「结对员」= 正文「流浪汉」。科普知识句用于终局复盘。</p>
      </div>
      {GROUPS.map(([cat, label]) => {
        const ids = rolesByCategory(cat);
        return (
          <Panel key={cat} title={label} description={`${ids.length} 名角色`}>
            <div className="cl-role-grid">
              {ids.map((id) => (
                <RoleCard key={id} id={id} />
              ))}
            </div>
          </Panel>
        );
      })}
    </div>
  );
}

export function WeatherView() {
  return (
    <div className="cl-wrap">
      <div className="cl-hero">
        <h2 className="t-h2">8 张天气卡</h2>
        <p className="t-body">每天白天翻开一张；⑤⑥⑦⑧为极端日，当日白天结束韧性 −1。天气从当日持续到次日翻牌。</p>
      </div>
      <div className="cl-weather-grid">
        {WEATHER_IDS.map((id) => {
          const w = WEATHER[id];
          return (
            <article key={id} className={w.type === 'extreme' ? 'cl-weather is-extreme' : 'cl-weather'}>
              <Art src={WEATHER_ART(id)} alt={w.name} lazy />
              <div className="cl-weather__body">
                <h3 className="t-title">{`${w.icon} ${w.name}`}</h3>
                <Badge tone={w.type === 'extreme' ? 'error' : 'neutral'}>{w.type === 'extreme' ? '极端日' : '常规'}</Badge>
                <p className="t-secondary">{w.effect}</p>
                <p className="cl-weather__repair t-secondary">{w.repair}</p>
                <p className="cl-weather__science t-caption">{`科普：${w.science}`}</p>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

export function RulesView() {
  return (
    <div className="cl-wrap">
      <div className="cl-hero">
        <h2 className="t-h2">玩法说明</h2>
        <p className="t-body">本工具是协调员魔典：由协调员掌握真实身份、执行规则、秘密交付信息，不参与阵营胜负。玩家围桌线下，可口头声称身份但不得展示身份牌。</p>
      </div>
      <Panel title="胜利条件">
        <ul className="cl-bullets">
          <li>社区：现任首领离队后无合法继任者（掮客或获资格的推手）。</li>
          <li>灾谣：韧性归零；或首领仍在时未离队灾谣人数 ≥ 未离队社区人数；或大使首次有效处决。</li>
        </ul>
        <p className="cl-note t-secondary">韧性初始 3、上限 4；中间值为负不提前判负，最终结算 ≤0 才判负。</p>
      </Panel>
      <Panel title="一日流程">
        <ol className="cl-bullets">
          {DAY_FLOW.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ol>
      </Panel>
      <Panel title="值班提示" description={guide}>
        <p className="cl-note t-secondary">本游戏由南京大学红十字会学生分会改编，非官方、非商业的内部娱乐活动；角色与科普内容正式宣传前须经相关气象、应急或红十字工作者审核。</p>
      </Panel>
    </div>
  );
}
