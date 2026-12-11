/**
 * activity-taxonomy — organisational categories, independent of region.
 *
 * This is the seven-category axis behind the category emblems and the kind
 * filter. It is not `event-category`, which is the four-item region/blood axis.
 *
 * The feedback form schemas live here too: which questions an activity asks is
 * decided by its category, so the schema table and the category axis are one
 * module rather than two that can disagree.
 */
export {
  ACTIVITY_CATEGORY_OPTIONS,
  ACTIVITY_FEEDBACK_ANSWER_LIMIT,
  ACTIVITY_FEEDBACK_CHOICES,
  ACTIVITY_FEEDBACK_FORMS,
  ACTIVITY_TAG_GROUPS,
  canonicalActivityCategory,
  activityFeedbackTemplate,
  activityKind,
  activityRegion,
  activityTagGroup,
  categoryFacets,
} from '../../../public/app/shared/activity-taxonomy.js';