'use client';

/**
 * Attachment slots for 内容投稿 — port of submit.js:415-587 plus the remote
 * hydration at :955-975.
 *
 * The list is a ref-backed array published into state, exactly like native's
 * mutable `attachments` + `renderFilelist()`: the sequential upload loop must see
 * the cap and the ids it just wrote, not a closure from the render that started
 * it. Every write replaces the entry object, so React sees a new array and the
 * rows re-render without mutating state in place.
 *
 * Ceilings, MIME rules and deadlines come from the frozen shared matrix; the
 * direct-upload threshold comes from the server config with the shared constant
 * as the fallback. Nothing here hardcodes a megabyte or a millisecond.
 */
import { useCallback, useRef, useState } from 'react';
import { DIRECT_UPLOAD_THRESHOLD_BYTES, fileRuleFor, uploadTimeoutFor } from '@njuredcross/shared/upload-limits';
import { mediaUploadDirect, uploadAttachment } from '@/lib/upload';
import { ApiError } from '@/lib/api';
import {
  FILE_GONE_ERROR,
  FILE_UPLOAD_FALLBACK_ERROR,
  MAX_FILES,
  WARN_ARCHIVE_FIRST_BODY,
  WARN_ARCHIVE_FIRST_TITLE,
  WARN_DELETE_FAILED_TITLE,
  WARN_FILE_CAP_TITLE,
  WARN_FILE_CAP_BODY,
  WARN_FILE_SKIPPED_TITLE,
  DROPZONE_FALLBACK_HINT,
  skippedSizeBody,
  skippedTypeBody,
  type SubmitKind,
} from './submit-copy';
import {
  INITIAL_ATTACHMENT_CONFIG,
  archiveTarget,
  confirmTicket,
  deleteAttachment,
  isLiveStatus,
  requestSlot,
  requestTicket,
  type AttachmentConfig,
  type AttachmentRecord,
  type UploadTicket,
} from './submit-data';
import type { SubmitFeedback } from './feedback';

export type AttachmentStatus = 'uploading' | 'uploaded' | 'pending' | 'error';

export interface AttachmentEntry {
  localId: number;
  attachmentId: string;
  filename: string;
  mimeType: string;
  size: number;
  status: AttachmentStatus;
  progress: number;
  error: string;
  /** null for a slot recovered from the server: the bytes are gone with the reload. */
  file: File | null;
}

/** What the picker needs from step 2 at the moment files are dropped. */
export interface AttachmentContext {
  kind: SubmitKind;
  center: string;
  activity: string;
  articleCategory: string;
  archiveRequired: boolean;
}

export interface AttachmentsApi {
  entries: AttachmentEntry[];
  config: AttachmentConfig;
  uploading: boolean;
  liveCount: number;
  addFiles: (files: FileList | File[] | null, context: AttachmentContext) => Promise<void>;
  retry: (entry: AttachmentEntry) => Promise<void>;
  remove: (entry: AttachmentEntry) => Promise<void>;
  hydrate: (payload: { attachments: AttachmentRecord[]; config: AttachmentConfig }) => void;
  reset: () => void;
}

/** Only these three mean "the direct endpoint is not live yet"; a validation refusal is the user's. */
const TICKET_FALLBACK_STATUSES = [404, 501, 503];

