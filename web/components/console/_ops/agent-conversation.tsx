'use client';

/**
 * 对话式任务视图 — port of `public/app/console/agent-conversation-view.js`.
 *
 * The transcript, the business-context disclosure and the result card are
 * read-only; the only editable surface is the 确认需求 card, whose dirty state is
 * a serialized comparison against the seed (reverting a field by hand clears it).
 * `run` reproduces native's local pending guard: the card goes inert and reports
 * its own status line while the parent action is in flight.
 */
import { Fragment, forwardRef, useImperativeHandle, useState, type ReactNode } from 'react';
import { normalizeAgentDraftCandidate } from '@njuredcross/shared/agent-draft-candidate';
import { fullDateTime } from '@njuredcross/shared/format';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import type { AgentDraft, AgentMode } from './agent-model';
import type { AgentTaskRecord } from './agent-api';
import { AgentFeedback, agentDraftFieldLabel } from './agent-bits';

const PRIMARY_FIELDS: Record<AgentMode, string[]> = {
  activity: ['name', 'capacity', 'date', 'startTime', 'endTime', 'location'],
  writing: ['title', 'lead', 'body'],
  design: ['headline', 'audience', 'body'],
};

const NUMERIC_FIELDS = new Set(['capacity', 'registrationLimit', 'trainingHours', 'travelHours']);

const MULTILINE_FIELDS = new Set([
  'content', 'work', 'lead', 'body', 'closing',
  'sourceNotes', 'introduction', 'footer', 'imageNotes', 'reviewNotes',
]);

const REGION_OPTIONS = [
  { value: '', label: '暂未确定' },
  { value: '南京活动', label: '南京活动' },
  { value: '苏州活动', label: '苏州活动' },
];

const PALETTE_OPTIONS = [
  { value: 'rose', label: '柔和玫瑰' },
  { value: 'green', label: '沉稳青绿' },
  { value: 'blue', label: '清爽蓝灰' },
];

const LAYOUT_OPTIONS = [
  { value: 'editorial', label: '图文阅读' },
  { value: 'announcement', label: '活动通知' },
];

export interface AgentConversationHandle {
  isDirty(): boolean;
}

export interface AgentConversationProps {
  task: AgentTaskRecord;
  isBusy: () => boolean;
  onGenerate: () => Promise<unknown>;
  onConfirm: (draft: AgentDraft) => Promise<unknown>;
}

/** agent-conversation-view.js:160-198 — the per-field control shape. */
function fieldExtras(name: string) {
  if (NUMERIC_FIELDS.has(name)) {
    const whole = name === 'capacity' || name === 'registrationLimit';
    return { type: 'number', min: whole ? 1 : 0, step: whole ? 1 : 'any' };
  }
  if (name === 'date') return { type: 'date' };
  if (MULTILINE_FIELDS.has(name)) return { multiline: true, rows: 3 };
  return {};
}

function fieldOptions(name: string) {
  if (name === 'region') return REGION_OPTIONS;
  if (name === 'palette') return PALETTE_OPTIONS;
  if (name === 'layout') return LAYOUT_OPTIONS;
  return null;
}

