'use client';

import { forwardRef, useImperativeHandle, useRef, useState, type ReactElement } from 'react';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { assessAgentDraftCandidate, normalizeAgentDraftCandidate } from '@njuredcross/shared/agent-draft-candidate';
import type { AgentDraft, AgentEditorHandle, AgentEditorProps } from './agent-model';

interface WritingField {
  name: string;
  label: string;
  maximum: number;
}

const FIELDS: readonly WritingField[] = [
  { name: 'title', label: '推文标题', maximum: 100 },
  { name: 'lead', label: '开头导语', maximum: 2000 },
  { name: 'body', label: '推文正文', maximum: 20000 },
  { name: 'closing', label: '结尾与行动提示', maximum: 2000 },
  { name: 'sourceNotes', label: '事实来源与待核对事项', maximum: 4000 },
];

const COPY_ORDER = ['title', 'lead', 'body', 'closing'] as const;

const EMPTY: AgentDraft = normalizeAgentDraftCandidate('writing', {});

const text = (value: unknown): string => (value === null || value === undefined ? '' : String(value));

function seedValues(source: AgentDraft): Record<string, string> {
  const values: Record<string, string> = {};
  for (const field of FIELDS) values[field.name] = text(source[field.name]);
  return values;
}

function applyPatch(current: Record<string, string>, patch: AgentDraft): Record<string, string> {
  const next = { ...current };
  for (const field of FIELDS) {
    if (!Object.hasOwn(patch, field.name)) continue;
    next[field.name] = text(patch[field.name]);
  }
  return next;
}

interface WritingPreview {
  snapshot: string;
  draft: AgentDraft;
}

export const AgentWritingEditor = forwardRef<AgentEditorHandle, AgentEditorProps>(function AgentWritingEditor(
  { task, initialDraft = null, onSave },
  ref,
): ReactElement {
  const [seed] = useState(() => seedValues(task.writingDraft || initialDraft || EMPTY));
  const [values, setValues] = useState(seed);
  const [issues, setIssues] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState<WritingPreview | null>(null);
  const controls = useRef(new Map<string, FieldHandle | null>());
  const original = JSON.stringify(seed);
  const saved = task.writingDraft;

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
      result = assessAgentDraftCandidate('writing', values);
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
    setMessage('请核对事实、隐私及素材授权，再保存草稿。');
  };

  const save = () => {
    if (!preview || preview.snapshot !== JSON.stringify(values)) {
      setMessage('请先预览当前正文；修改字段后需要重新预览。');
      return;
    }
    const result = validate();
    if (result) return onSave(result.draft);
  };

  const copySavedDraft = async () => {
    if (JSON.stringify(values) !== original) {
      setMessage('推文有未保存修改，请先预览并保存。');
      return;
    }
    if (!saved) {
      setMessage('请先保存推文草稿。');
      return;
    }
    try {
      const result = assessAgentDraftCandidate('writing', saved);
      if (!result.complete) throw new Error('请补齐并核对推文草稿');
      // 内部核对备注不进入对外正文。
      const body = COPY_ORDER.map((name) => text(result.draft[name])).filter(Boolean).join('\n\n');
      await navigator.clipboard.writeText(body);
      setMessage('已复制正文，不包含内部核对备注。');
    } catch {
      setMessage('复制失败，请检查浏览器剪贴板权限；已保存草稿仍保留。');
    }
  };

  const draft = preview?.draft;

  return (
    <section className="agent-editor stack-6">
      <h2 className="t-h2">推文草稿编辑</h2>
      <p className="t-secondary">
        请填写并核对真实内容。模型方案仍需人工审核，保存草稿或复制正文不会自动向外部渠道发布。
      </p>
      <div className="stack-6">
        {FIELDS.map((field) => (
          <Field
            key={field.name}
            ref={(node) => {
              controls.current.set(field.name, node);
            }}
            name={`agent-writing-${field.name}`}
            label={`推文：${field.label}`}
            value={values[field.name]}
            multiline={field.name !== 'title'}
            rows={field.name === 'body' ? 12 : 4}
            maxLength={field.maximum}
            hint={field.name === 'sourceNotes' ? '仅用于内部核对，不进入预览正文或复制内容。' : ''}
            error={issues[field.name] || null}
            onInput={(event) => {
              const value = event.target.value;
              setValues((current) => ({ ...current, [field.name]: value }));
            }}
          />
        ))}
      </div>
      <p className="t-secondary" role="status" aria-live="polite" aria-label="推文草稿状态">
        {message}
      </p>
      <div className="agent-writing-preview stack-4">
        {preview && draft ? (
          <>
            <h3 className="t-title">推文正文预览</h3>
            <strong>{text(draft.title)}</strong>
            {COPY_ORDER.filter((name) => name !== 'title' && draft[name]).map((name) => (
              <p key={name}>{text(draft[name])}</p>
            ))}
          </>
        ) : null}
      </div>
      <div className="row-4 row-wrap">
        <Button onClick={showPreview}>预览推文正文</Button>
        <Button variant="primary" onClick={save}>
          保存推文草稿
        </Button>
        <Button disabled={!saved} onClick={copySavedDraft}>
          复制已保存正文
        </Button>
      </div>
    </section>
  );
});