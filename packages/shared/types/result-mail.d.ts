export interface SuccessMail {
  subject: string;
  text: string;
}

export declare const successMailDefaults: SuccessMail;

/**
 * Null passes through as null (no template configured). Anything else must be a
 * `{subject, text}` pair; violations throw with the sentence the editor shows.
 */
export declare function validateSuccessMail(value: unknown): SuccessMail | null;

export interface MailEvent {
  活动名称?: string;
  报名日期?: string;
  报名时段?: string;
  地点?: string;
  [key: string]: unknown;
}

export interface MailRow {
  姓名?: string;
  处理说明?: string;
  [key: string]: unknown;
}

/** Without a template the notice falls back to a fixed result sentence. */
export declare function renderSuccessMail(
  template: SuccessMail | null | undefined,
  event: MailEvent,
  row?: MailRow,
): SuccessMail;