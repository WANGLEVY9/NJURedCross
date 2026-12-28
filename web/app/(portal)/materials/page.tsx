import type { Metadata } from 'next';
import { MaterialsView } from './_materials/materials-view';

export const dynamic = 'force-dynamic';

/** The root layout owns the ` · 南京大学红十字会` suffix (native main.js:302). */
export const metadata: Metadata = { title: '物资广场' };

export default function MaterialsPage() {
  return <MaterialsView />;
}