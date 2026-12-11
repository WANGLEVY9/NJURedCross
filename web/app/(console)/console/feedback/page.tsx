'use client';

import { ConsoleGate } from '@/components/console/gate';
import { ConsoleMeta } from '@/components/console/chrome';
import { FeedbackView } from '@/components/console/_feedback/feedback-view';

/**
 * `/console/feedback` — requireConsoleSession (main.js:182), no scope: every
 * console account sees it. Title and crumb are feedback.js:285-286.
 */
export const dynamic = 'force-dynamic';

export default function ConsoleFeedbackPage() {
  return (
    <ConsoleGate guard="session">
      <ConsoleMeta title="问题反馈" crumb="问题反馈" />
      <div className="wspad">
        <FeedbackView />
      </div>
    </ConsoleGate>
  );
}
