'use client';

/**
 * 指定字段修改 — port of `public/app/console/agent-draft-revision-panel.js`.
 *
 * The panel only exists once a draft has been saved for the mode's draft step.
 * Its dirty predicate covers both the field selection and the instruction text,
 * because the parent's `perform` must offer to discard either before reloading
 * the task. Adopting a proposal re-reads the editor after the dialog closes, so a
 * concurrent edit aborts instead of overwriting.
 */
import { forwardRef, useImperativeHandle, useRef, useState, type RefObject } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Field } from '@/components/ui/field';
import { confirmAction } from '@/components/ui/overlay';
import type { AgentTaskRecord } from './agent-api';
import {
  AGENT_SAVED_DRAFT_KEYS,
  AgentCard,
  AgentChangeRow,
  AgentFeedback,
  agentDraftFieldLabel,
  buildAgentDraftRevision,
  savedAgentDraft,
  validateAgentDraftRevisionProposal,
  type AgentDraftChange,
  type AgentDraftEditorHandle,
} from './agent-bits';
import type { AgentDraft } from './agent-model';

export interface AgentRevisionHandle {
  hasInput(): boolean;
}

export interface AgentRevisionPanelProps {
  task: AgentTaskRecord;
  editorRef: RefObject<AgentDraftEditorHandle | null>;
  isBusy: () => boolean;
  isActive: () => boolean;
  onGenerate: (fields: string[], instruction: string) => Promise<unknown>;
}

function defaultField(mode: AgentTaskRecord['mode']): string {
  if (mode === 'activity') return 'name';
  if (mode === 'design') return 'headline';
  return 'title';
}

/** See the candidate panel: an unreadable saved draft hides the panel. */
function revisionModel(task: AgentTaskRecord) {
  if (!task[AGENT_SAVED_DRAFT_KEYS[task.mode]]) return null;

  try {
    const saved = savedAgentDraft(task);
    const proposal = task.draftRevisionProposal
      ? validateAgentDraftRevisionProposal(task, task.draftRevisionProposal)
      : null;
    const analysis = proposal
      ? buildAgentDraftRevision(task, { fields: proposal.fields, candidate: proposal.draft })
      : null;
    return { saved, proposal, analysis };
  } catch {
    return null;
  }
}

function changeRows(mode: AgentTaskRecord['mode'], changes: AgentDraftChange[]) {
  return changes.map((change) => (
    <AgentChangeRow
      key={change.name}
      label={agentDraftFieldLabel(mode, change.name)}
      beforeLabel="修改前"
      before={String(change.before ?? '') || '未填写'}
      afterLabel="建议"
      after={String(change.after ?? '') || '留空'}
    />
  ));
}

export const AgentRevisionPanel = forwardRef<AgentRevisionHandle, AgentRevisionPanelProps>(
  function AgentRevisionPanel({ task, editorRef, isBusy, isActive, onGenerate }, ref) {
    const model = revisionModel(task);
    const [selected, setSelected] = useState<string[]>(
      () => model?.proposal?.fields ?? [defaultField(task.mode)],
    );
    const [instruction, setInstruction] = useState(() => model?.proposal?.instruction ?? '');
    const [snapshot] = useState(() =>
      JSON.stringify({ fields: [...(model?.proposal?.fields ?? [defaultField(task.mode)])].sort(), instruction: model?.proposal?.instruction ?? '' }),
    );
    const [message, setMessage] = useState('');
    const confirming = useRef(false);

    useImperativeHandle(
      ref,
      () => ({
        hasInput: () => JSON.stringify({ fields: [...selected].sort(), instruction }) !== snapshot,
      }),
      [selected, instruction, snapshot],
    );

    if (!model) return null;

    const toggle = (name: string, checked: boolean) => {
      setSelected((previous) => {
        if (checked) return previous.includes(name) ? previous : [...previous, name];
        return previous.filter((item) => item !== name);
      });
    };

    const generate = () => {
      if (isBusy() || !isActive()) return;

      if (editorRef.current?.isDirty()) {
        setMessage('请先保存编辑器中的修改，再生成修改建议。');
        return;
      }

      if (!selected.length || !instruction.trim()) {
        setMessage('请选择字段并填写修改要求。');
        return;
      }

      void onGenerate([...selected], instruction.trim());
    };

    const adoptProposal = async () => {
      const proposal = model.proposal;
      if (!proposal || confirming.current || isBusy() || !isActive()) return;

      const handle = editorRef.current;
      const current = handle?.readDraft?.();
      if (!current || !handle?.applyDraft) {
        setMessage('当前编辑器不支持带入修改建议，请在编辑器中手动核对填写。');
        return;
      }

      const changes = proposal.fields
        .filter((name) => String(current[name] ?? '') !== String(proposal.draft[name]))
        .map((name) => ({ name, before: current[name], after: proposal.draft[name] }));

      if (!changes.length) {
        setMessage('建议与当前编辑内容相同，无需带入。');
        return;
      }

      confirming.current = true;
      try {
        const editorSnapshot = JSON.stringify(current);
        const accepted = await confirmAction({
          title: '采用这些草稿修改？',
          description: '只改变下列字段，其他编辑内容保留。带入后需要重新预览并保存。',
          confirmLabel: '确认采用',
          cancelLabel: '取消',
          details: changeRows(task.mode, changes),
        });

        if (!accepted || !isActive() || isBusy()) return;

        const latest = editorRef.current?.readDraft?.();
        if (!latest || JSON.stringify(latest) !== editorSnapshot) {
          setMessage('编辑内容已变化，请重新核对修改建议。');
          return;
        }

        const patch: AgentDraft = Object.fromEntries(changes.map((change) => [change.name, change.after]));
        editorRef.current?.applyDraft?.(patch);
        setMessage('已采用到编辑器，尚未保存。');
      } finally {
        confirming.current = false;
      }
    };

    const analysis = model.analysis;

    return (
      <AgentCard title="指定字段修改">
        <p className="t-secondary">
          基于已保存草稿生成建议，只采用所选字段。模拟模式仅演示标题类修改，其他内容保持原值。
        </p>
        <fieldset className="agent-revision-fields">
          <legend className="t-label">选择要修改的字段</legend>
          {Object.keys(model.saved).map((name) => (
            <Checkbox
              key={name}
              label={`修改：${agentDraftFieldLabel(task.mode, name)}`}
              checked={selected.includes(name)}
              onCheckedChange={(value) => toggle(name, value === true)}
            />
          ))}
        </fieldset>
        <Field
          name="agent-revision-instruction"
          label="草稿修改要求"
          value={instruction}
          multiline
          rows={3}
          maxLength={2000}
          hint="例如：只把标题改得更简洁，正文和其他内容保持原样。"
          onInput={(event) => setInstruction(event.target.value)}
        />
        <AgentFeedback text={message} label="草稿修改状态" />
        <Button onClick={generate}>生成修改建议</Button>

        {model.proposal && analysis ? (
          <>
            <h3 className="t-title">已生成的修改建议</h3>
            <p className="t-secondary">
              {model.proposal.simulated ? '来源：模拟模板' : '来源：模型建议，需人工核对'}
            </p>
            <div className="agent-candidate-content stack-4">
              {analysis.changes.length ? changeRows(task.mode, analysis.changes) : <p>模型没有提出所选字段的变化。</p>}
            </div>
            {analysis.complete ? null : (
              <p className="t-secondary">建议中仍有需要补齐或修正的信息，采用后请核对。</p>
            )}
            <Button onClick={() => void adoptProposal()}>预览并采用修改</Button>
          </>
        ) : null}
      </AgentCard>
    );
  },
);