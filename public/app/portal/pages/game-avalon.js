import { gameStyles } from '../game-styles.js';
import { gameFramePage } from './game-frame.js';
export default async function (context) {
  if (!await gameStyles(context, 'game-frame', 'game-loading')) return;
  const code = new URLSearchParams(location.search).get('room')?.toUpperCase();
  const invite = /^[A-HJ-NP-Z2-9]{6}$/.test(code) ? '?room=' + code : '';
  return gameFramePage({
    title: '艾瓦隆行动', tagline: '5–10 人 · 单人、围桌、好友联机',
    path: context.path, invite,
  });
}
