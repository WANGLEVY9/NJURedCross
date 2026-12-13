'use client';

/**
 * 审核抽屉 —— outreach.js:89-780，本域最重的组件。
 *
 * 冻结要点：
 * · D1：栏目权威值是 `chain.category`，入口值只兜底；`categoryMissing` 必须说
 *   「未登记（投稿时未选择推文栏目）」，不是「未配置」。
 * · D2：两个端点两种清单形状 —— `/opinion` 传**全量模板 + checked**，
 *   `/step` 只传**已勾选项**且 `checked:true`。不许统一。
 * · D4：意见 Word 走 `requestBlob` + `useBlobDownload` + `opinionFilename`。
 * · D5：退回成功但邮件没送达 → warning，标题仍是「已退回修改」。
 * · D6：同一级限一轮退回，`canReturn === false` 时拦截并给逐字长文案。
 * · D10：链 / 清单 / 责任人失败一律 `ErrorState` + 重试，不再是裸 caption；
 *   清单不可用时「审核通过」选不动（Segmented 没有 disabled item，改在 onChange 拦）。
 * · D11 / NOTES §11.13：成功后只 `markSaved()`。
 * · NOTES §11.30：成功分支先 `markSaved()` + 清 busy，再关抽屉。
 * · 校验顺序 ①→⑥ 与原生 :664-717 完全一致，不许重排。
 *
 * 浮层 body 由 root layout 的 OverlayHost 投影，拿不到 FlashProvider，所以一律
 * 走 bits 的 `notifyOutreach` 中继；本组件自身仍在页面树里，钩子安全。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, Check, Clock, Download, Info, Plus, X } from 'lucide-react';
import { useAsyncRegion } from '@/components/ui/async-region';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Field, ReadonlyField, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Segmented } from '@/components/ui/segmented';
import { SkeletonLine } from '@/components/ui/skeleton';
import { Drawer, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { ApiError } from '@/lib/api';
import { shake } from '@/lib/motion';
import { opinionFilename, outreachApi, resolveReviewCategory } from '../api';
import { DefinitionList, notifyOutreach, reportWriteFailure, useBlobDownload } from '../bits';
import type { AssigneePayload, ChecklistItem, ChecklistPayload, ManualEditor, OpinionRow, ReviewChainView, ReviewStepResult } from '../model';
import { AttachmentsArea } from './attachments';
import { ReviewChecklist } from './checklist';
import { EditorSlot } from './member-picker';
import { ReviewHistory } from './review-history';

export interface ReviewFlow {
  contentId: string;
  /** 内容类型（文字稿件 / 文创设计），**不是**推文栏目。 */
  kind?: string;
  /** 入口兜底栏目；public 传 `articleCategory || category`，board 不传。 */
  category?: string;
  isSubmission?: boolean;
}

export interface ReviewDrawerConfig {
  eyebrow: string;
  title: string;
  meta: ReactNode;
  content?: string;
  flow: ReviewFlow;
  /** 只有 public 投稿有附件区。 */
  attachments?: { submissionId: string; count?: number };
  /** board：closeInspector + reload + refreshTodos；public：reload + refreshTodos。 */
  onSubmitted: (result: ReviewStepResult) => void | Promise<void>;
}

const DECISIONS = [
  { value: 'approve', label: '审核通过' },
  { value: 'return', label: '退回修改' },
] as const;

const RETURN_LIMIT = '同一级已退回过一次，不能再次退回；可在下方「审核记录」里重发意见邮件。';

function assigneeLine(person?: { name?: string; email?: string } | null): string {
  return person?.name ? `${person.name}${person.email ? ` · ${person.email}` : ' · 邮箱未配置'}` : '未配置，暂停审核';
}

