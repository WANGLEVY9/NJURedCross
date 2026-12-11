/**
 * image-thumb — the client-side thumbnail contract. THUMB_MAX_EDGE / THUMB_QUALITY
 * must match the server's `_thumbnails` projection; changing them here would make
 * a backfilled preview disagree with the stored one.
 *
 * `makeThumbnail` needs canvas, so it only runs in the browser. Node may import
 * this module (the constants are plain values) but must not call the function.
 */
export { THUMB_MAX_EDGE, THUMB_QUALITY, makeThumbnail } from '../../../public/app/core/image-thumb.js';