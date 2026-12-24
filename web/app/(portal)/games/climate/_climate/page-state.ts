/**
 * 页面状态机：原生 climate.js 的闭包变量逐条搬进 reducer。
 * 原生把对局存在模块级变量里（跨导航保留）；React 侧按任务约束不建模块级可变全局，
 * 卸载即丢弃 —— 见 handoff 偏差清单。
 */
import { activeVotes, cloneState, type GameState } from './engine';

export type ClimateViewId = 'setup' | 'grimoire' | 'roles' | 'weather' | 'rules';

export interface FirstNightPick {
  disruptor: string | null;
  puppeteerA: string | null;
  puppeteerB: string | null;
  evaluator: string | null;
}

export interface Drafts {
  voteDraft: Record<string, string>;
  targetDraft: string | null;
  targetDraft2: string | null;
  nomFrom: string | null;
  nomTo: string | null;
  evacTarget: string | null;
  partnerTarget: string | null;
  fnPick: FirstNightPick;
}

export interface ClimateState extends Drafts {
  game: GameState | null;
  view: ClimateViewId;
  playerCount: number;
  scriptId: string;
  useHoarder: boolean;
  seed: number;
  selectedSeat: string | null;
  toast: string;
  toastSeq: number;
}

export const EMPTY_FN_PICK: FirstNightPick = { disruptor: null, puppeteerA: null, puppeteerB: null, evaluator: null };

export const INITIAL_CLIMATE_STATE: ClimateState = {
  game: null,
  view: 'setup',
  playerCount: 8,
  scriptId: 'firstWave',
  useHoarder: true,
  seed: 1,
  selectedSeat: null,
  toast: '',
  toastSeq: 0,
  voteDraft: {},
  targetDraft: null,
  targetDraft2: null,
  nomFrom: null,
  nomTo: null,
  evacTarget: null,
  partnerTarget: null,
  fnPick: EMPTY_FN_PICK,
};

/** 原生 act() 的静默拒绝判据：引擎不写日志就等于没生效。 */
export const NO_EFFECT_TOAST = '这一步没有生效：确认角色未离队、未中毒，且天气没有封锁本窗口。';

export type ClimateAction =
  | { type: 'view'; view: ClimateViewId }
  | { type: 'setup'; patch: Partial<Pick<ClimateState, 'playerCount' | 'scriptId' | 'useHoarder' | 'seed'>> }
  | { type: 'restore'; saved: Partial<ClimateState> }
  | { type: 'start'; game: GameState }
  | { type: 'toggleSeat'; id: string }
  | { type: 'toast'; message: string }
  | { type: 'toastClear'; message: string }
  | { type: 'draft'; patch: Partial<Drafts> }
  | { type: 'vote'; voterId: string; value: string }
  | { type: 'act'; run: (state: GameState) => GameState; message?: string };

function withToast(state: ClimateState, message: string): ClimateState {
  return { ...state, toast: message, toastSeq: state.toastSeq + 1 };
}

export function climateReducer(state: ClimateState, action: ClimateAction): ClimateState {
  switch (action.type) {
    case 'view':
      return { ...state, view: action.view };
    case 'setup':
      return { ...state, ...action.patch };
    case 'restore':
      return { ...INITIAL_CLIMATE_STATE, ...action.saved, view: 'grimoire' };
    case 'start':
      return { ...state, voteDraft: {}, fnPick: INITIAL_CLIMATE_STATE.fnPick, targetDraft: null, targetDraft2: null, nomFrom: null, nomTo: null, partnerTarget: null, evacTarget: null, selectedSeat: null, game: action.game, view: 'grimoire' };
    case 'toggleSeat':
      return { ...state, selectedSeat: state.selectedSeat === action.id ? null : action.id };
    case 'toast':
      return withToast(state, action.message);
    case 'toastClear':
      // 原生 setTimeout 只在文案仍是自己那条时才清空，避免吃掉后一条提示。
      return state.toast === action.message ? { ...state, toast: '' } : state;
    case 'draft':
      return { ...state, ...action.patch };
    case 'vote':
      return { ...state, voteDraft: { ...state.voteDraft, [action.voterId]: action.value } };
    case 'act': {
      const game = state.game;
      if (!game || game.winner) return state;
      const draft = cloneState(game);
      const before = draft.log.at(-1);
      let next: GameState;
      try {
        next = action.run(draft);
      } catch (error) {
        return withToast(state, `操作未完成：${error instanceof Error ? error.message : String(error)}`);
      }
      if (next.log.at(-1) === before) return withToast({ ...state, game: next }, NO_EFFECT_TOAST);
      const advanced = { ...state, game: next };
      if (next.phase === 'day') advanced.voteDraft = activeVotes(next, state.voteDraft);
      if (game.step !== next.step || game.phase !== next.phase) {
        advanced.targetDraft = advanced.targetDraft2 = null;
        advanced.voteDraft = {};
        advanced.nomFrom = advanced.nomTo = advanced.partnerTarget = advanced.evacTarget = null;
      }
      return action.message ? withToast(advanced, action.message) : advanced;
    }
    default:
      return state;
  }
}
