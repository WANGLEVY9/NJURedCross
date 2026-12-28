import type { Metadata } from 'next';
import { RoomsView } from './_rooms/rooms-view';

export const dynamic = 'force-dynamic';

/** The root layout owns the ` · 南京大学红十字会` suffix (native main.js:302). */
export const metadata: Metadata = { title: '场地借用' };

/**
 * `/materials/rooms` — main.js:151, `materialsRoute` (identity, main.js:82), no
 * guard. The native page is an intentional placeholder and stays one.
 */
export default function MaterialsRoomsPage() {
  return <RoomsView />;
}