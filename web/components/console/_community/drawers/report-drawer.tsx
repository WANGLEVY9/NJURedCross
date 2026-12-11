'use client';

/**
 * report-drawer.tsx — birthday 举报处理抽屉（C 切片独占）。
 *
 * 逐字移植 `public/app/console/pages/community-birthday.js:1296-1531`：
 * 三态 pending / processed / edit + 处理完成流（下一条 / 完成），受理=handle（撤下祝福）、
 * 驳回=dismiss；编辑保存后回 processed 且 `acknowledgedAt` 清空（举报人需重新确认）。
 *
 * 冻结契约：
 *  - 草稿守卫 useDrawerDraft 装在 effect（绝不 useMemo）；写成功只 markSaved()，
 *    绝不 release()（R3 / §8 D5）。切态后 DOM 变了，所以在 commit 之后重新基线，
 *    否则「完成」态会被守卫当成脏草稿而拦住关闭。
 *  - 成功分支先 busyRef=false / setBusy(false) 再 close()（overlay/draft.ts:70
 *    在 isBusy() 为真时直接拒绝关闭）。
 *  - 读失败一律 ErrorState + retry（CommunityRegion 负责）；写失败走 flash 中继
 *    notifyCommunity —— OverlayHost 在 FlashProvider 外渲染抽屉体，不能用 useFlash()。
 *  - 「找下一条」二次读失败保留降级（next=null → 完成态），但补一条中性说明，
 *    不误报成功（R4）。
 *  - 遥测：所有读写经 community-api → request<T>，绝不外包 timeBrowserPhase(...,'api')。
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { fullDateTime, relative } from '@njuredcross/shared/format';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Segmented } from '@/components/ui/segmented';
import { StatusFor } from '@/components/ui/status-indicator';
import { Drawer, Sheet, confirmAction, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { useMediaQuery } from '@/components/console/use-media';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { shake } from '@/lib/motion';
import { blacklistParticipant, decideWarmthReport, fetchWarmthReports, type ReportRow } from '../community-api';
import { communityFailure, notifyCommunity } from '../community-bits';

/* 原生 glyph 在模块加载期解析一次（react-hooks/static-components）。 */
const AlertIcon = CONSOLE_ICONS.alert ?? FALLBACK_ICON;
const CloseIcon = CONSOLE_ICONS.close ?? FALLBACK_ICON;
const CheckIcon = CONSOLE_ICONS.check ?? FALLBACK_ICON;
const EditIcon = CONSOLE_ICONS.edit ?? FALLBACK_ICON;
const ShieldIcon = CONSOLE_ICONS.shield ?? FALLBACK_ICON;
const UserIcon = CONSOLE_ICONS.user ?? FALLBACK_ICON;
const ArrowRightIcon = CONSOLE_ICONS.arrowRight ?? FALLBACK_ICON;

/** 原生 `.content-preview`（admin.css:502）—— web 样式表未定义，用 Tailwind + token 复刻。 */
const CONTENT_PREVIEW =
  't-secondary max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-line bg-surface-muted p-4 leading-[var(--lh-relaxed)]';

type ReportPhase = 'pending' | 'processed' | 'edit' | 'done';
type ReportAction = 'handle' | 'dismiss';

/** 原生 editAction 初值：已处理→handle，其余（含已驳回）→dismiss。 */
function initialAction(report: ReportRow): ReportAction {
  return report.status === '已处理' ? 'handle' : 'dismiss';
}

function shakeField(handle: FieldHandle | null): void {
  const node = handle?.control?.closest('[data-slot="field"]');
  shake(node instanceof HTMLElement ? node : (handle?.control ?? null));
}

