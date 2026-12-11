'use client';

/**
 * Two-phase submit: materials first, then the claim (native :266-333).
 *
 * The uncertain-outcome branch is a correctness requirement, not a nicety:
 * a 5xx or a dropped connection may mean the server already committed. Saying
 * "未提交" there invites a second press, and because a supplement mints a new
 * bundle every time, the idempotency key alone would not stop a duplicate
 * 待补充 record. So the wording stays agnostic and the claim list is read back
 * immediately (spec §6.4).
 *
 * Telemetry: `request()` owns the single `api` phase. Only the client-side
 * material preparation is timed here, as `upload`.
 */
import { request, type ApiError } from '@/lib/api';
import { timeBrowserPhase } from '@/lib/telemetry';
import { announceMaterialChange } from '@/components/console/_reimbursements/queue/sync';
import type { ReimbursementRequest } from '../model';
import { REIMBURSEMENTS_ROOT } from '../data';
import {
  HINT_REGISTERING,
  HINT_RETRY_READY,
  HINT_RETRY_UPLOAD,
  HINT_UPLOADING,
  TITLE_REJECTED,
  TITLE_UNCERTAIN,
  TITLE_UPLOAD_FAILED,
  buildUploadForm,
  submissionBody,
  validateForm,
  type FormAction,
  type FormState,
  type UploadedBundle,
} from './model';

export interface SubmitContext {
  state: FormState;
  typedUploads: boolean;
  retainOnServer: boolean;
  grouping: boolean;
  route: string;
  sessionName: string;
  dispatch: (action: FormAction) => void;
  focusField: (name: string) => void;
  onSubmitted: (request: ReimbursementRequest) => void;
  /** View-owned list refresh; the frozen props contract has no such hook. */
  onUncertain?: () => void;
  readMine: () => Promise<ReimbursementRequest[]>;
}

/** `uncertain = 已进入提交阶段 && !(4xx)` — native :320, verbatim. */
export function isUncertain(registering: boolean, status: number | undefined): boolean {
  const value = Number(status);
  return registering && !(value >= 400 && value < 500);
}

export function failureTitle(registering: boolean, uncertain: boolean): string {
  if (!registering) return TITLE_UPLOAD_FAILED;
  return uncertain ? TITLE_UNCERTAIN : TITLE_REJECTED;
}

/** ApiError does expose `code` (lib/api.ts:28, NOTES §11.19). */
export function failureMessage(error: unknown): string {
  const api = error as ApiError | null;
  const message = api?.message || '提交失败，请稍后重试。';
  return api?.code ? `${message}（错误码 ${api.code}）` : message;
}

function readBackMessage(requests: readonly ReimbursementRequest[], supplementId: string | null): string {
  if (supplementId) {
    const item = requests.find((row) => row.id === supplementId);
    return item
      ? `已回读 ${item.code}：当前状态「${item.statusLabel}」。请据此判断本次补充是否已写入。`
      : '已回读我的报销：未找到这条申请，请刷新状态后核对。';
  }
  if (!requests.length) return '已回读我的报销：当前没有申请记录，本次提交很可能未写入。';
  const latest = [...requests].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))[0];
  return `已回读我的报销：最新一条为 ${latest.code}（${latest.statusLabel}）。请核对是否为本次提交。`;
}

export async function runSubmit(context: SubmitContext): Promise<void> {
  const { state, dispatch, typedUploads, grouping } = context;
  if (state.busy || !state.files.length) return;
  dispatch({ type: 'feedback', feedback: null });
  dispatch({ type: 'warning', message: null });
  dispatch({ type: 'readBack', readBack: null });

  const validation = validateForm(state, { typedUploads, grouping });
  if (Object.keys(validation.errors).length) {
    dispatch({ type: 'errors', errors: validation.errors });
    if (validation.firstInvalid) context.focusField(validation.firstInvalid);
    return;
  }
  if (validation.issues.length) {
    dispatch({ type: 'feedback', feedback: { tone: 'error', message: validation.issues.join(' ') }, scroll: true });
    return;
  }
  if (validation.association) {
    dispatch({ type: 'feedback', feedback: { tone: 'error', message: validation.association }, scroll: true });
    return;
  }

  dispatch({ type: 'busy', busy: true });
  let bundle: UploadedBundle | null = state.bundle;
  let registering = false;
  try {
    if (!bundle) {
      dispatch({ type: 'hint', hint: HINT_UPLOADING });
      const form = await timeBrowserPhase(context.route, 'upload', () =>
        buildUploadForm(state.files, {
          typedUploads,
          revisionSource: state.revisionSource,
          retainOnServer: context.retainOnServer,
        }),
      );
      const uploaded = await request<{ bundle: UploadedBundle }>(`${REIMBURSEMENTS_ROOT}/bundles`, { method: 'POST', form });
      bundle = uploaded.bundle;
      dispatch({ type: 'bundle', bundle });
    }
    registering = true;
    dispatch({ type: 'busy', busy: true, registering: true });
    dispatch({ type: 'hint', hint: HINT_REGISTERING });
    const path = state.supplement
      ? `${REIMBURSEMENTS_ROOT}/requests/${encodeURIComponent(state.supplement.id)}/resubmit`
      : REIMBURSEMENTS_ROOT;
    const result = await request<{ request: ReimbursementRequest }>(path, {
      method: 'POST',
      body: submissionBody(state, typedUploads, bundle.id),
    });
    context.onSubmitted(result.request);
    // native :314 — the console queue/ledger listen for this refresh hint.
    announceMaterialChange('reimbursement-created');
    dispatch({ type: 'reset', name: context.sessionName });
  } catch (error) {
    const uncertain = isUncertain(registering, (error as ApiError)?.status);
    dispatch({
      type: 'feedback',
      feedback: { tone: 'error', title: failureTitle(registering, uncertain), message: failureMessage(error) },
      scroll: true,
    });
    dispatch({ type: 'hint', hint: bundle ? HINT_RETRY_READY : HINT_RETRY_UPLOAD });
    if (uncertain) {
      // Let the view refresh its own list, then read back once so the applicant
      // sees the real outcome instead of guessing.
      context.onUncertain?.();
      dispatch({ type: 'readBack', readBack: { state: 'pending', message: '正在回读我的报销，确认本次提交是否已写入。' } });
      try {
        const requests = await context.readMine();
        dispatch({ type: 'readBack', readBack: { state: 'done', message: readBackMessage(requests, state.supplement?.id ?? null) } });
      } catch {
        dispatch({
          type: 'readBack',
          readBack: { state: 'failed', message: '回读我的报销失败，请点「刷新状态」核对本次提交是否已写入。' },
        });
      }
    }
  } finally {
    dispatch({ type: 'busy', busy: false, registering: false });
  }
}