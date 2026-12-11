'use client';

/**
 * 上传材料 (native :151-159, :192-256): two upload groups, one ordered list.
 *
 * Invoices always sort before supporting material; 上移 / 下移 only swap inside
 * the same kind, so a supporting file can never cross into the invoice block.
 * Every limit breach keeps the previous list intact — never a partial accept.
 *
 * No object URLs are created here: previews are not rendered, so there is
 * nothing to revoke. Retained originals are re-read through `requestBlob` at
 * upload time (form/model.ts buildUploadForm).
 */
import { useRef } from 'react';
import { ArrowDown, ArrowUp, Replace, Trash2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { reimbursementMaterialHint } from '@njuredcross/shared/reimbursement-material-rules';
import {
  MATERIAL_TYPE_OPTIONS,
  UPLOAD_LIMIT_HINT,
  acceptedFormats,
  fileSummary,
  materialDisplayName,
  materialExpenseName,
  materialTypeName,
  sectionKind,
  type FormAction,
  type FormState,
  type MaterialEntry,
} from './model';
import type { FieldRegister } from './expenses';

interface MaterialsProps {
  state: FormState;
  typedUploads: boolean;
  supportingFormats: readonly string[];
  dispatch: (action: FormAction) => void;
  register: FieldRegister;
}

interface RowProps {
  entry: MaterialEntry;
  index: number;
  state: FormState;
  typedUploads: boolean;
  supportingFormats: readonly string[];
  dispatch: (action: FormAction) => void;
  register: FieldRegister;
}

function MaterialRow({ entry, index, state, typedUploads, supportingFormats, dispatch, register }: RowProps) {
  const replacement = useRef<HTMLInputElement | null>(null);
  const disabled = state.busy;
  const previous = state.files[index - 1];
  const next = state.files[index + 1];
  const formats = acceptedFormats(entry.kind === 'legacy' ? 'invoice' : entry.kind, supportingFormats);
  const expenseOptions = [
    { value: '', label: entry.kind === 'invoice' ? '请选择支出项目' : '整份申请' },
    ...state.expenses.map((row, rowIndex) => ({ value: row.id, label: `第 ${rowIndex + 1} 项 · ${row.label || '未填写项目'}` })),
  ];
  return (
    <li className="rb-form__file" data-material-kind={entry.kind} data-material-seq={entry.seq}>
      <div className="rb-form__file-main">
        <span className="rb-form__file-name" data-derived-name>
          {materialDisplayName(entry, index, state, typedUploads)}
        </span>
        <small className="t-caption t-muted">
          {entry.retained ? '已保存原件：' : '原文件：'}
          {entry.file.name}
        </small>
        {typedUploads ? (
          <Field
            ref={register(materialExpenseName(entry))}
            label="对应支出项目"
            name={materialExpenseName(entry)}
            value={entry.expenseItemId}
            required={entry.kind === 'invoice'}
            options={expenseOptions}
            searchable={false}
            disabled={disabled}
            onInput={(event) => dispatch({ type: 'material', seq: entry.seq, part: 'expenseItemId', value: event.target.value })}
          />
        ) : null}
        {typedUploads && entry.kind === 'supporting' ? (
          <Field
            ref={register(materialTypeName(entry))}
            label="材料类型"
            name={materialTypeName(entry)}
            value={entry.materialType}
            required
            options={MATERIAL_TYPE_OPTIONS}
            disabled={disabled}
            onInput={(event) => dispatch({ type: 'material', seq: entry.seq, part: 'materialType', value: event.target.value })}
          />
        ) : null}
        {entry.kind === 'invoice' || entry.materialType ? (
          <p className="t-caption t-muted">{reimbursementMaterialHint(entry.kind === 'invoice' ? '发票' : entry.materialType)}</p>
        ) : null}
      </div>
      <div className="rb-form__file-actions">
        <input
          ref={replacement}
          type="file"
          hidden
          accept={formats.map((extension) => `.${extension}`).join(',')}
          onChange={(event) => {
            const input = event.currentTarget;
            const file = input.files?.[0];
            input.value = '';
            if (disabled || !file) return;
            dispatch({ type: 'replaceFile', seq: entry.seq, file, supportingFormats });
          }}
        />
        <Button variant="ghost" size="sm" icon={Replace} disabled={disabled} onClick={() => replacement.current?.click()}>
          替换
        </Button>
        <Button
          variant="ghost"
          size="sm"
          icon={ArrowUp}
          disabled={disabled || previous?.kind !== entry.kind}
          aria-label={`${entry.file.name} 上移`}
          onClick={() => dispatch({ type: 'moveFile', seq: entry.seq, direction: -1 })}
        >
          上移
        </Button>
        <Button
          variant="ghost"
          size="sm"
          icon={ArrowDown}
          disabled={disabled || next?.kind !== entry.kind}
          aria-label={`${entry.file.name} 下移`}
          onClick={() => dispatch({ type: 'moveFile', seq: entry.seq, direction: 1 })}
        >
          下移
        </Button>
        <Button
          variant="ghost"
          size="sm"
          icon={Trash2}
          disabled={disabled}
          aria-label={`移除 ${entry.file.name}`}
          onClick={() => dispatch({ type: 'removeFile', seq: entry.seq })}
        >
          移除
        </Button>
      </div>
    </li>
  );
}

function UploadGroup({
  kind,
  state,
  typedUploads,
  supportingFormats,
  dispatch,
  register,
}: MaterialsProps & { kind: 'invoice' | 'supporting' }) {
  const inputId = `reimbursement-${kind}`;
  const heading = kind === 'invoice' ? (typedUploads ? '发票' : '报销材料') : '补充材料';
  const call = kind === 'invoice' ? (typedUploads ? '选择发票 PDF' : '选择 PDF 材料') : '选择补充材料';
  const description =
    kind === 'invoice'
      ? typedUploads
        ? '发票单独上传，并选择对应支出项目'
        : '支持一次选择多份，可继续添加'
      : '支持 PDF、Word（DOC / DOCX）、JPG、PNG；Word 请下载原件核对';
  const accept = kind === 'invoice' ? '.pdf,application/pdf' : supportingFormats.map((extension) => `.${extension}`).join(',');
  const rows = state.files.map((entry, index) => ({ entry, index })).filter(({ entry }) => sectionKind(entry) === kind);
  return (
    <section className="rb-form__upload-group" data-upload-kind={kind}>
      <h3 className="t-h4 rb-form__upload-title">{heading}</h3>
      <div className="rb-form__upload">
        <input
          id={inputId}
          className="rb-form__file-input"
          type="file"
          accept={accept}
          multiple
          disabled={state.busy}
          onChange={(event) => {
            const input = event.currentTarget;
            const files = Array.from(input.files ?? []);
            input.value = '';
            if (state.busy || !files.length) return;
            dispatch({ type: 'addFiles', files, kind, supportingFormats });
          }}
        />
        <label htmlFor={inputId} className="rb-form__drop">
          <Upload aria-hidden className="rb-form__drop-icon" />
          <b className="rb-form__drop-call">{call}</b>
          <span className="t-secondary t-muted">{description}</span>
        </label>
      </div>
      <ul className="rb-form__files">
        {rows.map(({ entry, index }) => (
          <MaterialRow
            key={entry.seq}
            entry={entry}
            index={index}
            state={state}
            typedUploads={typedUploads}
            supportingFormats={supportingFormats}
            dispatch={dispatch}
            register={register}
          />
        ))}
      </ul>
    </section>
  );
}

export function Materials({ state, typedUploads, supportingFormats, dispatch, register }: MaterialsProps) {
  const shared = { state, typedUploads, supportingFormats, dispatch, register };
  return (
    <>
      <UploadGroup kind="invoice" {...shared} />
      {typedUploads ? <UploadGroup kind="supporting" {...shared} /> : null}
      <p className="t-caption t-muted">{UPLOAD_LIMIT_HINT}</p>
      <p className="t-caption rb-form__summary" aria-live="polite" data-slot="file-summary">
        {fileSummary(state.files, typedUploads)}
      </p>
    </>
  );
}