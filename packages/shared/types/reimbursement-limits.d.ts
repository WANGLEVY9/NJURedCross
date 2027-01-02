export interface ReimbursementUploadLimits {
  files: number;
  fileMB: number;
  totalMB: number;
  pages: number;
}

export declare const MB: number;
export declare const UPLOAD_LIMITS: Readonly<ReimbursementUploadLimits>;
export declare function reimbursementFileSizeIssue(size: number): string;
export declare function reimbursementUploadIssue(
  entries: readonly { file: { name: string; size: number }; kind: string; retained?: boolean }[],
  supportingFormats: readonly string[],
): string;