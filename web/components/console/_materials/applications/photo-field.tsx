'use client';

/**
 * 借还抽屉的现场照片字段（S2 独占）—— materials-preview.js:388-425、:484-497
 *
 * `Field` 没有 file/accept 入口（ui/field.tsx:28-57 只透传 type，不接受 accept），
 * 所以这里按原生 DOM 结构重建一个文件字段：label + 必填标记 + input[accept] +
 * aria-live 错误节点 + 预览。视觉沿用 Field 的同一批工具类，不新增 CSS。
 *
 * 原生用 FileReader + photoVersion 序号守卫防止旧预览覆盖新选择；React 侧改用
 * objectURL，并在 effect 清理里 revoke，语义等价且没有竞态（CSP img-src 允许 blob:）。
 */
import { useEffect, useId, useState, type ReactElement } from 'react';
import { cn } from '@/lib/cn';

export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const PHOTO_MAX_BYTES = 8 * 1024 * 1024;

/** MP:398-409 —— 逐字保留三条文案与判定顺序。 */
export function validatePhoto(file: File | null, { requirePhoto = false } = {}): string | null {
  if (!file) return requirePhoto ? '借出出库必须上传现场照片作为留痕证据。' : null;
  if (!PHOTO_TYPES.includes(file.type as (typeof PHOTO_TYPES)[number])) return '请选择 JPG、PNG 或 WebP 图片。';
  if (file.size > PHOTO_MAX_BYTES) return '单张照片不能超过 8 MB。';
  return null;
}

const CONTROL =
  'w-full rounded-control border border-line bg-surface-raised px-3 py-2 font-ui text-secondary text-ink transition-[border-color,box-shadow] duration-150 ease-out hover:border-line-hover focus:border-line-accent focus:outline-none focus-visible:ring-3 focus-visible:ring-accent-ring disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-muted aria-[invalid=true]:border-error';

export interface PhotoFieldProps {
  /** 原生 `material-photo-${idempotencyKey}`（MP:391）。 */
  id?: string;
  name: string;
  label: string;
  required?: boolean;
  hint?: string;
  file: File | null;
  error?: string | null;
  disabled?: boolean;
  onFile: (file: File | null) => void;
}

export function PhotoField({
  id,
  name,
  label,
  required = false,
  hint = 'JPG / PNG / WebP，单张不超过 8 MB。多次操作的照片会追加保存。',
  file,
  error = null,
  disabled = false,
  onFile,
}: PhotoFieldProps): ReactElement {
  const generated = useId();
  const inputId = id ?? `${generated}-photo`;
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const invalid = Boolean(error);
  const describedBy = [hint ? hintId : '', errorId].filter(Boolean).join(' ');

  return (
    <div className="flex flex-col gap-1.5" data-field-name={name} data-slot="field">
      <label htmlFor={inputId} className="t-label flex items-center gap-1.5 text-ink-secondary">
        <span>{label}</span>
        {required ? <span className="text-caption font-normal text-error">必填</span> : null}
      </label>
      <input
        id={inputId}
        name={name}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        required={required}
        disabled={disabled}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        className={cn(CONTROL, invalid && 'border-error')}
        onChange={(event) => onFile(event.target.files?.[0] ?? null)}
      />
      <p id={errorId} role="alert" aria-live="polite" hidden={!invalid} className="t-caption text-error">
        {error ?? ''}
      </p>
      <p id={hintId} className="t-caption t-muted">{hint}</p>
      {file && preview ? (
        <div className="stack-2" data-slot="photo-preview">
          {/* eslint-disable-next-line @next/next/no-img-element -- 本地 objectURL 预览用户刚选中的 File，不走资产管线；next/image 会改写 URL 并重新优化原图 */}
          <img src={preview} alt="现场照片预览" className="max-h-48 w-auto rounded-control border border-line object-contain" />
          <p className="t-caption t-muted">{`${file.name} · ${(file.size / 1024).toFixed(0)} KB`}</p>
        </div>
      ) : null}
    </div>
  );
}