export const AgentConversationView = forwardRef<AgentConversationHandle, AgentConversationProps>(
  function AgentConversationView({ task, isBusy, onGenerate, onConfirm }, ref) {
    const seed =
      task.status === 'awaiting_confirmation' && task.understanding
        ? normalizeAgentDraftCandidate(task.mode, task.understanding.draft)
        : null;
    const names = seed ? Object.keys(seed) : [];

    const [draft, setDraft] = useState<Record<string, string>>(() =>
      Object.fromEntries(names.map((name) => [name, String(seed?.[name] ?? '')])),
    );
    const [snapshot] = useState(() => JSON.stringify(draft));
    const [pending, setPending] = useState(false);
    const [message, setMessage] = useState('');

    useImperativeHandle(
      ref,
      () => ({
        isDirty: () => JSON.stringify(draft) !== snapshot,
      }),
      [draft, snapshot],
    );

    const run = async (action: () => Promise<unknown>) => {
      if (pending || isBusy()) return;
      setPending(true);
      setMessage('正在处理…');
      try {
        await action();
        setMessage('');
      } catch (error) {
        setMessage(error instanceof Error ? error.message : '处理失败，输入内容仍保留。');
      } finally {
        setPending(false);
      }
    };

    const messages = task.messages ?? [];
    const context = task.businessContext;
    const output = task.output;

    const primary: ReactNode[] = [];
    const additional: ReactNode[] = [];
    if (seed) {
      for (const name of names) {
        const item = (
          <Field
            key={name}
            name={`agent-confirm-${name}`}
            label={`需求：${agentDraftFieldLabel(task.mode, name)}`}
            value={draft[name] ?? ''}
            options={fieldOptions(name)}
            onInput={(event) => setDraft((previous) => ({ ...previous, [name]: event.target.value }))}
            {...fieldExtras(name)}
          />
        );
        (PRIMARY_FIELDS[task.mode].includes(name) ? primary : additional).push(item);
      }
    }

    return (
      <section
        className="agent-card agent-conversation stack-6"
        aria-label="工作助手对话"
        aria-busy={pending || undefined}
        inert={pending || undefined}
      >
        <div className="agent-conversation__messages stack-4" role="log" aria-label="对话记录">
          {messages.map((item) => (
            <article
              key={item.id}
              className={
                item.role === 'user'
                  ? 'agent-conversation__message agent-conversation__message--user'
                  : 'agent-conversation__message agent-conversation__message--assistant'
              }
            >
              <strong>{item.role === 'user' ? '你' : '工作助手'}</strong>
              <p className="agent-conversation__text">{item.content}</p>
            </article>
          ))}
        </div>

        {context ? (
          <details className="agent-history">
            <summary>{`系统参考信息 · ${context.items.length} 条匹配记录`}</summary>
            <div className="stack-4">
              <p className="t-secondary">{`读取于 ${fullDateTime(context.checkedAt)}`}</p>
              {context.items.map((item, index) => (
                <article className="agent-history stack-4" key={`${item.title}-${index}`}>
                  <strong>{item.title}</strong>
                  <p>{item.detail}</p>
                  <p className="t-secondary">{`来源：${item.source}`}</p>
                </article>
              ))}
              {context.items.length === 0 ? <p>本次没有匹配到可展示的记录。</p> : null}
              {context.unavailable.length ? <p>{`部分来源读取失败：${context.unavailable.join('、')}`}</p> : null}
              {context.truncated ? <p>当前查询覆盖不完整。</p> : null}
              <p className="t-secondary">{context.note}</p>
            </div>
          </details>
        ) : null}

        {seed ? (
          <section className="agent-understanding stack-4">
            <h2 className="t-h2">确认需求</h2>
            <p className="t-secondary">理解正确即可确认；需要修正的字段集中填写，未知信息可以留空。</p>
            <div className="agent-config-grid">{primary}</div>
            <details>
              <summary>补充其他字段（可暂时留空）</summary>
              <div className="agent-config-grid">{additional}</div>
            </details>
            <Button variant="primary" onClick={() => void run(() => onConfirm(draft))}>
              确认并生成
            </Button>
          </section>
        ) : null}

        {task.status === 'awaiting_understanding' ? (
          <Button variant="primary" onClick={() => void run(onGenerate)}>
            生成需求理解
          </Button>
        ) : null}

        {task.status === 'ready' ? (
          <>
            <p>需求已确认，可以直接生成完整方案。</p>
            <Button variant="primary" onClick={() => void run(onGenerate)}>
              生成完整方案
            </Button>
          </>
        ) : null}

        {output ? (
          <section className="agent-conversation__result stack-4">
            <h2 className="t-h2">{output.title}</h2>
            <p className="agent-conversation__text">{output.summary}</p>
            {output.items.map((item, index) => (
              <p className="agent-conversation__text" key={index}>
                {item}
              </p>
            ))}
            <details>
              <summary>查看生成的草稿字段</summary>
              <dl className="agent-conversation__draft">
                {Object.entries(output.draft ?? {}).map(([name, value]) => (
                  <Fragment key={name}>
                    <dt>{agentDraftFieldLabel(task.mode, name)}</dt>
                    <dd className="agent-conversation__text">{String(value ?? '') || '暂未填写'}</dd>
                  </Fragment>
                ))}
              </dl>
            </details>
            <p className="t-secondary">继续在下方输入修改意见即可，无需重新确认需求。</p>
          </section>
        ) : null}

        <AgentFeedback text={message} label="对话操作状态" />
      </section>
    );
  },
);