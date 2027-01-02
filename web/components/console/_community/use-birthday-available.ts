'use client';

/**
 * use-birthday-available.ts — the dispatch gate (CONSOLE_COMMUNITY_SPEC.md §1.2/§1.3).
 *
 * Frozen parity with `public/app/console/pages/community.js:6`:
 *   enabled = (program !== 'morning') && birthdayAvailable()
 *
 *  - `?program=morning` SHORT-CIRCUITS: `birthdayAvailable()` is never called, so
 *    a forced-legacy first paint issues ZERO capabilities requests (Owner URL
 *    addressable requirement, acceptance A2).
 *  - capabilities `birthday.enabled === true && birthday.ready === true` → birthday.
 *  - enabled:false / ready:false → legacy.
 *  - ANY throw (network / 404 / 500 / ok:false / read timeout) → legacy SILENTLY:
 *    no banner, no empty state, no hard failure (§1.3). Native's
 *    `birthdayAvailable()` (warmth-rollout.js:4-9) is a plain GET, so the read
 *    budget in `lib/api.request` is the only deadline; a caller-side timeout here
 *    would cut off reads that native's stall-and-retry still recovers.
 *
 * The gate read happens after ConsoleGate allows the page (scope:'community').
 * While unsettled the module renders only shell skeleton, never a business subtree.
 */
import { useEffect, useState } from 'react';
import { fetchCapabilities } from './community-api';

export interface BirthdayGateState {
  /** False until the gate settles; the module shows shell skeleton meanwhile. */
  settled: boolean;
  /** True only when the birthday branch should render. */
  enabled: boolean;
}

export function useBirthdayAvailable(program: string | null): BirthdayGateState {
  const forcedLegacy = program === 'morning';
  const [state, setState] = useState<BirthdayGateState>({ settled: false, enabled: false });

  useEffect(() => {
    // Short-circuit: forced legacy never reads capabilities (zero requests).
    if (forcedLegacy) {
      // A later birthday link must wait for its own capability check.
      setState({ settled: false, enabled: false });
      return;
    }
    let cancelled = false;
    fetchCapabilities()
      .then((capabilities) => {
        if (cancelled) return;
        const birthday = capabilities?.birthday;
        setState({ settled: true, enabled: birthday?.enabled === true && birthday?.ready === true });
      })
      .catch(() => {
        // Silent degradation to legacy — same口径 as native warmth-rollout.js.
        if (!cancelled) setState({ settled: true, enabled: false });
      });
    return () => {
      cancelled = true;
    };
  }, [forcedLegacy]);

  return forcedLegacy ? { settled: true, enabled: false } : state;
}