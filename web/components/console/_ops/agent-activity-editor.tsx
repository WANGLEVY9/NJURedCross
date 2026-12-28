'use client';

import { forwardRef, useImperativeHandle, useRef, useState, type ReactElement } from 'react';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { ACTIVITY_CENTERS, HALF_HOURS, serviceDuration } from '@njuredcross/shared/activity-management';
import { assessAgentDraftCandidate, normalizeAgentDraftCandidate } from '@njuredcross/shared/agent-draft-candidate';
import type { AgentDraft, AgentEditorHandle, AgentEditorProps } from './agent-model';

interface ActivityField {
  name: string;
  label: string;
  type?: string;
  options?: { value: string; label: string }[];
  multiline?: boolean;
  rows?: number;
  min?: number;
  step?: number | string;
}

const TIME_OPTIONS = [{ value: '', label: '请选择时间' }, ...HALF_HOURS.map((value) => ({ value, label: value }))];

const FIELDS: readonly ActivityField[] = [
  { name: 'name', label: '配置：活动名称' },
  { name: 'category', label: '配置：活动类型 / 专项' },
  {
    name: 'center',
    label: '配置：活动类别',
    options: [{ value: '', label: '未分类（待确认）' }, ...ACTIVITY_CENTERS.map((value) => ({ value, label: value }))],
  },
  {
    name: 'region',
    label: '配置：地区',
    options: [
      { value: '', label: '暂未确定' },
      { value: '南京活动', label: '南京地区' },
      { value: '苏州活动', label: '苏州地区' },
    ],
  },
  { name: 'date', label: '配置：活动日期', type: 'date' },
  { name: 'location', label: '配置：活动地点' },
  { name: 'startTime', label: '配置：开始时间', options: TIME_OPTIONS },
  { name: 'endTime', label: '配置：结束时间', options: TIME_OPTIONS },
  { name: 'capacity', label: '配置：推荐录取名额', type: 'number', min: 1, step: 1 },
  { name: 'registrationLimit', label: '配置：上限名额', type: 'number', min: 1, step: 1 },
  { name: 'trainingHours', label: '配置：培训时长（小时）', type: 'number', min: 0, step: 'any' },
  { name: 'travelHours', label: '配置：交通时长（小时）', type: 'number', min: 0, step: 'any' },
  { name: 'position', label: '配置：报名岗位（选填）' },
  { name: 'content', label: '配置：活动内容', multiline: true, rows: 4 },
  { name: 'work', label: '配置：工作内容', multiline: true, rows: 4 },
];

const NUMERIC_FIELDS = ['capacity', 'registrationLimit', 'trainingHours', 'travelHours'] as const;
const INTEGER_FIELDS = new Set<string>(['capacity', 'registrationLimit']);

// The candidate normaliser deliberately refuses to infer a region, while the
// editor's empty form starts from 南京活动 as the native empty draft does.
const EMPTY: AgentDraft = { ...normalizeAgentDraftCandidate('activity', {}), region: '南京活动' };

const text = (value: unknown): string => (value === null || value === undefined ? '' : String(value));

/** A select whose seed matches no option falls back to its first option, as the DOM does. */
function fieldValue(field: ActivityField, value: unknown): string {
  const raw = text(value);
  if (!field.options) return raw;
  return field.options.some((option) => option.value === raw) ? raw : field.options[0].value;
}

function seedValues(source: AgentDraft): Record<string, string> {
  const values: Record<string, string> = {};
  for (const field of FIELDS) values[field.name] = fieldValue(field, source[field.name]);
  return values;
}

/**
 * The shared normaliser throws on numeric text the native validator only flags
 * (negatives, fractions in an integer field), so out-of-range text collapses to
 * '' and the audit still reports the field instead of losing the whole draft.
 */
function candidateInput(values: Record<string, string>): AgentDraft {
  const input: AgentDraft = { ...values };
  for (const name of NUMERIC_FIELDS) {
    const raw = values[name];
    if (raw.trim() === '') {
      input[name] = '';
      continue;
    }
    const numeric = Number(raw);
    const acceptable =
      Number.isFinite(numeric) &&
      numeric >= 0 &&
      (!INTEGER_FIELDS.has(name) || (Number.isInteger(numeric) && numeric >= 1));
    input[name] = acceptable ? numeric : '';
  }
  return input;
}

