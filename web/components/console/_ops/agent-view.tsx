'use client';

/**
 * 工作助手 — port of `public/app/console/pages/agent.js` (1081 lines).
 *
 * Two task types share one page: `conversation` (transcript + 确认需求 card) and
 * `workflow` (step machine + per-step output editor). Native keeps a single
 * mutable `task` and re-renders the whole slot after every write; here the slot
 * is keyed by `id:version` so each accepted payload remounts the same way, and
 * every dirty predicate is read from a ref inside a handler — never in render.
 *
 * `perform` is the single write funnel: it enforces the unsaved-editor guards,
 * offers to discard an unsubmitted revision request, carries the task `version`
 * for the optimistic lock, and re-points `?task=` at the accepted task.
 */
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AGENT_FLOWS, type AgentFlow } from '@njuredcross/shared/agent-workflow';
import { AGENT_DRAFT_STEPS } from '@njuredcross/shared/agent-draft-candidate';
import { fullDateTime } from '@njuredcross/shared/format';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Field, type FieldHandle } from '@/components/ui/field';
import { PageHead } from '@/components/ui/panel';
import { SkeletonRows } from '@/components/ui/skeleton';
import { useAsyncRegion } from '@/components/ui/async-region';
import { confirmAction } from '@/components/ui/overlay';
import { useConsoleLeaveGuard } from '@/components/console/chrome';
import { ApiError, type ErrorLike } from '@/lib/api';
import { hasPermission } from '@/lib/console-access';
import { AgentActivityEditor } from './agent-activity-editor';
import { AgentWritingEditor } from './agent-writing-editor';
import { AgentDesignEditor } from './agent-design-editor';
import {
  agentApi,
  type AgentHistoryEntry,
  type AgentHistoryPayload,
  type AgentStepOutputInput,
  type AgentTaskPayload,
  type AgentTaskRecord,
} from './agent-api';
import type { AgentDraft, AgentMode } from './agent-model';
import {
  AgentCard,
  AgentFeedback,
  agentHistoryStatusLabel,
  agentSourceLabel,
  type AgentDraftEditorHandle,
} from './agent-bits';
import { AgentConversationView, type AgentConversationHandle } from './agent-conversation';
import { AgentCandidatePanel } from './agent-candidate-panel';
import { AgentRevisionPanel, type AgentRevisionHandle } from './agent-revision-panel';
import { OpsRegion, useOpsGo, useOpsPaint } from './ops-bits';

/** agent.js:146-165 — the per-mode editor seam, save endpoint and guard flag. */
const EDITOR_DEFS = {
  activity: {
    save: agentApi.saveActivityDraft,
    flag: 'allowActivityChanges',
    label: '编辑活动配置（可选）',
  },
  writing: {
    save: agentApi.saveWritingDraft,
    flag: 'allowWritingChanges',
    label: '编辑推文草稿（可选）',
  },
  design: {
    save: agentApi.saveDesignDraft,
    flag: 'allowDesignChanges',
    label: '编辑美编方案（可选）',
  },
} as const;

interface PerformOptions {
  generateAfter?: { step: 'create'; mode: AgentMode } | { step: 'confirm'; id: string; version: number };
  allowActivityChanges?: boolean;
  allowWritingChanges?: boolean;
  allowDesignChanges?: boolean;
  allowRevisionInput?: boolean;
  keepConversationInput?: boolean;
}

/** core/router.js:213-224 — replaceState, never a new history entry. */
function patchAgentQuery(patch: Record<string, string | null>): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(patch)) {
    if (value === null || value === '') url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  window.history.replaceState(window.history.state, '', url.pathname + (url.search || ''));
}

/**
 * A write with no status or a 5xx may still have landed. Native reports every
 * failure as "处理失败"; the uncertain case must not claim the task is unchanged.
 */
function failureMessage(error: unknown, fallback: string): string {
  const status = error instanceof ApiError ? error.status : 0;
  if (!status || status >= 500) return '操作结果无法确认，请刷新任务后核对。';
  return error instanceof Error ? error.message : fallback;
}

