/** Per-kind upload ceilings and the browser deadline for one file. Pure constants and predicates. */

export declare const MB: number;

/** Largest file the browser may PUT straight to storage. */
export declare const DIRECT_UPLOAD_MAX_BYTES: number;

/** Above this size the direct route is preferred over relaying through the app server. */
export declare const DIRECT_UPLOAD_THRESHOLD_BYTES: number;

/** Largest file the app server will relay. */
export declare const RELAY_UPLOAD_MAX_BYTES: number;

/** Covers xlsx, the legacy xls MIME, WPS and both CSV spellings. */
export declare const SPREADSHEET_MIME_PATTERN: RegExp;

export interface FileRule {
  readonly kind: 'image' | 'video' | 'audio' | 'pdf' | 'spreadsheet' | 'document' | 'archive' | 'design';
  readonly match: RegExp;
  readonly maxSize: number;
  readonly label: string;
}

/** Ordered: the first matching rule wins, so image/* precedes the generic types. */
export declare const FILE_RULES: readonly FileRule[];

/**
 * null means "refuse this file". An empty or octet-stream MIME falls back to the
 * filename extension, which is what phones and the WeChat WebView report.
 */
export declare function fileRuleFor(mimeType: string, filename?: string): FileRule | null;

/** User-facing summary of FILE_RULES; keep it in sync with the rules themselves. */
export declare const ALLOWED_UPLOAD_HINT: string;

/** 5 minutes under 10MB, +1 minute per further 10MB, capped at 30 minutes. */
export declare function uploadTimeoutFor(bytes: number): number;