function metaLine(report: ReportRow): string {
  return [
    report.nickname ? `署名：${report.nickname}` : '',
    report.category ? `分类：${report.category}` : '',
    report.author ? `投稿人：${report.author}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** reportInfo()：三态共用的只读举报信息 + 举报人入口 + 多次被举报警示。 */
function ReportInfo({ report, onOpenMember }: { report: ReportRow; onOpenMember: (ref: string) => void }) {
  const meta = metaLine(report);
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <StatusFor value={report.status} />
        <Button
          variant="ghost"
          size="sm"
          icon={UserIcon}
          disabled={!report.reporterStudentId}
          onClick={() => onOpenMember(report.reporterStudentId ?? '')}
        >
          {`举报人 ${report.reporterStudentId || '—'}`}
        </Button>
      </div>
      <div className="stack-2">
        <p className="t-label">被举报祝福</p>
        <div className={CONTENT_PREVIEW}>{report.content || '（原文不可用）'}</div>
        {meta ? <p className="t-caption t-muted">{meta}</p> : null}
      </div>
      <div className="stack-2">
        <p className="t-label">举报理由</p>
        <div className={CONTENT_PREVIEW}>{report.reason}</div>
      </div>
      {(report.authorReportCount ?? 0) >= 2 ? (
        <Notice tone="warning" title="多次被举报">
          {`该作者已被举报 ${report.authorReportCount} 次，建议核实后拉黑（拉黑会一并踢出计划并邮件告知本人）。`}
        </Notice>
      ) : null}
    </>
  );
}

export interface ReportDrawerProps {
  report: ReportRow;
  /** 写成功后：region.reload() + scheduleTodos()（壳提供的 1500ms 防抖）。 */
  onDone: () => void;
  onOpenChange: (open: boolean) => void;
  /** 抽屉→抽屉：举报人 / 被举报人资料（member 抽屉属 B 切片，由 region 承接）。 */
  onOpenMember: (ref: string) => void;
  /** 完成流「下一条」：先关本抽屉，再由 region 打开下一份待处理举报。 */
  onNext: (report: ReportRow) => void;
}

export function ReportDrawer({ report, onDone, onOpenChange, onOpenMember, onNext }: ReportDrawerProps) {
  const narrow = useMediaQuery('(max-width: 720px)');
  const Surface = narrow ? Sheet : Drawer;
  /** 原生就地改 report（:1510-1514）；React 的 region.data 不可变，故持一份本地副本。 */
  const [view, setView] = useState<ReportRow>(report);
  const [phase, setPhase] = useState<ReportPhase>(report.status === '待处理' ? 'pending' : 'processed');
  const [action, setAction] = useState<ReportAction>(initialAction(report));
  const [note, setNote] = useState(report.resolutionNote || '');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [actionSaved, setActionSaved] = useState(false);
  const [done, setDone] = useState<{ action: ReportAction; next: ReportRow | null; nextFailed: boolean } | null>(null);
  const [controller, setController] = useState<OverlayController | null>(null);
  const noteRef = useRef<FieldHandle | null>(null);

  const guard = useDrawerDraft(controller, {
    readExtraState: () => ({ action, phase }),
    isBusy: () => busyRef.current,
  });

  // 切态后 body 换了 DOM：在 commit 之后重新基线，等价于原生 showEdit/cancel 的
  // markSaved()，也替代原生完成流里的 release()（R3：绝不永久解除守卫）。
  useEffect(() => {
    if (phase === 'pending') return;
    guard?.markSaved();
  }, [phase, guard]);

  const close = useCallback(() => {
    if (controller) void controller.close();
    else onOpenChange(false);
  }, [controller, onOpenChange]);

  const openMember = useCallback(
    (ref: string) => {
      if (!ref) return;
      onOpenMember(ref);
      close();
    },
    [onOpenMember, close],
  );

  /** authorActions()：被举报人资料 + 多次被举报时的拉黑入口。 */
  const blacklistAuthor = useCallback(async () => {
    if (busyRef.current) return;
    const target = view;
    if (!target.authorRef) return;
    if ((await guard?.canLeave()) === false) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const confirmed = await confirmAction({
        title: '拉黑该投稿人？',
        description: `${target.author || '该作者'} 已被举报 ${target.authorReportCount} 次；拉黑会同时踢出其生日祝福计划，并邮件告知本人。`,
        confirmLabel: '拉黑并踢出',
        tone: 'danger',
        details: [`最近一次举报理由：${target.reason}`],
      });
      if (!confirmed) return;
      await blacklistParticipant({ participantRef: target.authorRef, reason: `多次被举报：${target.reason}` });
      guard?.markSaved();
      notifyCommunity({ tone: 'success', title: '已拉黑该成员', message: target.author || '' });
      busyRef.current = false;
      setBusy(false);
      onDone();
      close();
    } catch (error) {
      notifyCommunity(communityFailure(error, '操作未完成'));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [view, guard, onDone, close]);

  const submit = useCallback(
    async (next: ReportAction) => {
      if (busyRef.current || actionSaved) return;
      setNoteError(null);
      const value = note.trim();
      if (next === 'handle' && !value) {
        setNoteError('受理举报必须填写处理意见');
        shakeField(noteRef.current);
        return;
      }
      busyRef.current = true;
      setBusy(true);
      try {
        await decideWarmthReport(view.id, next, { note: value });
        setActionSaved(true);
        guard?.markSaved();
        notifyCommunity({
          tone: 'success',
          title: next === 'handle' ? '举报已受理' : '举报已驳回',
          message: next === 'handle' ? '该祝福已从祝福库撤下。' : '已记录驳回结论。',
        });
        onDone();
        let following: ReportRow | null = null;
        let nextFailed = false;
        try {
          const list = await fetchWarmthReports();
          following = (list.reports || []).find((row) => row.status === '待处理' && row.id !== view.id) ?? null;
        } catch {
          // R4：非关键读失败降级为「没有下一条」，但下面补中性说明，不误报成功。
          nextFailed = true;
        }
        setDone({ action: next, next: following, nextFailed });
        setPhase('done');
      } catch (error) {
        notifyCommunity(communityFailure(error, '处理未完成'));
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [actionSaved, note, view.id, guard, onDone],
  );

  const enterEdit = useCallback(() => {
    setAction(initialAction(view));
    setNote(view.resolutionNote || '');
    setNoteError(null);
    setPhase('edit');
  }, [view]);

  const cancelEdit = useCallback(async () => {
    if ((await guard?.canLeave()) === false) return;
    setAction(initialAction(view));
    setNote(view.resolutionNote || '');
    setNoteError(null);
    setPhase('processed');
  }, [guard, view]);

  const submitEdit = useCallback(async () => {
    if (busyRef.current) return;
    setNoteError(null);
    const value = note.trim();
    if (!value) {
      setNoteError('请填写处理意见');
      shakeField(noteRef.current);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      const result = await decideWarmthReport(view.id, action, { note: value });
      guard?.markSaved();
      setView((previous) => ({
        ...previous,
        status: result.report?.status || (action === 'handle' ? '已处理' : '已驳回'),
        resolutionNote: result.report?.resolutionNote ?? value,
        handledBy: result.report?.handledBy || previous.handledBy,
        handledAt: result.report?.handledAt || new Date().toISOString(),
        acknowledgedAt: null,
      }));
      onDone();
      notifyCommunity({ tone: 'success', title: '举报处理已更新', message: '举报人重新确认前，该结果会继续显示在置顶提醒中。' });
      setPhase('processed');
    } catch (error) {
      notifyCommunity(communityFailure(error, '处理未完成'));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [view.id, action, note, guard, onDone]);

  const authorActions = (
    <>
      {view.authorRef ? (
        <Button variant="primary" size="sm" icon={UserIcon} onClick={() => openMember(view.authorRef ?? '')}>
          被举报人资料
        </Button>
      ) : null}
      {(view.authorReportCount ?? 0) >= 2 && view.authorRef ? (
        <Button variant="danger" size="sm" icon={ShieldIcon} loading={busy} onClick={() => void blacklistAuthor()}>
          拉黑该作者
        </Button>
      ) : null}
    </>
  );

  const noteField = (
    <Field
      ref={noteRef}
      label="处理意见"
      name="reportNote"
      multiline
      rows={3}
      maxLength={500}
      placeholder="受理时必须说明处理方式，例如：已核实并撤下该祝福。"
      value={note}
      error={noteError}
      onInput={(event) => setNote(event.target.value)}
    />
  );

  let body: ReactNode;
  let footer: ReactNode;
  if (phase === 'done' && done) {
    const nextReport = done.next;
    body = (
      <div className="stack-4">
        <Notice tone="success" title="处理完成">
          {`${done.action === 'handle' ? '已受理并撤下该祝福' : '已驳回该举报'}：举报 ${view.id}。${
            done.next ? '还有待处理的举报，可以直接继续。' : '没有其他待处理的举报了，本次处理流程结束。'
          }`}
        </Notice>
        {done.nextFailed ? <Notice tone="neutral">未能确认是否还有下一条待处理举报，可回到列表刷新后查看。</Notice> : null}
      </div>
    );
    footer = (
      <>
        <span className="flex-1" />
        {nextReport ? (
          <Button
            variant="primary"
            icon={ArrowRightIcon}
            onClick={() => {
              onNext(nextReport);
              close();
            }}
          >
            下一条
          </Button>
        ) : (
          <Button variant="primary" onClick={close}>完成</Button>
        )}
      </>
    );
  } else if (phase === 'pending') {
    body = (
      <div className="stack-4">
        <ReportInfo report={view} onOpenMember={openMember} />
        {noteField}
        <Notice tone="warning">受理成立会把该条祝福从祝福库撤下（不再参与匹配或投递）。</Notice>
      </div>
    );
    footer = (
      <>
        {authorActions}
        <span className="flex-1" />
        <Button variant="secondary" icon={CloseIcon} loading={busy} onClick={() => void submit('dismiss')}>驳回举报</Button>
        <Button variant="danger" icon={AlertIcon} loading={busy} onClick={() => void submit('handle')}>受理并撤下</Button>
      </>
    );
  } else if (phase === 'edit') {
    body = (
      <div className="stack-4">
        <ReportInfo report={view} onOpenMember={openMember} />
        <div className="flex flex-col gap-1.5" data-slot="field">
          <p className="t-label text-ink-secondary">处理结果</p>
          <Segmented
            items={[
              { value: 'handle', label: '受理并撤下' },
              { value: 'dismiss', label: '驳回举报' },
            ]}
            value={action}
            ariaLabel="处理结果"
            role="radiogroup"
            onChange={(value) => {
              setAction(value as ReportAction);
              setNoteError(null);
            }}
          />
        </div>
        {noteField}
        <Notice tone="warning">修改处理结果会同步更新举报人可见的结论；受理会撤下祝福，改为驳回会恢复仍在库中的祝福。</Notice>
      </div>
    );
    footer = (
      <>
        {authorActions}
        <span className="flex-1" />
        <Button variant="ghost" onClick={() => void cancelEdit()} disabled={busy}>取消</Button>
        <Button variant="primary" icon={CheckIcon} loading={busy} onClick={() => void submitEdit()}>保存修改</Button>
      </>
    );
  } else {
    body = (
      <div className="stack-4">
        <ReportInfo report={view} onOpenMember={openMember} />
        <div className="stack-2">
          <p className="t-label">处理状态</p>
          <div className="flex flex-wrap items-center gap-3">
            <StatusFor value={view.status} />
            {view.handledBy ? <Badge tone="neutral">{`处理人：${view.handledBy}`}</Badge> : null}
            {view.handledAt ? <Badge tone="neutral">{`处理时间：${fullDateTime(view.handledAt)}`}</Badge> : null}
          </div>
        </div>
        <div className="stack-2">
          <p className="t-label">处理意见</p>
          <div className={CONTENT_PREVIEW}>{view.resolutionNote || '—'}</div>
        </div>
        <Notice tone={view.acknowledgedAt ? 'success' : 'neutral'} title="举报人确认">
          {view.acknowledgedAt ? `举报人已于 ${fullDateTime(view.acknowledgedAt)} 确认。` : '举报人尚未确认本次处理结果。'}
        </Notice>
      </div>
    );
    footer = (
      <>
        {authorActions}
        <span className="flex-1" />
        <Button variant="ghost" onClick={close}>关闭</Button>
        <Button variant="primary" icon={EditIcon} onClick={enterEdit}>编辑处理</Button>
      </>
    );
  }

  return (
    <Surface
      open
      eyebrow="生日祝福 · 举报处理"
      title={`举报 ${view.id}`}
      description={`投稿 ${view.submissionId} · ${relative(view.submittedAt)}`}
      width={480}
      onController={setController}
      onOpenChange={onOpenChange}
      footer={footer}
    >
      {body}
    </Surface>
  );
}