'use client';

/**
 * Birthday branch — warmth-birthday.js:278-438.
 *
 * Split in two so the dispatcher can keep the programmes grid (and therefore the
 * UNO / climate nodes) at a stable tree position:
 *   BirthdayCards    the two art cards + the two overlays they open
 *   BirthdaySections report banner, mail desk, shared panels, care footer
 *
 * The shared blessing layer is imported, never re-implemented (§12 Q6).
 */
import { useEffect, useRef, useState } from 'react';
import { BlessingDrawer } from '@/components/portal/blessing-drawer';
import { ReceivedBlessingsPanel, WrittenBlessingsPanel } from '@/components/portal/blessing-panels';
import { loginHref, type BlessingFeedbackSink } from '@/components/portal/blessing-letter';
import { Button, ButtonLink } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { shellIcon } from '@/components/shell/icons';
import { ApiError, type ErrorLike } from '@/lib/api';
import { prefersReducedMotion } from '@/lib/motion';
import {
  BIRTHDAY_PROGRAMS,
  CARE_ACTION,
  CARE_BODY,
  CARE_TITLE,
  HERO_ACTION_HREF,
  MEMBER_BLESSINGS_HREF,
  MEMBER_ENROLLMENTS_HREF,
} from './community-copy';
import type { WarmthState } from './community-data';
import { JoinDrawer } from './join-drawer';
import { MailDesk } from './mail-desk';
import { ArrowRightIcon, ProgramArtCard } from './program-cards';
import { ReportBanner } from './report-banner';

const HeartIcon = shellIcon('heart');
const STATE_LOADING_TEXT = '正在读取参与状态…';

export interface BirthdayCardsProps {
  model: WarmthState;
  authenticated: boolean;
  stateLoading: boolean;
  route: string;
  refresh: () => void;
  feedback: BlessingFeedbackSink;
  navigate: (href: string) => void;
}

export function BirthdayCards({ model, authenticated, stateLoading, route, refresh, feedback, navigate }: BirthdayCardsProps) {
  const [blessingOpen, setBlessingOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);

  const { myBirthday, morningState, stateError, morningError, lettersError } = model;
  const joined = myBirthday?.status === '已确认';
  const canWrite = joined && !lettersError;

  const status = (failed: boolean, value: string | undefined, fallback: string) =>
    !authenticated ? '登录后参与' : stateLoading ? STATE_LOADING_TEXT : failed ? '参与状态暂未读取' : value || fallback;

  const birthdayStatus = status(stateError, myBirthday?.status, '尚未加入');
  const morningStatus = status(morningError, morningState?.card?.status, '还没有同行名片');

  const birthdayAction = stateError
    ? '重新读取状态'
    : joined
      ? canWrite
        ? '写生日祝福'
        : '查看我的祝福'
      : myBirthday
        ? '查看参与状态'
        : '加入生日祝福';
  const morningAction = morningError
    ? '重新读取状态'
    : morningState?.card?.status === '已发布'
      ? '管理我的名片'
      : morningState?.card
        ? '查看我的名片'
        : '创建同行名片';

  const onBirthday = () => {
    if (stateError) {
      refresh();
      return;
    }
    if (!authenticated) {
      navigate(loginHref());
      return;
    }
    if (joined) {
      if (canWrite) setBlessingOpen(true);
      else navigate(MEMBER_BLESSINGS_HREF);
      return;
    }
    if (myBirthday) {
      navigate(MEMBER_ENROLLMENTS_HREF);
      return;
    }
    setJoinOpen(true);
  };

  const onMorning = () => {
    if (morningError) {
      refresh();
      return;
    }
    // Q5: the morning programme is never joined from this page.
    navigate('/morning');
  };

  return (
    <>
      <ProgramArtCard
        program={BIRTHDAY_PROGRAMS[0]}
        id="warmth-write-entry"
        status={birthdayStatus}
        actions={
          <Button
            variant="primary"
            iconAfter={ArrowRightIcon}
            aria-disabled={stateLoading || undefined}
            onClick={() => {
              if (stateLoading) return;
              onBirthday();
            }}
          >
            {stateLoading ? STATE_LOADING_TEXT : birthdayAction}
          </Button>
        }
      />
      <ProgramArtCard
        program={BIRTHDAY_PROGRAMS[1]}
        status={morningStatus}
        actions={
          <>
            {/* Always rendered, in every auth / loading / error state (§10.3). */}
            <ButtonLink href="/morning/plaza" variant="secondary" iconAfter={ArrowRightIcon}>
              进入同行广场
            </ButtonLink>
            <Button
              variant="secondary"
              iconAfter={ArrowRightIcon}
              aria-disabled={stateLoading || undefined}
              onClick={() => {
                if (stateLoading) return;
                onMorning();
              }}
            >
              {stateLoading ? STATE_LOADING_TEXT : morningAction}
            </Button>
          </>
        }
      />
      <BlessingDrawer
        open={blessingOpen}
        onOpenChange={setBlessingOpen}
        onDone={refresh}
        feedback={feedback}
        route={route}
      />
      <JoinDrawer
        open={joinOpen}
        onOpenChange={setJoinOpen}
        onDone={refresh}
        onWrite={() => {
          // Native closes the join drawer first, then opens the blessing drawer.
          setJoinOpen(false);
          setBlessingOpen(true);
        }}
        feedback={feedback}
        route={route}
      />
    </>
  );
}

