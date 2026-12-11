'use client';

import { ConsoleGate } from '@/components/console/gate';
import { ConsoleMeta } from '@/components/console/chrome';
import { MessagesView } from '@/components/console/_support/messages-view';

/**
 * `/console/messages` — requireConsoleScope('community') (main.js:184).
 * Title and crumb are messages.js:136-137.
 */
export const dynamic = 'force-dynamic';

export default function ConsoleMessagesPage() {
  return (
    <ConsoleGate guard={{ scope: 'community' }}>
      <ConsoleMeta title="红会留言墙" crumb="红会留言墙" />
      <MessagesView />
    </ConsoleGate>
  );
}