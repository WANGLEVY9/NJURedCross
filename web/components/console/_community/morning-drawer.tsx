'use client';

/**
 * morning-drawer.tsx — the four「早安晚安」drawers (console/pages/morning.js:68-564).
 *
 * Ported flows, verbatim copy and verbatim blocking levels:
 *  - 拉黑账号 (:68-144): reason required (500), danger confirm with the reason in
 *    `details`, server 400 lands back on the field with a shake;
 *  - 审核报名名片 (:146-363): only 待审核 is actionable; reject needs a note and a
 *    danger confirm; success swaps the SAME drawer into a 审核完成 notice and looks
 *    up the next pending card (cards only, silent failure — native :291-297);
 *    a 409 still calls onDone so the queue refreshes (native :328);
 *  - 成员预览 (:365-432): read-only, release/blacklist in the footer;
 *  - 名片资料更新 (:434-564): expectedVersion is mandatory, 400 → field error
 *    WITHOUT a shake, 409 → warning「资料状态已变化」(native :549-556).
 *
 * Frozen contracts honoured here:
 *  - always <Drawer>: base.css turns `.overlay-drawer` into a bottom sheet in CSS
 *    at ≤720px (community-legacy.tsx:17). Native `placement:'center'` is a no-op —
 *    `openDrawer` never reads it — so a side drawer is exact parity.
 *  - busy is dropped BEFORE close() (overlay/draft.ts:70 refuses close while busy);
 *    write success only markSaved(), never release().
 *  - drawer bodies render outside FlashProvider → notifyCommunity relay.
 *  - mail: the review payloads carry a `notification` envelope that native ignores.
 *    Nothing here infers a delivery outcome; only `payload.message` is toasted.
 *
 * Deliberate divergences (reported in the handoff): native installs no draft guard
 * on these drawers, so a typed note/reason was lost on close; the three drawers that
 * hold transient input get `useDrawerDraft` like every other migrated console drawer.
 * A failed record read renders ErrorState with a real retry (native showed a notice
 * with no retry) — the section is never hidden.
 */
