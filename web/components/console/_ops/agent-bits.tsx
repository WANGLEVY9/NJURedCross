'use client';

/**
 * Shared pieces for the AI 助手任务 page.
 *
 * Two groups live here:
 *  - display vocabulary ported from `console/agent-candidate-panel.js`
 *    (`agentDraftFieldLabel` / `displayValue`), which the conversation view and
 *    both draft panels all need;
 *  - the pure revision algebra from `shared/agent-draft-revision.js`. That module
 *    has no `@njuredcross/shared` forward yet, so the four functions the page
 *    actually calls are ported verbatim on top of the forwarded
 *    `normalizeAgentDraftCandidate` / `assessAgentDraftCandidate`.
 */
import type { ReactNode } from 'react';
import {
  AGENT_DRAFT_STEPS,
  assessAgentDraftCandidate,
  normalizeAgentDraftCandidate,
} from '@njuredcross/shared/agent-draft-candidate';
import type { AgentDraft, AgentEditorHandle, AgentMode } from './agent-model';
import type { AgentDraftRevisionProposal, AgentTaskRecord } from './agent-api';

/* ---- Field vocabulary (agent-candidate-panel.js:11-48) -------------------- */

const ACTIVITY_LABELS: Record<string, string> = {
  name: '活动名称',
  category: '活动类型',
  center: '活动类别',
  region: '地区',
  date: '活动日期',
  startTime: '开始时间',
  endTime: '结束时间',
  location: '地点',
  position: '岗位',
  capacity: '推荐录取名额',
  registrationLimit: '上限名额',
  trainingHours: '培训时长',
  travelHours: '交通时长',
  content: '活动内容',
  work: '工作内容',
};

/** shared/agent-writing-draft.js:1-7 — labels only; the schema stays forwarded. */
const WRITING_LABELS: Record<string, string> = {
  title: '推文标题',
  lead: '开头导语',
  body: '推文正文',
  closing: '结尾与行动提示',
  sourceNotes: '事实来源与待核对事项',
};

/** shared/agent-design-draft.js:1-10. */
const DESIGN_LABELS: Record<string, string> = {
  title: '方案标题',
  audience: '目标读者',
  headline: '预览主标题',
  introduction: '预览导语',
  body: '预览正文',
  footer: '预览页尾',
  imageNotes: '配图与素材建议',
  reviewNotes: '内部核对事项',
};

const PALETTE_LABELS: Record<string, string> = {
  rose: '柔和玫瑰',
  green: '沉稳青绿',
  blue: '清爽蓝灰',
};

const LAYOUT_LABELS: Record<string, string> = {
  editorial: '图文阅读',
  announcement: '活动通知',
};

export function agentDraftFieldLabel(mode: AgentMode, name: string): string {
  if (mode === 'activity') return ACTIVITY_LABELS[name] || name;
  if (mode === 'writing') return WRITING_LABELS[name] || name;
  if (name === 'palette') return '配色方案';
  if (name === 'layout') return '版式方案';
  return DESIGN_LABELS[name] || name;
}

export function agentDraftDisplayValue(name: string, value: unknown): string {
  if (value === '' || value === null || value === undefined) return '未填写';
  if (name === 'palette') return PALETTE_LABELS[String(value)] || String(value);
  if (name === 'layout') return LAYOUT_LABELS[String(value)] || String(value);
  return String(value);
}

/** agent.js:959-967 — history rows use their own status vocabulary. */
export function agentHistoryStatusLabel(status: string): string {
  if (status === 'result_ready') return '方案已生成';
  if (status === 'draft_ready') return '草稿已完成';
  if (status === 'awaiting_confirmation') return '等待确认';
  if (status === 'ready') return '需求已确认';
  return '待继续';
}

/** agent.js:308-312. */
export function agentSourceLabel(provider?: string): string {
  if (provider === 'mock') return '模拟模板';
  if (provider === 'deepseek') return 'DeepSeek';
  return '兼容模型';
}

/* ---- Revision algebra (shared/agent-draft-revision.js) -------------------- */

export const AGENT_SAVED_DRAFT_KEYS = {
  activity: 'activityDraft',
  writing: 'writingDraft',
  design: 'designDraft',
} as const;

export function validateAgentRevisionFields(mode: AgentMode, fields: unknown): string[] {
  const allowed = Object.keys(normalizeAgentDraftCandidate(mode, {}));
  const list = fields as unknown[];

  if (
    !Array.isArray(list) ||
    list.length === 0 ||
    list.length > 16 ||
    new Set(list).size !== list.length ||
    list.some((name) => typeof name !== 'string' || !allowed.includes(name))
  ) {
    throw new Error('请选择有效且不重复的修改字段');
  }

  return [...(list as string[])];
}

export function savedAgentDraft(task: AgentTaskRecord): AgentDraft {
  if (!Object.hasOwn(AGENT_SAVED_DRAFT_KEYS, task?.mode)) {
    throw new Error('不支持的草稿类型');
  }

  const step = task.steps?.find((item) => item.id === AGENT_DRAFT_STEPS[task.mode]);
  const saved = task[AGENT_SAVED_DRAFT_KEYS[task.mode]];

  if (step?.status !== 'confirmed' || !saved) {
    throw new Error('请先确认对应步骤并保存草稿');
  }

  // 活动保存记录含自动计算的时长和时段，修改请求只使用可编辑字段。
  const allowed = Object.keys(normalizeAgentDraftCandidate(task.mode, {}));
  const editable = Object.fromEntries(
    allowed.filter((name) => Object.hasOwn(saved, name)).map((name) => [name, saved[name]]),
  );

  return normalizeAgentDraftCandidate(task.mode, editable);
}

