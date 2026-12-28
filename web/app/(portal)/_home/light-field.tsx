import { cn } from '@/lib/cn';

/** Decorative, bounded light marks — port of public/app/ui/light-field.js. */
export function LightField({ className, quiet = false }: { className?: string; quiet?: boolean }) {
  return (
    <div className={cn('light-field', quiet && 'light-field--quiet', className)} aria-hidden="true">
      <span className="light-field__spark" />
      <span className="light-field__spark" />
      <span className="light-field__spark" />
      <span className="light-field__spark" />
    </div>
  );
}