export function ReviewDrawer({ config, onClosed }: { config: ReviewDrawerConfig; onClosed: () => void }) {
  const { flow } = config;
  const [open, setOpen] = useState(true);
  const [controller, setController] = useState<OverlayController | null>(null);
  const [decision, setDecision] = useState<'approve' | 'return'>('approve');
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  const [opinions, setOpinions] = useState<OpinionRow[]>([]);
  const [manualEditor, setManualEditor] = useState<ManualEditor | null>(null);
  const [chain, setChain] = useState<ReviewChainView | null>(null);
  const [checklistError, setChecklistError] = useState<string | null>(null);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const doneRef = useRef(false);

  const noteRef = useRef<FieldHandle | null>(null);
  const dateRef = useRef<FieldHandle | null>(null);
  const checklistSlotRef = useRef<HTMLDivElement | null>(null);
  const editorSlotRef = useRef<HTMLDivElement | null>(null);
  const download = useBlobDownload();

  /* ---- 初始化 v3 数据（outreach.js:756-779）---- */
  const chainRegion = useAsyncRegion<{ ok: boolean; chain: ReviewChainView }>({
    load: () => outreachApi.reviewChain(flow.contentId),
  });
  const checklistRegion = useAsyncRegion<ChecklistPayload>({ load: () => outreachApi.checklist() });

  const resolvedCategory = chain ? resolveReviewCategory(chain.category, flow.category ?? '') : null;
  const assigneeRegion = useAsyncRegion<AssigneePayload>({
    load: () => outreachApi.assignees(resolvedCategory ?? ''),
    lazy: true,
  });
  const { reload: reloadAssignees } = assigneeRegion;
  useEffect(() => {
    if (resolvedCategory === null) return;
    void reloadAssignees();
  }, [resolvedCategory, reloadAssignees]);

  const chainData = chainRegion.data;
  useEffect(() => {
    const next = chainData?.chain;
    if (!next) return;
    setChain(next);
    // 初审登记过的美编回显（服务端优先取轨迹快照，老数据回落投稿表两列）。
    setManualEditor(next.manualEditor ?? null);
  }, [chainData]);

  const { data: checklistData } = checklistRegion;
  const checklist = useMemo<readonly ChecklistItem[]>(() => checklistData?.checklist ?? [], [checklistData]);
  const checklistUnavailable = Boolean(checklistRegion.error) || !checklist.length;

  const isArticle = chain?.kind === 'article';
  const isInitial = Boolean(isArticle && chain?.current?.level === 1);
  const isFinal = Boolean(isArticle && chain?.current && chain.current.level === chain.total);

  const guard = useDrawerDraft(controller, {
    readFields: () => [{ note: noteRef.current?.control?.value ?? '' }],
    readExtraState: () => ({
      decision,
      checked: [...checked].sort(),
      opinions: opinions.map((row) => ({ position: row.position, problem: row.problem, requirement: row.requirement })),
      manualEditor,
      expectedPublishDate: dateRef.current?.control?.value ?? '',
    }),
    isBusy: () => busyRef.current,
  });

  const close = useCallback(() => setOpen(false), []);

  const toggle = useCallback((id: string, on: boolean) => {
    setChecked((previous) => {
      const next = new Set(previous);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const setAll = useCallback(
    (on: boolean) => setChecked(on ? new Set(checklist.map((item) => item.id)) : new Set()),
    [checklist],
  );

  const patchOpinion = useCallback((index: number, key: keyof OpinionRow, value: string) => {
    setOpinions((previous) => previous.map((row, i) => (i === index ? { ...row, [key]: value } : row)));
  }, []);

  const filledOpinions = opinions.filter((row) => row.position || row.problem || row.requirement);

  /* ---- 意见 Word（D2：全量模板 + checked；D4：requestBlob）---- */
  const downloadOpinion = useCallback(async () => {
    try {
      const { blob, disposition } = await outreachApi.opinion(flow.contentId, {
        level: chain?.current?.level || chain?.total || 1,
        levelName: chain?.current?.name || '',
        decision,
        note: (noteRef.current?.control?.value ?? '').trim(),
        checklist: checklist.map((item) => ({ ...item, checked: checked.has(item.id) })),
        opinions: filledOpinions,
      });
      download(blob, opinionFilename(disposition, `审核意见-${config.title}.docx`));
      notifyOutreach({ tone: 'success', title: '审核意见已下载', message: '可直接回传给投稿人。' });
    } catch (error) {
      reportWriteFailure(notifyOutreach, error, '意见 Word 未生成');
    }
  }, [chain, checked, checklist, config.title, decision, download, filledOpinions, flow.contentId]);

  /* ---- 提交（校验顺序 ①→⑥ 不许重排）---- */
  const submit = useCallback(async () => {
    if (busyRef.current) return;
    noteRef.current?.setError(null);
    setChecklistError(null);
    setEditorError(null);
    const note = (noteRef.current?.control?.value ?? '').trim();

    // ① 链或清单尚未就绪
    if (!chain || (decision === 'approve' && !checklist.length)) {
      setChecklistError('审核链或检查清单尚未就绪，请刷新或联系管理员配置。');
      return;
    }
    if (decision === 'approve') {
      // ② 文字稿件初审通过前必须登记美编
      if (isInitial && !manualEditor?.studentId) {
        setEditorError('请先检索并选中美编（初审含美编招募），再提交通过。');
        shake(editorSlotRef.current);
        return;
      }
      // ③ 文字稿件终审通过前必须填预期发布时间
      if (isFinal && !dateRef.current?.control?.value) {
        dateRef.current?.setError('终审通过前必须填写预期发布时间');
        shake(dateRef.current?.control ?? null);
        return;
      }
    }
    // ④ 通过必须逐项确认
    if (decision === 'approve' && checklist.length) {
      const missing = checklist.filter((item) => !checked.has(item.id));
      if (missing.length) {
        setChecklistError(`还有 ${missing.length} 项未确认合格（如「${missing[0].item}」）。请逐项打勾确认，或改选「退回修改」。`);
        shake(checklistSlotRef.current);
        return;
      }
    }
    // ⑤ 退回必须写意见
    if (decision === 'return' && !note) {
      noteRef.current?.setError('退回修改必须填写审核意见');
      shake(noteRef.current?.control ?? null);
      return;
    }
    // ⑥ 同一级限一轮退回（D6）
    if (decision === 'return' && !chain.canReturn) {
      noteRef.current?.setError(RETURN_LIMIT);
      shake(noteRef.current?.control ?? null);
      return;
    }

    busyRef.current = true;
    setBusy(true);
    try {
      const payload = await outreachApi.reviewStep(flow.contentId, {
        decision,
        note,
        expectedLevel: chain.current?.level,
        manualEditor: manualEditor ? { name: manualEditor.name, studentId: manualEditor.studentId } : null,
        expectedPublishDate: dateRef.current?.control?.value || '',
        opinions: filledOpinions.map((row) => ({
          position: row.position,
          problem: row.problem,
          requirement: row.requirement,
          fixed: false,
        })),
        // D2：/step 只收已勾选项，服务端按 id 还原全量。
        checklist: checklist
          .filter((item) => checked.has(item.id))
          .map((item) => ({ id: item.id, category: item.category, item: item.item, standard: item.standard, checked: true })),
      });
      guard?.markSaved();
      busyRef.current = false;
      setBusy(false);
      await config.onSubmitted(payload);
      // D5：退回时意见邮件可能没发出去，语气跟着服务端投递结果走。
      const undelivered = decision === 'return' && Boolean(payload?.deliveryStatus) && payload.deliveryStatus !== 'sent';
      const title = decision === 'approve' ? '已审核通过' : '已退回修改';
      notifyOutreach({ tone: undelivered ? 'warning' : 'success', title, message: payload?.message || config.title });
      doneRef.current = true;
      close();
    } catch (error) {
      busyRef.current = false;
      setBusy(false);
      if (error instanceof ApiError && (error.status === 400 || error.isConflict)) {
        noteRef.current?.setError(error.message);
        shake(noteRef.current?.control ?? null);
        return;
      }
      reportWriteFailure(notifyOutreach, error, '审核未完成');
    }
  }, [chain, checked, checklist, close, config, decision, filledOpinions, flow.contentId, guard, isFinal, isInitial, manualEditor]);

  /* ---- 右栏各节（顺序固定，outreach.js:592-593）---- */
  const steps = Array.isArray(chain?.steps) ? chain.steps : Array.isArray(chain?.chain) ? chain.chain : [];

  const chainSlot = chainRegion.error ? (
    <ErrorState title="审核链无法加载" error={chainRegion.error} onRetry={chainRegion.reload} />
  ) : !chain ? (
    <div className="stack-2">
      <SkeletonLine width="w-70" />
      <SkeletonLine width="w-55" />
    </div>
  ) : (
    <div className="stack-2">
      <p className="t-label">{`${chain.kindLabel || '审核链'}（${chain.passed}/${chain.total} 级已完成）`}</p>
      <div className="row-wrap row-2">
        {steps.map((step) => {
          const passed = Boolean(step.done) || step.level <= chain.passed;
          const current = step.level === (chain.current?.level || 0);
          return (
            <Badge key={step.level} tone={passed ? 'success' : current ? 'warning' : 'neutral'} icon={passed ? Check : current ? Clock : undefined}>
              {`${step.level}. ${step.name}`}
            </Badge>
          );
        })}
      </div>
      {chain.done ? (
        <Notice tone="success" icon={Check}>
          已完成全部审核，可以创建排期任务。
        </Notice>
      ) : (
        <Notice tone="info" icon={Info}>
          {`当前待「${chain.current?.name || '—'}」处理。`}
        </Notice>
      )}
    </div>
  );

  const categorySlot = !chain ? (
    <SkeletonLine width="w-70" />
  ) : (
    <ReadonlyField
      label="当前投稿栏目"
      name="category"
      value={chain.categoryMissing ? '未登记（投稿时未选择推文栏目）' : resolvedCategory || '未配置'}
    />
  );

  const assigneeSlot = assigneeRegion.error ? (
    <ErrorState title="责任人无法加载" error={assigneeRegion.error} onRetry={assigneeRegion.reload} />
  ) : assigneeRegion.data ? (
    <div className="stack-2">
      <p className="t-label">本次审核责任人（按栏目自动匹配）</p>
      <DefinitionList
        items={[
          ['对接人（初审）', assigneeLine(assigneeRegion.data.liaison)],
          ['审核人（终审）', assigneeLine(assigneeRegion.data.reviewer)],
        ]}
      />
    </div>
  ) : (
    <div className="stack-2">
      <SkeletonLine width="w-70" />
      <SkeletonLine width="w-55" />
    </div>
  );

  const checklistSlot = checklistRegion.error ? (
    <ErrorState title="检查清单无法加载" error={checklistRegion.error} onRetry={checklistRegion.reload} />
  ) : checklistRegion.loading && !checklistRegion.loaded ? (
    <div className="stack-2">
      <SkeletonLine width="w-85" />
      <SkeletonLine width="w-55" />
    </div>
  ) : (
    <ReviewChecklist
      items={checklist}
      checked={checked}
      onToggle={toggle}
      onAll={setAll}
      error={checklistError}
      slotRef={checklistSlotRef}
    />
  );

  return (
    <Drawer
      open={open}
      eyebrow={config.eyebrow}
      title={config.title}
      width={1120}
      workspace
      onController={setController}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) onClosed();
      }}
      footer={
        <>
          {flow.isSubmission !== false ? (
            <Button variant="secondary" icon={Download} onClick={() => void downloadOpinion()}>
              生成意见 Word
            </Button>
          ) : null}
          <span className="flex-1" />
          <Button variant="ghost" onClick={close}>
            取消
          </Button>
          <Button variant="primary" icon={Check} loading={busy} onClick={() => void submit()}>
            提交审核结果
          </Button>
        </>
      }
    >
      <div className="review-workspace">
        <section className="review-preview">
          <header className="review-col__head">
            <h2 className="t-h3">作品与来源</h2>
          </header>
          <div className="review-col__body stack-5">
            {config.meta}
            <div className="review-section stack-2">
              <p className="t-label">正文</p>
              <div className="content-preview t-secondary">{config.content || '（无正文）'}</div>
            </div>
            {config.attachments ? (
              <AttachmentsArea submissionId={config.attachments.submissionId} count={config.attachments.count} />
            ) : null}
          </div>
        </section>

        <section className="review-decisions">
          <header className="review-col__head">
            <h2 className="t-h3">审核与处理</h2>
          </header>
          <div className="review-col__body stack-5">
            {chainSlot}
            {chain ? (
              <ReviewHistory chain={chain} checklist={checklist} contentId={flow.contentId} title={config.title} onChain={setChain} />
            ) : null}
            <div className="review-section stack-3">
              {categorySlot}
              {assigneeSlot}
            </div>
            {isArticle ? (
              <EditorSlot isInitial={isInitial} editor={manualEditor} onEditor={setManualEditor} slotRef={editorSlotRef} />
            ) : null}
            <p role="alert" aria-live="polite" className="t-caption flex items-center gap-1.5 text-error" hidden={!editorError}>
              {editorError ? (
                <>
                  <AlertCircle aria-hidden className="size-3.5" />
                  <span>{editorError}</span>
                </>
              ) : null}
            </p>
            <Field
              ref={dateRef}
              label="预期发布时间"
              name="expectedPublishDate"
              type="date"
              required
              className={isFinal ? undefined : 'hidden'}
            />

            {checklistSlot}

            <div className="review-section stack-2">
              <p className="t-label">修改意见（选填）</p>
              {opinions.map((row, index) => (
                <div className="review-opinion stack-2" key={index}>
                  <div className="row-2 row-between">
                    <span className="t-caption t-faint">{`意见 ${index + 1}`}</span>
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={X}
                      onClick={() => setOpinions((previous) => previous.filter((_, i) => i !== index))}
                    >
                      删除
                    </Button>
                  </div>
                  <Field
                    label="位置"
                    name={`pos-${index}`}
                    placeholder="如：第 3 段 / 封面图"
                    value={row.position ?? ''}
                    onInput={(event) => patchOpinion(index, 'position', event.target.value)}
                  />
                  <Field
                    label="问题描述"
                    name={`pb-${index}`}
                    placeholder="如：数据与活动记录不一致"
                    value={row.problem ?? ''}
                    onInput={(event) => patchOpinion(index, 'problem', event.target.value)}
                  />
                  <Field
                    label="修改要求"
                    name={`rq-${index}`}
                    placeholder="如：改为 120 人，并补一句说明"
                    value={row.requirement ?? ''}
                    onInput={(event) => patchOpinion(index, 'requirement', event.target.value)}
                  />
                </div>
              ))}
              <Button
                variant="secondary"
                size="sm"
                icon={Plus}
                onClick={() => setOpinions((previous) => [...previous, { position: '', problem: '', requirement: '' }])}
              >
                添加一条意见
              </Button>
            </div>

            <div className="review-decision stack-3">
              <p className="t-label">最终决策</p>
              <Segmented
                items={[...DECISIONS]}
                value={decision}
                role="radiogroup"
                ariaLabel="审核结果"
                onChange={(value) => {
                  // D10：清单不可用时「审核通过」选不动（Segmented 无 disabled item）。
                  if (value === 'approve' && checklistUnavailable && checklistRegion.error) {
                    setChecklistError('审核链或检查清单尚未就绪，请刷新或联系管理员配置。');
                    return;
                  }
                  setDecision(value === 'return' ? 'return' : 'approve');
                  if (value === 'return') setChecklistError(null);
                }}
              />
              <Field
                ref={noteRef}
                label="审核意见"
                name="note"
                multiline
                rows={4}
                placeholder="通过时可以留空；退回修改必须写明具体意见"
              />
            </div>
          </div>
        </section>
      </div>
    </Drawer>
  );
}