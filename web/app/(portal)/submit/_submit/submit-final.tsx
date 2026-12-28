'use client';

/**
 * Step 3 (submit.js:718-780) — attachments, identity / pen name, the three
 * confirmations, and the sticky dock.
 *
 * The picker keeps native's order: a slot is reserved first, then the bytes move.
 * Big files take the browser-direct route (see use-attachments), and the row's
 * progress bar is fed through CSSOM because the CSP forbids style attributes.
 */
import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { ALLOWED_UPLOAD_HINT } from '@njuredcross/shared/upload-limits';
import { bytes } from '@njuredcross/shared/format';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Button, IconButton } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Notice } from '@/components/ui/notice';
import { shellIcon } from '@/components/shell/icons';
import { useCssVars } from '@/lib/use-css-vars';
import {
  ARTICLE_IDENTITY_FOOTNOTE,
  ARTICLE_IDENTITY_GROUP_LABEL,
  ARTICLE_IDENTITY_INTRO,
  ARTICLE_IDENTITY_TITLE,
  ATTACH_STEP_INTRO,
  ATTACH_STEP_TITLE,
  BACK_LABEL_STEP,
  CONSENT_TITLE,
  DESIGN_CONSENT_DESC,
  DESIGN_CONSENT_LABEL,
  DESIGN_SIGNATURE_INTRO,
  DESIGN_SIGNATURE_TITLE,
  DESIGN_SOURCE_STEP_INTRO,
  DESIGN_SOURCE_STEP_TITLE,
  DOCK_NO_ATTACHMENT,
  DOCK_TITLE_EMPTY,
  DROPZONE_TITLE,
  FILE_DELETE_LABEL,
  FILE_ERROR_FALLBACK,
  FILE_PENDING_SUB,
  FILE_REMOVE_LABEL,
  FILE_RETRY_LABEL,
  FILE_UPLOADED_SUFFIX,
  FILE_UPLOADING_SUFFIX,
  IDENTITY_DASH,
  IDENTITY_EMAIL_EMPTY,
  IDENTITY_EMAIL_LABEL,
  IDENTITY_SHORT_NAME,
  IDENTITY_SHORT_STUDENT,
  ORIGINAL_CONFIRM_DESC,
  ORIGINAL_CONFIRM_LABEL,
  PEN_NAME_HINT,
  PEN_NAME_LABEL,
  PEN_NAME_MAX_LENGTH,
  PEN_NAME_PLACEHOLDER,
  PORTRAIT_CONFIRM_DESC,
  PORTRAIT_CONFIRM_LABEL,
  STORAGE_OFF_NOTICE,
  SUBMIT_LABEL,
  SUBMIT_UPLOADING_TITLE,
  USE_CONSENT_DESC,
  USE_CONSENT_LABEL,
  dropzoneHint,
  kindCopy,
  penNameBoundHint,
  type SubmitKind,
} from './submit-copy';
import type { AttachmentConfig } from './submit-data';
import type { SubmitConsents, SubmitErrors, SubmitFieldName, SubmitFields, SubmitIdentity } from './submit-form';
import { IdentityCard } from './submit-content';
import type { AttachmentEntry } from './use-attachments';

const UploadIcon = shellIcon('upload');
const FileIcon = shellIcon('file');
const RefreshIcon = shellIcon('refresh');
const TrashIcon = shellIcon('trash');
const ChevronLeftIcon = shellIcon('chevronLeft');
const SendIcon = shellIcon('send');
const LinkIcon = shellIcon('link');

function FileRow({
  entry,
  onRetry,
  onRemove,
}: {
  entry: AttachmentEntry;
  onRetry: (entry: AttachmentEntry) => void;
  onRemove: (entry: AttachmentEntry) => void;
}) {
  const fillRef = useCssVars<HTMLDivElement>({ w: `${entry.progress}%` });
  return (
    <div className="filelist__row" data-status={entry.status}>
      {/* Native asks the file matrix for an icon and falls back to 'file'; the
          matrix has no icon key, so every row draws the same glyph. Kept. */}
      <span className="filelist__icon">
        <FileIcon className="ico" />
      </span>
      <div className="filelist__meta">
        <span className="filelist__name">{entry.filename}</span>
        {entry.status === 'uploading' ? (
          <>
            <div className="filelist__bar">
              <div className="filelist__fill" ref={fillRef} />
            </div>
            <span className="filelist__sub t-faint">{`${entry.progress}% · ${FILE_UPLOADING_SUFFIX}`}</span>
          </>
        ) : null}
        {entry.status === 'error' ? (
          <span className="filelist__sub filelist__sub--error">{entry.error || FILE_ERROR_FALLBACK}</span>
        ) : null}
        {entry.status === 'pending' ? <span className="filelist__sub t-faint">{FILE_PENDING_SUB}</span> : null}
        {entry.status === 'uploaded' ? (
          <span className="filelist__sub t-faint">{`${bytes(entry.size)} · ${FILE_UPLOADED_SUFFIX}`}</span>
        ) : null}
      </div>
      {entry.status === 'error' ? (
        <>
          <IconButton label={FILE_RETRY_LABEL} icon={RefreshIcon} variant="ghost" onClick={() => onRetry(entry)} />
          <IconButton label={FILE_REMOVE_LABEL} icon={TrashIcon} variant="ghost" onClick={() => onRemove(entry)} />
        </>
      ) : null}
      {entry.status === 'uploaded' || entry.status === 'pending' ? (
        <IconButton label={FILE_DELETE_LABEL} icon={TrashIcon} variant="ghost" onClick={() => onRemove(entry)} />
      ) : null}
    </div>
  );
}

