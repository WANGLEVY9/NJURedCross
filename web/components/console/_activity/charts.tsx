'use client';

/**
 * CSP-safe ports of public/app/ui/chart.js `rankedBars` and `donutChart`.
 *
 * Native writes `element.style` / `svg.style.width` directly. Under the platform
 * CSP (`style-src 'self'`, no 'unsafe-inline') an inline style *attribute* is
 * blocked, so:
 *   - bar fills and legend swatches get `--w` / `--c` / `--swatch` through
 *     `useCssVars` (CSSOM after mount, never rendered into HTML);
 *   - the donut uses SVG **presentation attributes** (stroke, stroke-dasharray,
 *     stroke-dashoffset, transform, width/height), which are not style attributes.
 *
 * The staggered growth and the hover readout are kept: hovering an arc thickens
 * it and swaps the centre value/label for that segment, exactly like native.
 */
import { useEffect, useState } from 'react';
import { prefersReducedMotion } from '@/lib/motion';
import { useCssVars } from '@/lib/use-css-vars';
import { int } from '@njuredcross/shared/format';

export interface RankedBar {
  label: string;
  value: number;
  extra?: string;
  color?: string;
}

function RankRow({ item, index, ceiling, formatValue }: { item: RankedBar; index: number; ceiling: number; formatValue: (value: number) => string }) {
  const [grown, setGrown] = useState(false);
  const width = `${Math.max(1.5, ((Number(item.value) || 0) / ceiling) * 100)}%`;
  const fillRef = useCssVars<HTMLSpanElement>({ '--w': grown ? width : '0%', '--c': item.color || 'var(--accent)' });

  useEffect(() => {
    const timer = window.setTimeout(() => setGrown(true), prefersReducedMotion() ? 0 : 40 + index * 45);
    return () => window.clearTimeout(timer);
  }, [index]);

  return (
    <div className="rank__row">
      <span className="rank__label t-secondary t-clamp-1">{item.label}</span>
      <span className="rank__track">
        <span ref={fillRef} className="rank__fill" />
      </span>
      <span className="rank__value t-data">{formatValue(item.value)}</span>
      {item.extra ? <span className="t-caption t-faint">{item.extra}</span> : null}
    </div>
  );
}

export function RankedBars({
  data,
  formatValue = (value: number) => int(value),
  max = null,
  emptyLabel = '暂无数据',
}: {
  data: RankedBar[];
  formatValue?: (value: number) => string;
  max?: number | null;
  emptyLabel?: string;
}) {
  if (!data.length) return <p className="t-caption">{emptyLabel}</p>;
  const ceiling = max || Math.max(1, ...data.map((item) => Number(item.value) || 0));
  return (
    <div className="rank">
      {data.map((item, index) => (
        <RankRow key={`${item.label}:${index}`} item={item} index={index} ceiling={ceiling} formatValue={formatValue} />
      ))}
    </div>
  );
}

export interface DonutSegment {
  label: string;
  value: number;
  color?: string;
}

const DONUT_SIZE = 148;
const DONUT_THICKNESS = 14;

function DonutArc({
  segment,
  index,
  radius,
  circumference,
  center,
  thickness,
  offset,
  total,
  onHover,
}: {
  segment: DonutSegment;
  index: number;
  radius: number;
  circumference: number;
  center: number;
  thickness: number;
  offset: number;
  total: number;
  onHover: (index: number | null) => void;
}) {
  const [grown, setGrown] = useState(false);
  const portion = (Number(segment.value) || 0) / total;
  const arc = circumference * portion;

  useEffect(() => {
    const timer = window.setTimeout(() => setGrown(true), prefersReducedMotion() ? 0 : index * 90);
    return () => window.clearTimeout(timer);
  }, [index]);

  return (
    <circle
      cx={center}
      cy={center}
      r={radius}
      fill="none"
      stroke={segment.color || 'var(--accent)'}
      strokeWidth={thickness}
      strokeLinecap="butt"
      strokeDasharray={`${(grown ? arc : 0).toFixed(2)} ${circumference.toFixed(2)}`}
      strokeDashoffset={`${(-circumference * offset).toFixed(2)}`}
      transform={`rotate(-90 ${center} ${center})`}
      onPointerEnter={() => onHover(index)}
      onPointerLeave={() => onHover(null)}
    />
  );
}

function LegendRow({ segment, color }: { segment: DonutSegment; color: string }) {
  const swatchRef = useCssVars<HTMLSpanElement>({ '--swatch': color });
  return (
    <div className="row-2">
      <span ref={swatchRef} className="activity-legend-swatch" />
      <span className="t-caption flex-1 t-clamp-1">{segment.label}</span>
      <span className="t-data">{int(segment.value)}</span>
    </div>
  );
}

export function DonutChart({
  segments,
  centerValue,
  centerLabel = '',
  size = DONUT_SIZE,
  thickness = DONUT_THICKNESS,
}: {
  segments: DonutSegment[];
  centerValue?: string;
  centerLabel?: string;
  size?: number;
  thickness?: number;
}) {
  const [active, setActive] = useState<number | null>(null);
  const total = segments.reduce((sum, segment) => sum + (Number(segment.value) || 0), 0);
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  const center = size / 2;
  const shown = active === null ? null : segments[active];
  const fallback = centerValue === undefined ? int(total) : centerValue;

  const portions = segments.map((segment) => (total > 0 ? (Number(segment.value) || 0) / total : 0));
  const arcs = segments.map((segment, index) => {
    if (portions[index] <= 0) return null;
    const offset = portions.slice(0, index).reduce((sum, portion) => sum + portion, 0);
    return (
      <DonutArc
        key={`${segment.label}:${index}`}
        segment={segment}
        index={index}
        radius={radius}
        circumference={circumference}
        center={center}
        thickness={active === index ? thickness + 3 : thickness}
        offset={offset}
        total={total}
        onHover={setActive}
      />
    );
  });

  return (
    <div className="donut">
      <div className="donut__figure">
        <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-label={centerLabel || '构成图'}>
          <circle cx={center} cy={center} r={radius} fill="none" stroke="var(--skeleton-base)" strokeWidth={thickness} />
          {arcs}
        </svg>
        <div className="donut__center">
          <b className="t-h2 t-data">{shown ? int(shown.value) : fallback}</b>
          <span className="t-caption">{shown ? shown.label : centerLabel}</span>
        </div>
      </div>
      <div className="donut__legend">
        {segments.map((segment, index) => (
          <LegendRow key={`${segment.label}:${index}`} segment={segment} color={segment.color || 'var(--accent)'} />
        ))}
      </div>
    </div>
  );
}