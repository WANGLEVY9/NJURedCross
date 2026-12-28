/**
 * plaza-slides — pure data, so the whole module forwards.
 *
 * The photographs themselves are managed media produced by
 * scripts/import-plaza-photos.mjs and stay out of source control; this module
 * only says which plaza shows which frames, with the crop focus and the alt
 * text. Forwarding it keeps the two surfaces on one list.
 */
export {
  EVENTS_SLIDES,
  OUTREACH_SLIDES,
  COMMUNITY_SLIDES,
  MATERIALS_SLIDES,
  CONSOLE_SLIDES,
} from '../../../public/app/portal/plaza-slides.js';