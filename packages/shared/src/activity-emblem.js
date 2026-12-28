/**
 * activity-emblem — only the DOM-free geometry.
 *
 * `activityEmblem` builds an <svg> with the native `h()` helper, so it stays
 * native. The React port draws the same paths in JSX and must keep the same
 * attributes: viewBox 0 0 64 64, stroke-width 2.3, round cap/join, aria-hidden,
 * and a currentColor fill on presidium's third path and life's second path only.
 *
 * Forwarded rather than copied so a category can never lose its mark.
 */
export {
  ACTIVITY_EMBLEM_MOTIFS,
  ACTIVITY_EMBLEM_PATHS,
} from '../../../public/app/portal/activity-emblem.js';