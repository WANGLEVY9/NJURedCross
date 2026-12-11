'use client';

/**
 * Legacy branch — warmth-legacy.js:167-247. Kept whenever the birthday capability
 * is not strictly enabled+ready, including a failed probe (§12 Q14).
 *
 * These are `.program` tiles, not `article.community-program`: icon chip, title +
 * 自愿加入 badge, summary, a 参与信息说明 disclosure and one full-width action.
 * No report banner, mail desk, panels or care footer exist on this branch.
 */
import { useState } from 'react';
import { loginHref, type BlessingFeedbackSink } from '@/components/portal/blessing-letter';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { shellIcon } from '@/components/shell/icons';
import { getSessionState } from '@/lib/api';
import {
  LEGACY_DETAILS_SUMMARY,
  LEGACY_FACTS_LABEL,
  LEGACY_GUIDE_CAPTION,
  LEGACY_GUIDE_TITLE,
  LEGACY_LOGIN_BODY,
  LEGACY_LOGIN_TITLE,
  LEGACY_PROGRAMS,
  LEGACY_PROGRAM_BADGE,
  LEGACY_STEPS,
  LEGACY_WARNING_BODY,
  LEGACY_WARNING_TITLE,
  type ProgramCopy,
} from './community-copy';
import { LegacyJoinDrawer } from './legacy-join-drawer';
import { ArrowRightIcon } from './program-cards';

const CheckIcon = shellIcon('check');
const ChevronDownIcon = shellIcon('chevronDown');

export interface LegacyCardsProps {
  route: string;
  refresh: () => void;
  feedback: BlessingFeedbackSink;
  navigate: (href: string) => void;
}

export function LegacyCards({ route, refresh, feedback, navigate }: LegacyCardsProps) {
  // The drawer stays mounted: unmounting it while open would skip the bridge's
  // close path and leave the overlay on screen.
  const [program, setProgram] = useState<ProgramCopy>(LEGACY_PROGRAMS[0]);
  const [open, setOpen] = useState(false);

  const join = (next: ProgramCopy) => {
    // The opt-in is recorded against an account so the participant can withdraw
    // on their own later, without emailing anyone.
    if (!getSessionState().authenticated) {
      feedback({ tone: 'info', title: LEGACY_LOGIN_TITLE, message: LEGACY_LOGIN_BODY });
      navigate(loginHref());
      return;
    }
    setProgram(next);
    setOpen(true);
  };

  return (
    <>
      {LEGACY_PROGRAMS.map((item) => {
        const Icon = shellIcon(item.iconName);
        return (
          <div className="program" key={item.id}>
            <span className="program__icon">
              <Icon className="ico ico--lg" />
            </span>
            <div className="program__body">
              <div className="row-3 row-wrap">
                <h2 className="t-h3">{item.name}</h2>
                <Badge tone="success" icon={CheckIcon}>
                  {LEGACY_PROGRAM_BADGE}
                </Badge>
              </div>
              <p className="t-secondary">{item.summary}</p>
              <details className="program-details">
                <summary>
                  <span>{LEGACY_DETAILS_SUMMARY}</span>
                  <ChevronDownIcon className="ico ico--sm" />
                </summary>
                <div className="warmth__facts">
                  <div className="stack-2">
                    <p className="t-label">{LEGACY_FACTS_LABEL}</p>
                    <ul className="bullets">
                      {item.collects.map((fact) => (
                        <li key={fact}>
                          <CheckIcon className="ico ico--sm" />
                          <span>{fact}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </details>
            </div>
            <Button variant="primary" iconAfter={ArrowRightIcon} onClick={() => join(item)}>
              {`加入${item.name}`}
            </Button>
          </div>
        );
      })}
      <LegacyJoinDrawer
        key={program.id}
        program={program}
        open={open}
        onOpenChange={setOpen}
        onDone={refresh}
        feedback={feedback}
        route={route}
      />
    </>
  );
}

export function LegacySections() {
  return (
    <>
      <section className="stack-4">
        <div className="section-head">
          <div className="section-head__text">
            <h2 className="t-h2">{LEGACY_GUIDE_TITLE}</h2>
            <p className="t-caption">{LEGACY_GUIDE_CAPTION}</p>
          </div>
        </div>
        <div className="timeline">
          {LEGACY_STEPS.map((step) => {
            const Icon = shellIcon(step.iconName);
            return (
              <div className="timeline__item" data-state={step.state || undefined} key={step.title}>
                <span className="timeline__node">
                  <Icon className="ico" />
                </span>
                <div className="timeline__body">
                  <div className="row-2 row-wrap">
                    <b className="t-secondary">{step.title}</b>
                  </div>
                  <p className="t-caption">{step.description}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>
      <Notice tone="warning" title={LEGACY_WARNING_TITLE}>
        {LEGACY_WARNING_BODY}
      </Notice>
    </>
  );
}