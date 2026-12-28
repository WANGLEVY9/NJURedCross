export interface ReimbursementUploadLimits {
  files: number;
  fileMB: number;
  totalMB: number;
  pages: number;
}

export declare const MB: number;
export declare const UPLOAD_LIMITS: Readonly<ReimbursementUploadLimits>;