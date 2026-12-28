/**
 * reimbursement-activities — the activity axis of an expense claim.
 *
 * Grouping follows the activity catalogue (activity-taxonomy), never the expense
 * category, so a claim's activity label matches the activity plaza and the
 * finance console. The 30-day association window is resolved in Asia/Shanghai
 * because activity dates are calendar days, not instants.
 */
export {
  REIMBURSEMENT_ACTIVITY_CATEGORIES,
  recentReimbursementActivities,
  reimbursementActivityCategory,
  reimbursementCampus,
  reimbursementCategoryOptions,
} from '../../../public/app/shared/reimbursement-activities.js';