import type { Metadata } from 'next';
import { ShowcaseView } from './_showcase/showcase-view';

export const dynamic = 'force-dynamic';

/** The root layout's template appends `· 南京大学红十字会`; never set document.title. */
export const metadata: Metadata = { title: '宣传展示' };

/** `/showcase` is in main.js's `publicFirstPaint`: no session, no gate. */
export default function ShowcasePage() {
  return <ShowcaseView />;
}