/**
 * upload-limits — per-kind ceilings, MIME rules and the browser deadline for one
 * file. The showcase batch uploader and the outreach attachment picker must read
 * these instead of hardcoding megabytes or milliseconds.
 */
export {
  ALLOWED_UPLOAD_HINT,
  DIRECT_UPLOAD_MAX_BYTES,
  DIRECT_UPLOAD_THRESHOLD_BYTES,
  FILE_RULES,
  MB,
  RELAY_UPLOAD_MAX_BYTES,
  SPREADSHEET_MIME_PATTERN,
  fileRuleFor,
  uploadTimeoutFor,
} from '../../../public/app/shared/upload-limits.js';