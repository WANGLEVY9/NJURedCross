'use client';

/**
 * 心愿清单卡片 — port of task-claim.js:110-130.
 *
 * Native anatomy, kept word for word: title + star chip, optional description,
 * then a wrapping meta row (type chip, skill chip, status badge, 发布 caption)
 * and a trailing action. An open task offers 「我来申领」; a reviewing task says
 * 「有成员申领，待管理员审核」; a claimed one says 「已被认领 …」.
 *
 * The claim button hands the task up to the view: the write itself leaves the
 * card and runs through the frozen `requestText` prompt, so no card owns a form.
 * `Button` manages its own busy state from the async onClick — no extra spinner.
 */
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { shellIcon } from '@/components/shell/icons';
import { isOpen, relative, skillText, starChip, taskFootnote, taskStatusTone, type StarLevel, type Task } from './tasks-model';

const StarIcon = shellIcon('star');
const CheckIcon = shellIcon('check');
const InboxIcon = shellIcon('inbox');

export interface TaskCardProps {
  task: Task;
  levels: StarLevel[];
  onClaim: (task: Task) => void | Promise<void>;
}

export function TaskCard({ task, levels, onClaim }: TaskCardProps) {
  const open = isOpen(task);
  const chip = starChip(task.stars, levels);
  const skill = skillText(task);
  return (
    <article className="task-card" data-open={open ? 'true' : undefined} data-tier={chip.tone}>
      <div className="task-card__head">
        <h3 className="t-h3 task-card__title">{task.title}</h3>
        <Badge tone={chip.tone} icon={StarIcon}>
          {chip.label}
        </Badge>
      </div>
      {task.description ? <p className="t-secondary task-card__description">{task.description}</p> : null}
      <div className="task-card__meta">
        <span className="task-chip">{task.type || '未分类'}</span>
        {skill ? <span className="task-chip">{`技能：${skill}`}</span> : null}
        <Badge tone={taskStatusTone(task.status)} icon={open ? InboxIcon : CheckIcon}>
          {task.status}
        </Badge>
        <span className="t-caption t-faint task-card__published">{`发布 ${relative(task.publishedAt)}`}</span>
      </div>
      <div className="task-card__foot">
        {open ? (
          <Button variant="primary" icon={CheckIcon} onClick={() => onClaim(task)}>
            我来申领
          </Button>
        ) : (
          <span className="t-caption t-faint">{taskFootnote(task)}</span>
        )}
      </div>
    </article>
  );
}