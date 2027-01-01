import { gameStyles } from '../game-styles.js';
import { gameFramePage } from './game-frame.js';
export default async function (context) {
  if (!await gameStyles(context, 'game-frame', 'game-loading')) return;
  const code = new URLSearchParams(location.search).get('room')?.trim().toUpperCase();
  const invite = code && /^[A-HJ-NP-Z2-9]{4}$/.test(code) ? '?room=' + code : '';
  return gameFramePage({ title: '南小红 UNO · 校园牌桌', tagline: '3D 掷骰定先手 · 中英双语报牌 · 好友房联机', path: context.path, invite });
}
