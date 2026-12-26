'use client';

/**
 * 物资归还 (`/materials/return`) — port of public/app/portal/pages/materials-return.js.
 *
 * No route guard: main.js:149 wraps the loader in `materialsRoute`, which is the
 * identity function (main.js:82). Anonymous visitors get a 200 with the header and
 * loginRequiredPanel in the form slot (:74); no /loans or /returns request is
 * issued before the session resolved to authenticated.
 *
 * Preserved behaviours:
 *  - one atomic Promise.all over /loans and /returns, so a failure of either lands
 *    in the single 归还信息未加载 branch (:77, :91-93);
 *  - `registrationReady === false` on either payload short-circuits the form AND
 *    clears 我的归还登记 (:79-81);
 *  - only loans without a pendingReturn are selectable, and a selection that
 *    becomes invalid after a reload falls back to the placeholder (:64-68);
 *  - quantity is capped at the loan's outstanding balance, supporting partial
 *    returns (:57, :101);
 *  - the success receipt is prepended ABOVE the rebuilt form, after the reload
 *    (:112-113), and any later refresh drops it because native rebuilds the slot;
 *  - busy is cleared before the reload, and every control is disabled while the
 *    POST is in flight (:106, :112, :115).
 *
 * Deliberate deviations:
 *  - a 401 does not `leaveTo('/login')`: `request()` clears the session and
 *    `onSessionChange` flips the page to its signed-out face (tasks-view.tsx:18-21).
 *  - the inline error notice + ghost refresh become the frozen ErrorState, whose
 *    retry label is the frozen 重新加载.
 *  - 暂无归还记录 and the no-loan state use the frozen EmptyState; the copy is
 *    native's, split across title and description.
 *  - native's `feedback` div[aria-live] (:50) is only ever cleared, never written
 *    to, so the dead region is not reproduced. Page-level feedback goes through
 *    the same live region the borrow page uses.
 *  - native renders NO overdue marker here. /loans returns plannedReturnDate but
 *    materials-return.js never reads it, so none is invented.
 *  - this page neither announces nor watches material changes: native
 *    materials-return.js does not import shared/materials-sync.js.
 */
import { Letterhead } from '@/components/portal/service-letterhead';
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { usePathname } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button, ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { useAsyncRegion } from '@/components/ui/async-region';
import { shellIcon } from '@/components/shell/icons';
import { PortalLoginPanel, usePortalSession } from '@/components/portal/session-gate';
import { type ErrorLike } from '@/lib/api';
import { useReducedMotion } from '@/lib/motion';
import { timeBrowserPhase } from '@/lib/telemetry';
import {
  BackToPlaza,
  FormSection,
  MaterialFeedbackRegion,
  MaterialReceipt,
  type MaterialFeedback,
} from '../../borrow/_borrow/bits';
import { MaterialServiceNav } from '../../borrow/_borrow/service-nav';
import { EMPTY_RETURN_MODEL, loadReturnModel, submitReturn, type ReturnModel } from './return-data';
import { balanceText, loanOptions, photoError, returnQuantityError, returnStatusLabel, returnStatusTone } from './return-model';
import { ReturnPhotoField, type PhotoFieldHandle } from './photo-field';

const InboxIcon = shellIcon('inbox');

const INTRO = '关联原借用单，登记实际交回的件数与照片。提交后由管理员核对实物，再计入共用台账。';
const LOGIN_HINT = '登录后选择属于自己的原借用单。';
const NOT_READY = '归还登记尚未开放，请联系物资负责人核对原借用单。';
const NO_LOANS_TITLE = '暂无可登记归还的借用单';
const NO_LOANS_BODY = '借用单须已出库，且没有待核对归还。历史借用的账号归属需由管理员核实。';

type FieldInput = ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>;

interface ReturnErrors {
  loan?: string;
  quantity?: string;
  photo?: string;
}

interface ReturnReceipt {
  code: string;
  name: string;
  quantity: number;
  unit: string;
}

