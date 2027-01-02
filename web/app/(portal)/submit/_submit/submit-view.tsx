'use client';

/**
 * 内容投稿 (native public/app/portal/pages/submit.js, 982 lines).
 *
 * Guard shape: the native route table has NO route-level guard for /submit — the
 * page itself renders `loginRequiredPanel` when the visitor is anonymous. So this
 * view uses the soft gate (PortalLoginPanel), never PortalGate, and a signed-out
 * visitor still gets the page head and a 200.
 *
 * URL: native reads `?kind=` once at load. The selection is written back with
 * history.replaceState (the events/me precedent) so a deep link survives a reload
 * and Back is unchanged. `step` is deliberately NOT a query param: native keeps it
 * in a local variable, and inventing a deep link into step 3 would let someone
 * land past the validation gates.
 */
import { Letterhead } from '@/components/portal/service-letterhead';
import { createSubmissionDraft } from '@njuredcross/shared/submission-draft';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Notice } from '@/components/ui/notice';
import { SkeletonRows } from '@/components/ui/skeleton';
import { useAsyncRegion } from '@/components/ui/async-region';
import { type FieldHandle } from '@/components/ui/field';
import { ShellLink } from '@/components/shell/shell-link';
import { shellIcon } from '@/components/shell/icons';
import { PortalLoginPanel, useAuthRedirect, usePortalSession } from '@/components/portal/session-gate';
import { ApiError } from '@/lib/api';
import { shake } from '@/lib/motion';
import { observePageResources, timeBrowserPhase } from '@/lib/telemetry';
import {
  ACTIVITY_LOAD_FAILED_BODY,
  ACTIVITY_LOAD_FAILED_TITLE,
  ARTICLE_CATEGORY_FALLBACK,
  BACK_HREF,
  BACK_LABEL,
  DESIGN_WORKGROUP_DIR_FALLBACK,
  DRAFT_RESTORED_BODY,
  DRAFT_RESTORED_TITLE,
  HEAD_BADGE,
  HEAD_LABEL,
  HEAD_PROSE,
  HEAD_TITLE,
  LOADING_LABEL,
  LOGIN_HINT,
  LOGIN_WHAT,
  RECEIPT_ARCHIVE_UNCLASSIFIED,
  RECEIPT_ARCHIVE_UNNAMED,
  SUBMIT_ERROR_TITLE,
  SUBMIT_REJECTED_TITLE,
  SUBMIT_SUCCESS_TITLE,
  SUBMIT_UNCERTAIN_BODY,
  SUBMIT_UNCERTAIN_TITLE,
  ERROR_BODY_FALLBACK,
  type SubmitKind,
} from './submit-copy';
import {
  activityChoice,
  archiveRequired,
  archiveTarget,
  bindPenName,
  loadActivityCatalog,
  loadBoundPenName,
  loadMine,
  loadWritingTypes,
  submitArticle,
  submitDesign,
  type ActivityCatalogItem,
} from './submit-data';
import {
  EMPTY_CONSENTS,
  EMPTY_FIELDS,
  fieldsFromDraft,
  hasDraftContent,
  identityOf,
  submissionBody,
  validateContentStep,
  validateSubmission,
  type SubmitConsents,
  type SubmitErrors,
  type SubmitFieldName,
  type SubmitFields,
} from './submit-form';
import { useAttachments, type AttachmentEntry } from './use-attachments';
import { useSubmitFeedback, SubmitFeedbackRegion } from './feedback';
import { useUncertainSubmit } from './uncertain-submit';
import { SubmitSteps, KindStep } from './submit-steps';
import { ContentStep } from './submit-content';
import { FinalStep, SubmitDock } from './submit-final';
import { SubmitReceipt, type ReceiptData } from './submit-receipt';

const ChevronLeftIcon = shellIcon('chevronLeft');
const ShieldIcon = shellIcon('shield');

function kindFromQuery(value: string | null): SubmitKind | null {
  return value === 'article' || value === 'design' ? value : null;
}

/** patchQuery for the one parameter this page owns; keeps the router's history state. */
function writeKind(kind: SubmitKind): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  url.searchParams.set('kind', kind);
  window.history.replaceState(window.history.state, '', url.pathname + (url.search || ''));
}

