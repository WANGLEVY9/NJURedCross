/**
 * upload-retry — whether a failed upload is worth retrying, and how long to wait.
 *
 * Photos POST one at a time to an overseas server, so a phone on 4G or in the
 * WeChat WebView often has the connection dropped outright (status 0). Those
 * drops are transient and the server dedupes on clientUploadId, so network
 * failures retry automatically while business rejections never do.
 */
export {
  UPLOAD_AUTO_RETRIES,
  UPLOAD_RETRY_DELAYS,
  UPLOAD_TIMEOUT_MS,
  isMetadataOnlyFailure,
  isRetryableUploadError,
  uploadRetryDelay,
} from '../../../public/app/core/upload-retry.js';