export interface BirthdaySectionsProps {
  model: WarmthState;
  authenticated: boolean;
  authError: ErrorLike | null;
  route: string;
  refresh: () => void;
  feedback: BlessingFeedbackSink;
  navigate: (href: string) => void;
}

export function BirthdaySections({ model, authenticated, authError, route, refresh, feedback }: BirthdaySectionsProps) {
  const [receivedOpen, setReceivedOpen] = useState(false);
  const [focusToken, setFocusToken] = useState(0);
  const receivedToggleRef = useRef<HTMLButtonElement | null>(null);

  const openReceived = () => {
    setReceivedOpen(true);
    setFocusToken((token) => token + 1);
    document
      .getElementById('community-warmth-delivered')
      ?.scrollIntoView({ behavior: prefersReducedMotion() ? 'instant' : 'smooth', block: 'start' });
  };

  // Q11: focus moves in an effect — never read a ref during render.
  useEffect(() => {
    if (focusToken > 0) receivedToggleRef.current?.focus();
  }, [focusToken]);

  const joined = model.myBirthday?.status === '已确认';
  const showPanels = authenticated && joined && !model.lettersError;
  const authFailure = authError instanceof ApiError && (authError.isAuth || authError.isForbidden);

  return (
    <>
      {authFailure ? (
        <Notice tone="warning" title="参与状态需要重新登录">
          <span className="row-3 row-wrap mt-2">
            <ButtonLink href={loginHref()} variant="secondary" size="sm">
              去登录
            </ButtonLink>
          </span>
        </Notice>
      ) : null}
      <ReportBanner
        delivered={model.deliveredBlessings}
        deliveredError={model.deliveredError}
        authenticated={authenticated}
        route={route}
        refresh={refresh}
        feedback={feedback}
        onOpenReceived={openReceived}
      />
      <MailDesk model={model} refresh={refresh} />
      {showPanels ? (
        <div className="community-mailboxes">
          <WrittenBlessingsPanel
            blessings={model.myBlessings}
            id="community-warmth-blessings"
            joined={joined}
            onChanged={refresh}
            feedback={feedback}
            route={route}
          />
          <ReceivedBlessingsPanel
            delivered={model.deliveredBlessings}
            id="community-warmth-delivered"
            open={receivedOpen}
            onOpenChange={setReceivedOpen}
            onChanged={refresh}
            feedback={feedback}
            route={route}
            toggleRef={receivedToggleRef}
          />
        </div>
      ) : null}
      <footer className="community-care">
        <HeartIcon className="ico" />
        <div>
          <h2>{CARE_TITLE}</h2>
          <p>{CARE_BODY}</p>
        </div>
        <ButtonLink href={HERO_ACTION_HREF} variant="ghost" iconAfter={ArrowRightIcon}>
          {CARE_ACTION}
        </ButtonLink>
      </footer>
    </>
  );
}