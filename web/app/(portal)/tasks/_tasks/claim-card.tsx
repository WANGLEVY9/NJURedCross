'use client';

/**
 * 我申领的卡片 — port of task-claim.js:132-145.
 *
 * `claim.task` is null when the task row was deleted (the preview seeds one such
 * claim). Native renders 「（任务已删除）」 and drops the skill caption; this does
 * the same instead of dereferencing a missing task.
 */
import { Badge } from '@/components/ui/badge';
import { shellIcon } from '@/components/shell/icons';
import { claimStatusTone, fullDateTime, skillText, type Claim } from './tasks-model';

const CheckIcon = shellIcon('check');

export function ClaimCard({ claim }: { claim: Claim }) {
  const skill = skillText(claim.task);
  return (
    <article className="task-card task-card--claim" data-deleted={claim.task ? undefined : 'true'}>
      <div className="task-card__head">
        <h3 className="t-h3 task-card__title">{claim.task?.title || '（任务已删除）'}</h3>
        <Badge tone={claimStatusTone(claim.status)} icon={CheckIcon}>
          {claim.status}
        </Badge>
      </div>
      {skill ? <p className="t-caption t-faint">{`技能要求：${skill}`}</p> : null}
      {claim.note ? <p className="t-secondary">{`我的留言：${claim.note}`}</p> : null}
      {claim.reviewNote ? <p className="t-caption t-secondary">{`审核意见：${claim.reviewNote}`}</p> : null}
      <span className="t-caption t-faint">{`提交于 ${fullDateTime(claim.at)}`}</span>
    </article>
  );
}