import { useCallback, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { fullDateTime } from '@njuredcross/shared/format';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Segmented } from '@/components/ui/segmented';
import { SkeletonRows } from '@/components/ui/skeleton';
import { StatusFor } from '@/components/ui/status-indicator';
import { Drawer, confirmAction, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { ApiError, type ErrorLike } from '@/lib/api';
import {
  CARD_STATUS,
  REVISION_STATUS,
  blacklistMorningAccount,
  fetchMorningCard,
  fetchMorningCards,
  fetchMorningRevision,
  releaseMorningBlacklist,
  reviewMorningCard,
  reviewMorningRevision,
  type MorningCardDetail,
  type MorningDecision,
  type MorningMemberRow,
  type MorningRevisionRow,
} from './morning-api';
import { CopyableCode, DefinitionList, communityFailure, notifyCommunity } from './community-bits';
import {
  REVIEW_APPEARANCE,
  REVIEW_DONE_LABEL,
  REVIEW_TOAST_TITLE,
  REVISION_APPEARANCE,
  TagBadges,
  shakeMorningField,
} from './morning-bits';

const ShieldIcon = CONSOLE_ICONS.shield ?? FALLBACK_ICON;
const CheckIcon = CONSOLE_ICONS.check ?? FALLBACK_ICON;
const RefreshIcon = CONSOLE_ICONS.refresh ?? FALLBACK_ICON;
const ArrowRightIcon = CONSOLE_ICONS.arrowRight ?? FALLBACK_ICON;

/** Both the card detail and the member row satisfy the blacklist target shape. */
export interface MorningBlacklistTarget {
  accountId?: string;
  nickname?: string;
  realName?: string;
  studentId?: string;
}

/** `source` is whitelisted server-side (lib/morning/admin.js:475-477). */
export type OpenMorningBlacklist = (target: MorningBlacklistTarget, source: string) => void;

export interface MorningReviewDone {
  decision: MorningDecision | 'blacklist';
  id: string;
}

/** Close goes through the guard pipeline; navigate only opens the next overlay once closed. */
function useOverlayNavigation(controller: OverlayController | null, onOpenChange: (open: boolean) => void) {
  const close = useCallback(() => {
    if (controller) void controller.close();
    else onOpenChange(false);
  }, [controller, onOpenChange]);

  const navigate = useCallback(
    async (next: () => void) => {
      if (controller) {
        const closed = await controller.close();
        if (!closed) return;
      } else {
        onOpenChange(false);
      }
      next();
    },
    [controller, onOpenChange],
  );

  return { close, navigate };
}

/** One-shot drawer read with the same sequence guard as asyncRegion (no stale overwrite). */
function useRecordLoad<T>(load: () => Promise<T>) {
  const [record, setRecord] = useState<T | null>(null);
  const [failure, setFailure] = useState<ErrorLike | null>(null);
  const [loading, setLoading] = useState(true);
  const sequence = useRef(0);

  const run = useCallback(async () => {
    const current = ++sequence.current;
    setLoading(true);
    setFailure(null);
    try {
      const payload = await load();
      if (current !== sequence.current) return;
      setRecord(payload);
    } catch (caught) {
      if (current !== sequence.current) return;
      setFailure(caught as ErrorLike);
    } finally {
      if (current === sequence.current) setLoading(false);
    }
  }, [load]);

  useEffect(() => {
    void run();
  }, [run]);

  return { record, failure, loading, reload: run };
}

/* --------------------------------------------------------------------------
   拉黑账号 — morning.js:68-144
   -------------------------------------------------------------------------- */

export interface MorningBlacklistDrawerProps {
  target: MorningBlacklistTarget;
  source?: string;
  onDone: () => void | Promise<void>;
  onOpenChange: (open: boolean) => void;
}

export function MorningBlacklistDrawer({ target, source = '控制台', onDone, onOpenChange }: MorningBlacklistDrawerProps): ReactElement {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [controller, setController] = useState<OverlayController | null>(null);
  const reasonRef = useRef<FieldHandle | null>(null);

  const guard = useDrawerDraft(controller, {
    readFields: () => [{ reason }],
    isBusy: () => busyRef.current,
  });
  const { close } = useOverlayNavigation(controller, onOpenChange);

  const submit = useCallback(async () => {
    if (busyRef.current) return;
    setError(null);
    const value = reason.trim();
    if (!value) {
      setError('请填写拉黑原因');
      shakeMorningField(reasonRef.current);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      const confirmed = await confirmAction({
        title: '确认拉黑该账号？',
        description: '该账号的现有名片会从广场撤下，之后不能重新报名或发起邀约。',
        confirmLabel: '确认拉黑',
        tone: 'danger',
        details: [`原因：${value}`],
      });
      if (!confirmed) return;
      const payload = await blacklistMorningAccount({
        accountId: target.accountId,
        nickname: target.nickname,
        realName: target.realName,
        studentId: target.studentId,
        reason: value,
        source,
      });
      guard?.markSaved();
      notifyCommunity({ tone: 'success', title: '已拉黑账号', message: payload.message });
      busyRef.current = false;
      setBusy(false);
      close();
      await onDone();
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 400) {
        setError(caught.message);
        shakeMorningField(reasonRef.current);
      } else {
        notifyCommunity(communityFailure(caught, '拉黑未完成'));
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [reason, target, source, guard, close, onDone]);

  return (
    <Drawer
      open
      eyebrow="早安晚安 · 成员管理"
      title="拉黑账号"
      description={target.realName || target.nickname || target.accountId || ''}
      width={500}
      onController={setController}
      onOpenChange={onOpenChange}
      footer={
        <>
          <span className="flex-1" />
          <Button variant="ghost" onClick={close} disabled={busy}>取消</Button>
          <Button variant="danger" icon={ShieldIcon} loading={busy} onClick={() => void submit()}>确认拉黑</Button>
        </>
      }
    >
      <div className="stack-4">
        <DefinitionList
          rows={[
            ['账号', target.accountId || '—'],
            ['昵称', target.nickname || '—'],
            ['真实姓名', target.realName || '—'],
            ['学号', target.studentId || '—'],
          ]}
        />
        <Notice tone="warning">拉黑会立即撤下该账号现有名片，并阻止其重新报名或发起邀约。</Notice>
        <Field
          ref={reasonRef}
          label="拉黑原因"
          name="morningBlacklistReason"
          multiline
          rows={4}
          maxLength={500}
          required
          placeholder="说明拉黑依据；拉黑后现有名片会立即撤下。"
          value={reason}
          error={error}
          onInput={(event) => setReason(event.target.value)}
        />
      </div>
    </Drawer>
  );
}

/* --------------------------------------------------------------------------
   审核报名名片 — morning.js:146-363
   -------------------------------------------------------------------------- */

export interface MorningCardReviewDrawerProps {
  cardId: string;
  onDone: (details: MorningReviewDone) => void | Promise<void>;
  onOpenBlacklist: OpenMorningBlacklist;
  onOpenNext: (cardId: string) => void;
  onOpenChange: (open: boolean) => void;
}

export function MorningCardReviewDrawer({
  cardId,
  onDone,
  onOpenBlacklist,
  onOpenNext,
  onOpenChange,
}: MorningCardReviewDrawerProps): ReactElement {
  const load = useCallback(async () => (await fetchMorningCard(cardId)).card, [cardId]);
  const { record: card, failure, loading, reload } = useRecordLoad<MorningCardDetail>(load);
  const [decision, setDecision] = useState<MorningDecision>('approve');
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const savedRef = useRef(false);
  const [done, setDone] = useState<{ label: string; next: string | null } | null>(null);
  const [controller, setController] = useState<OverlayController | null>(null);
  const noteRef = useRef<FieldHandle | null>(null);

  // readFields keeps the snapshot in React state: the done phase replaces the body
  // (no inputs left in the DOM), which would otherwise look like a dirty draft.
  const guard = useDrawerDraft(controller, {
    readFields: () => [{ note }],
    readExtraState: () => ({ decision }),
    isBusy: () => busyRef.current,
  });
  const { close, navigate } = useOverlayNavigation(controller, onOpenChange);

  const pending = card?.status === CARD_STATUS.PENDING;
  const appearance = REVIEW_APPEARANCE[decision];

  /** 拉黑账号 closes this drawer first (native :165-173), so the draft guard runs once. */
  const openBlacklist = useCallback(async () => {
    if (busyRef.current || !card) return;
    const allowed = guard ? await guard.canLeave() : true;
    if (!allowed) return;
    guard?.markSaved();
    await navigate(() => onOpenBlacklist(card, '审核名片'));
  }, [card, guard, navigate, onOpenBlacklist]);

  const submit = useCallback(async () => {
    if (busyRef.current || savedRef.current || !card || !pending) return;
    setNoteError(null);
    const value = note.trim();
    if (decision !== 'approve' && !value) {
      setNoteError(decision === 'reject' ? '拒绝报名必须填写原因' : '退回修改必须填写审核意见');
      shakeMorningField(noteRef.current);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      if (decision === 'reject') {
        const confirmed = await confirmAction({
          title: '拒绝这张报名名片？',
          description: '拒绝后成员会看到审核意见，可以修改后重新提交。',
          confirmLabel: '拒绝报名',
          tone: 'danger',
          details: [`名片编号：${card.id}`, `拒绝原因：${value}`],
        });
        if (!confirmed) return;
      }

      try {
        const payload = await reviewMorningCard(card.id, { decision, note: value });
        savedRef.current = true;
        guard?.markSaved();
        notifyCommunity({ tone: 'success', title: REVIEW_TOAST_TITLE[decision], message: payload.message });
      } catch (caught) {
        if (caught instanceof ApiError && caught.status === 400) {
          setNoteError(caught.message);
          shakeMorningField(noteRef.current);
          return;
        }
        notifyCommunity(communityFailure(caught, '审核未完成'));
        // Native :328 — a conflict means the card already moved on; refresh the queue.
        if (caught instanceof ApiError && caught.isConflict) await onDone({ decision, id: card.id });
        return;
      }

      try {
        await onDone({ decision, id: card.id });
      } catch (caught) {
        notifyCommunity(communityFailure(caught, '审核已保存，列表刷新失败'));
      }

      // Native :291-297 — cards only (not revisions), first row that is not this one,
      // and a failed lookup stays silent: the notice then says there is nothing left.
      let next: string | null = null;
      try {
        const list = await fetchMorningCards(CARD_STATUS.PENDING);
        next = (list.cards ?? []).find((row) => row.id !== card.id)?.id ?? null;
      } catch {
        next = null;
      }

      busyRef.current = false;
      setBusy(false);
      setDone({ label: REVIEW_DONE_LABEL[decision], next });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [card, pending, note, decision, guard, onDone]);

  const closeButton = (
    <Button variant="ghost" onClick={close} disabled={busy}>关闭</Button>
  );
  const blacklistButton = card ? (
    <Button variant="danger" size="sm" icon={ShieldIcon} disabled={busy} onClick={() => void openBlacklist()}>
      拉黑账号
    </Button>
  ) : null;

  let body: ReactNode;
  let footer: ReactNode;
  if (done) {
    const nextId = done.next;
    body = (
      <Notice tone="success" title="审核完成">
        {`${done.label}：${card?.nickname || cardId}。${nextId ? '还有待审核名片，可以直接继续。' : '没有其他待审核名片了。'}`}
      </Notice>
    );
    footer = (
      <>
        <span className="flex-1" />
        {nextId ? (
          <Button variant="primary" icon={ArrowRightIcon} onClick={() => void navigate(() => onOpenNext(nextId))}>
            审核下一条
          </Button>
        ) : (
          <Button variant="primary" onClick={close}>完成</Button>
        )}
      </>
    );
  } else if (card) {
    const identity = (
      <div className="stack-2">
        <p className="t-label">报名与核验信息</p>
        <DefinitionList
          rows={[
            ['名片编号', <CopyableCode key="card-id" value={card.id} />],
            ['真实姓名', card.realName || '—'],
            ['学号', card.studentId || '—'],
            ['性别', card.gender || '—'],
            ['校区', card.campus || '—'],
            ['学院', card.department || '未填写'],
            ['年级', card.grade || '未填写'],
            ['展示学院', card.showDepartment ? '是' : '否'],
            ['展示年级', card.showGrade ? '是' : '否'],
            ['邀约邮箱', '使用账号绑定的校园邮箱'],
          ] as ([string, ReactNode] | null | false)[]}
        />
      </div>
    );
    const projection = (
      <div className="stack-3">
        <div className="row-3 row-wrap">
          <Badge tone="accent">{card.campus || '未填校区'}</Badge>
          <Badge tone="neutral">{card.gender || '性别未填写'}</Badge>
          {card.showDepartment && card.department ? <Badge tone="neutral">{card.department}</Badge> : null}
          {card.showGrade && card.grade ? <Badge tone="neutral">{card.grade}</Badge> : null}
        </div>
        <div className="stack-2">
          <p className="t-label">公开昵称</p>
          <p className="t-h3">{card.nickname || '—'}</p>
        </div>
        <div className="stack-2">
          <p className="t-label">公开兴趣标签</p>
          <TagBadges tags={card.interestTags} />
        </div>
        <div className="stack-2">
          <p className="t-label">公开留言</p>
          <div className="content-preview t-secondary">{card.note || '未填写留言'}</div>
        </div>
      </div>
    );
    const statusRow = (
      <div className="row-3 row-wrap">
        <StatusFor value={card.status} />
        <Badge tone="neutral">{`提交于 ${fullDateTime(card.submittedAt)}`}</Badge>
      </div>
    );

    if (pending) {
      body = (
        <div className="stack-4">
          {statusRow}
          {identity}
          <hr className="morning-divider" />
          {projection}
          <hr className="morning-divider" />
          <div className="flex flex-col gap-1.5" data-slot="field">
            <p className="t-label text-ink-secondary">审核结果</p>
            <Segmented
              items={[
                { value: 'approve', label: '通过并发布' },
                { value: 'return', label: '退回修改' },
                { value: 'reject', label: '拒绝报名' },
              ]}
              value={decision}
              ariaLabel="审核结果"
              role="radiogroup"
              onChange={(value) => {
                setDecision(value as MorningDecision);
                setNoteError(null);
              }}
            />
          </div>
          <Field
            ref={noteRef}
            label="审核意见"
            name="morningReviewNote"
            multiline
            rows={3}
            maxLength={300}
            placeholder="退回或拒绝时必填，写清需要修改的内容或拒绝原因。"
            value={note}
            error={noteError}
            onInput={(event) => setNote(event.target.value)}
          />
          <Notice tone="warning">通过后会立即进入同行广场；退回或拒绝后，成员修改并重新提交会再次进入待审核。</Notice>
        </div>
      );
      footer = (
        <>
          {blacklistButton}
          <span className="flex-1" />
          <Button variant="ghost" onClick={close} disabled={busy}>取消</Button>
          <Button variant={appearance.variant} icon={CheckIcon} loading={busy} onClick={() => void submit()}>
            {appearance.label}
          </Button>
        </>
      );
    } else {
      body = (
        <div className="stack-4">
          {statusRow}
          {identity}
          <hr className="morning-divider" />
          {projection}
          <hr className="morning-divider" />
          <DefinitionList
            rows={[
              ['审核人', card.reviewedBy || '—'],
              ['审核时间', card.reviewedAt ? fullDateTime(card.reviewedAt) : '—'],
              ['审核意见', card.reviewNote || '—'],
            ]}
          />
          <Notice tone="info">只有「待审核」名片可以提交审核结果。已处理记录保留在这里供复核。</Notice>
        </div>
      );
      footer = (
        <>
          {blacklistButton}
          <span className="flex-1" />
          {closeButton}
        </>
      );
    }
  } else if (failure) {
    body = <ErrorState title="报名名片无法加载" error={failure} onRetry={() => void reload()} />;
    footer = (
      <>
        <span className="flex-1" />
        {closeButton}
      </>
    );
  } else {
    body = (
      <div className="stack-5" aria-busy={loading || undefined}>
        <SkeletonRows count={4} />
      </div>
    );
    footer = (
      <>
        <span className="flex-1" />
        {closeButton}
      </>
    );
  }

  return (
    <Drawer
      open
      eyebrow="早安晚安 · 报名审核"
      title="审核报名名片"
      description={cardId}
      width={580}
      onController={setController}
      onOpenChange={onOpenChange}
      footer={footer}
    >
      {body}
    </Drawer>
  );
}

/* --------------------------------------------------------------------------
   成员预览 — morning.js:365-432 (read-only, so no draft guard)
   -------------------------------------------------------------------------- */

export interface MorningMemberDrawerProps {
  member: MorningMemberRow;
  onDone: () => void | Promise<void>;
  onOpenBlacklist: OpenMorningBlacklist;
  onOpenChange: (open: boolean) => void;
}

export function MorningMemberDrawer({ member, onDone, onOpenBlacklist, onOpenChange }: MorningMemberDrawerProps): ReactElement {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [controller, setController] = useState<OverlayController | null>(null);
  const { close, navigate } = useOverlayNavigation(controller, onOpenChange);
  const blacklisted = Boolean(member.blacklisted);

  const release = useCallback(async () => {
    if (busyRef.current || !member.blacklistId) return;
    const confirmed = await confirmAction({
      title: '解除拉黑？',
      description: '解除后该成员可以重新报名；原名片不会自动恢复。',
      confirmLabel: '解除拉黑',
    });
    if (!confirmed) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const payload = await releaseMorningBlacklist(member.blacklistId);
      notifyCommunity({ tone: 'success', title: '已解除拉黑', message: payload.message });
      busyRef.current = false;
      setBusy(false);
      close();
      await onDone();
    } catch (caught) {
      notifyCommunity(communityFailure(caught, '解除拉黑未完成'));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [member.blacklistId, close, onDone]);

  return (
    <Drawer
      open
      eyebrow="早安晚安 · 成员预览"
      title={member.nickname || member.realName || member.accountId || ''}
      description={member.cardId || member.accountId || ''}
      width={560}
      onController={setController}
      onOpenChange={onOpenChange}
      footer={
        <>
          {blacklisted ? (
            <Button variant="secondary" icon={RefreshIcon} loading={busy} disabled={!member.blacklistId} onClick={() => void release()}>
              解除拉黑
            </Button>
          ) : (
            <Button
              variant="danger"
              icon={ShieldIcon}
              disabled={blacklisted}
              onClick={() => void navigate(() => onOpenBlacklist(member, '成员预览'))}
            >
              拉黑账号
            </Button>
          )}
          <span className="flex-1" />
          <Button variant="ghost" onClick={close} disabled={busy}>关闭</Button>
        </>
      }
    >
      <div className="stack-4">
        <div className="row-3 row-wrap">
          <StatusFor value={member.status} />
          {blacklisted ? <Badge tone="error" icon={ShieldIcon}>已拉黑</Badge> : <Badge tone="success">正常</Badge>}
        </div>
        <DefinitionList
          rows={[
            ['账号', member.accountId || '—'],
            ['真实姓名', member.realName || '—'],
            ['学号', member.studentId || '—'],
            ['性别', member.gender || '—'],
            ['校区', member.campus || '—'],
            ['学院', member.department || '未填写'],
            ['年级', member.grade || '未填写'],
            ['提交时间', member.submittedAt ? fullDateTime(member.submittedAt) : '—'],
            ['发布时间', member.publishedAt ? fullDateTime(member.publishedAt) : '—'],
            ['审核人', member.reviewedBy || '—'],
          ]}
        />
        <div className="stack-2">
          <p className="t-label">兴趣标签</p>
          <TagBadges tags={member.interestTags} />
        </div>
        {blacklisted ? (
          <Notice tone="warning" title="黑名单记录">{`拉黑原因：${member.blacklistReason || '—'}`}</Notice>
        ) : (
          <Notice tone="neutral">成员当前未被拉黑。</Notice>
        )}
      </div>
    </Drawer>
  );
}

/* --------------------------------------------------------------------------
   名片资料更新 — morning.js:434-564
   -------------------------------------------------------------------------- */

export interface MorningRevisionDrawerProps {
  revisionId: string;
  onDone: () => void | Promise<void>;
  onOpenChange: (open: boolean) => void;
}

export function MorningRevisionDrawer({ revisionId, onDone, onOpenChange }: MorningRevisionDrawerProps): ReactElement {
  const load = useCallback(async () => (await fetchMorningRevision(revisionId)).revision, [revisionId]);
  const { record: revision, failure, loading, reload } = useRecordLoad<MorningRevisionRow>(load);
  const [decision, setDecision] = useState<MorningDecision>('approve');
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [controller, setController] = useState<OverlayController | null>(null);
  const noteRef = useRef<FieldHandle | null>(null);

  const guard = useDrawerDraft(controller, {
    readFields: () => [{ note }],
    readExtraState: () => ({ decision }),
    isBusy: () => busyRef.current,
  });
  const { close } = useOverlayNavigation(controller, onOpenChange);

  const pending = revision?.status === REVISION_STATUS.PENDING;
  const appearance = REVISION_APPEARANCE[decision];

  const submit = useCallback(async () => {
    if (busyRef.current || !revision || !pending) return;
    const value = note.trim();
    if (decision !== 'approve' && !value) {
      setNoteError('退回或拒绝必须填写审核意见');
      shakeMorningField(noteRef.current);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      const payload = await reviewMorningRevision(revision.id, {
        decision,
        note: value,
        expectedVersion: revision.version,
      });
      guard?.markSaved();
      notifyCommunity({ tone: 'success', title: '资料更新已处理', message: payload.message });
      busyRef.current = false;
      setBusy(false);
      close();
      await onDone();
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 400) {
        // Native :549-552 — the revision drawer does NOT shake on a 400.
        setNoteError(caught.message);
      } else if (caught instanceof ApiError && caught.status === 409) {
        notifyCommunity({ tone: 'warning', title: '资料状态已变化', message: caught.message });
      } else {
        notifyCommunity(communityFailure(caught, '资料更新审核未完成'));
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [revision, pending, note, decision, guard, close, onDone]);

  const closeButton = (
    <Button variant="ghost" onClick={close} disabled={busy}>关闭</Button>
  );

  let body: ReactNode;
  let footer: ReactNode;
  if (revision) {
    body = (
      <div className="stack-4">
        <div className="row-3 row-wrap">
          <StatusFor value={revision.status} />
          <Badge tone="neutral">{revision.realName || revision.accountId || ''}</Badge>
        </div>
        <DefinitionList
          rows={[
            ['名片编号', <CopyableCode key="revision-card" value={revision.cardId ?? ''} />],
            ['昵称', revision.nickname || '—'],
            ['校区', revision.campus || '—'],
            ['学院', revision.showDepartment ? revision.department || '—' : '不公开'],
            ['年级', revision.showGrade ? revision.grade || '—' : '不公开'],
            ['兴趣标签', (revision.interestTags ?? []).join('、') || '—'],
            ['留言', revision.note || '—'],
            ['提交时间', revision.submittedAt ? fullDateTime(revision.submittedAt) : '—'],
          ] as ([string, ReactNode] | null | false)[]}
        />
        <Notice tone="warning">通过后会直接替换广场上的公开昵称、校区、兴趣标签、留言及学院/年级展示设置。</Notice>
        {pending ? (
          <>
            <Segmented
              items={[
                { value: 'approve', label: '通过并更新广场' },
                { value: 'return', label: '退回修改' },
                { value: 'reject', label: '拒绝更新' },
              ]}
              value={decision}
              ariaLabel="资料更新审核结果"
              role="radiogroup"
              onChange={(value) => setDecision(value as MorningDecision)}
            />
            <Field
              ref={noteRef}
              label="审核意见"
              name="revisionReviewNote"
              multiline
              rows={3}
              maxLength={300}
              placeholder="退回或拒绝时必填。"
              value={note}
              error={noteError}
              onInput={(event) => setNote(event.target.value)}
            />
          </>
        ) : (
          <DefinitionList
            rows={[
              ['审核人', revision.reviewedBy || '—'],
              ['审核时间', revision.reviewedAt ? fullDateTime(revision.reviewedAt) : '—'],
              ['审核意见', revision.reviewNote || '—'],
            ]}
          />
        )}
      </div>
    );
    // Native keeps the initial footer (关闭 only, no spacer) until a pending revision renders.
    footer = pending ? (
      <>
        <span className="flex-1" />
        <Button variant="ghost" onClick={close} disabled={busy}>取消</Button>
        <Button variant={appearance.variant} icon={CheckIcon} loading={busy} onClick={() => void submit()}>
          {appearance.label}
        </Button>
      </>
    ) : (
      closeButton
    );
  } else if (failure) {
    body = <ErrorState title="资料更新无法加载" error={failure} onRetry={() => void reload()} />;
    footer = closeButton;
  } else {
    body = (
      <div className="stack-4" aria-busy={loading || undefined}>
        <Notice tone="neutral">正在读取资料更新…</Notice>
      </div>
    );
    footer = closeButton;
  }

  return (
    <Drawer
      open
      eyebrow="早安晚安 · 资料更新审核"
      title="名片资料更新"
      description="审核通过后会更新广场名片；审核期间原名片继续展示。"
      width={620}
      onController={setController}
      onOpenChange={onOpenChange}
      footer={footer}
    >
      {body}
    </Drawer>
  );
}