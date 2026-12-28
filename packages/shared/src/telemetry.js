/**
 * telemetry — closed vocabulary + client ingest contract, framework neutral.
 *
 * Route masking is re-exported from the native single source
 * (`public/app/shared/telemetry-route.js`), which is also what the server-side
 * observer uses (`lib/observability.js`). The phase / outcome / method vocabularies
 * and the numeric ceilings below mirror `lib/observability.js` and
 * `public/app/core/telemetry.js`; a new phase must be registered on BOTH sides.
 *
 * Pure: no fetch, no timers, no mutable module state. The browser transport
 * (window rate limiting, keepalive POST, X-Client-Trace-ID) lives in
 * `web/lib/telemetry.ts`; the native transport stays in public/app/core/telemetry.js.
 */
import { telemetryRoute } from '../../../public/app/shared/telemetry-route.js';

export { telemetryRoute };

/** Same-origin ingest endpoint. POST only, 204 on accept, 400 on rejected body. */
export const CLIENT_INGEST_PATH = '/api/telemetry/client';

/** lib/observability.js observer phases. */
export const TELEMETRY_PHASES = Object.freeze([
  'api',
  'navigation',
  'session',
  'module',
  'render',
  'paint',
  'resource',
  'binary',
  'upload',
  'image',
]);

/** lib/observability.js observer.client accepted outcomes. */
export const CLIENT_OUTCOMES = Object.freeze(['success', 'network', 'timeout', 'http', 'incomplete', 'aborted']);

export const TELEMETRY_METHODS = Object.freeze(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);

/** Only these fields ever leave the browser. No bodies, messages, URLs or account data. */
export const CLIENT_BODY_FIELDS = Object.freeze([
  'phase',
  'headersMs',
  'transferMs',
  'connectMs',
  'dnsMs',
  'route',
  'method',
  'status',
  'durationMs',
  'outcome',
  'requestId',
  'clientTrace',
]);

export const CLIENT_LIMITS = Object.freeze({
  /** Fast successes are sampled at 5%; everything else is always reported. */
  fastSuccessMs: 1000,
  fastSuccessRate: 0.05,
  /** Client-side courtesy budget: 20 records per rolling 60s window. */
  windowMs: 60_000,
  maxPerWindow: 20,
  /** Server-side ceilings (observer.client). */
  maxDurationMs: 120_000,
  maxBodyBytes: 2048,
});

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function isUuid(value) {
  return typeof value === 'string' && UUID.test(value);
}

const uuidOrNull = (value) => (isUuid(value) ? value : null);

const timing = (value) =>
  Number.isFinite(value) && value >= 0 && value <= CLIENT_LIMITS.maxDurationMs
    ? Math.round(value * 100) / 100
    : undefined;

/**
 * Sampling decision, stateless. `random` is injectable for tests.
 * Mirrors public/app/core/telemetry.js: a success under 1s is kept only 5% of the time.
 */
export function shouldReportTiming(record, { random = Math.random } = {}) {
  if (!record || record.route === CLIENT_INGEST_PATH) return false;
  if (record.outcome === 'success' && record.durationMs < CLIENT_LIMITS.fastSuccessMs) {
    return random() <= CLIENT_LIMITS.fastSuccessRate;
  }
  return true;
}

/**
 * Validate + whitelist a timing record into the exact ingest body, or null when the
 * record is unusable. Mirrors observer.client so the server never has to guess.
 */
export function sanitizeClientTiming(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return null;
  if (!CLIENT_OUTCOMES.includes(record.outcome)) return null;
  if (!Number.isFinite(record.durationMs) || record.durationMs < 0 || record.durationMs > CLIENT_LIMITS.maxDurationMs) {
    return null;
  }
  const body = {
    phase: TELEMETRY_PHASES.includes(record.phase) ? record.phase : 'api',
    route: telemetryRoute(record.route),
    method: TELEMETRY_METHODS.includes(record.method) ? record.method : 'OTHER',
    status:
      Number.isInteger(record.status) && record.status >= 0 && record.status <= 599 ? record.status : null,
    durationMs: Math.round(record.durationMs * 100) / 100,
    outcome: record.outcome,
    requestId: uuidOrNull(record.requestId),
    clientTrace: uuidOrNull(record.clientTrace),
  };
  for (const key of ['headersMs', 'transferMs', 'connectMs', 'dnsMs']) {
    const value = timing(record[key]);
    if (value !== undefined) body[key] = value;
  }
  return body;
}