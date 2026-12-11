/**
 * Telemetry client for the Next frontend.
 *
 * Mirrors `public/app/core/telemetry.js` semantics exactly:
 *   - same-origin POST to /api/telemetry/client (lib/client-telemetry.js),
 *   - 5% sampling of sub-second successes, everything else always reported,
 *   - a courtesy budget of 20 records per rolling 60s window,
 *   - a closed body whitelist: no caller bodies, error messages, URLs, account
 *     details or arbitrary fields ever leave the browser,
 *   - route masking through the shared closed vocabulary,
 *   - telemetry must never alter a business result (every failure is swallowed).
 *
 * The per-request `X-Client-Trace-ID` header is attached by lib/api.ts; the
 * matching `clientTrace` uuid is reported here so server and browser spans join.
 */
import {
  CLIENT_INGEST_PATH,
  CLIENT_LIMITS,
  sanitizeClientTiming,
  shouldReportTiming,
  type ClientOutcome,
  type TelemetryPhase,
  type TimingRecord,
} from '@njuredcross/shared/telemetry';

export { CLIENT_INGEST_PATH, telemetryRoute } from '@njuredcross/shared/telemetry';
export type { ClientOutcome, TelemetryPhase, TimingRecord } from '@njuredcross/shared/telemetry';

const defaultSend: typeof fetch | undefined =
  typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : undefined;

let windowAt = 0;
let count = 0;

export interface ReportOptions {
  send?: typeof fetch;
  now?: () => number;
  random?: () => number;
}

/** Fire-and-forget timing report. Never throws, never awaits the network. */
export function reportTiming(record: TimingRecord, { send = defaultSend, now = Date.now, random = Math.random }: ReportOptions = {}): void {
  try {
    // Server-side rendering has no browser timings to report.
    if (typeof window === 'undefined' && send === defaultSend) return;
    if (!record || record.route === CLIENT_INGEST_PATH || !send) return;
    if (!shouldReportTiming(record, { random })) return;

    const time = now();
    if (time - windowAt >= CLIENT_LIMITS.windowMs) {
      windowAt = time;
      count = 0;
    }
    if (count >= CLIENT_LIMITS.maxPerWindow) return;
    count += 1;

    const body = sanitizeClientTiming(record);
    if (!body) return;

    void send(CLIENT_INGEST_PATH, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* Telemetry must never alter business results. */
  }
}

/** Time an arbitrary browser phase (navigation, session, render, paint, …). */
export async function timeBrowserPhase<T>(route: string, phase: TelemetryPhase, task: () => Promise<T> | T): Promise<T> {
  const start = performance.now();
  let outcome: ClientOutcome = 'success';
  try {
    return await task();
  } catch (error) {
    outcome = 'network';
    throw error;
  } finally {
    reportTiming({ route, phase, durationMs: performance.now() - start, outcome });
  }
}

/**
 * Resource Timing exposes completed same-origin fetches, including the Next
 * runtime chunks and stylesheets. Only slow same-origin resources are reported.
 */
export function observePageResources(): () => void {
  if (typeof PerformanceObserver !== 'function') return () => {};
  try {
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const resource = entry as PerformanceResourceTiming;
        if (resource.duration < 1000) continue;
        if (!['script', 'link', 'css', 'img', 'font'].includes(resource.initiatorType)) continue;
        try {
          if (new URL(resource.name).origin !== location.origin) continue;
        } catch {
          continue;
        }
        reportTiming({
          route: '/:asset',
          phase: 'resource',
          durationMs: resource.duration,
          outcome: 'success',
          dnsMs: resource.domainLookupEnd - resource.domainLookupStart,
          connectMs: resource.connectEnd - resource.connectStart,
          headersMs: resource.responseStart > 0 ? resource.responseStart - resource.startTime : undefined,
          transferMs: resource.responseStart > 0 ? resource.responseEnd - resource.responseStart : undefined,
        });
      }
    });
    observer.observe({ type: 'resource', buffered: true });
    return () => observer.disconnect();
  } catch {
    // Resource Timing is optional in some browsers.
    return () => {};
  }
}

/** Test seam: clears the rolling window budget. */
export function resetTelemetryWindow(): void {
  windowAt = 0;
  count = 0;
}