function AttachmentPicker({
  entries,
  onFiles,
  onRetry,
  onRemove,
}: {
  entries: readonly AttachmentEntry[];
  onFiles: (files: FileList | null) => void;
  onRetry: (entry: AttachmentEntry) => void;
  onRemove: (entry: AttachmentEntry) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [drag, setDrag] = useState(false);
  const enter = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    setDrag(true);
  };
  const leave = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    setDrag(false);
  };
  const drop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    setDrag(false);
    if (event.dataTransfer?.files?.length) onFiles(event.dataTransfer.files);
  };
  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    onFiles(event.target.files);
    event.target.value = '';
  };
  return (
    <div className="stack-4">
      <input ref={inputRef} className="sr-only" type="file" multiple onChange={pick} />
      <button
        type="button"
        className={drag ? 'dropzone dropzone--drag' : 'dropzone'}
        onClick={() => inputRef.current?.click()}
        onDragEnter={enter}
        onDragOver={enter}
        onDragLeave={leave}
        onDrop={drop}
      >
        <UploadIcon className="ico ico--lg" />
        <span className="dropzone__title">{DROPZONE_TITLE}</span>
        <span className="dropzone__hint">{dropzoneHint(ALLOWED_UPLOAD_HINT)}</span>
      </button>
      <div className="filelist">
        {entries.map((entry) => (
          <FileRow key={entry.localId} entry={entry} onRetry={onRetry} onRemove={onRemove} />
        ))}
      </div>
    </div>
  );
}

export interface FinalStepProps {
  kind: SubmitKind;
  identity: SubmitIdentity;
  fields: SubmitFields;
  errors: SubmitErrors;
  consents: SubmitConsents;
  penNameBound: string;
  config: AttachmentConfig;
  entries: readonly AttachmentEntry[];
  onField: (name: SubmitFieldName, value: string) => void;
  onConsent: (name: keyof SubmitConsents, value: boolean) => void;
  onFiles: (files: FileList | null) => void;
  onRetry: (entry: AttachmentEntry) => void;
  onRemove: (entry: AttachmentEntry) => void;
  register: (name: SubmitFieldName, handle: FieldHandle | null) => void;
  registerConsent: (name: keyof SubmitConsents, node: HTMLDivElement | null) => void;
}

