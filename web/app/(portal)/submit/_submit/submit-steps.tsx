'use client';

/**
 * Step bar + step 1 (submit.js:591-642).
 *
 * `steps()` (ui/primitives.js:833-848) has no web primitive, so the bar is owned
 * here with the native geometry under a page-scoped name. The kind cards keep
 * native's real radio inputs inside a label: the group is a radiogroup, so arrow
 * keys and screen readers behave exactly as they did before the migration.
 */
import { Fragment } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { shellIcon } from '@/components/shell/icons';
import {
  KINDS,
  KIND_GROUP_LABEL,
  KIND_NEXT_LABEL,
  KIND_STEP_TITLE,
  STEP_LABELS,
  kindCopy,
  type KindCopy,
  type SubmitKind,
} from './submit-copy';

const CheckIcon = shellIcon('check');
const ArrowRightIcon = shellIcon('arrowRight');
const EditIcon = shellIcon('edit');
const SparkleIcon = shellIcon('sparkle');
const UserIcon = shellIcon('user');

const KIND_GLYPHS: Record<SubmitKind, LucideIcon> = { article: EditIcon, design: SparkleIcon };
const TAG_GLYPHS: Record<SubmitKind, LucideIcon> = { article: UserIcon, design: SparkleIcon };

/** `current` is 1-based, as native's `step` is. */
export function SubmitSteps({ current }: { current: number }) {
  const active = current - 1;
  return (
    <div className="submit-steps" role="group" aria-label="投稿进度">
      <div className="submit-steps__bar">
        {STEP_LABELS.map((label, index) => {
          const state = index < active ? 'done' : index === active ? 'active' : 'pending';
          return (
            <Fragment key={label}>
              <div className="submit-steps__item" data-state={state} aria-current={state === 'active' ? 'step' : undefined}>
                <span className="submit-steps__dot">
                  {state === 'done' ? <CheckIcon className="ico ico--sm" /> : <span>{index + 1}</span>}
                </span>
                <span className="submit-steps__name">{label}</span>
              </div>
              {index < STEP_LABELS.length - 1 ? <span className="submit-steps__link" aria-hidden="true" /> : null}
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}

function KindCard({ item, selected, onSelect }: { item: KindCopy; selected: boolean; onSelect: (kind: SubmitKind) => void }) {
  const Glyph = KIND_GLYPHS[item.value];
  const TagGlyph = TAG_GLYPHS[item.value];
  return (
    <label className={selected ? 'typecard typecard--selected' : 'typecard'}>
      <input
        className="sr-only"
        type="radio"
        name="submit-kind"
        value={item.value}
        checked={selected}
        onChange={() => onSelect(item.value)}
      />
      <span className="typecard__icon">
        <Glyph className="ico ico--lg" />
      </span>
      <span className="typecard__body">
        <span className="typecard__label">{item.label}</span>
        <span className="typecard__hint">{item.hint}</span>
      </span>
      <span className="typecard__tag">
        <Badge tone={item.tone} icon={TagGlyph}>
          {item.tag}
        </Badge>
      </span>
    </label>
  );
}

export function KindStep({
  kind,
  onKind,
  onNext,
}: {
  kind: SubmitKind;
  onKind: (kind: SubmitKind) => void;
  onNext: () => void;
}) {
  return (
    <>
      <div className="stack-5">
        <h2 className="t-h3">{KIND_STEP_TITLE}</h2>
        <div className="typegrid" role="radiogroup" aria-label={KIND_GROUP_LABEL}>
          {KINDS.map((item) => (
            <KindCard key={item.value} item={item} selected={item.value === kind} onSelect={onKind} />
          ))}
        </div>
        <p className="t-caption t-muted">{kindCopy(kind).brief}</p>
      </div>
      <div className="row-3">
        <span className="flex-1" />
        <Button variant="primary" icon={ArrowRightIcon} onClick={onNext}>
          {KIND_NEXT_LABEL}
        </Button>
      </div>
    </>
  );
}