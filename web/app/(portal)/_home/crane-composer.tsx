'use client';

/**
 * Crane message composer. The drawer, its draft guard and the submit button all
 * come from the frozen primitives; the form markup keeps the native ids and
 * native `required` controls because `form.reportValidity()` is load-bearing.
 */
import { useEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import { Button } from '@/components/ui/button';
import { Drawer, useDrawerDraft, type DraftGuard, type OverlayController } from '@/components/ui/overlay';
import { request } from '@/lib/api';
import { timeBrowserPhase } from '@/lib/telemetry';

const SUCCESS_FALLBACK = '您的寄言已提交，正在审核中，审核通过后将在主页进行展示。';

export function CraneComposer({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [controller, setController] = useState<OverlayController | null>(null);
  const busyRef = useRef(false);
  const guard = useDrawerDraft(controller, { isBusy: () => busyRef.current });

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      onController={setController}
      title="把善意折进纸鹤"
      description="每一份真诚的心意，都值得被看见。寄语经审核后，会化作首页的一只纸鹤。"
      width={480}
    >
      <CraneForm busyRef={busyRef} guard={guard} onClose={() => void controller?.close()} />
    </Drawer>
  );
}

function CraneForm({
  busyRef,
  guard,
  onClose,
}: {
  busyRef: RefObject<boolean>;
  guard: DraftGuard | null;
  onClose: () => void;
}) {
  const formRef = useRef<HTMLFormElement | null>(null);
  const contentRef = useRef<HTMLTextAreaElement | null>(null);
  const authorRef = useRef<HTMLInputElement | null>(null);
  const consentRef = useRef<HTMLInputElement | null>(null);
  const submitRef = useRef<HTMLButtonElement | null>(null);
  const mounted = useRef(true);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState(0);
  const [result, setResult] = useState<string | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      busyRef.current = false;
    };
  }, [busyRef]);

  // The receipt panel has no fields left, so there is no draft to protect any
  // more. Releasing beats rebaselining here: `useDrawerDraft` builds its guard
  // inside `useMemo`, which StrictMode double-invokes, so the guard this
  // component holds is not necessarily the one installed on the controller.
  useEffect(() => {
    if (result !== null) guard?.release();
  }, [result, guard]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = formRef.current;
    if (!form || !form.reportValidity() || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setStatus('正在提交寄语……');
    try {
      const payload = await timeBrowserPhase('/', 'api', () =>
        request<{ message?: string }>('/api/public/cranes', {
          method: 'POST',
          body: {
            content: contentRef.current?.value.trim() ?? '',
            author: authorRef.current?.value.trim() ?? '',
            consent: consentRef.current?.checked ?? false,
          },
        }),
      );
      if (!mounted.current) return;
      // Moderation comes first: the message never enters the sky optimistically.
      setResult(payload.message || SUCCESS_FALLBACK);
    } catch (error) {
      if (!mounted.current) return;
      setStatus((error as Error).message || '寄语暂未送出，请稍后再试。');
      submitRef.current?.focus();
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  return (
    <form ref={formRef} className="home-crane-form" onSubmit={onSubmit}>
      {result !== null ? (
        <>
          <h3>寄语已提交</h3>
          <p role="status">{result}</p>
          <Button variant="primary" onClick={onClose}>
            完成
          </Button>
        </>
      ) : (
        <>
          <label htmlFor="crane-content">你的寄语</label>
          <textarea
            ref={contentRef}
            id="crane-content"
            name="content"
            maxLength={200}
            required
            rows={5}
            placeholder="写下你对红会的寄语，或一次志愿行动中的感想……"
            onChange={(event) => setCount(event.target.value.length)}
          />
          <span className="t-caption">{count} / 200</span>
          <label htmlFor="crane-author">署名（选填）</label>
          <input
            ref={authorRef}
            id="crane-author"
            name="author"
            maxLength={20}
            placeholder="可留空，匿名展示"
            autoComplete="off"
          />
          <label className="home-crane-form__consent">
            <input ref={consentRef} type="checkbox" required />
            <span>我同意寄语与署名在审核通过后于首页公开展示，请勿填写手机号等个人资料。</span>
          </label>
          <p role="status" className="t-secondary">
            {status}
          </p>
          <Button ref={submitRef} type="submit" variant="primary" loading={busy}>
            折成纸鹤，送出善意
          </Button>
        </>
      )}
    </form>
  );
}