/**
 * blood-points — the fixed site order behind roster validation and calendar filters.
 *
 * `bloodSlotCompare` is the sort the public shift list and the console roster both
 * use; an unknown site sorts last rather than throwing, so a retired point keeps
 * its rows visible instead of dropping them.
 */
export {
  BLOOD_POINTS,
  bloodPointRank,
  bloodSlotCompare,
} from '../../../public/app/shared/blood-points.js';