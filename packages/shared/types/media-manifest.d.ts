export interface ManagedMedia {
  src: string;
  srcset: string;
  width: number;
  height: number;
  /** True when the variant already carries the crop; do not crop it a second time. */
  cropped: boolean;
}

/** Keyed by the original source URL or path. */
export declare const MEDIA: Readonly<Record<string, ManagedMedia>>;