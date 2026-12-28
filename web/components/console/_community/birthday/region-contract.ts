/**
 * birthday 六区域的冻结契约（主代理独占，B/C 只读）
 *
 * 壳 `../community-birthday` 持有六个 useAsyncRegion 控制器与 tab / submissionsView
 * 状态，区域只做渲染、局部视图状态与自己的抽屉。这样顶部「刷新」与深链解析留在壳里，
 * 与 legacy 分支（community-legacy.tsx:466-582）同构。
 *
 * `scheduleTodos` 是原生 scheduleTodoRefresh（community-birthday.js:563-569）的
 * 1500ms 防抖版，写操作成功后调它，不要直接调 refreshTodos()。
 */
import type { AsyncRegionController } from '@/components/ui/async-region';
import type {
  BlacklistPayload,
  InterestsPayload,
  LibraryPayload,
  MatchingPreviewPayload,
  OverviewPayload,
  ReportsPayload,
  SubmissionsPayload,
} from '../community-api';

export interface BirthdayRegionProps<T> {
  region: AsyncRegionController<T>;
  scheduleTodos: () => void;
}

/** 原生 :650 的 Promise.all 结果，两个 payload 一起下发。 */
export interface InterestsData {
  interests: InterestsPayload;
  blacklist: BlacklistPayload;
}

export const SUBMISSIONS_VIEWS = ['active', 'revision', 'approved', 'rejected'] as const;
export type SubmissionsView = (typeof SUBMISSIONS_VIEWS)[number];

/**
 * submissionsView 是服务端过滤（原生 :831 按 view 取数），所以视图状态归壳：
 * 区域只调 onViewChange，壳负责 patchQuery + 重取。
 */
export interface SubmissionsRegionProps extends BirthdayRegionProps<SubmissionsPayload> {
  view: SubmissionsView;
  onViewChange: (view: SubmissionsView) => void;
}

export type InterestsRegionProps = BirthdayRegionProps<InterestsData>;
export type ReportsRegionProps = BirthdayRegionProps<ReportsPayload>;
export type LibraryRegionProps = BirthdayRegionProps<LibraryPayload>;
export type MatchingRegionProps = BirthdayRegionProps<MatchingPreviewPayload>;
export type PilotRegionProps = BirthdayRegionProps<OverviewPayload>;