export function FinalStep({
  kind,
  identity,
  fields,
  errors,
  consents,
  penNameBound,
  config,
  entries,
  onField,
  onConsent,
  onFiles,
  onRetry,
  onRemove,
  register,
  registerConsent,
}: FinalStepProps) {
  const isDesign = kind === 'design';
  const change = (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    onField('penName', event.target.value);
  return (
    <>
      <div className="stack-5">
        <h2 className="t-h3">{isDesign ? DESIGN_SOURCE_STEP_TITLE : ATTACH_STEP_TITLE}</h2>
        <p className="t-caption t-muted">{isDesign ? DESIGN_SOURCE_STEP_INTRO : ATTACH_STEP_INTRO}</p>
        {config.storageConfigured ? (
          <AttachmentPicker entries={entries} onFiles={onFiles} onRetry={onRetry} onRemove={onRemove} />
        ) : (
          <Notice tone="info" icon={LinkIcon}>
            {STORAGE_OFF_NOTICE}
          </Notice>
        )}
      </div>
      {isDesign ? (
        <>
          <div className="stack-5">
            <h2 className="t-h3">{DESIGN_SIGNATURE_TITLE}</h2>
            <p className="t-caption t-muted">{DESIGN_SIGNATURE_INTRO}</p>
            <Field
              ref={(handle) => register('penName', handle)}
              label={PEN_NAME_LABEL}
              name="penName"
              required
              maxLength={PEN_NAME_MAX_LENGTH}
              placeholder={PEN_NAME_PLACEHOLDER}
              hint={penNameBound ? penNameBoundHint(penNameBound) : PEN_NAME_HINT}
              readOnly={Boolean(penNameBound)}
              value={penNameBound || fields.penName}
              onInput={change}
              error={errors.penName ?? null}
            />
          </div>
          <div className="stack-5">
            <h2 className="t-h3">{CONSENT_TITLE}</h2>
            <div ref={(node) => registerConsent('original', node)}>
              <Checkbox
                label={ORIGINAL_CONFIRM_LABEL}
                description={ORIGINAL_CONFIRM_DESC}
                checked={consents.original}
                onCheckedChange={(value) => onConsent('original', value === true)}
              />
            </div>
            <div ref={(node) => registerConsent('portrait', node)}>
              <Checkbox
                label={PORTRAIT_CONFIRM_LABEL}
                description={PORTRAIT_CONFIRM_DESC}
                checked={consents.portrait}
                onCheckedChange={(value) => onConsent('portrait', value === true)}
              />
            </div>
            <div ref={(node) => registerConsent('design', node)}>
              <Checkbox
                label={DESIGN_CONSENT_LABEL}
                description={DESIGN_CONSENT_DESC}
                checked={consents.design}
                onCheckedChange={(value) => onConsent('design', value === true)}
              />
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="stack-5">
            <h2 className="t-h3">{ARTICLE_IDENTITY_TITLE}</h2>
            <p className="t-caption t-muted">{ARTICLE_IDENTITY_INTRO}</p>
            <IdentityCard
              groupLabel={ARTICLE_IDENTITY_GROUP_LABEL}
              rows={[
                { label: IDENTITY_SHORT_NAME, value: identity.realName || IDENTITY_DASH },
                { label: IDENTITY_SHORT_STUDENT, value: identity.studentId || IDENTITY_DASH },
                { label: IDENTITY_EMAIL_LABEL, value: identity.email || IDENTITY_EMAIL_EMPTY },
              ]}
            />
            <p className="t-caption t-faint">{ARTICLE_IDENTITY_FOOTNOTE}</p>
          </div>
          <div className="stack-5">
            <h2 className="t-h3">{CONSENT_TITLE}</h2>
            <div ref={(node) => registerConsent('original', node)}>
              <Checkbox
                label={ORIGINAL_CONFIRM_LABEL}
                description={ORIGINAL_CONFIRM_DESC}
                checked={consents.original}
                onCheckedChange={(value) => onConsent('original', value === true)}
              />
            </div>
            <div ref={(node) => registerConsent('portrait', node)}>
              <Checkbox
                label={PORTRAIT_CONFIRM_LABEL}
                description={PORTRAIT_CONFIRM_DESC}
                checked={consents.portrait}
                onCheckedChange={(value) => onConsent('portrait', value === true)}
              />
            </div>
            <div ref={(node) => registerConsent('use', node)}>
              <Checkbox
                label={USE_CONSENT_LABEL}
                description={USE_CONSENT_DESC}
                checked={consents.use}
                onCheckedChange={(value) => onConsent('use', value === true)}
              />
            </div>
          </div>
        </>
      )}
    </>
  );
}

/** submit.js:764-780 — sticky, and the submit button waits for the uploads. */
export function SubmitDock({
  kind,
  title,
  readyCount,
  uploading,
  onBack,
  onSubmit,
}: {
  kind: SubmitKind;
  title: string;
  readyCount: number;
  uploading: boolean;
  onBack: () => void;
  onSubmit: () => Promise<void>;
}) {
  return (
    <div className="submit-dock">
      <div className="submit-dock__summary">
        <span className="submit-dock__chip">{kindCopy(kind).label}</span>
        <span className="submit-dock__title">{title.trim() || DOCK_TITLE_EMPTY}</span>
        <span className="t-caption t-faint">{readyCount ? `${readyCount} 个附件已就绪` : DOCK_NO_ATTACHMENT}</span>
      </div>
      <div className="submit-dock__actions">
        <Button variant="ghost" icon={ChevronLeftIcon} onClick={onBack}>
          {BACK_LABEL_STEP}
        </Button>
        <Button
          variant="primary"
          icon={SendIcon}
          disabled={uploading}
          title={uploading ? SUBMIT_UPLOADING_TITLE : undefined}
          onClick={onSubmit}
        >
          {SUBMIT_LABEL}
        </Button>
      </div>
    </div>
  );
}