export function ReturnView() {
  const pathname = usePathname();
  const route = pathname || '/materials/return';
  const reduced = useReducedMotion();
  const { authenticated, ready } = usePortalSession();

  const [feedback, setFeedback] = useState<MaterialFeedback | null>(null);
  const push = useCallback((next: MaterialFeedback) => setFeedback(next), []);
  const dismiss = useCallback(() => setFeedback(null), []);

  const [selectedId, setSelectedId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [note, setNote] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<ReturnErrors>({});
  const [receipt, setReceipt] = useState<ReturnReceipt | null>(null);
  const [busy, setBusy] = useState(false);
  const [operationKey, setOperationKey] = useState(() => crypto.randomUUID());
  const busyRef = useRef(false);

  const loanRef = useRef<FieldHandle>(null);
  const quantityRef = useRef<FieldHandle>(null);
  const photoRef = useRef<PhotoFieldHandle>(null);

  const region = useAsyncRegion<ReturnModel>({ load: loadReturnModel, lazy: true });
  const reload = region.reload;
  const model = region.data ?? EMPTY_RETURN_MODEL;
  const loans = model.loans;
  const available = loans.filter((loan) => !loan.pendingReturn);
  // :67 — a selection that is no longer offered falls back to the placeholder.
  const selected = loans.find((loan) => loan.id === selectedId && !loan.pendingReturn) ?? null;
  const history = model.records.slice().reverse();
  const failure = region.refreshError ?? region.error;

  useEffect(() => {
    if (!authenticated) return;
    setReceipt(null);
    void reload();
  }, [authenticated, reload]);

  useEffect(() => {
    void timeBrowserPhase(
      route,
      'paint',
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
  }, [route]);

  // :73 — a refresh is ignored while a submission or another load is in flight.
  const refresh = useCallback(() => {
    if (busyRef.current || region.loading) return;
    setReceipt(null);
    void reload();
  }, [reload, region.loading]);

  const onPick = useCallback((next: File | null) => {
    setFile(next);
    setErrors((previous) => ({ ...previous, photo: undefined }));
  }, []);

  const save = useCallback(async () => {
    if (busyRef.current || region.loading) return;
    setErrors({});
    if (!selected) {
      setErrors({ loan: '请选择原借用单' });
      loanRef.current?.focus();
      return;
    }
    const quantityMessage = returnQuantityError(selected, quantity);
    if (quantityMessage) {
      setErrors({ quantity: quantityMessage });
      quantityRef.current?.focus();
      return;
    }
    const photoMessage = photoError(file);
    if (photoMessage) {
      setErrors({ photo: photoMessage });
      photoRef.current?.focus();
      return;
    }
    const form = new FormData();
    form.set('applicationId', selected.id);
    form.set('quantity', String(Number(quantity)));
    form.set('note', note.trim());
    form.set('idempotencyKey', operationKey);
    if (file) form.set('photo', file);
    busyRef.current = true;
    setBusy(true);
    try {
      const result = await submitReturn(form);
      setOperationKey(crypto.randomUUID());
      photoRef.current?.reset();
      setNote('');
      setQuantity('1');
      push({ tone: 'success', title: '归还登记已提交', message: '管理员核对后才更新库存与待还数量。' });
      // :112 — busy is cleared BEFORE the reload, never after it.
      busyRef.current = false;
      setBusy(false);
      await reload();
      setReceipt({
        code: result.record.code,
        name: result.record.name,
        quantity: result.record.quantity,
        unit: result.record.unit,
      });
    } catch (error) {
      const failureLike = error as ErrorLike;
      // redirectIfAuthError: the session flip already swaps in the signed-out face.
      if (!failureLike?.isAuth) {
        push({
          tone: 'error',
          title: failureLike?.isOffline ? '网络连接中断' : '归还登记未提交',
          message: failureLike?.message || '请稍后重试，或联系平台管理员。',
        });
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [region.loading, selected, quantity, file, note, operationKey, push, reload]);

  const signedIn = ready && authenticated;
  const showForm = signedIn && region.loaded && model.ready && available.length > 0;

  return (
    <div className="view msub-page shell-container" data-reduced={reduced ? 'true' : undefined}>
      <div className="msub-formpage">
        <MaterialServiceNav active="return" />
        <header className="msub-head stack-3 letter-title">
          <Letterhead service="/materials/return" />
          <BackToPlaza />
          <h1 className="t-h1 msub-head__title">物资归还</h1>
          <p className="msub-prose">{INTRO}</p>
        </header>

        <section className="stack-4 msub-slot">
          {!ready ? (
            <div className="stack-4" role="status" aria-label="正在校验登录状态">
              <SkeletonBlock className="msub-skeleton" />
            </div>
          ) : !authenticated ? (
            <PortalLoginPanel what="物资归还" hint={LOGIN_HINT} />
          ) : (
            <>
              {/* :113 — slot.prepend(receipt) puts it above whatever buildForm()
                  rendered, including the not-ready and no-loan faces. */}
              {receipt ? (
                <MaterialReceipt
                  title="归还登记已提交"
                  rows={[
                    ['登记编号', receipt.code],
                    ['物资', `${receipt.name} · ${receipt.quantity} ${receipt.unit}`],
                    ['状态', '待管理员核对'],
                  ]}
                />
              ) : null}

              {region.loading && !region.loaded ? (
                <div className="stack-4" role="status" aria-label="正在加载归还信息">
                  <SkeletonBlock className="msub-skeleton" />
                  <SkeletonBlock className="msub-skeleton" />
                </div>
              ) : null}

              {failure ? (
                <ErrorState
                  title={region.loaded ? '归还信息更新暂未完成，正在显示此前内容' : '归还信息未加载'}
                  error={failure}
                  onRetry={refresh}
                />
              ) : null}

              {region.loaded && !model.ready ? (
                <>
                  <Notice tone="neutral">{NOT_READY}</Notice>
                  <div>
                    <Button variant="ghost" disabled={busy || region.loading} onClick={refresh}>
                      刷新借用与归还状态
                    </Button>
                  </div>
                </>
              ) : null}

              {region.loaded && model.ready && !available.length ? (
                <>
                  <EmptyState icon={InboxIcon} title={NO_LOANS_TITLE} description={NO_LOANS_BODY} />
                  <div>
                    <Button variant="ghost" disabled={busy || region.loading} onClick={refresh}>
                      刷新借用与归还状态
                    </Button>
                  </div>
                </>
              ) : null}

              {showForm ? (
                <>
                  <FormSection title="归还信息">
                    <Field
                      ref={loanRef}
                      label="原借用单"
                      name="applicationId"
                      required
                      searchable
                      options={loanOptions(loans)}
                      value={selected?.id ?? ''}
                      disabled={busy}
                      onInput={(event: FieldInput) => setSelectedId(event.target.value)}
                      error={errors.loan ?? null}
                    />
                    <p className="t-caption" aria-live="polite">
                      {balanceText(selected)}
                    </p>
                    <Field
                      ref={quantityRef}
                      label="本次归还数量"
                      name="quantity"
                      type="number"
                      required
                      min={1}
                      step={1}
                      max={selected ? selected.outstanding : null}
                      value={quantity}
                      disabled={busy}
                      onInput={(event: FieldInput) => setQuantity(event.target.value)}
                      error={errors.quantity ?? null}
                    />
                    <ReturnPhotoField ref={photoRef} file={file} onPick={onPick} busy={busy} error={errors.photo ?? null} />
                    <Field
                      label="归还说明"
                      name="note"
                      multiline
                      rows={2}
                      maxLength={500}
                      placeholder="例如分次归还、缺失或损坏情况，管理员会现场核对。"
                      value={note}
                      disabled={busy}
                      onInput={(event: FieldInput) => setNote(event.target.value)}
                    />
                  </FormSection>
                  <div className="msub-actions msub-actions--wrap">
                    <Button variant="ghost" disabled={busy || region.loading} onClick={refresh}>
                      刷新借用与归还状态
                    </Button>
                    <span className="spacer" />
                    <Button variant="primary" disabled={region.loading} onClick={save}>
                      提交归还登记
                    </Button>
                  </div>
                </>
              ) : null}
            </>
          )}
        </section>

        {signedIn && region.loaded && model.ready ? (
          <section className="stack-3 msub-mine">
            <h2 className="t-h3">我的归还登记</h2>
            {history.length ? (
              history.map((record) => (
                <Panel key={record.id}>
                  <div className="stack-2">
                    <div className="msub-actions msub-actions--wrap">
                      <b className="t-title">{`${record.name} · ${record.quantity} ${record.unit}`}</b>
                      <Badge tone={returnStatusTone(record)}>{returnStatusLabel(record)}</Badge>
                    </div>
                    <p className="t-caption">{`${record.code} · 原借用单 ${record.applicationCode}`}</p>
                    {record.reviewNote ? <p className="t-secondary">{`核对意见：${record.reviewNote}`}</p> : null}
                    {record.photoUrl ? (
                      <div>
                        <ButtonLink href={record.photoUrl} variant="ghost" target="_blank" rel="noopener">
                          查看归还照片
                        </ButtonLink>
                      </div>
                    ) : (
                      <p className="t-caption">未上传照片，管理员须核对实物。</p>
                    )}
                  </div>
                </Panel>
              ))
            ) : (
              <EmptyState icon={InboxIcon} title="暂无归还记录。" />
            )}
          </section>
        ) : null}
      </div>
      <MaterialFeedbackRegion feedback={feedback} onDismiss={dismiss} />
    </div>
  );
}