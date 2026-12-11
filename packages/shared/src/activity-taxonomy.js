/**
 * activity-taxonomy — organisational categories, independent of region.
 *
 * This is the seven-category axis behind the category emblems and the kind
 * filter. It is not `event-category`, which is the four-item region/blood axis.
 * Pure, no imports, so the whole surface forwards.
 */
export {
  ACTIVITY_CATEGORY_OPTIONS,
  canonicalActivityCategory,
  activityKind,
  activityRegion,
  categoryFacets,
} from '../../../public/app/shared/activity-taxonomy.js';