/**
 * Category emblem — the seven organisational marks the Owner asked to keep.
 * Geometry comes from the frozen shared forward (64-unit box); only the DOM
 * construction is ported from portal/activity-emblem.js:52-59, including the
 * two filled paths (presidium star, life cross). Decorative: the category is
 * already written beside the date tile.
 */
import { ACTIVITY_EMBLEM_MOTIFS, ACTIVITY_EMBLEM_PATHS } from '@njuredcross/shared/activity-emblem';
import { cn } from '@/lib/cn';

export function ActivityEmblem({ category, className }: { category: string; className?: string }) {
  const motif = ACTIVITY_EMBLEM_MOTIFS[category];
  if (!motif) return null;
  const paths = ACTIVITY_EMBLEM_PATHS[motif] ?? [];
  return (
    <svg
      className={cn('activity-emblem', `activity-emblem--${motif}`, className)}
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.3}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths.map((d, index) => (
        <path key={d} d={d} fill={(motif === 'presidium' && index === 2) || (motif === 'life' && index === 1) ? 'currentColor' : 'none'} />
      ))}
    </svg>
  );
}