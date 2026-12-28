/** Client-side thumbnail contract. `makeThumbnail` is browser-only (canvas). */

/** Longest edge of the generated preview, in CSS pixels. */
export declare const THUMB_MAX_EDGE: number;

/** JPEG quality of the generated preview. */
export declare const THUMB_QUALITY: number;

export interface ThumbnailOptions {
  maxEdge?: number;
  quality?: number;
}

/**
 * Resolves to an image/jpeg Blob, or null when the source cannot be decoded —
 * it never throws, so callers fall back to a placeholder instead of an error state.
 * EXIF orientation is applied before scaling. Never call this from Node or SSR.
 */
export declare function makeThumbnail(
  source: Blob | File,
  options?: ThumbnailOptions,
): Promise<Blob | null>;