'use client';

/**
 * `copyableCode` (ui/primitives.js:872-896). No shared primitive exists in web,
 * so the page owns this one: a button-shaped row with the code and a copy glyph,
 * labelled by `title` exactly as the native tooltip did.
 */
import { shellIcon } from '@/components/shell/icons';
import type { BlessingFeedbackSink } from '@/components/portal/blessing-letter';
import { COPY_DONE_TITLE, COPY_FAILED_BODY, COPY_FAILED_TITLE } from './community-copy';

const CopyIcon = shellIcon('copy');

export function CopyCode({ value, label, feedback }: { value: string; label: string; feedback: BlessingFeedbackSink }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      feedback({ tone: 'success', title: COPY_DONE_TITLE, message: value });
    } catch {
      feedback({ tone: 'warning', title: COPY_FAILED_TITLE, message: COPY_FAILED_BODY });
    }
  };
  return (
    <button type="button" className="row-2 community-copy-code" title={label} aria-label={label} onClick={copy}>
      <code className="font-data text-ink">{value}</code>
      <CopyIcon className="ico ico--sm t-faint" />
    </button>
  );
}