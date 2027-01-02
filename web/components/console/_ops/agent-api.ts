'use client';

/**
 * AI 助手任务端点 — port of `public/app/console/agent-api.js` (14 endpoints).
 *
 * Every call goes through `lib/api.request`, which already reports the single
 * `api` timing record; nothing here wraps it in another phase. Every write carries
 * the task `version` (optimistic lock) exactly as native does — a conflict is the
 * server's answer, never something the client infers.
 */
import { request } from '@/lib/api';
import type { AgentDraft, AgentMode } from './agent-model';

const ROOT = '/api/console/agent/tasks';

/** agent-api.js:5-10 — an empty id is a client-side error, not a request. */
function taskPath(id: string): string {
  if (typeof id !== 'string' || !id.trim()) {
    throw new Error('缺少任务编号');
  }
  return `${ROOT}/${encodeURIComponent(id)}`;
}

export type AgentTaskType = 'workflow' | 'conversation';

export type AgentStepStatus = 'pending' | 'ready' | 'confirmed';

export type AgentProvider = 'mock' | 'deepseek' | 'compatible';

export interface AgentStepOutput {
  title: string;
  summary: string;
  items: string[];
  draft?: AgentDraft | null;
}

export interface AgentTaskStep {
  id: string;
  label: string;
  status: AgentStepStatus;
  output: AgentStepOutput | null;
  /** The candidate panel prefers the step's own provider over the task's. */
  provider?: AgentProvider;
}

export interface AgentMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  kind?: string;
}

export interface AgentBusinessContextItem {
  title: string;
  detail: string;
  source: string;
}

export interface AgentBusinessContext {
  items: AgentBusinessContextItem[];
  unavailable: string[];
  truncated: boolean;
  note: string;
  checkedAt: string;
}

export interface AgentUnderstanding {
  summary: string;
  draft: AgentDraft;
}

/** agent-draft-revision.js:130-139 — the exact key set the server must return. */
export interface AgentDraftRevisionProposal {
  id: string;
  instruction: string;
  createdAt: string;
  provider: AgentProvider;
  simulated: boolean;
  fields: string[];
  draft: AgentDraft;
  baseDraft: AgentDraft;
}

/**
 * Both task types share one record: native branches on `taskType`, and the
 * workflow-only (`steps`) and conversation-only (`messages`/`understanding`/
 * `output`) fields are simply absent on the other branch.
 */
export interface AgentTaskRecord {
  id: string;
  mode: AgentMode;
  brief: string;
  version: number;
  taskType?: AgentTaskType;
  status: string;
  provider?: AgentProvider;
  createdAt: string;
  updatedAt: string;
  steps?: AgentTaskStep[];
  messages?: AgentMessage[];
  understanding?: AgentUnderstanding | null;
  confirmedDraft?: AgentDraft | null;
  output?: AgentStepOutput | null;
  businessContext?: AgentBusinessContext | null;
  activityDraft?: AgentDraft | null;
  writingDraft?: AgentDraft | null;
  designDraft?: AgentDraft | null;
  draftRevisionProposal?: AgentDraftRevisionProposal | null;
}

export interface AgentTaskPayload {
  task: AgentTaskRecord;
}

export interface AgentHistoryEntry {
  id: string;
  mode: AgentMode;
  brief: string;
  status: string;
  version: number;
  updatedAt: string;
}

export interface AgentHistoryPayload {
  tasks: AgentHistoryEntry[];
}

export interface AgentStatusPayload {
  provider: AgentProvider;
  simulated: boolean;
}

export interface AgentDeletePayload {
  deletedId: string;
}

export interface AgentStepOutputInput {
  title: string;
  summary: string;
  items: string[];
  draft?: AgentDraft;
}

export const agentApi = {
  createConversation({ mode, brief }: { mode: AgentMode; brief: string }): Promise<AgentTaskPayload> {
    return request<AgentTaskPayload>(ROOT, {
      method: 'POST',
      body: { taskType: 'conversation', mode, brief },
    });
  },

  generateConversation({
    id,
    version,
    instruction = '',
  }: {
    id: string;
    version: number;
    instruction?: string;
  }): Promise<AgentTaskPayload> {
    return request<AgentTaskPayload>(`${taskPath(id)}/conversation-generate`, {
      method: 'POST',
      body: { version, instruction },
    });
  },

  confirmConversation({ id, version, draft }: { id: string; version: number; draft: AgentDraft }): Promise<AgentTaskPayload> {
    return request<AgentTaskPayload>(`${taskPath(id)}/conversation-confirm`, {
      method: 'POST',
      body: { version, draft },
    });
  },

  proposeDraftRevision({
    id,
    version,
    fields,
    instruction,
  }: {
    id: string;
    version: number;
    fields: string[];
    instruction: string;
  }): Promise<AgentTaskPayload> {
    return request<AgentTaskPayload>(`${taskPath(id)}/revise-draft`, {
      method: 'POST',
      body: { version, fields, instruction },
    });
  },

  status(): Promise<AgentStatusPayload> {
    return request<AgentStatusPayload>('/api/console/agent/status');
  },

  saveDesignDraft({ id, version, draft }: { id: string; version: number; draft: AgentDraft }): Promise<AgentTaskPayload> {
    return request<AgentTaskPayload>(`${taskPath(id)}/design-draft`, {
      method: 'POST',
      body: { version, draft },
    });
  },

  saveWritingDraft({ id, version, draft }: { id: string; version: number; draft: AgentDraft }): Promise<AgentTaskPayload> {
    return request<AgentTaskPayload>(`${taskPath(id)}/writing-draft`, {
      method: 'POST',
      body: { version, draft },
    });
  },

  saveActivityDraft({ id, version, draft }: { id: string; version: number; draft: AgentDraft }): Promise<AgentTaskPayload> {
    return request<AgentTaskPayload>(`${taskPath(id)}/activity-draft`, {
      method: 'POST',
      body: { version, draft },
    });
  },

  remove({ id, version }: { id: string; version: number }): Promise<AgentDeletePayload> {
    return request<AgentDeletePayload>(`${taskPath(id)}/delete`, {
      method: 'POST',
      body: { version },
    });
  },

  history(): Promise<AgentHistoryPayload> {
    return request<AgentHistoryPayload>('/api/console/agent/history');
  },

  create({ mode, brief }: { mode: AgentMode; brief: string }): Promise<AgentTaskPayload> {
    return request<AgentTaskPayload>(ROOT, {
      method: 'POST',
      body: { mode, brief },
    });
  },

  get(id: string, signal?: AbortSignal): Promise<AgentTaskPayload> {
    return request<AgentTaskPayload>(taskPath(id), { signal });
  },

  generate({
    id,
    version,
    instruction = '',
  }: {
    id: string;
    version: number;
    instruction?: string;
  }): Promise<AgentTaskPayload> {
    return request<AgentTaskPayload>(`${taskPath(id)}/generate`, {
      method: 'POST',
      body: { version, instruction },
    });
  },

  revise({
    id,
    version,
    stepId,
    output,
  }: {
    id: string;
    version: number;
    stepId: string;
    output: AgentStepOutputInput;
  }): Promise<AgentTaskPayload> {
    return request<AgentTaskPayload>(`${taskPath(id)}/revise`, {
      method: 'POST',
      body: { version, stepId, output },
    });
  },

  confirm({ id, version, stepId }: { id: string; version: number; stepId: string }): Promise<AgentTaskPayload> {
    return request<AgentTaskPayload>(`${taskPath(id)}/confirm`, {
      method: 'POST',
      body: { version, stepId },
    });
  },
};