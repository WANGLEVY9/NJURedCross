import type { Metadata } from 'next';
import { UnoView } from './_uno/uno-view';
import '../../../styles/games-uno.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: '南小红UNO' };

export default function UnoPage() {
  return <UnoView />;
}