/**
 * Form state shape + the two validation gates, ported from submit.js:660-666
 * (step 2) and :784-845 (submit). Pure: no DOM, no timers, no fetch — the view
 * turns the returned block into a shake, a focus, a warning or a step change.
 *
 * The order of the gates is native's and is load-bearing: the archive gate fires
 * before the field gate, so a missing 部门/活动 sends the author back to step 2
 * even when the title is also empty.
 */
import type { SessionUser } from '@/lib/api';
import {
  CONTENT_MIN_LENGTH,
  ERR_ACTIVITY,
  ERR_ARTICLE_CATEGORY,
  ERR_CENTER,
  ERR_CONTENT,
  ERR_DESIGN_CATEGORY,
  ERR_DESIGN_CONTENT,
  ERR_DESIGN_TITLE,
  ERR_PEN_NAME,
  ERR_TITLE,
  MAX_FILES,
  WARN_ARCHIVE_MISSING_BODY,
  WARN_ARCHIVE_MISSING_TITLE,
  WARN_CONSENT_BODY,
  WARN_CONSENT_TITLE,
  WARN_EMAIL_BODY,
  WARN_EMAIL_TITLE,
  WARN_FAILED_FILES_BODY,
  WARN_FAILED_FILES_TITLE,
  WARN_FILE_CAP_BODY,
  WARN_IDENTITY_BODY,
  WARN_IDENTITY_TITLE,
  WARN_TOO_MANY_TITLE,
  WARN_UPLOADING_BODY,
  WARN_UPLOADING_TITLE,
  type SubmitKind,
} from './submit-copy';
import { archiveRequired, archiveTarget, type AttachmentConfig, type SubmitDraft } from './submit-data';
import type { AttachmentEntry } from './use-attachments';

export interface SubmitFields {
  title: string;
  content: string;
  designTitle: string;
  designCategory: string;
  designContent: string;
  penName: string;
  articleCategory: string;
  center: string;
  activity: string;
}

export type SubmitFieldName = keyof SubmitFields;
export type SubmitErrors = Partial<Record<SubmitFieldName, string>>;

export interface SubmitConsents {
  original: boolean;
  portrait: boolean;
  use: boolean;
  design: boolean;
}

export const EMPTY_FIELDS: SubmitFields = {
  title: '',
  content: '',
  designTitle: '',
  designCategory: '',
  designContent: '',
  penName: '',
  articleCategory: '',
  center: '',
  activity: '',
};

export const EMPTY_CONSENTS: SubmitConsents = { original: false, portrait: false, use: false, design: false };

/** The session bag is untyped on purpose; only these four strings are read here. */
export interface SubmitIdentity {
  realName: string;
  studentId: string;
  email: string;
  penName: string;
}

export function identityOf(user: SessionUser | null | undefined): SubmitIdentity {
  const text = (value: unknown) => (typeof value === 'string' ? value : '');
  return {
    realName: text(user?.realName),
    studentId: text(user?.studentId),
    email: text(user?.email),
    penName: text(user?.penName),
  };
}

/** submit.js:208-220 — `activity` is restored later, once the catalog is back. */
export function fieldsFromDraft(draft: SubmitDraft | null): SubmitFields {
  if (!draft) return { ...EMPTY_FIELDS };
  return {
    title: draft.title || '',
    content: draft.content || '',
    designTitle: draft.designTitle || '',
    designCategory: draft.designCategory || '',
    designContent: draft.designContent || '',
    penName: draft.penName || '',
    articleCategory: draft.articleCategory || '',
    center: draft.center || '',
    activity: '',
  };
}

/** submit.js:347-357 — the persisted set, verbatim (no articleCategory). */
export function draftFromFields(kind: SubmitKind, fields: SubmitFields): Omit<SubmitDraft, 'savedAt'> {
  return {
    kind,
    title: fields.title,
    content: fields.content,
    designTitle: fields.designTitle,
    designCategory: fields.designCategory,
    designContent: fields.designContent,
    penName: fields.penName,
    center: fields.center,
    activity: fields.activity,
  };
}

export function hasDraftContent(draft: SubmitDraft | null): boolean {
  return Boolean(draft && (draft.title || draft.content || draft.designTitle || draft.designContent));
}

/** Which field the step-2 gate complains about first; null means "advance". */
export function validateContentStep(
  kind: SubmitKind,
  fields: SubmitFields,
  config: AttachmentConfig,
): { errors: SubmitErrors; first: SubmitFieldName | null } {
  const flagged: [SubmitFieldName, string][] = [];
  const flag = (name: SubmitFieldName, message: string) => flagged.push([name, message]);
  if (kind === 'design') {
    if (!fields.designTitle.trim()) flag('designTitle', ERR_DESIGN_TITLE);
    if (!fields.designCategory) flag('designCategory', ERR_DESIGN_CATEGORY);
    if (fields.designContent.trim().length < CONTENT_MIN_LENGTH) flag('designContent', ERR_DESIGN_CONTENT);
    return { errors: errorMap(flagged), first: flagged[0]?.[0] ?? null };
  }
  if (!fields.title.trim()) flag('title', ERR_TITLE);
  if (!fields.articleCategory) flag('articleCategory', ERR_ARTICLE_CATEGORY);
  if (archiveRequired(config, fields.articleCategory)) {
    if (!fields.center) flag('center', ERR_CENTER);
    if (!fields.activity) flag('activity', ERR_ACTIVITY);
  }
  if (fields.content.trim().length < CONTENT_MIN_LENGTH) flag('content', ERR_CONTENT);
  return { errors: errorMap(flagged), first: flagged[0]?.[0] ?? null };
}

