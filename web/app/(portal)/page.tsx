import type { Metadata } from 'next';
import { HomeView } from './_home/home-view';
import '../styles/home.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: '首页' };

export default function HomePage() {
  return <HomeView />;
}