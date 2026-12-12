'use client';

/** 页内共用小组件：素材、阵营色标、席位下拉。原生 climate.js 的 chip/categoryChip/playerSelect。 */
import { useId } from 'react';
import { Field } from '@/components/ui/field';
import { useCssVars } from '@/lib/use-css-vars';
import { CATEGORY, ROLES } from './data';
import type { PlayerState } from './engine';

/** /assets/* 仍由原生 public 服务，next/image 会改写 URL 并重新优化。 */
export function Art({ src, alt, className, lazy = false }: { src: string; alt: string; className?: string; lazy?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- 原生 public 资产，不经 Next 资产管线
    <img
      src={src}
      alt={alt}
      className={className}
      loading={lazy ? 'lazy' : undefined}
      decoding={lazy ? 'async' : undefined}
    />
  );
}

export function CategoryChip({ roleId }: { roleId: string }) {
  const role = ROLES[roleId];
  const color = role ? CATEGORY[role.category].color : null;
  const ref = useCssVars<HTMLSpanElement>({ 'cl-cat-color': color });
  if (!role) return null;
  return (
    <span ref={ref} className="cl-cat">
      <i className="cl-cat__dot" aria-hidden />
      <span>{CATEGORY[role.category].label}</span>
    </span>
  );
}

/** 统一的席位下拉：只在未离队玩家中选，选中项按草稿回填，避免重绘后选择丢失。 */
export function PlayerSelect({
  value,
  onPick,
  players,
  label,
  placeholder = '（选择席位）',
  exclude = null,
}: {
  value: string | null;
  onPick: (value: string | null) => void;
  players: PlayerState[];
  label: string;
  placeholder?: string;
  exclude?: string | null;
}) {
  const name = useId();
  const list = players.filter((p) => !p.left && p.id !== exclude);
  const options = [{ value: '', label: placeholder }, ...list.map((p) => ({ value: p.id, label: `${p.seat}·${p.name}` }))];
  return (
    <Field
      className="cl-select"
      name={name}
      label={label}
      labelHidden
      options={options}
      value={value ?? ''}
      placeholder={placeholder}
      onInput={(event) => onPick(event.target.value || null)}
    />
  );
}