function applyPatch(current: Record<string, string>, patch: AgentDraft): Record<string, string> {
  const next = { ...current };
  for (const field of FIELDS) {
    if (!Object.hasOwn(patch, field.name)) continue;
    next[field.name] = fieldValue(field, patch[field.name]);
  }
  return next;
}

interface ActivityPreview {
  snapshot: string;
  draft: AgentDraft;
  serviceHours: number | null;
}

export const AgentActivityEditor = forwardRef<AgentEditorHandle, AgentEditorProps>(function AgentActivityEditor(
  { task, initialDraft = null, onSave },
  ref,
): ReactElement {
  const [seed] = useState(() => seedValues(task.activityDraft || initialDraft || EMPTY));
  const [values, setValues] = useState(seed);
  const [issues, setIssues] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState<ActivityPreview | null>(null);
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
        setMessage('已带入候选内容，请补齐信息、重新预览并保存。');
      },
    }),
    [values, original],
  );

  const validate = () => {
    let result: ReturnType<typeof assessAgentDraftCandidate>;
    try {
      result = assessAgentDraftCandidate('activity', candidateInput(values));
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
    setPreview({
      snapshot: JSON.stringify(values),
      draft: result.draft,
      serviceHours: serviceDuration(text(result.draft.startTime), text(result.draft.endTime)),
    });
    setMessage('请核对预览，再保存到助手任务。');
  };

  const save = () => {
    if (!preview || preview.snapshot !== JSON.stringify(values)) {
      setMessage('请先预览当前配置；修改字段后需要重新预览。');
      return;
    }
    const result = validate();
    if (result) return onSave(result.draft);
  };

  const draft = preview?.draft;

  return (
    <section className="agent-editor stack-6">
      <h2 className="t-h2">活动配置表单</h2>
      <p className="t-secondary">
        请填写真实信息。保存仅更新助手任务，负责人、审批和发布仍由活动管理流程处理。
      </p>
      <div className="agent-config-grid">
        {FIELDS.map((field) => (
          <Field
            key={field.name}
            ref={(node) => {
              controls.current.set(field.name, node);
            }}
            name={`agent-activity-${field.name}`}
            label={field.label}
            type={field.type}
            value={values[field.name]}
            options={field.options}
            multiline={field.multiline}
            rows={field.rows}
            min={field.min}
            step={field.step}
            maxLength={500}
            error={issues[field.name] || null}
            onInput={(event) => {
              const value = event.target.value;
              setValues((current) => ({ ...current, [field.name]: value }));
            }}
          />
        ))}
      </div>
      <p className="t-secondary" role="status" aria-label="活动配置状态">
        {message}
      </p>
      <div className="stack-4">
        {preview && draft ? (
          <>
            <h3 className="t-title">活动配置预览</h3>
            <p>{text(draft.name)}</p>
            <p>{`${text(draft.date)} ${text(draft.startTime)}—${text(draft.endTime)} · ${text(draft.location)}`}</p>
            <p>{`${text(draft.region)} · ${text(draft.center) || '未分类'} · ${text(draft.category)}`}</p>
            <p>{`推荐录取 ${text(draft.capacity)} 人，上限 ${text(draft.registrationLimit)} 人`}</p>
            <p>{`服务 ${preview.serviceHours} 小时；培训 ${text(draft.trainingHours)} 小时；交通 ${text(draft.travelHours)} 小时`}</p>
            <p>{`岗位：${text(draft.position) || '未填写'}`}</p>
            <p>{`活动内容：${text(draft.content)}`}</p>
            <p>{`工作内容：${text(draft.work)}`}</p>
          </>
        ) : null}
      </div>
      <div className="row-4 row-wrap">
        <Button onClick={showPreview}>预览活动配置</Button>
        <Button variant="primary" onClick={save}>
          保存活动配置
        </Button>
      </div>
    </section>
  );
});