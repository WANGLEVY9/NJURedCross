'use client';

/**
 * 报名成功邮件抽屉 —— `public/app/console/pages/success-mail-composer.js`（182 行）
 *
 * 原生只 PATCH 模板草稿：真正的发送发生在「逐人批准录取」时，所以这里保留
 * `POST/PATCH /events/{id}/success-mail` 与 `{template, token}` 原样，不新增发送动作
 * （原生文案「保存草稿不会发送邮件」是业务规则，不是遗漏）。预览常驻右栏，保存前
 * 再走一次 `confirmAction`，并把渲染后的主题与正文放进 details：模板一旦保存，
 * 后续每次录取都会按它不可逆地发信。
 *
 * 覆盖层选型：可编辑表单 → Drawer，窄屏 Sheet（原生断点 800px，admin.css:1700）。
 * 用声明式而不是 `openDrawer`：OverlayHost 挂在 FlashProvider 之外，
 * `useUncertainAction` 内部的 `useFlash` 只能在页面树里执行
 * （同 `_materials/applications/reject-drawer.tsx`）。
 *
 * 宿主契约：`refresh()` 成功返回非 false、失败返回 false 或抛错
 * （原生 `activity-center.js:556-563` 的 refreshRecords）。原生把结果写回
 * `event.successMailRefreshRequired`，React 里改由 `onRefreshRequiredChange` 上抛。
 */
