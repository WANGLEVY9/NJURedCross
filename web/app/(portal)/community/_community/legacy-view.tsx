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
import { shellIcon } from '@/components/shell/icons';
import { getSessionState } from '@/lib/api';
import {
  LEGACY_DETAILS_SUMMARY,
  LEGACY_FACTS_LABEL,
  LEGACY_LOGIN_BODY,
  LEGACY_LOGIN_TITLE,
  LEGACY_PROGRAMS,
  LEGACY_PROGRAM_BADGE,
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
      {LEGACY_PROGRAMS.map((item) => (
        <article className={`program program--${item.id}`} key={item.id}>
          <div className="program__cover" aria-hidden="true">
            <div className={`community-art community-art--${item.id}`}>
              <span className="community-art__paper" />
              <span className="community-art__seal" />
            </div>
          </div>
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
        </article>
      ))}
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