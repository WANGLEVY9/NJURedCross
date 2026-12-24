import type { Metadata } from 'next';
import { MahjongView } from './_mahjong/mahjong-view';
import '../../../../../public/styles/mahjong.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '南小红麻将 · 双模式' };

export default function MahjongPage() {
  return <MahjongView />;
}
