'use client';

/**
 * 退回初审 drawer — reimbursement-summary.js:205. Returns are per request:
 * every expense row of a chosen request goes back with the same note, applied
 * sequentially so a partial failure is reported per applicant.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Drawer, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import type { ApiError } from '@/lib/api';
import { reimbursementAmount, reimbursementsApi, type SummaryRecord } from '../api';
import { buildReturnGroups, type ReturnGroup, type SummaryRow } from './model';

export interface ReturnOutcome {
  groups: ReturnGroup[];
  failed: string[];
}

export function ReturnToInitialDrawer({
  rows,
  financeItems,
  history,
  onOpenChange,
  onDone,
}: {
  rows: SummaryRow[] | null;
  financeItems: SummaryRow[];
  history: SummaryRecord[];
  onOpenChange: (open: boolean) => void;
  onDone: (outcome: ReturnOutcome) => void;
}) {
  const [controller, setController] = useState<OverlayController | null>(null);
  const [subject, setSubject] = useState<SummaryRow[]>(rows ?? []);
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const noteRef = useRef<FieldHandle | null>(null);
  const busyRef = useRef(false);
  const noteDraftRef = useRef(note);
  const access = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    if (!rows) return;
    const lifetime = new AbortController();
    access.current = lifetime;
    return () => lifetime.abort();
  }, [rows]);
  useEffect(() => {
    noteDraftRef.current = note;
  });

  useEffect(() => {
    if (!rows) return;
    setSubject(rows);
    setNote('');
    setNoteError(null);
    setFailure(null);
    setSaving(false);
    busyRef.current = false;
  }, [rows]);

  const guard = useDrawerDraft(controller, { readFields: () => noteDraftRef.current, isBusy: () => busyRef.current });

  const groups = useMemo(() => buildReturnGroups(subject, financeItems), [subject, financeItems]);
  const draftCodes = useMemo(() => {
    const ids = new Set(groups.map((group) => group.requestId));
    return [
      ...new Set(
        history
          .filter((record) => record.status === 'draft')
          .filter((record) => (record.selections ?? []).some((selection) => ids.has(selection.requestId)))
          .map((record) => record.code),
      ),
    ];
  }, [groups, history]);

  const send = async () => {
    const signal = access.current?.signal;
    if (!signal || signal.aborted || busyRef.current || failure || !groups.length) return;
    const value = note.trim();
    if (!value) {
      setNoteError('请填写退回原因');
      noteRef.current?.focus();
      return;
    }
    setNoteError(null);
    setFailure(null);
    busyRef.current = true;
    setSaving(true);
    const failed: string[] = [];
    for (const [index, group] of groups.entries()) {
      if (signal.aborted) return;
      const entry = subject.find((row) => row.requestId === group.requestId);
      try {
        await reimbursementsApi.review(group.requestId, {
          action: 'final-return',
          revision: entry?.revision,
          stateVersion: entry?.stateVersion,
          note: value,
        });
      } catch (error) {
        failed.push(`${group.applicant}：${(error as Error).message}`);
        const status = (error as ApiError)?.status;
        if (status === 401 || status === 403) {
          for (const other of groups.slice(index + 1)) failed.push(`${other.applicant}：权限变化，未提交`);
          break;
        }
      }
    }
    if (signal.aborted) return;
    busyRef.current = false;
    setSaving(false);
    if (failed.length) {
      setFailure(`已退回 ${groups.length - failed.length} 笔。未完成：${failed.join('；')}。关闭窗口后可按最新状态重新选择。`);
      onDone({ groups, failed });
    } else {
      guard?.markSaved();
      onDone({ groups, failed: [] });
    }
  };

  const title = groups.length > 1 ? `退回本批 ${groups.length} 笔申请` : `退回初审 · ${groups[0]?.applicant ?? ''}`;

  return (
    <Drawer
      open={rows !== null}
      onOpenChange={onOpenChange}
      onController={setController}
      title={title}
      eyebrow="财务报销"
      className="rb-summary"
      width={720}
      footer={
        <Button variant="primary" onClick={send} loading={saving} disabled={saving || Boolean(failure)}>
          {groups.length > 1 ? `确认退回 ${groups.length} 笔申请` : '确认退回初审'}
        </Button>
      }
    >
      <div className="stack-4">
        <Notice tone="warning">
          {`将退回初审：${groups.map((group) => `${group.applicant} · ${reimbursementAmount(group.cents)} · ${group.labels.length} 项`).join('；')}。`}
        </Notice>
        {draftCodes.length ? <Notice tone="neutral">{`相关草稿 ${draftCodes.join('、')} 需在退回后重新生成。`}</Notice> : null}
        <Field
          ref={noteRef}
          label="退回原因"
          name="activityReturnNote"
          multiline
          rows={3}
          maxLength={1000}
          required
          hint="退回整笔申请，包括该申请下的所有支出。原因会记入审核记录，由初审人跟进。"
          value={note}
          error={noteError}
          disabled={saving || Boolean(failure)}
          onInput={(event) => {
            setNote(event.target.value);
            if (event.target.value.trim()) setNoteError(null);
          }}
        />
        <div aria-live="polite">
          {failure ? (
            <Notice tone="error" title="部分申请未退回">
              {failure}
            </Notice>
          ) : null}
        </div>
      </div>
    </Drawer>
  );
}