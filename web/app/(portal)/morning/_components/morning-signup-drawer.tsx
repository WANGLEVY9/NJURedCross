'use client';

/**
 * Signup drawer — port of openMorningSignupDrawer
 * (public/app/portal/morning-drawer.js:10-144).
 *
 * The footer is a state machine (spec §5.5): loading / anonymous / incomplete
 * profile only carry 关闭; the published summary adds 退出计划 + 编辑资料; the
 * form drops 编辑资料; the receipt swaps to 进入广场 + 完成; a successful
 * withdrawal leaves 完成 alone.
 *
 * The draft guard is a migration addition (native has none). It is attached only
 * while the form is on screen, so the summary and the receipt are never judged
 * dirty, and it reads React state rather than the DOM: the campus radiogroup, the
 * tag chips and the Radix checkboxes are invisible to fieldSnapshot (§5.4).
 *
 * 退出计划 is an irreversible confirmation, so it goes through confirmAction
 * (a Modal stacked on this Drawer). Cancelling restores focus to the trigger by
 * the frozen store; confirming replaces the footer, so focus is moved to 完成
 * explicitly (§5.6 chain 2).
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, ButtonLink } from '@/components/ui/button';
import { Notice, type NoticeTone } from '@/components/ui/notice';
import { Drawer, confirmAction, protectDrawerDraft, type DraftGuard, type OverlayController } from '@/components/ui/overlay';
import { shellIcon } from '@/components/shell/icons';
import { getSessionState, type ErrorLike } from '@/lib/api';
import { getMorningCard, withdrawMorningCard, type MorningCardPayload, type MorningCardView, type MorningSubmitPayload } from '../_lib/morning-api';
import { MorningCardSummary, MorningLiveRegion, MorningReceipt, morningErrorNotice } from './morning-bits';
import { MorningSignupForm, type MorningSignupFormHandle } from './morning-signup-form';
import { useLoginHref } from '@/components/portal/session-gate';

const LockIcon = shellIcon('lock');
const UserIcon = shellIcon('user');
const CloseIcon = shellIcon('close');
const EditIcon = shellIcon('edit');
const HandshakeIcon = shellIcon('handshake');
const ArrowRightIcon = shellIcon('arrowRight');

const INACTIVE_STATUS = ['已退出', '已下架'];

type Phase = 'loading' | 'anonymous' | 'error' | 'missing' | 'summary' | 'form' | 'receipt' | 'withdrawn';

interface DrawerNotice {
  tone: NoticeTone;
  title: string;
  body: string;
}

export interface MorningSignupDrawerProps {
  open: boolean;
  startEdit?: boolean;
  onOpenChange: (open: boolean) => void;
  onDone?: () => void;
}

export function MorningSignupDrawer({ open, startEdit = false, onOpenChange, onDone }: MorningSignupDrawerProps) {
  const [controller, setController] = useState<OverlayController | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [payload, setPayload] = useState<MorningCardPayload | null>(null);
  const [currentCard, setCurrentCard] = useState<MorningCardView | null>(null);
  const [receipt, setReceipt] = useState<{ card: MorningCardView; result: MorningSubmitPayload | null } | null>(null);
  const [withdrawn, setWithdrawn] = useState<MorningCardView | null>(null);
  const [loadError, setLoadError] = useState<ErrorLike | null>(null);
  const [notice, setNotice] = useState<DrawerNotice | null>(null);
  const [busy, setBusy] = useState(false);
  const [formEpoch, setFormEpoch] = useState(0);

  const formRef = useRef<MorningSignupFormHandle | null>(null);
  const doneRef = useRef<HTMLButtonElement | null>(null);
  const busyRef = useRef(false);
  const guardRef = useRef<DraftGuard | null>(null);
  const loginHref = useLoginHref();

  const showForm = useCallback(() => {
    setFormEpoch((value) => value + 1);
    setPhase('form');
  }, []);

  // Reset on open, not on close: clearing state while the close guard is still
  // evaluating would make a dirty drawer look pristine.
  useEffect(() => {
    if (!open) return;
    setPhase('loading');
    setPayload(null);
    setCurrentCard(null);
    setReceipt(null);
    setWithdrawn(null);
    setLoadError(null);
    setNotice(null);
    setBusy(false);
    if (!getSessionState().authenticated) {
      setPhase('anonymous');
      return;
    }
    let alive = true;
    void (async () => {
      try {
        const result = await getMorningCard();
        if (!alive) return;
        setPayload(result);
        setCurrentCard(result.card);
        if (result.profile.missing.length) {
          setPhase('missing');
          return;
        }
        if (result.card?.status === '已发布' && !startEdit) setPhase('summary');
        else showForm();
      } catch (error) {
        if (!alive) return;
        setLoadError(error as ErrorLike);
        setPhase('error');
      }
    })();
    return () => {
      alive = false;
    };
  }, [open, startEdit, showForm]);

  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  // The guard lives only in the form phase; leaving it releases the baseline so
  // the receipt and the summary close freely.
  useEffect(() => {
    if (!controller || phase !== 'form') {
      guardRef.current?.release();
      guardRef.current = null;
      return;
    }
    guardRef.current = protectDrawerDraft(controller, {
      readFields: () => formRef.current?.snapshot() ?? null,
      isBusy: () => busyRef.current || (formRef.current?.isBusy() ?? false),
    });
    return () => {
      guardRef.current?.release();
      guardRef.current = null;
    };
  }, [controller, phase, formEpoch]);

  // The body and footer are replaced on success, so the button that had focus is
  // gone: move focus to 完成 instead of letting it drop to <body> (§5.6).
  useEffect(() => {
    if (phase === 'receipt' || phase === 'withdrawn') doneRef.current?.focus({ preventScroll: true });
  }, [phase]);

  const leave = () => {
    guardRef.current?.release();
    onOpenChange(false);
  };

  const finish = () => {
    leave();
    onDone?.();
  };

  const onSubmitted = (card: MorningCardView, result: MorningSubmitPayload) => {
    guardRef.current?.markSaved();
    setCurrentCard(card);
    setReceipt({ card, result });
    setNotice(null);
    setPhase('receipt');
    onDone?.();
  };

  const withdraw = async () => {
    const confirmed = await confirmAction({
      title: '退出早安晚安计划？',
      description: '退出后报名信息不再在会员中心显示，重新报名会从空白名片开始。',
      confirmLabel: '确认退出',
      tone: 'danger',
    });
    if (!confirmed) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const result = await withdrawMorningCard();
      setCurrentCard(result.card);
      setWithdrawn(result.card);
      setNotice({ tone: 'success', title: '已退出计划', body: result.message });
      setPhase('withdrawn');
      onDone?.();
    } catch (failure) {
      const reported = morningErrorNotice(failure as ErrorLike, '退出失败');
      if (reported) setNotice(reported);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const activeCard = currentCard && !INACTIVE_STATUS.includes(currentCard.status) ? currentCard : null;
  const formCard = activeCard;
  const pendingReview = receipt?.result?.pendingReview === true;

  const withdrawAction = activeCard ? (
    <Button variant="danger" icon={CloseIcon} loading={busy} onClick={withdraw}>
      退出计划
    </Button>
  ) : null;

  let footer: ReactNode;
  if (phase === 'receipt') {
    footer = (
      <>
        <ButtonLink href="/morning/plaza" variant="primary" icon={HandshakeIcon} iconAfter={ArrowRightIcon} onClick={leave}>
          进入广场
        </ButtonLink>
        <span className="flex-1" />
        <Button ref={doneRef} variant="ghost" onClick={finish}>
          完成
        </Button>
      </>
    );
  } else if (phase === 'withdrawn') {
    footer = (
      <>
        <span className="flex-1" />
        <Button ref={doneRef} variant="primary" onClick={finish}>
          完成
        </Button>
      </>
    );
  } else if (phase === 'summary' || phase === 'form') {
    footer = (
      <>
        {withdrawAction}
        {phase === 'summary' ? (
          <Button variant="primary" icon={EditIcon} onClick={showForm}>
            编辑资料
          </Button>
        ) : null}
        <span className="flex-1" />
        <Button variant="ghost" onClick={() => onOpenChange(false)}>
          关闭
        </Button>
      </>
    );
  } else {
    footer = (
      <Button variant="ghost" onClick={() => onOpenChange(false)}>
        关闭
      </Button>
    );
  }

  let body: ReactNode;
  if (phase === 'loading') {
    body = <Notice tone="neutral">正在读取报名信息…</Notice>;
  } else if (phase === 'anonymous') {
    body = (
      <>
        <Notice tone="warning" title="需要账号身份">
          报名需要先登录活动平台。
        </Notice>
        <div className="row-3 row-wrap">
          <ButtonLink href={loginHref} variant="primary" icon={LockIcon}>
            登录活动平台
          </ButtonLink>
          <ButtonLink href="/register" variant="secondary">
            先去注册
          </ButtonLink>
        </div>
      </>
    );
  } else if (phase === 'error') {
    body = (
      <Notice tone="error" title="加载失败">
        {loadError?.message || '暂时无法读取报名信息。'}
      </Notice>
    );
  } else if (phase === 'missing') {
    body = (
      <>
        <Notice tone="warning" title="账号资料未完整">
          {`报名需要个人资料中的${(payload?.profile.missing ?? []).join('、')}。请先在会员中心补全资料。`}
        </Notice>
        <div className="row-3 row-wrap">
          <ButtonLink href="/me" variant="primary" icon={UserIcon}>
            去会员中心
          </ButtonLink>
        </div>
      </>
    );
  } else if (phase === 'summary' && currentCard) {
    body = (
      <>
        <MorningCardSummary card={currentCard} />
        {payload?.revision ? (
          <Notice tone="warning">你提交的名片更新正在等待管理员审核。审核通过前，广场继续展示当前版本。</Notice>
        ) : (
          <Notice tone="info">可以直接编辑资料并提交审核，审核通过后自动更新广场名片。</Notice>
        )}
      </>
    );
  } else if (phase === 'form' && payload) {
    body = (
      <MorningSignupForm key={formEpoch} ref={formRef} profile={payload.profile} card={formCard} onSubmitted={onSubmitted} />
    );
  } else if (phase === 'receipt' && receipt) {
    body = (
      <>
        <MorningReceipt
          title={pendingReview ? '名片更新已提交审核' : '报名已提交'}
          rows={[
            ['名片编号', receipt.card.id],
            ['昵称', receipt.result?.revision?.nickname || receipt.card.nickname],
            ['状态', pendingReview ? '待审核' : receipt.card.status],
          ]}
        />
        <Notice tone="info">
          {pendingReview
            ? '审核期间广场继续展示原名片；审核通过后自动更新，无需退出计划。'
            : '管理员审核通过后，这张名片才会进入广场。'}
        </Notice>
      </>
    );
  } else if (phase === 'withdrawn' && withdrawn) {
    body = (
      <>
        <MorningReceipt title="已退出计划" rows={[['名片编号', withdrawn.id], ['状态', withdrawn.status]]} />
        <Notice tone="neutral">重新报名时会从一份空白名片开始。</Notice>
      </>
    );
  } else {
    body = <Notice tone="neutral">正在读取报名信息…</Notice>;
  }

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      onController={setController}
      eyebrow="内建广场 · 早安晚安"
      title="报名同行名片"
      description="填写兴趣与简介，审核后认识志趣相投的同学。"
      width={760}
      className="morning-overlay"
      footer={footer}
    >
      <div className="stack-4">
        {notice ? (
          <MorningLiveRegion>
            <Notice tone={notice.tone} title={notice.title}>
              {notice.body}
            </Notice>
          </MorningLiveRegion>
        ) : null}
        {body}
      </div>
    </Drawer>
  );
}