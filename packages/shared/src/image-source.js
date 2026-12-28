/**
 * image-source — only the DOM-free half of the native module.
 *
 * `managedImage` builds an <img> with the native `h()` helper and `imageReady` /
 * `mayPrefetch` measure a live element, so they stay native: the React port
 * renders the same attributes in JSX and keeps the same two-level fallback
 * (variant 404 → original source) and the same 4000ms readiness budget.
 *
 * Forwarded rather than copied so the sizes strings and the variant lookup can
 * never drift between the two surfaces.
 */
export { heroSizes, framedHeroSizes, mediaFor, photoSizes } from '../../../public/app/portal/image-source.js';