import { materialExtension } from './reimbursement-files.js';

/** One upload policy for the page, HTTP boundary and PDF parser. Sizes use MiB. */
export const UPLOAD_LIMITS = Object.freeze({ files: 10, fileMB: 30, totalMB: 100, pages: 100 });
export const MB = 1024 * 1024;

// Report the cause without copying file names into responses or diagnostics.
export function reimbursementFileSizeIssue(size) {
  if (!Number.isSafeInteger(size) || size <= 0) return '文件内容为空，请重新选择有效文件。';
  return size > UPLOAD_LIMITS.fileMB * MB ? `单个文件不能超过 ${UPLOAD_LIMITS.fileMB} MB。` : '';
}

// Reject the entire change. A retained original can lack size metadata and
// will be verified against storage by the server when preparing the bundle.
export function reimbursementUploadIssue(entries, supportingFormats) {
  if (entries.length > UPLOAD_LIMITS.files) return `最多上传 ${UPLOAD_LIMITS.files} 份材料。`;
  let total = 0;
  for (const { file, kind, retained } of entries) {
    total += file.size || 0;
    if (retained) continue;
    const issue = reimbursementFileSizeIssue(file.size);
    if (issue) return issue;
    const extension = materialExtension(file.name);
    if (kind === 'supporting') {
      if (!supportingFormats.includes(extension)) return `补充材料支持 ${supportingFormats.join('、').toUpperCase()}。`;
    } else if (extension !== 'pdf') return '发票请上传 PDF。';
  }
  return total > UPLOAD_LIMITS.totalMB * MB ? `材料总大小不能超过 ${UPLOAD_LIMITS.totalMB} MB。` : '';
}
