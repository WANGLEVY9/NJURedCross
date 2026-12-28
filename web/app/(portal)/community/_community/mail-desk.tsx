'use client';

/**
 * 只属于你的信笺 — warmth-birthday.js:319-328. Visible only once the birthday
 * enrollment is 已确认; the quota line uses the front-end `used` predicate (§12 Q4)
 * and the server's `stats.limit`, never `stats.used`.
 */
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import {
  MAILDESK_ERROR,
  MAILDESK_RETRY,
  MAILDESK_RULES_SUMMARY,
  MAILDESK_TITLE,
  MAILDESK_EYEBROW,
  PRIVATE_BLESSING_RULE,
  maildeskQuota,
} from './community-copy';
import { usedSubmissionCount, type WarmthState } from './community-data';

export function MailDesk({ model, refresh }: { model: WarmthState; refresh: () => void }) {
  if (model.myBirthday?.status !== '已确认') return null;
  const used = usedSubmissionCount(model.myBlessings);
  return (
    <section className="community-maildesk">
      <div>
        <span className="community-eyebrow">{MAILDESK_EYEBROW}</span>
        <h2>{MAILDESK_TITLE}</h2>
      </div>
      {model.lettersError ? (
        <div className="stack-2">
          <Notice tone="warning">{MAILDESK_ERROR}</Notice>
          <Button variant="secondary" onClick={refresh}>
            {MAILDESK_RETRY}
          </Button>
        </div>
      ) : (
        <p>{maildeskQuota(used, model.mySubmissionLimit)}</p>
      )}
      <details className="community-maildesk__rules">
        <summary>{MAILDESK_RULES_SUMMARY}</summary>
        <p>{PRIVATE_BLESSING_RULE}</p>
      </details>
    </section>
  );
}