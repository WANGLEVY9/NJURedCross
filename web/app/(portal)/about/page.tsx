import type { Metadata } from 'next';
import { AboutView } from './_about/about-view';

export const dynamic = 'force-dynamic';

/** The root layout's template appends `· 南京大学红十字会`; never set document.title. */
export const metadata: Metadata = { title: '关于平台' };

/**
 * `/about` is in main.js's `publicFirstPaint`: no session, no gate, no fetch.
 * about.js is 15 lines of static copy; the whole page is server-rendered so the
 * first paint carries the final content, not a skeleton.
 */
export default function AboutPage() {
  return <AboutView />;
}