export interface AgentDraftChange {
  name: string;
  before: unknown;
  after: unknown;
}

export interface AgentDraftRevisionAnalysis {
  fields: string[];
  baseDraft: AgentDraft;
  draft: AgentDraft;
  complete: boolean;
  issues: Record<string, string>;
  changes: AgentDraftChange[];
}

export function buildAgentDraftRevision(
  task: AgentTaskRecord,
  { fields, candidate }: { fields: unknown; candidate: unknown },
): AgentDraftRevisionAnalysis {
  const selected = validateAgentRevisionFields(task.mode, fields);
  const baseDraft = savedAgentDraft(task);
  const proposed = normalizeAgentDraftCandidate(task.mode, candidate);

  const merged = structuredClone(baseDraft);
  for (const name of selected) {
    merged[name] = proposed[name];
  }

  const assessed = assessAgentDraftCandidate(task.mode, merged);

  return {
    fields: selected,
    baseDraft,
    draft: assessed.draft,
    complete: assessed.complete,
    issues: assessed.issues,
    changes: selected
      .filter((name) => String(baseDraft[name]) !== String(assessed.draft[name]))
      .map((name) => ({ name, before: baseDraft[name], after: assessed.draft[name] })),
  };
}

export function validateAgentDraftRevisionProposal(task: AgentTaskRecord, input: unknown): AgentDraftRevisionProposal {
  const expectedKeys = ['baseDraft', 'createdAt', 'draft', 'fields', 'id', 'instruction', 'provider', 'simulated'];
  const proposal = input as Record<string, unknown> | null;

  if (
    !proposal ||
    typeof proposal !== 'object' ||
    Array.isArray(proposal) ||
    JSON.stringify(Object.keys(proposal).sort()) !== JSON.stringify(expectedKeys) ||
    typeof proposal.id !== 'string' ||
    !proposal.id.trim() ||
    proposal.id.length > 120 ||
    typeof proposal.instruction !== 'string' ||
    !proposal.instruction.trim() ||
    proposal.instruction !== proposal.instruction.trim() ||
    proposal.instruction.length > 2000 ||
    typeof proposal.createdAt !== 'string' ||
    !Number.isFinite(Date.parse(proposal.createdAt)) ||
    !['mock', 'deepseek', 'compatible'].includes(proposal.provider as string) ||
    proposal.simulated !== (proposal.provider === 'mock')
  ) {
    throw new Error('草稿修改提案格式不正确');
  }

  const expected = buildAgentDraftRevision(task, { fields: proposal.fields, candidate: proposal.draft });

  function equalFields(actual: unknown, normalized: AgentDraft): boolean {
    if (!actual || typeof actual !== 'object' || Array.isArray(actual)) return false;
    const record = actual as Record<string, unknown>;
    const keys = Object.keys(normalized).sort();
    return (
      JSON.stringify(Object.keys(record).sort()) === JSON.stringify(keys) &&
      keys.every((name) => record[name] === normalized[name])
    );
  }

  if (!equalFields(proposal.baseDraft, expected.baseDraft) || !equalFields(proposal.draft, expected.draft)) {
    throw new Error('修改提案与当前已保存草稿不一致');
  }

  return structuredClone(proposal) as unknown as AgentDraftRevisionProposal;
}

/* ---- Editor seam ---------------------------------------------------------- */

/**
 * The frozen seam only promises `isDirty()`. Native's candidate/revision panels
 * also read and patch the editor (`readDraft` / `applyDraft`), so the panels
 * feature-detect those two optional members instead of assuming them: when an
 * editor does not expose them the adopt action explains itself rather than
 * silently doing nothing.
 */
export interface AgentDraftEditorHandle extends AgentEditorHandle {
  readDraft?: () => AgentDraft;
  applyDraft?: (patch: AgentDraft) => void;
}

export function editorDraft(handle: AgentDraftEditorHandle | null): AgentDraft | null {
  if (!handle?.readDraft) return null;
  return handle.readDraft();
}

/* ---- Small shared render pieces ------------------------------------------- */

/** agent.js:41-48 — one polite status line per card, hidden while empty. */
export function AgentFeedback({ text, label }: { text: string; label?: string }) {
  return (
    <p className="agent-feedback t-secondary" role="status" aria-live="polite" aria-label={label}>
      {text}
    </p>
  );
}

/** The before/after row both adopt confirmations list (agent-candidate-panel.js:97-103). */
export function AgentChangeRow({
  label,
  beforeLabel,
  before,
  afterLabel,
  after,
}: {
  label: string;
  beforeLabel: string;
  before: string;
  afterLabel: string;
  after: string;
}) {
  return (
    <div className="agent-candidate-change stack-2">
      <strong>{label}</strong>
      <p>{`${beforeLabel}：${before}`}</p>
      <p>{`${afterLabel}：${after}`}</p>
    </div>
  );
}

export function AgentCard({
  title,
  children,
  className,
  actions,
}: {
  title?: string;
  children: ReactNode;
  className?: string;
  actions?: ReactNode;
}) {
  return (
    <section className={className ? `agent-card stack-6 ${className}` : 'agent-card stack-6'}>
      {title && actions ? (
        <div className="row-4 row-wrap row-between">
          <h2 className="t-h2">{title}</h2>
          {actions}
        </div>
      ) : title ? (
        <h2 className="t-h2">{title}</h2>
      ) : (
        actions
      )}
      {children}
    </section>
  );
}