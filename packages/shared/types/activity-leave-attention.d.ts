/** Leave work counted from an already scoped project detail, without extra reads. */
import type { RunningData, RunningRegistration } from './activity-running';

export interface PositionLeaveSummary {
  rows: RunningRegistration[];
  pending: number;
}

/** Keyed by position 活动ID; a row owned by two positions is deliberately dropped. */
export declare function positionLeaveSummary(
  data: RunningData,
): Map<string, PositionLeaveSummary>;

export type { RunningEvent };