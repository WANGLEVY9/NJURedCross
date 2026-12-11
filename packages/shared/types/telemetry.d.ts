export type TelemetryPhase =
  | 'api'
  | 'navigation'
  | 'session'
  | 'module'
  | 'render'
  | 'paint'
  | 'resource'
  | 'binary'
  | 'upload'
  | 'image';

export type ClientOutcome = 'success' | 'network' | 'timeout' | 'http' | 'incomplete' | 'aborted';

export type TelemetryMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';

/** What a caller may hand to the reporter. Extra fields are dropped, never sent. */
export interface TimingRecord {
  route: string;
  phase?: TelemetryPhase | string;
  method?: TelemetryMethod | string;
  status?: number | null;
  durationMs: number;
  outcome: ClientOutcome;
  headersMs?: number;
  transferMs?: number;
  connectMs?: number;
  dnsMs?: number;
  requestId?: string | null;
  clientTrace?: string | null;
}

/** The exact whitelisted ingest body accepted by lib/client-telemetry.js. */
export interface ClientTimingBody {
  phase: TelemetryPhase;
  route: string;
  method: TelemetryMethod | 'OTHER';
  status: number | null;
  durationMs: number;
  outcome: ClientOutcome;
  requestId: string | null;
  clientTrace: string | null;
  headersMs?: number;
  transferMs?: number;
  connectMs?: number;
  dnsMs?: number;
}

export declare const CLIENT_INGEST_PATH: '/api/telemetry/client';
export declare const TELEMETRY_PHASES: readonly TelemetryPhase[];
export declare const CLIENT_OUTCOMES: readonly ClientOutcome[];
export declare const TELEMETRY_METHODS: readonly TelemetryMethod[];
export declare const CLIENT_BODY_FIELDS: readonly (keyof ClientTimingBody)[];
export declare const CLIENT_LIMITS: Readonly<{
  fastSuccessMs: number;
  fastSuccessRate: number;
  windowMs: number;
  maxPerWindow: number;
  maxDurationMs: number;
  maxBodyBytes: number;
}>;

export declare function telemetryRoute(path: string | null | undefined): string;
export declare function isUuid(value: unknown): value is string;
export declare function shouldReportTiming(record: TimingRecord | null | undefined, options?: { random?: () => number }): boolean;
export declare function sanitizeClientTiming(record: TimingRecord | null | undefined): ClientTimingBody | null;