/** First complaint wins the shake, exactly as native's `invalid = invalid || field`. */
function errorMap(flagged: readonly [SubmitFieldName, string][]): SubmitErrors {
  const errors: SubmitErrors = {};
  for (const [name, message] of flagged) errors[name] ??= message;
  return errors;
}

export type SubmitBlock =
  | { kind: 'fields'; errors: SubmitErrors; first: SubmitFieldName }
  | { kind: 'archive'; errors: SubmitErrors; title: string; message: string }
  | { kind: 'consent'; target: 'original' | 'use'; title: string; message: string }
  | { kind: 'warning'; title: string; message: string }
  | null;

/** submit.js:788-845. `null` means every gate passed and the write may go out. */
export function validateSubmission({
  kind,
  fields,
  consents,
  identity,
  config,
  entries,
}: {
  kind: SubmitKind;
  fields: SubmitFields;
  consents: SubmitConsents;
  identity: SubmitIdentity;
  config: AttachmentConfig;
  entries: readonly AttachmentEntry[];
}): SubmitBlock {
  const isDesign = kind === 'design';
  const titleName: SubmitFieldName = isDesign ? 'designTitle' : 'title';
  const contentName: SubmitFieldName = isDesign ? 'designContent' : 'content';
  const flagged: [SubmitFieldName, string][] = [];
  const flag = (name: SubmitFieldName, message: string) => flagged.push([name, message]);

  if (!fields[titleName].trim()) flag(titleName, isDesign ? ERR_DESIGN_TITLE : ERR_TITLE);
  if (fields[contentName].trim().length < CONTENT_MIN_LENGTH) {
    flag(contentName, isDesign ? ERR_DESIGN_CONTENT : ERR_CONTENT);
  }
  if (isDesign && !fields.penName.trim()) flag('penName', ERR_PEN_NAME);

  const target = isDesign
    ? { center: '', activity: '' }
    : archiveTarget(config, fields.articleCategory, fields.center, fields.activity);
  if (!isDesign && archiveRequired(config, fields.articleCategory) && (!target.center || !target.activity)) {
    const errors = errorMap(flagged);
    if (!fields.center) errors.center = ERR_CENTER;
    if (!fields.activity) errors.activity = ERR_ACTIVITY;
    return { kind: 'archive', errors, title: WARN_ARCHIVE_MISSING_TITLE, message: WARN_ARCHIVE_MISSING_BODY };
  }
  if (!isDesign && !identity.email) {
    return { kind: 'warning', title: WARN_EMAIL_TITLE, message: WARN_EMAIL_BODY };
  }
  if (flagged.length) return { kind: 'fields', errors: errorMap(flagged), first: flagged[0][0] };

  const useChecked = isDesign ? consents.design : consents.use;
  if (!consents.original || !useChecked) {
    return {
      kind: 'consent',
      target: consents.original ? 'use' : 'original',
      title: WARN_CONSENT_TITLE,
      message: WARN_CONSENT_BODY,
    };
  }
  if (!isDesign && (!identity.realName || !identity.studentId)) {
    return { kind: 'warning', title: WARN_IDENTITY_TITLE, message: WARN_IDENTITY_BODY };
  }
  if (entries.some((entry) => entry.status === 'uploading')) {
    return { kind: 'warning', title: WARN_UPLOADING_TITLE, message: WARN_UPLOADING_BODY };
  }
  if (entries.some((entry) => entry.status === 'error')) {
    return { kind: 'warning', title: WARN_FAILED_FILES_TITLE, message: WARN_FAILED_FILES_BODY };
  }
  if (entries.filter((entry) => entry.status === 'uploaded').length > MAX_FILES) {
    return { kind: 'warning', title: WARN_TOO_MANY_TITLE, message: WARN_FILE_CAP_BODY };
  }
  return null;
}

/** submit.js:847-860 — the wire body, including the fields design must not send. */
export function submissionBody({
  kind,
  fields,
  consents,
  config,
  entries,
  penName,
}: {
  kind: SubmitKind;
  fields: SubmitFields;
  consents: SubmitConsents;
  config: AttachmentConfig;
  entries: readonly AttachmentEntry[];
  penName: string;
}): Record<string, unknown> {
  const isDesign = kind === 'design';
  const target = isDesign
    ? { center: '', activity: '' }
    : archiveTarget(config, fields.articleCategory, fields.center, fields.activity);
  const attachmentIds = entries.filter((entry) => entry.status === 'uploaded').map((entry) => entry.attachmentId);
  const shared: Record<string, unknown> = {
    title: (isDesign ? fields.designTitle : fields.title).trim(),
    content: (isDesign ? fields.designContent : fields.content).trim(),
    originalConfirm: true,
    portraitConfirm: consents.portrait,
    consent: true,
    attachmentIds,
    ...(isDesign ? {} : { center: target.center, activity: target.activity }),
  };
  if (!isDesign && fields.articleCategory) shared.articleCategory = fields.articleCategory;
  if (isDesign) {
    shared.designCategory = fields.designCategory;
    shared.penName = penName || fields.penName.trim();
  }
  return shared;
}