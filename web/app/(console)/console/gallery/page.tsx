'use client';

import { ConsoleGate } from '@/components/console/gate';
import { ConsoleMeta } from '@/components/console/chrome';
import { GalleryView } from '@/components/console/_support/gallery-view';

/**
 * `/console/gallery` — requireConsoleSession (main.js:185), no scope.
 * Title and crumb are gallery.js:82.
 */
export const dynamic = 'force-dynamic';

export default function ConsoleGalleryPage() {
  return (
    <ConsoleGate guard="session">
      <ConsoleMeta title="红会照片墙" crumb="红会照片墙" />
      <GalleryView />
    </ConsoleGate>
  );
}