export function SubmitView() {
  const pathname = usePathname();
  const route = pathname || '/submit';
  const searchParams = useSearchParams();
  const { session, authenticated, ready } = usePortalSession();
  const identity = useMemo(() => identityOf(session.user), [session.user]);
  const onAuthError = useAuthRedirect();
  const { items, push, dismiss } = useSubmitFeedback();

  const [step, setStep] = useState(1);
  const [kind, setKind] = useState<SubmitKind>(() => kindFromQuery(searchParams.get('kind')) ?? 'article');
  const [fields, setFields] = useState<SubmitFields>({ ...EMPTY_FIELDS });
  const [errors, setErrors] = useState<SubmitErrors>({});
  const [consents, setConsents] = useState<SubmitConsents>({ ...EMPTY_CONSENTS });
  const [categories, setCategories] = useState<string[]>([...ARTICLE_CATEGORY_FALLBACK]);
  const [catalog, setCatalog] = useState<ActivityCatalogItem[]>([]);
  const [activityError, setActivityError] = useState('');
  const [penNameBound, setPenNameBound] = useState('');
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);

  const { entries, config, uploading, addFiles, retry, remove, hydrate, reset } = useAttachments({ push, onAuthError });
  const { uncertain, run, reset: resetUncertain } = useUncertainSubmit({
    push,
    uncertainTitle: SUBMIT_UNCERTAIN_TITLE,
    uncertainMessage: SUBMIT_UNCERTAIN_BODY,
  });

  const fieldHandles = useRef(new Map<SubmitFieldName, FieldHandle>());
  const consentNodes = useRef(new Map<keyof SubmitConsents, HTMLDivElement>());
  const [drafts] = useState(createSubmissionDraft);
  const draftActivity = useRef('');
  const draftCategory = useRef('');
  // Hydrating a draft or showing the guest panel is not a user edit.
  const draftMuted = useRef(true);
  const restored = useRef(false);
  const penFetched = useRef(false);

  const register = useCallback((name: SubmitFieldName, handle: FieldHandle | null) => {
    if (handle) fieldHandles.current.set(name, handle);
    else fieldHandles.current.delete(name);
  }, []);

  const registerConsent = useCallback((name: keyof SubmitConsents, node: HTMLDivElement | null) => {
    if (node) consentNodes.current.set(name, node);
    else consentNodes.current.delete(name);
  }, []);

  /** shake(invalid) + invalid.control.focus(), on the field wrapper the primitive renders. */
  const flagField = useCallback((name: SubmitFieldName) => {
    const handle = fieldHandles.current.get(name);
    shake((handle?.control?.closest('[data-slot="field"]') as HTMLElement | null) ?? null);
    handle?.focus();
  }, []);

  const goToStep = useCallback((next: number) => {
    setStep(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const onField = useCallback((name: SubmitFieldName, value: string) => {
    draftMuted.current = false;
    if (name === 'center' || name === 'activity') draftActivity.current = '';
    if (name === 'articleCategory') draftCategory.current = '';
    setFields((current) =>
      // Changing department clears the activity: no cross-department mismatch.
      name === 'center' ? { ...current, center: value, activity: '' } : { ...current, [name]: value },
    );
  }, []);

  const onConsent = useCallback((name: keyof SubmitConsents, value: boolean) => {
    draftMuted.current = false;
    setConsents((current) => ({ ...current, [name]: value }));
  }, []);

  const chooseKind = useCallback((next: SubmitKind) => {
    draftMuted.current = false;
    setKind(next);
    writeKind(next);
  }, []);

  /* The activity catalog requires a member session. Keep guest visits read-only. */

  useEffect(() => {
    if (!ready || !authenticated) return;
    let alive = true;
    void loadWritingTypes()
      .then((list) => {
        if (!alive) return;
        setCategories(list);
        // The column decides the archive fold; a draft column the server no longer
        // lists must not stay selected (native's select would drop it too).
        const saved = draftCategory.current;
        draftCategory.current = '';
        setFields((current) => {
          const wanted = saved || current.articleCategory;
          return { ...current, articleCategory: list.includes(wanted) ? wanted : '' };
        });
      })
      .catch(() => {
        /* fallback list stays; a dictionary failure never blocks a submission */
      });
    void loadActivityCatalog()
      .then((list) => {
        if (!alive) return;
        setCatalog(list);
        setActivityError('');
        const keep = draftActivity.current;
        draftActivity.current = '';
        if (!keep) return;
        setFields((current) =>
          activityChoice(list, current.center).options.some((option) => option.value === keep)
            ? { ...current, activity: keep }
            : current,
        );
      })
      .catch((error) => {
        if (!alive) return;
        // Never fall back to free text: the directory name must match the table.
        setActivityError((error as Error)?.message || '');
        push({ tone: 'warning', title: ACTIVITY_LOAD_FAILED_TITLE, message: ACTIVITY_LOAD_FAILED_BODY });
      });
    return () => {
      alive = false;
    };
  }, [ready, authenticated, push]);

  /* ---- server truth for the storage switch and the surviving slots ---------- */

  const mine = useAsyncRegion({ load: loadMine, lazy: true });
  const reloadMine = mine.reload;
  useEffect(() => {
    if (authenticated) void reloadMine();
  }, [authenticated, reloadMine]);
  const mineData = mine.data;
  useEffect(() => {
    // Native swallows this failure: the upload area stays on its conservative
    // "not open" default, so the region's error surface is deliberately not drawn.
    if (mineData) hydrate(mineData);
  }, [mineData, hydrate]);

  /* ---- pen name binding ---------------------------------------------------- */

  useEffect(() => {
    if (identity.penName) setPenNameBound(identity.penName);
  }, [identity.penName]);

  useEffect(() => {
    if (!authenticated || penNameBound || penFetched.current) return;
    penFetched.current = true;
    let alive = true;
    void loadBoundPenName()
      .then((name) => {
        if (!alive || !name) return;
        setPenNameBound(name);
        setFields((current) => ({ ...current, penName: name }));
      })
      .catch(() => {
        /* not signed in or offline: stay editable, the server still validates */
      });
    return () => {
      alive = false;
    };
  }, [authenticated, penNameBound]);

  /* ---- draft restore + debounced save -------------------------------------- */

  useEffect(() => {
    if (!ready || !authenticated || restored.current) return;
    restored.current = true;
    const draft = drafts.load();
    if (!draft) return;
    draftActivity.current = draft.activity || '';
    draftCategory.current = draft.articleCategory || '';
    const initial = fieldsFromDraft(draft);
    // Custom columns wait for the server dictionary before becoming selectable.
    if (!ARTICLE_CATEGORY_FALLBACK.includes(initial.articleCategory)) initial.articleCategory = '';
    setFields(initial);
    const draftKind = kindFromQuery(draft.kind ?? null);
    if (!kindFromQuery(searchParams.get('kind')) && draftKind) {
      setKind(draftKind);
      writeKind(draftKind);
    }
    if (hasDraftContent(draft)) {
      push({ tone: 'info', title: DRAFT_RESTORED_TITLE, message: DRAFT_RESTORED_BODY });
    }
  }, [drafts, ready, authenticated, push, searchParams]);

  // Client-side navigation can hide or unmount this form without a pagehide.
  useLayoutEffect(() => drafts.flush, [drafts]);
  useLayoutEffect(() => {
    if (!ready || !authenticated || draftMuted.current) return drafts.cancel();
    // Pending choices belong in storage only until their catalogs validate them.
    drafts.schedule(() => ({
      kind, ...fields,
      activity: fields.activity || draftActivity.current,
      articleCategory: fields.articleCategory || draftCategory.current,
    }));
  }, [drafts, kind, fields, ready, authenticated]);

  /* ---- paint + resource observation ---------------------------------------- */

  useEffect(() => {
    void timeBrowserPhase(
      route,
      'paint',
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
    return observePageResources();
  }, [route]);

  /* ---- gates --------------------------------------------------------------- */

  const nextFromContent = useCallback(() => {
    const result = validateContentStep(kind, fields, config);
    setErrors(result.errors);
    if (result.first) {
      flagField(result.first);
      return;
    }
    goToStep(3);
  }, [kind, fields, config, flagField, goToStep]);

  const onFiles = useCallback(
    (files: FileList | null) => {
      void addFiles(files, {
        kind,
        center: fields.center,
        activity: fields.activity,
        articleCategory: fields.articleCategory,
        archiveRequired: archiveRequired(config, fields.articleCategory),
      });
    },
    [addFiles, kind, fields, config],
  );

  const submit = useCallback(async () => {
    const block = validateSubmission({ kind, fields, consents, identity, config, entries });
    if (block) {
      if (block.kind === 'fields') {
        setErrors(block.errors);
        flagField(block.first);
        return;
      }
      if (block.kind === 'archive') {
        push({ tone: 'warning', title: block.title, message: block.message });
        setErrors(block.errors);
        goToStep(2);
        return;
      }
      if (block.kind === 'consent') {
        shake(consentNodes.current.get(block.target) ?? null);
        push({ tone: 'warning', title: block.title, message: block.message });
        return;
      }
      push({ tone: 'warning', title: block.title, message: block.message });
      return;
    }
    setErrors({});
    const isDesign = kind === 'design';
    const target = archiveTarget(config, fields.articleCategory, fields.center, fields.activity);
    const archiveDir = isDesign
      ? `${config.designWorkgroupDir || DESIGN_WORKGROUP_DIR_FALLBACK}/`
      : `/${target.center || RECEIPT_ARCHIVE_UNCLASSIFIED}/${target.activity || RECEIPT_ARCHIVE_UNNAMED}/`;
    try {
      let bound = penNameBound;
      if (isDesign && !bound) {
        const result = await bindPenName(fields.penName.trim());
        if (result) {
          bound = result;
          setPenNameBound(result);
        }
      }
      const result = await run(
        () => submissionBody({ kind, fields, consents, config, entries, penName: bound }),
        (payload) => (isDesign ? submitDesign(payload) : submitArticle(payload)),
      );
      // No answer we can trust: no receipt, no 「已提交」, the payload stays for recheck.
      if (!result) return;
      drafts.clear();
      draftMuted.current = true;
      push({ tone: 'success', title: SUBMIT_SUCCESS_TITLE, message: result.message });
      setReceipt({
        kind,
        submission: result.submission,
        penName: bound || fields.penName,
        archiveDir,
      });
    } catch (error) {
      if (onAuthError(error as ApiError)) return;
      if (
        error instanceof ApiError &&
        (error.status === 400 || error.isRateLimited || error.status === 409 || error.status === 403)
      ) {
        push({ tone: 'warning', title: SUBMIT_REJECTED_TITLE, message: error.message });
        return;
      }
      push({
        tone: 'error',
        title: SUBMIT_ERROR_TITLE,
        message: (error as Error)?.message || ERROR_BODY_FALLBACK,
      });
    }
  }, [kind, fields, consents, identity, config, entries, penNameBound, push, flagField, goToStep, onAuthError, run, drafts]);

  const again = useCallback(() => {
    draftMuted.current = true;
    draftActivity.current = '';
    draftCategory.current = '';
    setFields({ ...EMPTY_FIELDS });
    setErrors({});
    setConsents({ ...EMPTY_CONSENTS });
    setReceipt(null);
    resetUncertain();
    reset();
    setStep(1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [reset, resetUncertain]);

  /* ---- render -------------------------------------------------------------- */

  const signedOut = ready && !authenticated;
  const busy = !ready || (authenticated && mine.loading && !mine.loaded);
  const readyCount = entries.filter((entry) => entry.status === 'uploaded').length;
  const activeTitle = kind === 'design' ? fields.designTitle : fields.title;

  let body: ReactNode;
  if (!ready) {
    body = (
      <>
        <SkeletonRows count={5} />
        <span className="sr-only" role="status">
          {LOADING_LABEL}
        </span>
      </>
    );
  } else if (receipt) {
    body = <SubmitReceipt data={receipt} push={push} onAgain={again} />;
  } else if (step === 1) {
    body = <KindStep kind={kind} onKind={chooseKind} onNext={() => goToStep(2)} />;
  } else if (step === 2) {
    body = (
      <ContentStep
        kind={kind}
        fields={fields}
        errors={errors}
        identity={identity}
        config={config}
        categories={categories}
        catalog={catalog}
        activityError={activityError}
        onField={onField}
        onBack={() => goToStep(1)}
        onNext={nextFromContent}
        register={register}
      />
    );
  } else {
    body = (
      <FinalStep
        kind={kind}
        identity={identity}
        fields={fields}
        errors={errors}
        consents={consents}
        penNameBound={penNameBound}
        config={config}
        entries={entries}
        onField={onField}
        onConsent={onConsent}
        onFiles={onFiles}
        onRetry={(entry: AttachmentEntry) => void retry(entry)}
        onRemove={(entry: AttachmentEntry) => void remove(entry)}
        register={register}
        registerConsent={registerConsent}
      />
    );
  }

  return (
    <div className="view shell-container" data-slot="region" aria-busy={busy || undefined}>
      <div className="submit-page">
        <header className="stack-3 letter-title">
          <Letterhead service="/submit" />
          <ShellLink href={BACK_HREF} className="t-caption t-muted row-2">
            <ChevronLeftIcon className="ico ico--sm" />
            <span>{BACK_LABEL}</span>
          </ShellLink>
          <div className="row-3 row-wrap">
            <p className="t-label">{HEAD_LABEL}</p>
            <Badge tone="accent" icon={ShieldIcon}>
              {HEAD_BADGE}
            </Badge>
          </div>
          <h1 className="t-h1">{HEAD_TITLE}</h1>
          <p className="submit-prose">{HEAD_PROSE}</p>
        </header>
        {signedOut ? (
          <PortalLoginPanel what={LOGIN_WHAT} hint={LOGIN_HINT} />
        ) : (
          <>
            {receipt || !ready ? null : <SubmitSteps current={step} />}
            <div className="stack-6">
              <div className="stack-6">{body}</div>
              {uncertain && !receipt ? (
                <Notice tone="warning" title={SUBMIT_UNCERTAIN_TITLE}>
                  {SUBMIT_UNCERTAIN_BODY}
                </Notice>
              ) : null}
              {step === 3 && !receipt && ready ? (
                <SubmitDock
                  kind={kind}
                  title={activeTitle}
                  readyCount={readyCount}
                  uploading={uploading}
                  onBack={() => goToStep(2)}
                  onSubmit={submit}
                />
              ) : null}
            </div>
          </>
        )}
      </div>
      <SubmitFeedbackRegion items={items} dismiss={dismiss} />
    </div>
  );
}