'use client';

import { forwardRef, useImperativeHandle, useRef, useState, type ReactElement } from 'react';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { assessAgentDraftCandidate, normalizeAgentDraftCandidate } from '@njuredcross/shared/agent-draft-candidate';
import type { AgentDraft, AgentEditorHandle, AgentEditorProps } from './agent-model';

const PALETTES = [
  { value: 'rose', label: '柔和玫瑰' },
  { value: 'green', label: '沉稳青绿' },
  { value: 'blue', label: '清爽蓝灰' },
];

const LAYOUTS = [
  { value: 'editorial', label: '图文阅读' },
  { value: 'announcement', label: '活动通知' },
];

interface DesignField {
  name: string;
  label: string;
  maximum?: number;
  options?: { value: string; label: string }[];
}

const FIELDS: readonly DesignField[] = [
  { name: 'palette', label: '美编：配色方案', options: PALETTES },
  { name: 'layout', label: '美编：版式方案', options: LAYOUTS },
  { name: 'title', label: '美编：方案标题', maximum: 100 },
  { name: 'audience', label: '美编：目标读者', maximum: 500 },
  { name: 'headline', label: '美编：预览主标题', maximum: 100 },
  { name: 'introduction', label: '美编：预览导语', maximum: 2000 },
  { name: 'body', label: '美编：预览正文', maximum: 10000 },
  { name: 'footer', label: '美编：预览页尾', maximum: 1000 },
  { name: 'imageNotes', label: '美编：配图与素材建议', maximum: 4000 },
  { name: 'reviewNotes', label: '美编：内部核对事项', maximum: 4000 },
];

const SINGLE_LINE = new Set(['title', 'audience', 'headline']);
const INTERNAL_NOTES = new Set(['imageNotes', 'reviewNotes']);

const EMPTY: AgentDraft = normalizeAgentDraftCandidate('design', {});

const text = (value: unknown): string => (value === null || value === undefined ? '' : String(value));

/** A select whose seed matches no option falls back to its first option, as the DOM does. */
function fieldValue(field: DesignField, value: unknown): string {
  const raw = text(value);
  if (!field.options) return raw;
  return field.options.some((option) => option.value === raw) ? raw : field.options[0].value;
}

function seedValues(source: AgentDraft): Record<string, string> {
  const values: Record<string, string> = {};
  for (const field of FIELDS) values[field.name] = fieldValue(field, source[field.name]);
  return values;
}

function applyPatch(current: Record<string, string>, patch: AgentDraft): Record<string, string> {
  const next = { ...current };
  for (const field of FIELDS) {
    if (!Object.hasOwn(patch, field.name)) continue;
    next[field.name] = fieldValue(field, patch[field.name]);
  }
  return next;
}

interface DesignPreview {
  snapshot: string;
  draft: AgentDraft;
}

export const AgentDesignEditor = forwardRef<AgentEditorHandle, AgentEditorProps>(function AgentDesignEditor(
  { task, initialDraft = null, onSave },
  ref,
): ReactElement {
  const [seed] = useState(() => seedValues(task.designDraft || initialDraft || EMPTY));
  const [values, setValues] = useState(seed);
  const [issues, setIssues] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState<DesignPreview | null>(null);
  const controls = useRef(new Map<string, FieldHandle | null>());
  const original = JSON.stringify(seed);

  useImperativeHandle(
    ref,
    () => ({
      isDirty: () => JSON.stringify(values) !== original,
      readDraft: () => ({ ...values }),
      applyDraft: (patch: AgentDraft) => {
        const names = FIELDS.filter((field) => Object.hasOwn(patch, field.name)).map((field) => field.name);
        setValues((current) => applyPatch(current, patch));
        setIssues((current) => {
          const next = { ...current };
          for (const name of names) delete next[name];
          return next;
        });
        setPreview(null);
        setMessage('已带入候选内容，请核对、重新预览并保存。');
      },
    }),
    [values, original],
  );

  const validate = () => {
    let result: ReturnType<typeof assessAgentDraftCandidate>;
    try {
      result = assessAgentDraftCandidate('design', values);
    } catch {
      setIssues({});
      setMessage('草稿内容格式不正确，请检查填写内容。');
      return null;
    }

    setIssues(result.issues);
    if (!result.complete) {
      setMessage('请修正标出的字段后再预览。');
      const first = FIELDS.find((field) => result.issues[field.name]);
      if (first) controls.current.get(first.name)?.focus();
      return null;
    }
    return result;
  };

  const showPreview = () => {
    setPreview(null);
    const result = validate();
    if (!result) return;
    setPreview({ snapshot: JSON.stringify(values), draft: result.draft });
    setMessage('请核对内容与素材建议，修改后需重新预览再保存。');
  };

  const save = () => {
    if (!preview || preview.snapshot !== JSON.stringify(values)) {
      setMessage('请先预览当前方案；修改内容或样式后需要重新预览。');
      return;
    }
    const result = validate();
    if (result) return onSave(result.draft);
  };

  const draft = preview?.draft;

  return (
    <section className="agent-editor stack-6">
      <h2 className="t-h2">美编方案编辑</h2>
      <p className="t-secondary">
        使用固定布局展示文字和配图位置。当前不分析图片、不生成图片，也不向外部渠道发布。
      </p>
      <div className="agent-design-workspace">
        <div className="stack-6">
          {FIELDS.map((field) => (
            <Field
              key={field.name}
              ref={(node) => {
                controls.current.set(field.name, node);
              }}
              name={`agent-design-${field.name}`}
              label={field.label}
              value={values[field.name]}
              options={field.options}
              multiline={!field.options && !SINGLE_LINE.has(field.name)}
              rows={field.name === 'body' ? 8 : 3}
              maxLength={field.maximum}
              hint={INTERNAL_NOTES.has(field.name) ? '保存在方案中，不进入对外版式预览。' : ''}
              error={issues[field.name] || null}
              onInput={(event) => {
                const value = event.target.value;
                setValues((current) => ({ ...current, [field.name]: value }));
              }}
            />
          ))}
        </div>
        <aside className="agent-design-preview-wrap stack-4">
          <h3 className="t-title">版式预览</h3>
          <article
            className="agent-design-preview"
            aria-label="美编版式预览"
            data-palette={draft ? text(draft.palette) : undefined}
            data-layout={draft ? text(draft.layout) : undefined}
          >
            {preview && draft ? (
              <>
                <header className="agent-design-cover">
                  <p className="agent-design-kicker">图文版式示意</p>
                  <h3>{text(draft.headline)}</h3>
                  {draft.introduction ? <p>{text(draft.introduction)}</p> : null}
                </header>
                <div className="agent-design-image-placeholder">
                  配图位置示意 · 请另行选择已获授权的素材
                </div>
                <div className="agent-design-body">
                  <p>{text(draft.body)}</p>
                </div>
                {draft.footer ? (
                  <footer className="agent-design-footer">
                    <p>{text(draft.footer)}</p>
                  </footer>
                ) : null}
              </>
            ) : (
              <p className="agent-design-placeholder">填写内容后点击“预览美编方案”。</p>
            )}
          </article>
        </aside>
      </div>
      <p className="t-secondary" role="status" aria-live="polite" aria-label="美编方案状态">
        {message}
      </p>
      <div className="row-4 row-wrap">
        <Button onClick={showPreview}>预览美编方案</Button>
        <Button variant="primary" onClick={save}>
          保存美编方案
        </Button>
      </div>
    </section>
  );
});