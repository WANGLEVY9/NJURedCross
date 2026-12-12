'use client';

/**
 * Step 2 (submit.js:644-716) — one component, two tracks.
 *
 * The archive block is the 2026-11-09 fold: only 活动预热 / 活动总结 ask for a
 * hand-picked 部门 + 活动, every other column collapses to a read-only line naming
 * the fixed target. The activity control stays a pure dropdown even when the
 * catalog fails — free text would let a directory name drift from the activity
 * table, so the failure only swaps the hint and raises a warning.
 */
import type { ChangeEvent } from 'react';
import { Field, ReadonlyField, type FieldHandle } from '@/components/ui/field';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/badge';
import { Notice } from '@/components/ui/notice';
import { shellIcon } from '@/components/shell/icons';
import {
  ACTIVITY_HINT,
  ACTIVITY_LABEL,
  ARCHIVE_READONLY_HINT,
  ARCHIVE_READONLY_LABEL,
  ARTICLE_CATEGORY_HINT,
  ARTICLE_CATEGORY_PLACEHOLDER,
  ARTICLE_CATEGORY_LABEL,
  ARTICLE_CHIP_GROUP_LABEL,
  ARTICLE_STEP_INTRO,
  ARTICLE_STEP_TITLE,
  BACK_LABEL_STEP,
  CENTER_HINT,
  CENTER_LABEL,
  CENTER_PLACEHOLDER,
  CONTENT_COUNTER_NOTE,
  CONTENT_HINT,
  CONTENT_LABEL,
  CONTENT_MAX_LENGTH,
  CONTENT_NEXT_LABEL,
  CONTENT_PLACEHOLDER,
  DESIGN_CATEGORY_HINT,
  DESIGN_CATEGORY_LABEL,
  DESIGN_CATEGORIES,
  DESIGN_COUNTER_NOTE,
  DESIGN_CONTENT_HINT,
  DESIGN_CONTENT_LABEL,
  DESIGN_CONTENT_PLACEHOLDER,
  DESIGN_STEP_INTRO,
  DESIGN_STEP_TITLE,
  DESIGN_TITLE_LABEL,
  DESIGN_TITLE_PLACEHOLDER,
  IDENTITY_EMAIL_EMPTY,
  IDENTITY_EMAIL_LABEL,
  IDENTITY_GROUP_LABEL,
  IDENTITY_INCOMPLETE_NOTICE,
  IDENTITY_NAME_EMPTY,
  IDENTITY_NAME_LABEL,
  IDENTITY_STUDENT_EMPTY,
  IDENTITY_STUDENT_LABEL,
  MEDIA_CENTER_FALLBACK,
  TITLE_LABEL,
  TITLE_PLACEHOLDER,
  activityFailedHint,
  archiveReadonlyValue,
  contentCounter,
  type SubmitKind,
} from './submit-copy';
import {
  activityChoice,
  archiveRequired,
  archiveRules,
  type ActivityCatalogItem,
  type AttachmentConfig,
  type SelectOption,
} from './submit-data';
import type { SubmitErrors, SubmitFieldName, SubmitFields, SubmitIdentity } from './submit-form';

const ArrowRightIcon = shellIcon('arrowRight');
const ChevronLeftIcon = shellIcon('chevronLeft');
const ShieldIcon = shellIcon('shield');
const BoxIcon = shellIcon('box');

const CENTER_OPTIONS: SelectOption[] = [
  { value: '', label: CENTER_PLACEHOLDER },
  ...MEDIA_CENTER_FALLBACK.map((name) => ({ value: name, label: name })),
];

export interface IdentityRow {
  label: string;
  value: string;
}

/** The neutral read-only card both steps share (native `.identity-card`). */
export function IdentityCard({ rows, groupLabel }: { rows: readonly IdentityRow[]; groupLabel: string }) {
  return (
    <div className="identity-card" role="group" aria-label={groupLabel}>
      {rows.map((row) => (
        <div className="identity-card__row" key={row.label}>
          <span className="t-caption t-muted">{row.label}</span>
          <span className="t-body">{row.value}</span>
        </div>
      ))}
    </div>
  );
}

export interface ContentStepProps {
  kind: SubmitKind;
  fields: SubmitFields;
  errors: SubmitErrors;
  identity: SubmitIdentity;
  config: AttachmentConfig;
  categories: readonly string[];
  catalog: readonly ActivityCatalogItem[];
  /** '' while the catalog is healthy; the server message once it failed. */
  activityError: string;
  onField: (name: SubmitFieldName, value: string) => void;
  onBack: () => void;
  onNext: () => void;
  register: (name: SubmitFieldName, handle: FieldHandle | null) => void;
}