import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { rosterReview, type RosterReview } from '@njuredcross/shared/roster-review';
import {
  renderSuccessMail,
  successMailDefaults,
  validateSuccessMail,
  type MailEvent,
  type SuccessMail,
} from '@njuredcross/shared/result-mail';
import { useFlash } from '@/components/console/flash';
import { useMediaQuery } from '@/components/console/use-media';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { confirmAction, Drawer, Sheet, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { ApiError, request } from '@/lib/api';
import { shake } from '@/lib/motion';
import { eventBase, rosterTokenOf, textOf } from './roster-api';
import { useUncertainAction } from './uncertain-action';
import type { CatalogEvent } from './workspace-model';

const TOKENS = ['姓名', '活动名称', '日期', '时段', '地点'];
const SUBJECT_MAX = 120;
const TEXT_MAX = 5000;

const MODES = [
  { value: 'default', label: '使用平台默认邮件', description: '无需额外配置，沿用平台结果通知。' },
  { value: 'custom', label: '使用自定义邮件', description: '补充活动群号、集合安排与注意事项。' },
];

const CONFLICT_COPY = '名单或模板已变化，不能覆盖。草稿仍保留，请复制所需内容并关闭后刷新核对。';
const PASTE_COPY = '主题只能使用单行文本，请去掉换行后粘贴。';
const UNCERTAIN_TITLE = '邮件草稿保存结果待核对';
const UNCERTAIN_COPY = '网络中断，模板可能已经保存。请重新加载名单核对后再决定是否重试；重试会复用同一次提交，不会重复写入。';

interface SuccessMailWrite {
  template: SuccessMail | null;
  token: string;
}

/** roster-api 未覆盖 success-mail；路径与 body 键逐字取自原生 :129。 */
function saveSuccessMail(eventId: string, body: SuccessMailWrite): Promise<{ ok?: boolean }> {
  return request(`${eventBase(eventId)}/success-mail`, { method: 'PATCH', body });
}

function successMailOf(review: RosterReview | null): SuccessMail | null {
  const value = review?.successMail;
  if (!value || typeof value !== 'object') return null;
  const { subject, text } = value as { subject?: unknown; text?: unknown };
  return typeof subject === 'string' && typeof text === 'string' ? { subject, text } : null;
}

/* ------------------------------------------------------------------ *
 *  纯文本插入历史（原生 :44-81）
 * ------------------------------------------------------------------ */

type MailControl = HTMLInputElement | HTMLTextAreaElement;

interface InsertionSnapshot {
  value: string;
  start: number;
  end: number;
}

interface InsertionHistory {
  undo: InsertionSnapshot[];
  redo: InsertionSnapshot[];
  restoring: boolean;
  present: InsertionSnapshot;
  kind: string;
  at: number;
  /** 工具条插入：独立于浏览器撤销栈的一步（原生 :89-97）。 */
  insert: (token: string) => void;
  /** 恢复建议模板后清空历史（原生 :104）。 */
  reset: (value: string) => void;
}

interface EditorTracking {
  target: MailControl | null;
  selection: [number, number];
  composing: boolean;
  histories: Map<MailControl, InsertionHistory>;
}

/**
 * WebKit 会把 insertText 并进上一次输入事务，工具条插入必须能独立撤销，
 * 所以这里保留原生的有界（100 条）纯文本历史，而不是依赖浏览器撤销栈。
 */
function attachInsertionHistory(
  control: MailControl,
  kind: 'subject' | 'text',
  tracking: EditorTracking,
  onCommitted: (value: string) => void,
  onPasteBlocked: (() => void) | null,
): () => void {
  const snapshot = (): InsertionSnapshot => ({
    value: control.value,
    start: control.selectionStart ?? 0,
    end: control.selectionEnd ?? 0,
  });
  const history: InsertionHistory = {
    undo: [],
    redo: [],
    restoring: false,
    present: snapshot(),
    kind: '',
    at: 0,
    insert: (token: string) => {
      if (tracking.composing || control.disabled || control.readOnly) return;
      const [start, end] = tracking.selection;
      control.blur();
      control.focus();
      control.setSelectionRange(start, end);
      history.present = { value: control.value, start, end };
      history.kind = '';
      control.setRangeText(token, start, end, 'end');
      control.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText', data: token }));
      tracking.selection = [control.selectionStart ?? 0, control.selectionEnd ?? 0];
    },
    reset: (next: string) => {
      history.undo = [];
      history.redo = [];
      history.kind = '';
      history.present = { value: next, start: 0, end: 0 };
    },
  };
  tracking.histories.set(control, history);
  if (kind === 'text') tracking.target = control;

  const remember = () => {
    tracking.target = control;
    tracking.selection = [control.selectionStart ?? 0, control.selectionEnd ?? 0];
    if (history.present.value === control.value) history.present = snapshot();
  };

  const restoreInsertion = (event: Event, redo: boolean) => {
    if (tracking.composing || control.disabled || control.readOnly) return;
    event.preventDefault();
    const from = redo ? history.redo : history.undo;
    const to = redo ? history.undo : history.redo;
    const entry = from.pop();
    if (!entry) return;
    to.push(snapshot());
    history.restoring = true;
    history.kind = '';
    control.setRangeText(entry.value, 0, control.value.length, 'end');
    control.setSelectionRange(entry.start, entry.end);
    control.dispatchEvent(new Event('input', { bubbles: true }));
    history.restoring = false;
  };

  const onBeforeInput = (event: Event) => {
    const { inputType } = event as InputEvent;
    if (inputType === 'historyUndo' || inputType === 'historyRedo') {
      restoreInsertion(event, inputType === 'historyRedo');
    }
  };
  const onKeyDown = (event: Event) => {
    const key = event as KeyboardEvent;
    if (!(key.metaKey || key.ctrlKey) || key.altKey) return;
    const letter = key.key.toLowerCase();
    if (letter === 'z') restoreInsertion(event, key.shiftKey);
    else if (letter === 'y') restoreInsertion(event, true);
  };
  const onInput = (event: Event) => {
    if (!history.restoring && control.value !== history.present.value) {
      const inputType = (event as InputEvent).inputType || 'replacement';
      const now = Date.now();
      const grouped =
        inputType === history.kind &&
        ((inputType === 'insertText' && now - history.at < 750 && history.present.start === history.present.end) ||
          (inputType === 'insertCompositionText' && tracking.composing));
      if (!grouped) {
        history.undo.push(history.present);
        if (history.undo.length > 100) history.undo.shift();
      }
      history.redo = [];
      history.kind = inputType;
      history.at = now;
    }
    history.present = snapshot();
    remember();
  };
  const onCompositionStart = () => {
    tracking.composing = true;
  };
  const onCompositionEnd = () => {
    tracking.composing = false;
    remember();
    onCommitted(control.value);
  };
  const onPaste = (event: Event) => {
    const text = (event as ClipboardEvent).clipboardData?.getData('text/plain') || '';
    if (/[\r\n]/.test(text)) {
      event.preventDefault();
      onPasteBlocked?.();
    }
  };

  control.addEventListener('beforeinput', onBeforeInput);
  control.addEventListener('keydown', onKeyDown);
  control.addEventListener('input', onInput);
  control.addEventListener('compositionstart', onCompositionStart);
  control.addEventListener('compositionend', onCompositionEnd);
  if (onPasteBlocked) control.addEventListener('paste', onPaste);
  for (const type of ['focus', 'select', 'keyup', 'pointerup', 'blur']) control.addEventListener(type, remember);

  return () => {
    control.removeEventListener('beforeinput', onBeforeInput);
    control.removeEventListener('keydown', onKeyDown);
    control.removeEventListener('input', onInput);
    control.removeEventListener('compositionstart', onCompositionStart);
    control.removeEventListener('compositionend', onCompositionEnd);
    control.removeEventListener('paste', onPaste);
    for (const type of ['focus', 'select', 'keyup', 'pointerup', 'blur']) control.removeEventListener(type, remember);
    tracking.histories.delete(control);
    if (tracking.target === control) tracking.target = null;
  };
}

/* ------------------------------------------------------------------ *
 *  抽屉
 * ------------------------------------------------------------------ */

export interface SuccessMailDrawerProps {
  open: boolean;
  event: CatalogEvent;
  /** 宿主刷新名单：失败返回 false 或抛错（原生 refreshRecords 契约）。 */
  refresh: () => Promise<unknown>;
  onOpenChange: (open: boolean) => void;
  /** 原生 `event.successMailRefreshRequired` 的初值。 */
  refreshRequired?: boolean;
  /** 该标记的变化上抛给宿主持有，抽屉不再直接改写 event。 */
  onRefreshRequiredChange?: (required: boolean) => void;
}

export function SuccessMailDrawer({
  open,
  event,
  refresh,
  onOpenChange,
  refreshRequired: initialRefreshRequired = false,
  onRefreshRequiredChange,
}: SuccessMailDrawerProps): ReactElement {
  const { notify } = useFlash();
  const narrow = useMediaQuery('(max-width: 800px)');
  const Surface = narrow ? Sheet : Drawer;

  const review = rosterReview(event);
  const frozen = Boolean(review?.confirmedAt);
  const editable = event['状态'] === '报名中' && !frozen && (!review || review.phase === 'draft');
  const initial = successMailOf(review);
  const base = initial ?? successMailDefaults;
  const rosterToken = rosterTokenOf(event);

  const [custom, setCustom] = useState(Boolean(initial));
  const [subject, setSubject] = useState(base.subject);
  const [text, setText] = useState(base.text);
  const [committed, setCommitted] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [failure, setFailure] = useState('');
  const [pasteError, setPasteError] = useState('');
  const [refreshRequired, setRefreshRequired] = useState(initialRefreshRequired);
  const [busy, setBusy] = useState(false);
  const [controller, setController] = useState<OverlayController | null>(null);

  const busyRef = useRef(false);
  const definiteRef = useRef(false);
  const subjectRef = useRef<FieldHandle | null>(null);
  const textRef = useRef<FieldHandle | null>(null);
  const trackingRef = useRef<EditorTracking>({ target: null, selection: [0, 0], composing: false, histories: new Map() });
  const eventRef = useRef(event);
  const refreshRequiredRef = useRef(initialRefreshRequired);
  // 覆盖层 body 由 OverlayHost 另行提交，ref 落地时本组件不一定再渲染，
  // 所以用一个稳定的 ref 回调把「控件已挂载」变成显式依赖。
  const [controlsReady, setControlsReady] = useState(false);
  const bindSubject = useCallback((handle: FieldHandle | null) => {
    subjectRef.current = handle;
    setControlsReady(Boolean(handle?.control));
  }, []);
  const bindText = useCallback((handle: FieldHandle | null) => {
    textRef.current = handle;
    setControlsReady(Boolean(handle?.control));
  }, []);

  const { pending, uncertain, confirmLabel, run, reset } = useUncertainAction<SuccessMailWrite>({
    confirmLabel: '保存邮件草稿',
    uncertainTitle: UNCERTAIN_TITLE,
    uncertainMessage: UNCERTAIN_COPY,
  });

  useEffect(() => {
    eventRef.current = event;
    refreshRequiredRef.current = initialRefreshRequired;
  });

  const markBusy = (value: boolean) => {
    busyRef.current = value;
    setBusy(value);
  };

  const commitValue = useCallback((kind: 'subject' | 'text', value: string) => {
    setFailure('');
    if (kind === 'subject') {
      setPasteError('');
      setSubject(value);
    } else {
      setText(value);
    }
  }, [setFailure, setPasteError, setSubject, setText]);

  // 每次打开都从服务端模板重新播种，等价于原生每次点击新建一份局部状态。
  useEffect(() => {
    if (!open) return;
    const current = eventRef.current;
    const start = successMailOf(rosterReview(current));
    const seed = start ?? successMailDefaults;
    setCustom(Boolean(start));
    setSubject(seed.subject);
    setText(seed.text);
    setCommitted(false);
    setConflict(false);
    setFailure('');
    setPasteError('');
    setRefreshRequired(Boolean(current.successMailRefreshRequired) || refreshRequiredRef.current);
    definiteRef.current = false;
    busyRef.current = false;
    setBusy(false);
    reset();
  }, [open, reset]);

  const guard = useDrawerDraft(controller, {
    readFields: () => null,
    readExtraState: () => ({ subject, text, custom }),
    isBusy: () => busyRef.current,
  });

  useEffect(() => {
    if (!controlsReady) return;
    const tracking = trackingRef.current;
    const pairs: [MailControl | null, 'subject' | 'text'][] = [
      [(subjectRef.current?.control as MailControl | null) ?? null, 'subject'],
      [(textRef.current?.control as MailControl | null) ?? null, 'text'],
    ];
    const detach: (() => void)[] = [];
    for (const [control, kind] of pairs) {
      if (!control) continue;
      detach.push(
        attachInsertionHistory(
          control,
          kind,
          tracking,
          (value) => commitValue(kind, value),
          kind === 'subject' ? () => setPasteError(PASTE_COPY) : null,
        ),
      );
    }
    return () => {
      for (const off of detach) off();
    };
  }, [controlsReady, commitValue]);

  // 输入事件已同步刷新 present；此处若仍有差值，说明是 React 写入（重新播种、
  // 恢复模板），必须重设基线，否则重开抽屉后的第一次撤销会退回上一轮的值。
  useEffect(() => {
    for (const [control, history] of trackingRef.current.histories) {
      if (control.value !== history.present.value) history.reset(control.value);
    }
  });

  const value: SuccessMail | null = custom ? { subject, text } : null;
  const dirty = !committed && JSON.stringify(value) !== JSON.stringify(initial);
  const unsaved = !committed && (dirty || subject !== base.subject || text !== base.text);
  const canEdit = editable && Boolean(rosterToken) && !committed && !refreshRequired && !conflict;
  const editing = custom && editable && !committed && !refreshRequired;

  const validateField = (kind: 'subject' | 'text', current: string): string => {
    if (kind === 'subject' && pasteError) return pasteError;
    try {
      validateSuccessMail(kind === 'subject' ? { subject: current, text: '正文' } : { subject: '主题', text: current });
      return '';
    } catch (error) {
      return (error as Error).message;
    }
  };
  const subjectError = editing ? validateField('subject', subject) : '';
  const textError = editing ? validateField('text', text) : '';

  const mailEvent: MailEvent = {
    活动名称: textOf(event['活动名称']),
    报名日期: textOf(event['报名日期']),
    报名时段: textOf(event['报名时段']),
    地点: textOf(event['地点']),
  };
  const preview = renderSuccessMail(value, mailEvent, { 姓名: '志愿者' });

  const close = () => {
    if (controller) void controller.close();
    else onOpenChange(false);
  };

  const insertToken = (token: string) => {
    const tracking = trackingRef.current;
    if (!canEdit || busyRef.current || tracking.composing) return;
    const control = tracking.target;
    if (!control) return;
    tracking.histories.get(control)?.insert(token);
  };

  const restoreTemplate = async () => {
    if (!canEdit || busyRef.current) return;
    const confirmed = await confirmAction({
      title: '恢复建议模板？',
      description: '当前自定义主题和正文将被替换。恢复后仍需保存，不会发送邮件。',
      confirmLabel: '恢复模板',
    });
    if (!confirmed || busyRef.current) return;
    setSubject(successMailDefaults.subject);
    setText(successMailDefaults.text);
    setFailure('');
    setPasteError('');
    for (const [control, history] of trackingRef.current.histories) {
      history.reset(control === subjectRef.current?.control ? successMailDefaults.subject : successMailDefaults.text);
    }
    textRef.current?.focus();
  };

  const reloadRoster = async (): Promise<boolean> => {
    try {
      return (await refresh()) === false;
    } catch {
      return true;
    }
  };

  const retryRefresh = async () => {
    if (busyRef.current) return;
    markBusy(true);
    const required = await reloadRoster();
    // 守卫在 isBusy() 为真时直接拒绝关闭（overlay/draft.ts:70），必须先落 busy。
    markBusy(false);
    setRefreshRequired(required);
    onRefreshRequiredChange?.(required);
    if (!required) {
      guard?.markSaved();
      close();
    }
  };

  const submit = async () => {
    if (!canEdit || busyRef.current || !dirty) return;
    let template: SuccessMail | null;
    try {
      template = validateSuccessMail(value);
    } catch {
      shake((subjectError ? subjectRef.current?.control : textRef.current?.control) ?? null);
      return;
    }

    // 重发（pending 非空）是核对同一次提交，不再重复确认。
    if (!pending) {
      const confirmed = await confirmAction({
        title: '保存成功邮件模板？',
        description: custom
          ? '保存后，逐人批准录取时会按这份自定义模板发送报名成功邮件。本次保存不会立即发送。'
          : '保存后恢复平台默认结果通知。本次保存不会立即发送。',
        confirmLabel: '保存邮件草稿',
        details: [
          <p key="subject" className="t-secondary t-strong break-words">
            {preview.subject}
          </p>,
          <p key="text" className="t-caption t-muted whitespace-pre-wrap break-words">
            {preview.text}
          </p>,
        ],
      });
      if (!confirmed || busyRef.current) return;
    }

    definiteRef.current = false;
    markBusy(true);
    setFailure('');
    const ok = await run(
      () => ({ template, token: rosterToken ?? '' }),
      async (payload) => {
        try {
          await saveSuccessMail(event._id, payload);
        } catch (error) {
          const status = error instanceof ApiError ? error.status : 0;
          // 4xx 是明确拒绝：保留原生抽屉内联文案，不再叠一条 error flash。
          // 无状态码 / 5xx 才交回 hook——写入可能已落库，必须走核对而不是重试。
          if (status >= 400 && status < 500) {
            const isConflict = status === 409;
            setConflict(isConflict);
            setFailure(
              isConflict
                ? CONFLICT_COPY
                : `保存未完成，草稿仍保留。${(error as Error).message || '请稍后重试。'}`,
            );
            definiteRef.current = true;
            return;
          }
          throw error;
        }
      },
    );
    if (!ok || definiteRef.current) {
      markBusy(false);
      return;
    }

    // 写入已被确认：后续读失败不得把它改判成保存失败，也不得用已失效的 token 重放。
    setCommitted(true);
    guard?.markSaved();
    notify({ tone: 'success', title: custom ? '自定义邮件草稿已保存，尚未发送' : '已恢复平台默认邮件，尚未发送' });
    const required = await reloadRoster();
    setRefreshRequired(required);
    onRefreshRequiredChange?.(required);
    markBusy(false);
  };

  const modeLabel = frozen ? '模板已冻结' : custom ? '自定义邮件' : '平台默认邮件';
  const summaryHeading = frozen
    ? review?.immediate
      ? '已开始发送录取通知'
      : '名单已最终确认'
    : committed
      ? '邮件草稿已保存'
      : refreshRequired
        ? '请先核对最新名单'
        : !editable
          ? '当前仅可查看'
          : '默认邮件，无需额外配置';
  const summaryText = frozen
    ? '邮件内容已冻结，重新调整名单也不会解锁模板。'
    : committed
      ? '本次仅保存模板，没有发送邮件。关闭后可返回名单继续操作。'
      : refreshRequired
        ? '上次操作后的名单未刷新完成，请重新加载后再编辑。'
        : !editable
          ? '活动或名单当前状态不允许修改模板。'
          : '平台会生成报名结果通知。需要添加活动群号或参与安排时，可选择自定义邮件。';
  const status = busy
    ? committed
      ? '邮件已保存，正在刷新名单…'
      : '正在保存邮件草稿…'
    : committed
      ? '✓ 邮件草稿已保存 · 尚未发送'
      : frozen
        ? '模板已冻结 · 请在名单中查看发送状态'
        : conflict
          ? '名单版本冲突 · 草稿已保留'
          : uncertain
            ? '保存结果待核对 · 草稿已保留'
            : failure
              ? '保存失败 · 草稿已保留'
              : dirty
                ? '有未保存修改 · 保存后生效'
                : unsaved
                  ? '自定义草稿未保存 · 当前仍为平台默认邮件'
                  : initial
                    ? '自定义模板已保存 · 尚未发送'
                    : '当前使用平台默认邮件';
  const feedback =
    failure ||
    (refreshRequired
      ? committed
        ? '邮件已保存，但名单刷新失败。无需重复保存，请重新加载名单。'
        : '名单尚未刷新，请先重新加载。'
      : '');

  const countClass = 'text-caption font-normal text-muted tabular-nums';

  return (
    <Surface
      open={open}
      eyebrow="事务通知"
      title="报名成功邮件"
      description={textOf(event['活动名称'])}
      width={1160}
      workspace
      onController={setController}
      onOpenChange={onOpenChange}
      footer={
        <>
          <p className="t-secondary t-muted flex-1" role="status" aria-live="polite">
            {status}
          </p>
          {refreshRequired ? (
            <Button variant="secondary" disabled={busy} onClick={() => void retryRefresh()}>
              重新加载名单
            </Button>
          ) : null}
          <Button variant="ghost" disabled={busy} onClick={close}>
            关闭
          </Button>
          {!editable || committed || refreshRequired ? null : (
            <Button
              variant="primary"
              loading={busy && !committed}
              disabled={!canEdit || busy || !dirty || Boolean(subjectError || textError)}
              onClick={() => void submit()}
            >
              {confirmLabel}
            </Button>
          )}
        </>
      }
    >
      <div className="stack-4">
        {feedback ? (
          <div role="alert">
            <Notice tone="warning">{feedback}</Notice>
          </div>
        ) : null}
        {uncertain ? (
          <Notice tone="warning" title={UNCERTAIN_TITLE}>
            {UNCERTAIN_COPY}
          </Notice>
        ) : null}
        <div className="row-between row-wrap row-base border-b border-line pb-3 text-caption t-muted">
          <span className="t-strong text-accent">{modeLabel}</span>
          <span>{frozen ? '名单已确认 · 发送状态见报名名单' : '逐人批准录取后立即发送'}</span>
        </div>
        <div className="smail-split" data-mode={editing ? 'custom' : 'reader'}>
          <div className="stack-5">
            <fieldset hidden={!canEdit} className="m-0 border-0 p-0">
              <legend className="t-label mb-3 text-ink-secondary">邮件模板模式</legend>
              <div
                className={
                  editing
                    ? 'grid grid-cols-2 gap-2.5 max-[800px]:grid-cols-1'
                    : 'grid grid-cols-1 gap-2.5'
                }
              >
                {MODES.map((mode) => (
                  <label key={mode.value} className="smail-mode">
                    <input
                      type="radio"
                      name="success-mail-mode"
                      value={mode.value}
                      checked={(mode.value === 'custom') === custom}
                      disabled={busy}
                      onChange={() => {
                        setCustom(mode.value === 'custom');
                        setFailure('');
                      }}
                    />
                    <span>
                      <strong>{mode.label}</strong>
                      <span>{mode.description}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            <section hidden={editing || (canEdit && !custom)} className="stack-3">
              <h3 className="t-h3">{summaryHeading}</h3>
              <p className="t-secondary t-muted leading-[1.8]">{summaryText}</p>
            </section>

            <section hidden={!editing} aria-label="自定义邮件编辑" className="stack-5">
              <div className="row-between row-wrap row-base">
                <h3 className="t-h3">编辑邮件</h3>
                <span className="t-caption t-muted">保存后生效</span>
              </div>
              <div className="flex flex-col gap-1.5">
                <div className="row-between row-base">
                  <span className="t-label text-ink-secondary">成功邮件主题</span>
                  <span className={countClass}>
                    {subject.length} / {SUBJECT_MAX}
                  </span>
                </div>
                <Field
                  ref={bindSubject}
                  label="成功邮件主题"
                  labelHidden
                  name="success-mail-subject"
                  value={subject}
                  disabled={busy}
                  readOnly={!canEdit}
                  error={subjectError || null}
                  onInput={(event_) => {
                    if (trackingRef.current.composing) return;
                    commitValue('subject', event_.target.value);
                  }}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <div className="row-between row-base">
                  <span className="t-label text-ink-secondary">成功邮件正文</span>
                  <span className={countClass}>
                    {text.length} / {TEXT_MAX}
                  </span>
                </div>
                <div role="group" aria-label="插入邮件变量" className="row-1 row-wrap row-base py-2">
                  <span className="t-caption t-muted mr-1">插入变量</span>
                  {TOKENS.map((name) => {
                    const token = `{${name}}`;
                    return (
                      <Button
                        key={name}
                        size="sm"
                        variant="ghost"
                        aria-label={`插入变量${token}`}
                        disabled={busy || !canEdit}
                        onPointerDown={(event_) => {
                          event_.preventDefault();
                          event_.currentTarget.focus({ preventScroll: true });
                        }}
                        onClick={() => insertToken(token)}
                      >
                        {token}
                      </Button>
                    );
                  })}
                </div>
                {/* 不设 maxLength：原生靠 validateSuccessMail 报「须为1至120字的单行文本」，
                    硬截断会让超长粘贴静默丢失内容。 */}
                <Field
                  ref={bindText}
                  label="成功邮件正文"
                  labelHidden
                  name="success-mail-text"
                  multiline
                  rows={12}
                  value={text}
                  disabled={busy}
                  readOnly={!canEdit}
                  error={textError || null}
                  onInput={(event_) => {
                    if (trackingRef.current.composing) return;
                    commitValue('text', event_.target.value);
                  }}
                />
              </div>
              <div className="row-between row-wrap row-base">
                <p className="t-caption t-muted">变量按实际收件人和活动自动替换。</p>
                <Button variant="ghost" size="sm" disabled={busy || !canEdit} onClick={() => void restoreTemplate()}>
                  恢复建议模板
                </Button>
              </div>
            </section>

            <details className="mt-5 border-t border-line pt-1">
              <summary className="t-strong cursor-pointer py-3 text-secondary">发送说明</summary>
              <dl className="grid grid-cols-[5em_minmax(0,1fr)] gap-x-4 gap-y-3 py-3 text-secondary leading-[1.7]">
                <dt className="t-muted">发送时机</dt>
                <dd className="m-0">逐人批准录取后，立即触发成功邮件发送。</dd>
                <dt className="t-muted">通知对象</dt>
                <dd className="m-0">名单中的录取志愿者。</dd>
                <dt className="t-muted">内容格式</dt>
                <dd className="m-0">纯文本邮件，保留段落与换行。</dd>
              </dl>
              <p className="t-caption t-muted border-l-2 border-line-strong pl-3.5 leading-[1.8]">
                保存草稿不会发送邮件。录取后，可在报名名单中查看发送状态；发送状态不代表收件箱已送达。
              </p>
            </details>
          </div>

          <aside
            hidden={refreshRequired && !committed}
            aria-label="成功邮件预览"
            className="min-w-0 border-l border-line bg-surface-muted p-6 max-[800px]:border-t max-[800px]:border-l-0 max-[800px]:p-5"
          >
            <div className="row-between row-base mb-4">
              <strong className="text-body">邮件预览</strong>
              <span className="text-caption t-muted">仅预览 · 不会发送</span>
            </div>
            <article className="min-h-80 rounded-lg border border-line bg-surface-raised px-6 py-7 break-words">
              <h3 className="t-h3 mb-5">{preview.subject}</h3>
              <div className="row-3 row-base mb-6 border-b border-line pb-5 text-caption">
                <span className="t-muted">收件人</span>
                <strong className="font-medium">志愿者（合成示例）</strong>
              </div>
              <div className="text-body whitespace-pre-wrap leading-[1.85] break-words">{preview.text}</div>
            </article>
          </aside>
        </div>
      </div>
    </Surface>
  );
}