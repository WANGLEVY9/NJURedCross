import type { Metadata } from 'next';
import { ClimateView } from './_climate/climate-view';
import '../../../styles/games-climate.css';

export const dynamic = 'force-dynamic';

/** The root layout's template appends `· 南京大学红十字会`; never set document.title. */
export const metadata: Metadata = { title: '气候哨兵 · 韧性社区' };

/** main.js:159 registers `/games/climate` with no guard: public coordinator grimoire. */
export default function ClimatePage() {
  return <ClimateView />;
}