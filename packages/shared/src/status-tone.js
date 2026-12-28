/**
 * status-tone — domain vocabulary → semantic tone, re-exported from the native
 * pure formatter so portal and console keep one mapping.
 */
import { statusTone } from '../../../public/app/core/format.js';

export { statusTone };

/**
 * Replica of primitives.statusFor(): colour + text (+ live dot), never colour alone.
 * `neutral` is rendered as the `idle` tone, and only in-flight tones pulse.
 */
export function statusFor(value, { live = false } = {}) {
  const tone = statusTone(value);
  const mapped = tone === 'neutral' ? 'idle' : tone;
  const label = String(value ?? '').trim() || '未标注';
  return { label, tone: mapped, live: live && (tone === 'info' || tone === 'warning') };
}