'use client';

/**
 * 候选草稿 — port of `public/app/console/agent-candidate-panel.js`.
 *
 * Only the mode's draft step, once confirmed, may carry a candidate. Adopting is
 * a two-phase commit: the confirmation lists exactly the fields that would
 * change, and after it resolves the editor is re-read and compared against the
 * snapshot taken before the dialog opened — a concurrent edit aborts the adopt.
 */
import { useRef, useState, type RefObject } from 'react';
import { AGENT_DRAFT_STEPS, assessAgentDraftCandidate } from '@njuredcross/shared/agent-draft-candidate';
import { Button } from '@/components/ui/button';
import { confirmAction } from '@/components/ui/overlay';
import type { AgentTaskRecord } from './agent-api';
import {
  AgentCard,
  AgentChangeRow,
  AgentFeedback,
  agentDraftDisplayValue,
  agentDraftFieldLabel,
  type AgentDraftEditorHandle,
} from './agent-bits';

export interface AgentCandidatePanelProps {
  task: AgentTaskRecord;
  editorRef: RefObject<AgentDraftEditorHandle | null>;
  isBusy: () => boolean;
  isActive: () => boolean;
}

/**
 * Native lets a malformed candidate throw out of `renderTask`, where `perform`
 * catches it and reports feedback. A React render cannot throw the same way, so
 * an unreadable candidate hides the panel instead of taking the page down.
 */
function candidateModel(task: AgentTaskRecord) {
  const step = task.steps?.find((item) => item.id === AGENT_DRAFT_STEPS[task.mode]);
  if (step?.status !== 'confirmed' || !step.output?.draft) return null;

  try {
    const candidate = assessAgentDraftCandidate(task.mode, step.output.draft);
    return {
      supplied: Object.entries(candidate.draft).filter(
        ([, value]) => value !== '' && value !== null && value !== undefined,
      ),
      missing: Object.keys(candidate.issues).map((name) => agentDraftFieldLabel(task.mode, name)),
      simulated: (step.provider || task.provider) === 'mock',
    };
  } catch {
    return null;
  }
}

export function AgentCandidatePanel({ task, editorRef, isBusy, isActive }: AgentCandidatePanelProps) {
  const model = candidateModel(task);
  const [message, setMessage] = useState('');
  const confirming = useRef(false);

  if (!model) return null;

  const adopt = async () => {
    if (confirming.current || isBusy() || !isActive()) return;

    const handle = editorRef.current;
    const current = handle?.readDraft?.();
    if (!current || !handle?.applyDraft) {
      setMessage('当前编辑器不支持带入候选，请在编辑器中手动核对填写。');
      return;
    }

    const changes = model.supplied.filter(([name, value]) => String(current[name] ?? '') !== String(value));
    if (!changes.length) {
      setMessage('候选内容与编辑器相同，没有需要带入的变化。');
      return;
    }

    confirming.current = true;
    try {
      const snapshot = JSON.stringify(current);
      const accepted = await confirmAction({
        title: '将候选内容带入编辑器？',
        description: '下列字段会改变，空字段和其他内容保持原样。带入后仍需预览并保存。',
        confirmLabel: '确认带入',
        cancelLabel: '取消',
        details: changes.map(([name, value]) => (
          <AgentChangeRow
            key={name}
            label={agentDraftFieldLabel(task.mode, name)}
            beforeLabel="当前"
            before={agentDraftDisplayValue(name, current[name])}
            afterLabel="候选"
            after={agentDraftDisplayValue(name, value)}
          />
        )),
      });

      if (!accepted || !isActive() || isBusy()) return;

      const latest = editorRef.current?.readDraft?.();
      if (!latest || JSON.stringify(latest) !== snapshot) {
        setMessage('编辑内容已变化，请重新核对候选。');
        return;
      }

      editorRef.current?.applyDraft?.(Object.fromEntries(changes));
      setMessage('已带入编辑器，尚未保存。');
    } finally {
      confirming.current = false;
    }
  };

  return (
    <AgentCard title="候选草稿">
      <p className="t-secondary">
        {model.simulated
          ? '来源：模拟模板。候选只作演示，请核对并补充真实信息。'
          : '来源：模型建议。候选内容未经人工核对。'}
      </p>
      <p className="t-secondary">
        {model.missing.length
          ? `仍需补齐或修正：${model.missing.join('、')}。`
          : '字段格式完整，事实及素材授权仍需人工核对。'}
      </p>
      <details className="agent-history">
        <summary>查看候选内容</summary>
        <div className="agent-candidate-content stack-4">
          {model.supplied.map(([name, value]) => (
            <div className="stack-2" key={name}>
              <strong>{agentDraftFieldLabel(task.mode, name)}</strong>
              <p>{agentDraftDisplayValue(name, value)}</p>
            </div>
          ))}
        </div>
      </details>
      <AgentFeedback text={message} label="候选草稿状态" />
      <Button onClick={() => void adopt()}>预览并带入候选</Button>
    </AgentCard>
  );
}