export function useAttachments({
  push,
  onAuthError,
}: {
  push: (feedback: SubmitFeedback) => void;
  onAuthError: (error: { isAuth?: boolean } | null | undefined) => boolean;
}): AttachmentsApi {
  const entriesRef = useRef<AttachmentEntry[]>([]);
  const [entries, setEntries] = useState<AttachmentEntry[]>([]);
  const configRef = useRef<AttachmentConfig>(INITIAL_ATTACHMENT_CONFIG);
  const [config, setConfig] = useState<AttachmentConfig>(INITIAL_ATTACHMENT_CONFIG);
  const seq = useRef(0);

  const publish = useCallback(() => setEntries(entriesRef.current), []);

  const patch = useCallback((localId: number, changes: Partial<AttachmentEntry>) => {
    entriesRef.current = entriesRef.current.map((item) => (item.localId === localId ? { ...item, ...changes } : item));
    publish();
  }, [publish]);

  const applyConfig = useCallback((next: AttachmentConfig) => {
    configRef.current = next;
    setConfig(next);
  }, []);

  const countLive = useCallback(
    () => entriesRef.current.filter((entry) => isLiveStatus(entry.status)).length,
    [],
  );

  /** submit.js:420-458 — big files go browser-direct, everything else relays. */
  const uploadEntry = useCallback(async (entry: AttachmentEntry) => {
    const file = entry.file;
    if (!file) throw new Error(FILE_GONE_ERROR);
    const current = configRef.current;
    const threshold = Number(current.directUploadThreshold) || DIRECT_UPLOAD_THRESHOLD_BYTES;
    const direct = current.directUpload !== false && file.size > threshold;
    if (direct) {
      let ticket: UploadTicket | undefined;
      try {
        const issued = await requestTicket(entry.attachmentId, file);
        ticket = issued?.ticket;
      } catch (error) {
        if (!TICKET_FALLBACK_STATUSES.includes(Number((error as ApiError)?.status) || 0)) throw error;
      }
      if (ticket) {
        // The ticket URL carries short-lived credentials: upload.ts sends it
        // cross-origin with no cookie and no CSRF header, and caps progress at
        // 95% because the confirm write is still to come.
        await mediaUploadDirect({
          uploadUrl: ticket.uploadUrl,
          parentDir: ticket.dir,
          file,
          timeoutMs: uploadTimeoutFor(file.size),
          onProgress: (value) => patch(entry.localId, { progress: Math.round(value * 0.95) }),
        });
        const result = await confirmTicket(entry.attachmentId, ticket.id);
        return result.attachment;
      }
    }
    return uploadAttachment(entry.attachmentId, file, {
      timeoutMs: uploadTimeoutFor(file.size),
      onProgress: (progress) => patch(entry.localId, { progress }),
    });
  }, [patch]);

  const addFiles = useCallback(async (files: FileList | File[] | null, context: AttachmentContext) => {
    const current = configRef.current;
    if (context.kind !== 'design' && context.archiveRequired && (!context.center || !context.activity)) {
      push({ tone: 'warning', title: WARN_ARCHIVE_FIRST_TITLE, message: WARN_ARCHIVE_FIRST_BODY });
      return;
    }
    // One target for the whole batch: design has no department/activity at all.
    const target = context.kind === 'design'
      ? { center: '', activity: '' }
      : archiveTarget(current, context.articleCategory, context.center, context.activity);
    for (const file of Array.from(files ?? [])) {
      if (countLive() >= MAX_FILES) {
        push({ tone: 'warning', title: WARN_FILE_CAP_TITLE, message: WARN_FILE_CAP_BODY });
        break;
      }
      const rule = fileRuleFor(file.type, file.name);
      if (!rule) {
        push({
          tone: 'warning',
          title: WARN_FILE_SKIPPED_TITLE,
          message: skippedTypeBody(file.name, current.acceptedHint || DROPZONE_FALLBACK_HINT),
        });
        continue;
      }
      if (file.size > rule.maxSize) {
        push({ tone: 'warning', title: WARN_FILE_SKIPPED_TITLE, message: skippedSizeBody(file.name, rule.label) });
        continue;
      }
      seq.current += 1;
      const localId = seq.current;
      const entry: AttachmentEntry = {
        localId,
        attachmentId: '',
        filename: file.name,
        mimeType: file.type,
        size: file.size,
        status: 'uploading',
        progress: 0,
        error: '',
        file,
      };
      entriesRef.current = [...entriesRef.current, entry];
      publish();
      try {
        const slot = await requestSlot({
          filename: file.name,
          mimeType: file.type,
          size: file.size,
          track: context.kind === 'design' ? 'design' : 'article',
          center: target.center,
          activity: target.activity,
          ...(context.kind === 'design' ? {} : { articleCategory: context.articleCategory }),
        });
        const attachmentId = slot.attachment.id;
        patch(localId, { attachmentId });
        await uploadEntry({ ...entry, attachmentId });
        patch(localId, { status: 'uploaded', progress: 100 });
      } catch (error) {
        // A 401 abandons the whole batch, not just this file.
        if (onAuthError(error as ApiError)) return;
        patch(localId, { status: 'error', error: (error as Error)?.message || FILE_UPLOAD_FALLBACK_ERROR });
      }
    }
  }, [countLive, onAuthError, patch, publish, push, uploadEntry]);

  /** submit.js:548-567 — manual retry only; native never auto-retries here. */
  const retry = useCallback(async (entry: AttachmentEntry) => {
    if (!entry.file || !entry.attachmentId) {
      patch(entry.localId, { error: FILE_GONE_ERROR });
      return;
    }
    patch(entry.localId, { status: 'uploading', progress: 0, error: '' });
    try {
      await uploadEntry(entry);
      patch(entry.localId, { status: 'uploaded', progress: 100 });
    } catch (error) {
      patch(entry.localId, { status: 'error', error: (error as Error)?.message || FILE_UPLOAD_FALLBACK_ERROR });
    }
  }, [patch, uploadEntry]);

  /** submit.js:569-587 — a refused delete keeps the row; a 404 means it is already gone. */
  const remove = useCallback(async (entry: AttachmentEntry) => {
    if (entry.attachmentId) {
      try {
        await deleteAttachment(entry.attachmentId);
      } catch (error) {
        if (onAuthError(error as ApiError)) return;
        if (error instanceof ApiError && error.status !== 404) {
          push({ tone: 'warning', title: WARN_DELETE_FAILED_TITLE, message: error.message });
          return;
        }
      }
    }
    entriesRef.current = entriesRef.current.filter((item) => item.localId !== entry.localId);
    publish();
  }, [onAuthError, publish, push]);

  /** submit.js:955-975 — server truth for the storage switch and the surviving slots. */
  const hydrate = useCallback((payload: { attachments: AttachmentRecord[]; config: AttachmentConfig }) => {
    applyConfig({ ...configRef.current, ...payload.config });
    const known = new Set(entriesRef.current.map((entry) => entry.attachmentId));
    const restored: AttachmentEntry[] = [];
    for (const remote of payload.attachments) {
      if (known.has(remote.id)) continue;
      const status: AttachmentStatus | null = remote.status === '已上传' ? 'uploaded' : remote.status === '待上传' ? 'pending' : null;
      if (!status) continue;
      known.add(remote.id);
      seq.current += 1;
      restored.push({
        localId: seq.current,
        attachmentId: remote.id,
        filename: remote.filename,
        mimeType: remote.mimeType,
        size: remote.size,
        status,
        progress: status === 'uploaded' ? 100 : 0,
        error: '',
        file: null,
      });
    }
    if (restored.length) {
      entriesRef.current = [...entriesRef.current, ...restored];
      publish();
    }
  }, [applyConfig, publish]);

  const reset = useCallback(() => {
    entriesRef.current = [];
    publish();
  }, [publish]);

  return {
    entries,
    config,
    uploading: entries.some((entry) => entry.status === 'uploading'),
    liveCount: entries.filter((entry) => isLiveStatus(entry.status)).length,
    addFiles,
    retry,
    remove,
    hydrate,
    reset,
  };
}