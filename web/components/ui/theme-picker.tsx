'use client';

/**
 * Theme picker — five palettes per surface, the motion switch and (console)
 * density. Preferences persist under the same localStorage keys as the native
 * shell, so crossing the strangler boundary keeps the visitor's choices.
 *
 * Swatch colours are applied through CSSOM, never an SSR style attribute.
 */
import { Check } from 'lucide-react';
import type { Theme } from '@njuredcross/shared';
import { cn } from '@/lib/cn';
import { useTheme } from '@/lib/themes';
import { setCssVars } from '@/lib/use-css-vars';
import { Segmented } from './segmented';
import { Switch } from './controls';

function ThemeSwatch({ theme, selected, onSelect }: { theme: Theme; selected: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      ref={(node) => setCssVars(node, { '--swatch': theme.color, '--swatch-bg': theme.background })}
      className={cn(
        'flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors duration-150 ease-out',
        selected ? 'border-line-accent bg-accent-soft/40' : 'border-line bg-surface-raised hover:border-line-hover',
      )}
    >
      <span
        aria-hidden
        className="flex size-8 flex-none items-center justify-center rounded-full border border-line bg-[var(--swatch-bg)] text-[var(--swatch)]"
      >
        {selected ? <Check className="size-4" /> : <span className="size-3 rounded-full bg-[var(--swatch)]" />}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="t-title text-ink">{theme.name}</span>
        <span className="t-caption t-muted truncate">{theme.description}</span>
      </span>
    </button>
  );
}

export function ThemePicker({ className }: { className?: string }) {
  const { surface, theme, themes, motionEnabled, density, selectTheme, setMotionEnabled, setDensity } = useTheme();
  return (
    <div className={cn('flex flex-col gap-4', className)} data-slot="theme-picker">
      <div role="radiogroup" aria-label="界面主题" className="flex flex-col gap-2">
        {themes.map((candidate) => (
          <ThemeSwatch key={candidate.id} theme={candidate} selected={candidate.id === theme.id} onSelect={() => selectTheme(candidate.id)} />
        ))}
      </div>
      <Switch label="主题动效" description="关闭后所有过渡与滚动动画立即结束。" checked={motionEnabled} onCheckedChange={setMotionEnabled} />
      {surface === 'console' ? (
        <div className="flex flex-col gap-1.5">
          <span className="t-label text-ink-secondary">信息密度</span>
          <Segmented
            role="radiogroup"
            layout="equal"
            ariaLabel="信息密度"
            items={[
              { value: 'compact', label: '紧凑' },
              { value: 'comfortable', label: '标准' },
            ]}
            value={density}
            onChange={(value) => setDensity(value as 'compact' | 'comfortable')}
          />
        </div>
      ) : null}
    </div>
  );
}