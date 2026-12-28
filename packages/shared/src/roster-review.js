/**
 * roster-review — the compact roster decision format and its published snapshot.
 *
 * 报名页配置 is capped at 10000 characters, so results are stored as `Y<version>` /
 * `N<version>|<reason>`; readers must accept the legacy object form as well.
 */
export {
  rosterReview,
  reviewTokenDigest,
  decodeRosterResult,
  encodeRosterResult,
  rosterRow,
  publishedRosterRow,
  rosterMailKey,
} from '../../../public/app/shared/roster-review.js';