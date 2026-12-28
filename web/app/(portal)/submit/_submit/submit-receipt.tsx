'use client';

/**
 * The success receipt (submit.js:889-907). Only ever rendered after the server
 * answered with a submission id — an uncertain write must not land here.
 *
 * `receipt()` and `copyableCode()` have no web primitive, so both are owned here
 * with the native geometry; the copy button follows the `_community` precedent.
 */
import { Button, ButtonLink } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { shellIcon } from '@/components/shell/icons';
import {
  AGAIN_LABEL,
  COPY_DONE_TITLE,
  COPY_FAILED_BODY,
  COPY_FAILED_TITLE,
  COPY_ID_LABEL,
  HOME_HREF,
  HOME_LABEL,
  RECEIPT_ATTACHMENTS,
  RECEIPT_ARCHIVE,
  RECEIPT_CONTACT_ARTICLE,
  RECEIPT_CONTACT_DESIGN,
  RECEIPT_DESIGN_TITLE,
  RECEIPT_ID,
  RECEIPT_NEXT_ARTICLE,
  RECEIPT_NEXT_DESIGN,
  RECEIPT_NO_ATTACHMENT,
  RECEIPT_PEN_NAME,
  RECEIPT_REAL_NAME_SIGNATURE,
  RECEIPT_SIGNATURE,
  RECEIPT_STATUS,
  RECEIPT_SUBMITTED_AT,
  RECEIPT_TITLE,
  RECEIPT_TITLE_ARTICLE,
  RECEIPT_TITLE_DESIGN,
  type SubmitKind,
} from './submit-copy';
import type { SubmissionReceipt } from './submit-data';
import type { SubmitFeedback } from './feedback';

const CheckIcon = shellIcon('check');
const CopyIcon = shellIcon('copy');
const PlusIcon = shellIcon('plus');

function CopyId({ value, push }: { value: string; push: (feedback: SubmitFeedback) => void }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      push({ tone: 'success', title: COPY_DONE_TITLE, message: value });
    } catch {
      push({ tone: 'warning', title: COPY_FAILED_TITLE, message: COPY_FAILED_BODY });
    }
  };
  return (
    <button type="button" className="submit-copy-code" title={COPY_ID_LABEL} aria-label={COPY_ID_LABEL} onClick={copy}>
      <code className="t-data">{value}</code>
      <CopyIcon className="ico ico--sm t-faint" />
    </button>
  );
}

export interface ReceiptData {
  kind: SubmitKind;
  submission: SubmissionReceipt;
  /** The pen name as displayed, already bound when the account had one. */
  penName: string;
  archiveDir: string;
}

export function SubmitReceipt({
  data,
  push,
  onAgain,
}: {
  data: ReceiptData;
  push: (feedback: SubmitFeedback) => void;
  onAgain: () => void;
}) {
  const isDesign = data.kind === 'design';
  const rows: [string, string][] = [
    [RECEIPT_ID, data.submission.id],
    [isDesign ? RECEIPT_DESIGN_TITLE : RECEIPT_TITLE, data.submission.title],
    [RECEIPT_STATUS, data.submission.status],
    [RECEIPT_ATTACHMENTS, data.submission.attachmentCount ? `${data.submission.attachmentCount} 个` : RECEIPT_NO_ATTACHMENT],
    [RECEIPT_ARCHIVE, data.archiveDir],
    [isDesign ? RECEIPT_PEN_NAME : RECEIPT_SIGNATURE, isDesign ? data.penName.trim() : RECEIPT_REAL_NAME_SIGNATURE],
    [RECEIPT_SUBMITTED_AT, data.submission.submittedAt ?? ''],
  ];
  return (
    <div className="stack-6">
      <div className="submit-receipt">
        <div className="row-2">
          <CheckIcon className="ico ico--sm" />
          <b className="t-title">{isDesign ? RECEIPT_TITLE_DESIGN : RECEIPT_TITLE_ARTICLE}</b>
        </div>
        <dl className="submit-receipt__rows">
          {rows.map(([term, description]) => (
            <div className="submit-receipt__row" key={term}>
              <dt>{term}</dt>
              <dd>{description}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="row-3 row-wrap">
        <CopyId value={data.submission.id} push={push} />
        <span className="t-caption">{isDesign ? RECEIPT_CONTACT_DESIGN : RECEIPT_CONTACT_ARTICLE}</span>
      </div>
      <Notice tone="info">{isDesign ? RECEIPT_NEXT_DESIGN : RECEIPT_NEXT_ARTICLE}</Notice>
      <div className="row-3">
        <Button variant="secondary" icon={PlusIcon} onClick={onAgain}>
          {AGAIN_LABEL}
        </Button>
        <ButtonLink href={HOME_HREF} variant="ghost">
          {HOME_LABEL}
        </ButtonLink>
      </div>
    </div>
  );
}