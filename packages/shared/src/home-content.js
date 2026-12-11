/**
 * home-content — the owner-supplied homepage narrative (slides / volunteers /
 * footprints), forwarded from the native module so both surfaces render the same
 * articles, captions and dates. Pure data: no DOM, no requests.
 *
 * The article covers are WeChat-hosted URLs; `crop` selects a region of the
 * original layout without altering its pixels. Managed variants live in
 * media-manifest.
 */
export { HOME_CONTENT } from '../../../public/app/portal/home-content.js';