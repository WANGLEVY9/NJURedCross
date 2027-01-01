import { gameStyles } from '../game-styles.js';
import { gameFramePage } from './game-frame.js';
export default async function (context) {
  if (!await gameStyles(context, 'game-frame', 'game-loading')) return;
  const code = new URLSearchParams(location.search).get('room')?.trim().toUpperCase();
  const invite = code && /^[A-HJ-NP-Z2-9]{4}$/.test(code) ? '?room=' + code : '';
  return gameFramePage({ title: '博爱之城 · 三献行动', tagline: '微缩金陵 · 3–7 人同屏 / 联机合作', path: context.path, invite });
}
