/* global document */
// The shared request module imports this adapter. Keep telemetry opt-in on LAN.
import { reportTiming as send } from '../platform/telemetry.js';

export const enabled = document.documentElement.hasAttribute('data-telemetry');
export function reportTiming(record) {
  if (enabled) send(record);
}
