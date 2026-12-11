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
 *  - ANY throw (network / 404 / 500 / ok:false) → legacy SILENTLY: no banner, no
 *    empty state, no hard failure (§1.3).
 *  - D1: an 8s `AbortSignal.timeout` bounds the blocking first-paint read; a
 *    timeout is a throw → legacy. `request` reports it as outcome:'timeout'.
 *
 * The gate read happens after ConsoleGate allows the page (scope:'community').
 * While unsettled the module renders only shell skeleton, never a business subtree.
 */
import { useEffect, useState } from 'react';
import { fetchCapabilities } from './community-api';

/** D1 — slow capabilities responses degrade to legacy instead of hanging. */
const CAPABILITIES_TIMEOUT_MS = 8_000;

export interface BirthdayGateState {
  /** False until the gate settles; the module shows shell skeleton meanwhile. */
  settled: boolean;
  /** True only when the birthday branch should render. */
  enabled: boolean;
}

export function useBirthdayAvailable(program: string | null): BirthdayGateState {
  const [state, setState] = useState<BirthdayGateState>(() =>
    program === 'morning' ? { settled: true, enabled: false } : { settled: false, enabled: false },
  );

  useEffect(() => {
    // Short-circuit: forced legacy never reads capabilities (zero requests).
    if (program === 'morning') {
      setState({ settled: true, enabled: false });
      return;
    }
    let cancelled = false;
    const signal = AbortSignal.timeout(CAPABILITIES_TIMEOUT_MS);
    fetchCapabilities({ signal })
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
  }, [program]);

  return state;
}