export function AgentView() {
  useOpsPaint();
  const go = useOpsGo();

  const availableModes = (Object.entries(AGENT_FLOWS) as [AgentMode, AgentFlow][]).filter(([, flow]) =>
    hasPermission(flow.scope),
  );
  const modeOptions = availableModes.map(([value, flow]) => ({ value, label: flow.label }));

  const [task, setTask] = useState<AgentTaskRecord | null>(null);
  const [taskError, setTaskError] = useState<ErrorLike | null>(null);
  const [deepLinkId, setDeepLinkId] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [brief, setBrief] = useState('');
  const [mode, setMode] = useState<AgentMode | ''>(() => availableModes[0]?.[0] ?? '');
  const [instruction, setInstruction] = useState('');
  const [output, setOutput] = useState<AgentStepOutputInput | null>(null);
  const [outputOriginal, setOutputOriginal] = useState('');
  const [editorOpenFor, setEditorOpenFor] = useState<string | null>(null);
  const [modelStatus, setModelStatus] = useState<{ provider: string; simulated: boolean } | null>(null);
  const [modelHeading, setModelHeading] = useState('正在读取模型模式…');
  const [modelDescription, setModelDescription] = useState('请稍候，确认服务器配置后即可创建任务。');

  const historyRegion = useAsyncRegion<AgentHistoryPayload>({ load: () => agentApi.history() });
  const { reload: reloadHistory } = historyRegion;

  const disposed = useRef(false);
  const busyRef = useRef(false);
  const taskRef = useRef<AgentTaskRecord | null>(null);
  const modelStatusRef = useRef(modelStatus);
  const inputRef = useRef({ brief: '', instruction: '', output: null as AgentStepOutputInput | null, outputOriginal: '' });
  const confirmingRevision = useRef(false);
  const confirmingDeletion = useRef(false);
  const modelStatusRequest = useRef(0);
  const briefField = useRef<FieldHandle>(null);
  const editorRef = useRef<AgentDraftEditorHandle>(null);
  const conversationRef = useRef<AgentConversationHandle>(null);
  const revisionRef = useRef<AgentRevisionHandle>(null);

  useEffect(() => {
    disposed.current = false;
    return () => {
      disposed.current = true;
    };
  }, []);

  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);
  useEffect(() => {
    taskRef.current = task;
  }, [task]);
  useEffect(() => {
    modelStatusRef.current = modelStatus;
  }, [modelStatus]);
  useEffect(() => {
    inputRef.current = { brief, instruction, output, outputOriginal };
  }, [brief, instruction, output, outputOriginal]);

  const hasOutputChanges = useCallback(() => {
    const current = inputRef.current;
    return current.output !== null && JSON.stringify(current.output) !== current.outputOriginal;
  }, []);

  const hasRevisionInput = useCallback(
    () => Boolean(conversationRef.current?.isDirty() || revisionRef.current?.hasInput()),
    [],
  );

  const hasUnsavedInput = useCallback(() => {
    const current = taskRef.current;
    const value = inputRef.current.brief.trim();
    const unsavedBrief =
      current?.taskType === 'conversation' ? value !== '' : value !== '' && value !== current?.brief;
    return (
      unsavedBrief ||
      hasOutputChanges() ||
      Boolean(editorRef.current?.isDirty()) ||
      hasRevisionInput() ||
      Boolean(inputRef.current.instruction.trim())
    );
  }, [hasOutputChanges, hasRevisionInput]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!busyRef.current && !hasUnsavedInput()) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasUnsavedInput]);

  /** agent.js:574-649 — the write funnel, including the discard-revision prompt. */
  const applyTask = useCallback(
    (payload: AgentTaskPayload, options: { keepConversationInput?: boolean; submittedInput?: string } = {}) => {
      const next = payload.task;
      setTask(next);
      setTaskError(null);
      setBrief(
        next.taskType === 'conversation' ? (options.keepConversationInput ? (options.submittedInput ?? '') : '') : next.brief,
      );
      setMode(next.mode);
      patchAgentQuery({ task: next.id });

      const steps = next.taskType === 'conversation' ? [] : (next.steps ?? []);
      const active = steps.find((step) => step.status !== 'confirmed') ?? null;
      if (active?.output) {
        const value: AgentStepOutputInput = {
          title: active.output.title,
          summary: active.output.summary,
          items: [...active.output.items],
          ...(active.output.draft ? { draft: structuredClone(active.output.draft) } : {}),
        };
        setOutput(value);
        setOutputOriginal(JSON.stringify(value));
      } else {
        setOutput(null);
        setOutputOriginal('');
      }
      setInstruction('');
      setFeedback('任务已更新。');
      void reloadHistory();
    },
    [reloadHistory],
  );

  const perform = useCallback(
    async (
      action: () => Promise<AgentTaskPayload>,
      options: PerformOptions = {},
    ): Promise<AgentTaskPayload | undefined> => {
      if (busyRef.current || disposed.current) return undefined;

      const editorDirty = Boolean(editorRef.current?.isDirty());
      const editorMode = taskRef.current?.mode;
      if (!options.allowActivityChanges && editorMode === 'activity' && editorDirty) {
        setFeedback('活动配置尚未保存，请先预览并保存配置。');
        return undefined;
      }
      if (!options.allowWritingChanges && editorMode === 'writing' && editorDirty) {
        setFeedback('推文尚未保存，请先预览并保存草稿。');
        return undefined;
      }
      if (!options.allowDesignChanges && editorMode === 'design' && editorDirty) {
        setFeedback('美编方案尚未保存，请先预览并保存。');
        return undefined;
      }
      if (!options.allowRevisionInput && hasRevisionInput()) {
        if (confirmingRevision.current) return undefined;
        confirmingRevision.current = true;
        let accepted: boolean;
        try {
          accepted = await confirmAction({
            title: '放弃尚未提交的修改要求？',
            description: '继续操作会重新加载任务，当前尚未提交的字段选择和修改要求将丢失。',
            confirmLabel: '放弃并继续',
            cancelLabel: '取消',
          });
        } finally {
          confirmingRevision.current = false;
        }
        if (!accepted || disposed.current || busyRef.current) return undefined;
      }

      busyRef.current = true;
      setBusy(true);
      setFeedback('正在处理…');
      const submittedInput = inputRef.current.brief;

      try {
        const payload = await action();
        if (disposed.current) return undefined;
        const follow = options.generateAfter;
        const saved = payload.task;
        if (follow && (saved.taskType !== 'conversation' ||
          (follow.step === 'create' ? saved.mode !== follow.mode : saved.id !== follow.id || saved.version <= follow.version))) {
          throw new Error('任务信息已变化，请重新加载后核对。');
        }
        applyTask(payload, { keepConversationInput: options.keepConversationInput, submittedInput });
        // Keep both steps under one busy guard. Effects may still point to the
        // previous render. Keep the saved task visible if generation fails.
        if (follow && saved.status === (follow.step === 'create' ? 'awaiting_understanding' : 'ready')) {
          setFeedback('正在生成…');
          const result = await agentApi.generateConversation({ id: saved.id, version: saved.version });
          if (disposed.current) return undefined;
          if (result.task.id !== saved.id || result.task.version <= saved.version) {
            throw new Error('任务信息已变化，请重新加载后核对。');
          }
          applyTask(result);
          return result;
        }
        return payload;
      } catch (error) {
        if (!disposed.current) {
          setTaskError(error as ErrorLike);
          setFeedback(failureMessage(error, '处理失败，请重试。'));
        }
        return undefined;
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [applyTask, hasRevisionInput],
  );

  const canLeaveTask = useCallback(async () => {
    if (disposed.current) return true;
    if (busyRef.current) {
      setFeedback('任务正在处理，请完成后再离开。');
      return false;
    }
    if (!hasUnsavedInput()) return true;
    return confirmAction({
      title: '离开并放弃未保存的内容？',
      description: '已保存的任务仍可通过当前地址恢复，未保存的编辑和补充要求将丢失。',
      confirmLabel: '放弃并离开',
      cancelLabel: '继续编辑',
      tone: 'danger',
    });
  }, [hasUnsavedInput]);

  useConsoleLeaveGuard(canLeaveTask);

  const loadModelStatus = useCallback(async () => {
    const requestId = ++modelStatusRequest.current;
    setModelHeading('正在读取模型模式…');
    try {
      const payload = await agentApi.status();
      if (disposed.current || requestId !== modelStatusRequest.current) return;
      if (
        !['mock', 'deepseek', 'compatible'].includes(payload.provider) ||
        typeof payload.simulated !== 'boolean' ||
        payload.simulated !== (payload.provider === 'mock')
      ) {
        throw new Error('服务器返回的模型状态不正确');
      }
      setModelStatus({ provider: payload.provider, simulated: payload.simulated });
      setModelHeading(
        payload.simulated
          ? '当前为模拟模式'
          : payload.provider === 'deepseek'
            ? '当前为 DeepSeek 模型模式'
            : '当前为兼容模型模式',
      );
      setModelDescription(
        payload.simulated
          ? '使用固定模板演示流程，不发送模型请求。已保存任务存放在服务器本地文件中。'
          : '生成时会将需求、当前方案及按权限查询到的相关系统记录发送给模型服务。结果仍需人工核对，不会自动创建活动或发布。',
      );
    } catch (error) {
      if (disposed.current || requestId !== modelStatusRequest.current) return;
      setModelStatus(null);
      setModelHeading('模型状态暂不可用');
      setModelDescription(
        error instanceof Error ? error.message : '请刷新模型状态后再创建或生成任务。',
      );
    }
  }, []);

  useEffect(() => {
    const savedId = new URLSearchParams(window.location.search).get('task') ?? '';
    setDeepLinkId(savedId);
    void loadModelStatus();
    if (savedId) void perform(() => agentApi.get(savedId));
  }, [loadModelStatus, perform]);

  /** agent.js:698-731 — 发送 on a conversation task. */
  const sendConversation = async () => {
    const current = taskRef.current;
    if (busyRef.current || disposed.current || !modelStatusRef.current || !current) return;

    if (hasRevisionInput()) {
      setFeedback('需求卡有未确认的字段修改，请先点击“确认并生成”。');
      return;
    }

    const text = inputRef.current.brief.trim();
    if (!text && current.status === 'result_ready') {
      setFeedback('请在输入框填写修改意见。');
      briefField.current?.focus();
      return;
    }
    if (text.length > 2000) {
      setFeedback('每次补充或修改意见请控制在2000字以内。');
      return;
    }
    if (current.status === 'ready' && text) {
      setFeedback('需求已经确认，请先生成完整方案，再提出修改意见。');
      return;
    }

    await perform(() =>
      agentApi.generateConversation({ id: current.id, version: current.version, instruction: text }),
    );
  };

  const createTask = () => {
    if (task?.taskType === 'conversation') {
      void sendConversation();
      return;
    }
    if (!modelStatus) {
      setFeedback('请先刷新模型状态，确认当前模式后再创建任务。');
      return;
    }
    if (
      task &&
      (hasOutputChanges() ||
        Boolean(editorRef.current?.isDirty()) ||
        hasRevisionInput() ||
        instruction.trim())
    ) {
      setFeedback('请先保存编辑内容或处理补充要求，再创建新任务。');
      return;
    }

    const text = brief.trim();
    if (!text) {
      setFeedback('请先填写任务需求。');
      briefField.current?.focus();
      return;
    }
    if (!mode) return;

    const selected = mode;
    void perform(
      () => agentApi.createConversation({ mode: selected, brief: text }),
      { generateAfter: { step: 'create', mode: selected } },
    );
  };

  const newConversation = async () => {
    if (!(await canLeaveTask()) || disposed.current || busyRef.current) return;
    setTask(null);
    setTaskError(null);
    setBrief('');
    setOutput(null);
    setOutputOriginal('');
    setInstruction('');
    patchAgentQuery({ task: null });
    setFeedback('请输入新的需求。');
    briefField.current?.focus();
  };

  /** agent.js:853-939 — delete is confirmed, version-checked and re-verified. */
  const deleteTask = async (saved: AgentHistoryEntry) => {
    if (disposed.current || confirmingDeletion.current) return;
    if (busyRef.current) {
      setFeedback('任务正在处理，请完成后再删除。');
      return;
    }

    confirmingDeletion.current = true;
    try {
      const current = taskRef.current;
      const deletingCurrent = current?.id === saved.id;
      const hasUnsaved = deletingCurrent && hasUnsavedInput();
      const version = deletingCurrent && current ? current.version : saved.version;

      const confirmed = await confirmAction({
        title: '删除这个任务？',
        description: hasUnsaved
          ? '当前任务有未保存内容。删除会同时放弃这些内容，并永久删除已保存记录，无法恢复。'
          : '任务及已保存的方案将从本地存储中永久删除，无法恢复。',
        details: [AGENT_FLOWS[saved.mode].label, saved.brief],
        confirmLabel: '确认删除',
        cancelLabel: '取消',
        tone: 'danger',
      });

      if (!confirmed || disposed.current) return;
      if (busyRef.current) {
        setFeedback('任务正在处理，请完成后再删除。');
        return;
      }

      busyRef.current = true;
      setBusy(true);
      setFeedback('正在删除任务…');
      try {
        const payload = await agentApi.remove({ id: saved.id, version });
        if (disposed.current) return;
        if (payload.deletedId !== saved.id) {
          throw new Error('删除结果无法确认，请刷新历史列表核对。');
        }
        if (taskRef.current?.id === saved.id) {
          setTask(null);
          setBrief('');
          setOutput(null);
          setOutputOriginal('');
          setInstruction('');
          patchAgentQuery({ task: null });
        }
        setFeedback('任务已删除。');
        await reloadHistory();
      } catch (error) {
        if (!disposed.current) {
          setFeedback(failureMessage(error, '删除失败，任务仍保留，请重试。'));
        }
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    } finally {
      confirmingDeletion.current = false;
    }
  };

  const openSaved = async (saved: AgentHistoryEntry) => {
    if (!(await canLeaveTask()) || disposed.current || busyRef.current) return;
    // Native deliberately does not allow DesignChanges here (agent.js:988-995).
    await perform(() => agentApi.get(saved.id), {
      allowActivityChanges: true,
      allowWritingChanges: true,
      allowRevisionInput: true,
    });
  };

  const handoffToEvents = async (id: string) => {
    if (busyRef.current || disposed.current) return;
    if (taskRef.current?.mode === 'activity' && editorRef.current?.isDirty()) {
      setFeedback('配置已有修改，请先重新预览并保存。');
      return;
    }
    if (!(await canLeaveTask())) return;
    go(`/console/events?agentTask=${encodeURIComponent(id)}`);
  };

  /* ---- Derived render state ------------------------------------------------ */

  const steps = task?.taskType === 'conversation' ? [] : (task?.steps ?? []);
  const activeStep = steps.find((step) => step.status !== 'confirmed') ?? null;
  const confirmedSteps = steps.filter((step) => step.status === 'confirmed');
  const draftStepConfirmed = task
    ? steps.some((step) => step.id === AGENT_DRAFT_STEPS[task.mode] && step.status === 'confirmed')
    : false;
  const conversation = task?.taskType === 'conversation';
  const editorMounted = Boolean(task && (conversation ? task.status === 'result_ready' : draftStepConfirmed));
  const definition = task ? EDITOR_DEFS[task.mode] : null;

  const saveDraft = (draft: AgentDraft): Promise<unknown> => {
    const current = taskRef.current;
    if (!task || !definition || disposed.current || current !== task) return Promise.resolve(undefined);
    const rendered = task;
    if (conversation) {
      return perform(
        () => definition.save({ id: rendered.id, version: rendered.version, draft }),
        { [definition.flag]: true, keepConversationInput: true },
      );
    }
    return perform(() => definition.save({ id: rendered.id, version: rendered.version, draft }), {
      [definition.flag]: true,
    });
  };

  let editorNode: ReactNode = null;
  if (task && definition && editorMounted) {
    const editorProps = {
      task,
      initialDraft: conversation ? (task.output?.draft ?? null) : null,
      onSave: saveDraft,
    };
    editorNode =
      task.mode === 'activity' ? (
        <AgentActivityEditor ref={editorRef} {...editorProps} />
      ) : task.mode === 'writing' ? (
        <AgentWritingEditor ref={editorRef} {...editorProps} />
      ) : (
        <AgentDesignEditor ref={editorRef} {...editorProps} />
      );
  }

  const proposeRevision = (fields: string[], text: string): Promise<unknown> => {
    if (!task) return Promise.resolve(undefined);
    if (!modelStatusRef.current) {
      setFeedback('请先刷新模型状态。');
      return Promise.resolve(undefined);
    }
    const rendered = task;
    return perform(
      () => agentApi.proposeDraftRevision({ id: rendered.id, version: rendered.version, fields, instruction: text }),
      { allowRevisionInput: true },
    );
  };

  const generateStep = () => {
    if (!task || !activeStep) return;
    if (!modelStatus) {
      setFeedback('请先刷新模型状态，确认当前模式后再生成。');
      return;
    }
    if (hasOutputChanges()) {
      setFeedback('请先保存编辑内容，再重新生成方案。');
      return;
    }
    const rendered = task;
    void perform(() =>
      agentApi.generate({ id: rendered.id, version: rendered.version, instruction: inputRef.current.instruction }),
    );
  };

  const saveOutput = () => {
    if (!task || !activeStep || !output) return;
    if (!output.title.trim() || !output.summary.trim()) {
      setFeedback('结果标题和结果说明不能为空。');
      return;
    }
    const rendered = task;
    const stepId = activeStep.id;
    const value = output;
    void perform(() => agentApi.revise({ id: rendered.id, version: rendered.version, stepId, output: value }));
  };

  const confirmStep = () => {
    if (!task || !activeStep) return;
    if (hasOutputChanges()) {
      setFeedback('内容有修改，请先点击“保存编辑”。');
      return;
    }
    const rendered = task;
    const stepId = activeStep.id;
    void perform(() => agentApi.confirm({ id: rendered.id, version: rendered.version, stepId }));
  };

  const generateConversation = async () => {
    const rendered = task;
    if (!modelStatusRef.current || disposed.current || !rendered || taskRef.current !== rendered) return;
    // The retry button uses saved requirements. Only Send consumes the composer.
    await perform(
      () => agentApi.generateConversation({ id: rendered.id, version: rendered.version }),
      { keepConversationInput: true },
    );
  };

  const confirmConversation = async (draft: AgentDraft) => {
    const rendered = task;
    if (!modelStatusRef.current || disposed.current || !rendered || taskRef.current !== rendered) return;
    if (inputRef.current.brief.trim()) {
      setFeedback('输入框还有未发送的内容，请先发送或清空，再确认需求。');
      return;
    }
    await perform(
      () => agentApi.confirmConversation({ id: rendered.id, version: rendered.version, draft }),
      { allowRevisionInput: true, generateAfter: { step: 'confirm', id: rendered.id, version: rendered.version } },
    );
  };

  const historyPayload = historyRegion.data;
  const historyError = historyRegion.error ?? historyRegion.refreshError;
  const historyFeedback = historyRegion.loading
    ? '正在加载历史任务…'
    : historyError
      ? historyError.message || '历史任务加载失败，请点击刷新重试。'
      : historyPayload
        ? historyPayload.tasks.length
          ? `${historyPayload.tasks.length} 个历史任务`
          : '暂时没有可查看的历史任务。'
        : '';

  const createDisabled = busy || !modelStatus || availableModes.length === 0;
  const modeDisabled = busy || availableModes.length === 0 || conversation;
  const briefDisabled = busy || availableModes.length === 0;

  const handoffCard = (description: string) =>
    task ? (
      <AgentCard title="交接到活动管理" className="stack-4">
        <p className="t-secondary">{description}</p>
        <Button variant="primary" onClick={() => void handoffToEvents(task.id)}>
          带入活动创建表单
        </Button>
      </AgentCard>
    ) : null;

  return (
    <div className="agent-page stack-6">
      <PageHead title="工作助手" description="协助筹备活动、整理推文与规划美编方案。" />

      <section className="agent-card agent-mode-note stack-4">
        <div className="row-4 row-wrap">
          <strong>{modelHeading}</strong>
          <Button variant="ghost" onClick={() => void loadModelStatus()}>
            刷新模型状态
          </Button>
        </div>
        <p className="t-secondary">{modelDescription}</p>
      </section>

      <div className="stack-6" aria-busy={busy || undefined} inert={busy || undefined}>
        {!task && taskError ? (
          <ErrorState
            title="任务无法加载"
            error={taskError}
            onRetry={deepLinkId ? () => void perform(() => agentApi.get(deepLinkId)) : undefined}
          />
        ) : null}

        {task && taskError ? (
          <ErrorState
            title="任务操作未完成"
            error={taskError}
            hint={
              !taskError.status || taskError.status >= 500
                ? '操作结果无法确认，请重新加载任务后核对，不要重复提交。'
                : undefined
            }
            onRetry={() => void perform(() => agentApi.get(task.id), { keepConversationInput: true })}
          />
        ) : null}

        {task ? (
          <Fragment key={`${task.id}:${task.version}`}>
            {conversation ? (
              <>
                <AgentConversationView
                  ref={conversationRef}
                  task={task}
                  isBusy={() => busyRef.current}
                  onGenerate={generateConversation}
                  onConfirm={confirmConversation}
                />
                {task.status === 'result_ready' && definition ? (
                  <details
                    className="agent-history stack-4"
                    data-conversation-editor=""
                    data-task-id={task.id}
                    open={editorOpenFor === task.id}
                    onToggle={(event) => setEditorOpenFor(event.currentTarget.open ? task.id : null)}
                  >
                    <summary>{definition.label}</summary>
                    {editorNode}
                  </details>
                ) : null}
                {task.mode === 'activity' && task.activityDraft
                  ? handoffCard('带入的是已保存配置。活动创建和审批仍在活动管理页面核对后提交。')
                  : null}
              </>
            ) : (
              <>
                <AgentCard title={`${AGENT_FLOWS[task.mode].label}任务`}>
                  <p className="t-secondary">{task.brief}</p>
                  <p className="t-secondary">{`任务编号：${task.id}`}</p>
                  <ol className="stack-4">
                    {steps.map((step) => (
                      <li key={step.id}>
                        {`${step.label} · ${
                          step.status === 'confirmed' ? '已确认' : step.status === 'ready' ? '待确认' : '待生成'
                        }`}
                      </li>
                    ))}
                  </ol>
                  <p className="t-secondary">
                    {`${steps.some((step) => step.output) ? '最近一次生成来源' : '任务创建时使用'}：${agentSourceLabel(task.provider)}`}
                  </p>
                </AgentCard>

                {editorNode}
                {editorMounted ? (
                  <>
                    <AgentCandidatePanel
                      task={task}
                      editorRef={editorRef}
                      isBusy={() => busyRef.current}
                      isActive={() => !disposed.current && taskRef.current === task}
                    />
                    <AgentRevisionPanel
                      ref={revisionRef}
                      task={task}
                      editorRef={editorRef}
                      isBusy={() => busyRef.current}
                      isActive={() => !disposed.current && taskRef.current === task}
                      onGenerate={proposeRevision}
                    />
                  </>
                ) : null}
                {task.mode === 'activity' && task.activityDraft && draftStepConfirmed
                  ? handoffCard('将已保存的配置带入新建活动表单。请再次核对负责人及其他字段，再决定保存草稿或提交审批。')
                  : null}

                {activeStep ? (
                  <AgentCard title={activeStep.label}>
                    <Field
                      name="agent-instruction"
                      label="补充要求"
                      multiline
                      rows={3}
                      maxLength={2000}
                      hint="补充要求用于下一轮生成；模拟模式仅记录这些要求。"
                      value={instruction}
                      onInput={(event) => setInstruction(event.target.value)}
                    />
                    <div className="stack-6">
                      {output ? (
                        <>
                          <Field
                            name="agent-output-title"
                            label="结果标题"
                            value={output.title}
                            maxLength={200}
                            onInput={(event) =>
                              setOutput((previous) => (previous ? { ...previous, title: event.target.value } : previous))
                            }
                          />
                          <Field
                            name="agent-output-summary"
                            label="结果说明"
                            value={output.summary}
                            multiline
                            rows={3}
                            maxLength={4000}
                            onInput={(event) =>
                              setOutput((previous) => (previous ? { ...previous, summary: event.target.value } : previous))
                            }
                          />
                          {output.items.map((value, index) => (
                            <Field
                              key={index}
                              name={`agent-output-item-${index}`}
                              label={`内容 ${index + 1}`}
                              value={value}
                              multiline
                              rows={3}
                              maxLength={4000}
                              onInput={(event) =>
                                setOutput((previous) => {
                                  if (!previous) return previous;
                                  const items = [...previous.items];
                                  items[index] = event.target.value;
                                  return { ...previous, items };
                                })
                              }
                            />
                          ))}
                        </>
                      ) : null}
                    </div>
                    <div className="row-4 row-wrap">
                      <Button variant={output ? 'secondary' : 'primary'} onClick={generateStep}>
                        {output ? '重新生成方案' : '生成方案'}
                      </Button>
                      {output ? (
                        <>
                          <Button onClick={saveOutput}>保存编辑</Button>
                          <Button variant="primary" onClick={confirmStep}>
                            确认本步
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </AgentCard>
                ) : (
                  <AgentCard title="全部步骤已确认" className="stack-4">
                    <p className="t-secondary">
                      模拟草稿已整理完成，可在下方查看。尚未创建真实活动或发布推文。
                    </p>
                  </AgentCard>
                )}

                {confirmedSteps.length ? (
                  <AgentCard title="已确认内容">
                    {confirmedSteps.map((step) => (
                      <details className="agent-history" key={step.id}>
                        <summary>{step.label}</summary>
                        <div className="stack-4">
                          <h3 className="t-title">{step.output?.title}</h3>
                          <p>{step.output?.summary}</p>
                          {step.output?.items.map((text, index) => (
                            <p key={index}>{text}</p>
                          ))}
                        </div>
                      </details>
                    ))}
                  </AgentCard>
                ) : null}
              </>
            )}
          </Fragment>
        ) : null}
      </div>

      <AgentCard title="对话输入">
        {availableModes.length ? (
          <div className="stack-6">
            <Field
              name="agent-mode"
              label="助手类型"
              options={modeOptions}
              value={mode}
              disabled={modeDisabled}
              onInput={(event) => setMode(event.target.value as AgentMode)}
            />
            <Field
              ref={briefField}
              name="agent-brief"
              label="任务需求"
              multiline
              rows={6}
              maxLength={4000}
              placeholder="例如：筹备一次面向新生的急救知识活动，预计 30 人参加。"
              hint="可以填写目标、受众、时间、地点和已有资料。"
              value={brief}
              disabled={briefDisabled}
              onInput={(event) => setBrief(event.target.value)}
            />
            <div className="row-4 row-wrap">
              <Button variant="primary" disabled={createDisabled} onClick={createTask}>
                {conversation ? '发送' : '创建任务'}
              </Button>
              <Button variant="ghost" onClick={() => void newConversation()}>
                新对话
              </Button>
            </div>
          </div>
        ) : (
          <p className="t-secondary">当前账号需要活动管理或宣传管理权限才能创建任务。</p>
        )}
        <AgentFeedback text={feedback} label="任务操作状态" />
      </AgentCard>

      <AgentCard
        title="历史任务"
        actions={
          <Button variant="ghost" onClick={() => void reloadHistory()}>
            刷新历史
          </Button>
        }
      >
        <AgentFeedback text={historyFeedback} />
        <div className="stack-4" inert={busy || undefined}>
          <OpsRegion region={historyRegion} errorTitle="历史任务无法加载" skeleton={<SkeletonRows count={3} />}>
            {(payload) => (
              <>
                {payload.tasks.map((saved) => (
                  <article className="agent-history stack-4" key={saved.id}>
                    <div className="row-4 row-wrap">
                      <strong>{AGENT_FLOWS[saved.mode].label}</strong>
                      <span className="t-secondary">{agentHistoryStatusLabel(saved.status)}</span>
                    </div>
                    <p>{saved.brief}</p>
                    <p className="t-secondary">{`更新于 ${fullDateTime(saved.updatedAt)}`}</p>
                    <div className="row-4 row-wrap">
                      <Button aria-label={`打开任务 ${saved.id}`} onClick={() => void openSaved(saved)}>
                        打开任务
                      </Button>
                      <Button
                        variant="ghost"
                        aria-label={`删除任务 ${saved.id}`}
                        onClick={() => void deleteTask(saved)}
                      >
                        删除任务
                      </Button>
                    </div>
                  </article>
                ))}
              </>
            )}
          </OpsRegion>
        </div>
      </AgentCard>
    </div>
  );
}