'use client';

/**
 * Campus choice — port of segmentedField (public/app/ui/segmented-field.js) as
 * used by the morning form (morning-form.js:83-90).
 *
 * The frozen Segmented has no `error` prop, so the field wrapper owns the
 * `role="alert"` slot and writes `aria-invalid` onto the radiogroup through the
 * DOM (never a style attribute: CSP style-src is 'self'). The thumb keeps being
 * positioned by the primitive's own CSSOM variables.
 */
import { forwardRef, useEffect, useId, useImperativeHandle, useRef } from 'react';
import { Segmented } from '@/components/ui/segmented';
import { CAMPUS_OPTIONS } from './morning-format';

export interface CampusFieldHandle {
  focus: () => void;
  control: HTMLElement | null;
}

export interface CampusFieldProps {
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  label?: string;
  hint?: string;
  required?: boolean;
  name?: string;
}

const ITEMS = CAMPUS_OPTIONS.map((value) => ({ value, label: value }));

export const CampusField = forwardRef<CampusFieldHandle, CampusFieldProps>(function CampusField(
  { value, onChange, error = null, label = '校区', hint = '', required = true, name = 'campus' },
  ref,
) {
  const id = useId();
  const errorId = `${id}-error`;
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const control = () => wrapRef.current?.querySelector<HTMLElement>('[data-slot="segmented"]') ?? null;

  useImperativeHandle(ref, () => ({
    focus() {
      control()?.querySelector<HTMLButtonElement>('button')?.focus();
    },
    get control() {
      return control();
    },
  }), []);

  useEffect(() => {
    const node = control();
    if (!node) return;
    if (error) node.setAttribute('aria-invalid', 'true');
    else node.removeAttribute('aria-invalid');
  }, [error]);

  return (
    <div className="campus-segmented-field" data-field-name={name}>
      <p className="t-label flex items-center gap-1.5 text-ink-secondary">
        <span>{label}</span>
        {required ? <span className="t-caption font-normal text-error">必填</span> : null}
      </p>
      <div ref={wrapRef}>
        <Segmented
          items={ITEMS}
          value={value}
          onChange={onChange}
          role="radiogroup"
          ariaLabel={label}
          describedBy={errorId}
          layout="equal"
        />
      </div>
      {hint ? <p className="t-caption t-muted">{hint}</p> : null}
      <p id={errorId} role="alert" hidden={!error} className="t-caption flex items-center gap-1.5 text-error">
        {error}
      </p>
    </div>
  );
});