export function ContentStep({
  kind,
  fields,
  errors,
  identity,
  config,
  categories,
  catalog,
  activityError,
  onField,
  onBack,
  onNext,
  register,
}: ContentStepProps) {
  const change = (name: SubmitFieldName) => (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    onField(name, event.target.value);
  const back = (
    <div className="row-3">
      <Button variant="ghost" icon={ChevronLeftIcon} onClick={onBack}>
        {BACK_LABEL_STEP}
      </Button>
      <span className="flex-1" />
      <Button variant="primary" icon={ArrowRightIcon} onClick={onNext}>
        {CONTENT_NEXT_LABEL}
      </Button>
    </div>
  );

  if (kind === 'design') {
    return (
      <>
        <div className="stack-5">
          <h2 className="t-h3">{DESIGN_STEP_TITLE}</h2>
          <p className="t-caption t-muted">{DESIGN_STEP_INTRO}</p>
          <Field
            ref={(handle) => register('designCategory', handle)}
            label={DESIGN_CATEGORY_LABEL}
            name="designCategory"
            required
            options={DESIGN_CATEGORIES.map((name) => ({ value: name, label: name }))}
            hint={DESIGN_CATEGORY_HINT}
            value={fields.designCategory}
            onInput={change('designCategory')}
            error={errors.designCategory ?? null}
          />
          <Field
            ref={(handle) => register('designTitle', handle)}
            label={DESIGN_TITLE_LABEL}
            name="designTitle"
            required
            placeholder={DESIGN_TITLE_PLACEHOLDER}
            value={fields.designTitle}
            onInput={change('designTitle')}
            error={errors.designTitle ?? null}
          />
          <Field
            ref={(handle) => register('designContent', handle)}
            label={DESIGN_CONTENT_LABEL}
            name="designContent"
            required
            multiline
            rows={8}
            maxLength={CONTENT_MAX_LENGTH}
            placeholder={DESIGN_CONTENT_PLACEHOLDER}
            hint={DESIGN_CONTENT_HINT}
            value={fields.designContent}
            onInput={change('designContent')}
            error={errors.designContent ?? null}
          />
          <div className="row-between">
            <span className="t-caption t-faint">{DESIGN_COUNTER_NOTE}</span>
            <p className="t-caption t-faint">{contentCounter(fields.designContent.length)}</p>
          </div>
        </div>
        {back}
      </>
    );
  }

  const required = archiveRequired(config, fields.articleCategory);
  const fixed = archiveRules(config).target;
  const activity = activityChoice(catalog, fields.center);
  const categoryOptions: SelectOption[] = [
    { value: '', label: ARTICLE_CATEGORY_PLACEHOLDER },
    ...categories.map((name) => ({ value: name, label: name })),
  ];

  return (
    <>
      <div className="stack-5">
        <h2 className="t-h3">{ARTICLE_STEP_TITLE}</h2>
        <p className="t-caption t-muted">{ARTICLE_STEP_INTRO}</p>
        <IdentityCard
          groupLabel={IDENTITY_GROUP_LABEL}
          rows={[
            { label: IDENTITY_NAME_LABEL, value: identity.realName || IDENTITY_NAME_EMPTY },
            { label: IDENTITY_STUDENT_LABEL, value: identity.studentId || IDENTITY_STUDENT_EMPTY },
            { label: IDENTITY_EMAIL_LABEL, value: identity.email || IDENTITY_EMAIL_EMPTY },
          ]}
        />
        {!identity.realName || !identity.studentId ? (
          <Notice tone="warning" icon={ShieldIcon}>
            {IDENTITY_INCOMPLETE_NOTICE}
          </Notice>
        ) : null}
        <Field
          ref={(handle) => register('title', handle)}
          label={TITLE_LABEL}
          name="title"
          required
          placeholder={TITLE_PLACEHOLDER}
          value={fields.title}
          onInput={change('title')}
          error={errors.title ?? null}
        />
        <div className="stack-3">
          <Field
            ref={(handle) => register('articleCategory', handle)}
            label={ARTICLE_CATEGORY_LABEL}
            name="articleCategory"
            required
            options={categoryOptions}
            hint={ARTICLE_CATEGORY_HINT}
            value={fields.articleCategory}
            onInput={change('articleCategory')}
            error={errors.articleCategory ?? null}
          />
          <div className="submit-chip-row" role="group" aria-label={ARTICLE_CHIP_GROUP_LABEL}>
            {categories.map((name) => (
              <Chip
                key={name}
                selected={fields.articleCategory === name}
                onClick={() => onField('articleCategory', fields.articleCategory === name ? '' : name)}
              >
                {name}
              </Chip>
            ))}
          </div>
        </div>
        {required ? (
          <div className="submit-archive-cols">
            <Field
              ref={(handle) => register('center', handle)}
              label={CENTER_LABEL}
              name="center"
              required
              options={CENTER_OPTIONS}
              hint={CENTER_HINT}
              value={fields.center}
              onInput={change('center')}
              error={errors.center ?? null}
            />
            <Field
              ref={(handle) => register('activity', handle)}
              label={ACTIVITY_LABEL}
              name="activity"
              required
              options={activity.options}
              disabled={activity.disabled}
              hint={activityError ? activityFailedHint(activityError) : ACTIVITY_HINT}
              value={fields.activity}
              onInput={change('activity')}
              error={errors.activity ?? null}
            />
          </div>
        ) : (
          <ReadonlyField
            label={ARCHIVE_READONLY_LABEL}
            name="archiveTarget"
            value={archiveReadonlyValue(fixed.center, fixed.activity)}
            hint={ARCHIVE_READONLY_HINT}
            icon={BoxIcon}
          />
        )}
        <Field
          ref={(handle) => register('content', handle)}
          label={CONTENT_LABEL}
          name="content"
          required
          multiline
          rows={10}
          maxLength={CONTENT_MAX_LENGTH}
          placeholder={CONTENT_PLACEHOLDER}
          hint={CONTENT_HINT}
          value={fields.content}
          onInput={change('content')}
          error={errors.content ?? null}
        />
        <div className="row-between">
          <span className="t-caption t-faint">{CONTENT_COUNTER_NOTE}</span>
          <p className="t-caption t-faint">{contentCounter(fields.content.length)}</p>
        </div>
      </div>
      {back}
    </>
  );
}