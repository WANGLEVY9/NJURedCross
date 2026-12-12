'use client';

/**
 * returnPhotoField() — port of materials-return.js:11-40.
 *
 * The frozen Field has no file/accept support (components/ui/field.tsx:28-57), so
 * this picker is hand-written around a real `<input type="file">`, keeping the
 * native structure: a visually hidden input, a dashed label that is the click
 * target, a polite live status line, a 移除照片 affordance that only exists once a
 * file is chosen, and a role="alert" error slot wired through aria-describedby.
 *
 * `.control / .setBusy / .reset / .setError` become props plus a two-method handle:
 * the parent owns the File (so it can build the FormData) and the error string,
 * while `reset()` must clear the DOM input value — otherwise re-picking the same
 * file would not fire change.
 */
import { forwardRef, useId, useImperativeHandle, useRef, useState, type ChangeEvent } from 'react';
import { Button } from '@/components/ui/button';
import { shellIcon } from '@/components/shell/icons';
import { PHOTO_ACCEPT, photoStatusText } from './return-model';

const CameraIcon = shellIcon('camera');
const CloseIcon = shellIcon('close');
const AlertIcon = shellIcon('alert');

export interface PhotoFieldHandle {
  focus: () => void;
  reset: () => void;
}

export interface ReturnPhotoFieldProps {
  file: File | null;
  onPick: (file: File | null) => void;
  busy?: boolean;
  error?: string | null;
}

export const ReturnPhotoField = forwardRef<PhotoFieldHandle, ReturnPhotoFieldProps>(function ReturnPhotoField(
  { file, onPick, busy = false, error = null },
  ref,
) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [touched, setTouched] = useState(false);

  useImperativeHandle(
    ref,
    () => ({
      focus() {
        inputRef.current?.focus();
      },
      reset() {
        if (inputRef.current) inputRef.current.value = '';
        // native refresh() always rewrites the status line, so the first-visit
        // hint does not come back after a submission.
        setTouched(true);
        onPick(null);
      },
    }),
    [onPick],
  );

  const change = (event: ChangeEvent<HTMLInputElement>) => {
    setTouched(true);
    onPick(event.target.files?.[0] ?? null);
  };

  const remove = () => {
    if (inputRef.current) inputRef.current.value = '';
    setTouched(true);
    onPick(null);
  };

  return (
    <div className="flex flex-col gap-1.5" data-slot="field" data-field-name="photo">
      <span className="t-label text-ink-secondary">归还照片</span>
      <div className="msub-upload" data-busy={busy ? 'true' : undefined}>
        <input
          ref={inputRef}
          id={id}
          type="file"
          accept={PHOTO_ACCEPT}
          className="msub-upload__input"
          disabled={busy}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={change}
        />
        <label htmlFor={id} className="msub-upload__label">
          <CameraIcon aria-hidden className="ico ico--sm" />
          <b>选择照片（选填）</b>
          <span className="t-secondary">JPG、PNG 或 WebP，≤ 8 MB</span>
        </label>
      </div>
      <div className="msub-actions msub-actions--wrap msub-photo-status">
        <span className="t-caption" aria-live="polite">
          {photoStatusText(file, touched)}
        </span>
        {file ? (
          <Button variant="ghost" size="sm" icon={CloseIcon} disabled={busy} onClick={remove}>
            移除照片
          </Button>
        ) : null}
      </div>
      <p id={`${id}-error`} role="alert" aria-live="polite" hidden={!error} className="t-caption flex items-center gap-1.5 text-error">
        {error ? (
          <>
            <AlertIcon aria-hidden className="ico ico--sm" />
            <span>{error}</span>
          </>
        ) : null}
      </p>
    </div>
  );
});