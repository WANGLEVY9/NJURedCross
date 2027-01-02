import { handleAvalonTable } from '../games/avalon-room.js';
import { json, securityHeaders } from './response.js';
import { apiFailure } from './errors.js';
import { HOME_IMAGE_PREFIX } from './home-image-catalog.js';
import { homeImage } from './home-images.js';
import { livenessProbe, readinessProbe, renderMetrics } from './probes.js';
import { handleClimateTable } from '../games/climate-room.js';
import { assertRequestBodySize, attendanceBodyLimitsFor } from './request-limits.js';
import { handleMahjongRequest } from '../games/mahjong-room.js';
import { CAMPUS_PREFIX, handleUnoRequest as handleCampusRequest } from '../games/uno-campus-room.js';
import { handleBoaiRequest } from '../games/boai-room.js';

/** Internal request pipeline: probes, body limits, scoped reads and errors. */
export function createRequestMiddleware({
  api,
  staticFile,
  pdfAssets,
  backgroundGate,
  requestGate,
  createWriteJournal,
  withWriteJournal,
  withHttpRequestBudget,
  withDisplayReads,
  isDisplayRequest,
  invalidateWrittenSnapshots,
  requestBudgetMsFor,
  assertApiRequestPath,
  clientTelemetry,
  enforcePublicLimit,
  handleGame,
  latency,
  cacheStats,
  queueStats,
  runtimeStats,
  telemetryStats,
  readinessChecks,
  metricsAccess,
  bodyLimitFor,
} = {}) {
  for (const [name, value] of Object.entries({ api, staticFile, pdfAssets,
    createWriteJournal, withWriteJournal, withHttpRequestBudget, withDisplayReads,
    isDisplayRequest, invalidateWrittenSnapshots, requestBudgetMsFor, assertApiRequestPath,
    clientTelemetry, enforcePublicLimit, handleGame })) {
    if (typeof value !== 'function') throw new TypeError(`Invalid request middleware dependency: ${name}`);
  }
  if (!requestGate || typeof requestGate.run !== 'function' || typeof requestGate.stats !== 'function') {
    throw new TypeError('Invalid request middleware dependency: requestGate');
  }
  if (!backgroundGate || typeof backgroundGate.mark !== 'function') {
    throw new TypeError('Invalid request middleware dependency: backgroundGate');
  }

  function sendJson(res, status, payload, headers = {}) {
    return json(res, status, payload, headers);
  }

  function sendFailure(req, res, error) {
    if (res.destroyed || res.writableEnded) return;
    if (!res.headersSent && !res.destroyed) {
      const failure = apiFailure(error, { method: req.method });
      // 5xx 的响应体一律是统一兜底文案；不在这里留一行真实原因，事后只剩「服务暂时不可用」。
      if (failure.status >= 500) {
        const route = String(req.url || '').split('?')[0];
        console.error(`API ${req.method} ${route} -> ${failure.status} ${error?.code || error?.name || 'Error'}: ${String(error?.message || '').slice(0, 200)}`);
      }
      sendJson(res, failure.status, failure.payload);
    } else res.destroy();
  }

  function sendText(res, status, body, contentType) {
    if (res.writableEnded || res.destroyed) return;
    const bytes = Buffer.from(body);
    res.writeHead(status, { ...securityHeaders(), 'Content-Type': contentType,
      'Content-Length': bytes.length, 'Cache-Control': 'no-store' });
    res.end(bytes);
  }

  async function probes(req, res, url) {
    if (req.method !== 'GET') return false;
    if (url.pathname === '/healthz') {
      sendJson(res, 200, livenessProbe());
      return true;
    }
    if (url.pathname === '/readyz') {
      const result = readinessProbe({ checks: readinessChecks || {} });
      sendJson(res, result.ok ? 200 : 503, result);
      return true;
    }
    if (url.pathname === '/metrics') {
      if (typeof metricsAccess === 'function' && !metricsAccess(req)) {
        sendJson(res, 403, { ok: false, code: 'metrics_forbidden' });
        return true;
      }
      sendText(res, 200, renderMetrics({ latency: latency?.snapshot(), cache: cacheStats?.(),
        queue: queueStats?.(), concurrency: requestGate.stats(), runtime: runtimeStats?.(),
        telemetry: telemetryStats?.() }), 'text/plain; version=0.0.4; charset=utf-8');
      return true;
    }
    return false;
  }

  const liveTables = new Map();
  const isMahjong = path => path.startsWith('/api/games/mahjong/');
  const isBoai = path => path.startsWith('/api/games/boai/');
  const isTableGame = path => path.startsWith('/api/games/uno/') || path.startsWith(CAMPUS_PREFIX) || isMahjong(path) || isBoai(path);

  // Rooms use game nicknames and seat credentials, independent of platform accounts.
  function tableRoom(handler, limitKey) {
    return async (req, res, url) => {
      if (req.method === 'POST') {
        let origin;
        try { origin = new URL(req.headers.origin); } catch { /* missing or opaque origin */ }
        if (!origin || !['https:', 'http:'].includes(origin.protocol) || origin.host !== req.headers.host
            || !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) {
          return sendJson(res, 403, { ok: false, message: '请求来源不受信任。' });
        }
        try { enforcePublicLimit(req, limitKey, 2000); }
        catch (error) {
          return sendJson(res, 429, { ok: false, message: error.message, retryAfterSeconds: error.retryAfterSeconds });
        }
      }
      return handler(req, res, url);
    };
  }
  // The campus table uses guest seats and its own actions, independent of legacy UNO and account stats.
  const campus = tableRoom((req, res, url) => handleCampusRequest(req, res, url, null, CAMPUS_PREFIX), 'uno-campus-write');
  const mahjong = tableRoom(handleMahjongRequest, 'mahjong-write');
  liveTables.set('/api/games/climate/room', tableRoom(handleClimateTable, 'climate-write'));
  const boai = tableRoom(handleBoaiRequest, 'boai-write');
  liveTables.set('/api/games/avalon/room', tableRoom(handleAvalonTable, 'avalon-write'));

  async function dispatch(req, res, url) {
    if (await probes(req, res, url)) return;
    // 独立游戏挂载的只读自描述端点（包内 bootstrap 依赖）。
    if (url.pathname === '/games/uno-campus/local-info' || url.pathname === '/games/boai/local-info') {
      return sendJson(res, 200, { app: url.pathname.startsWith('/games/uno-campus') ? 'njurc-uno-local' : 'njurc-boai-local', loopback: false, scheme: 'https:' });
    }
    assertRequestBodySize(req, attendanceBodyLimitsFor(req.method, url.pathname)
      ?? (typeof bodyLimitFor === 'function' ? bodyLimitFor(req, url) : undefined));
    if (url.pathname.startsWith(CAMPUS_PREFIX)) return campus(req, res, url);
    if (isMahjong(url.pathname)) return mahjong(req, res, url);
    if (isBoai(url.pathname)) return boai(req, res, url);
    if (liveTables.has(url.pathname)) return liveTables.get(url.pathname)(req, res, url);
    if (url.pathname.startsWith('/api/games/uno/')) return handleGame(req, res, url);
    backgroundGate.mark();
    if (url.pathname.startsWith('/api/')) {
      assertApiRequestPath(url.pathname);
      // Public images have no session, table reads or write journal.
      if (url.pathname.startsWith(HOME_IMAGE_PREFIX)) {
        return withHttpRequestBudget(req, res, () => homeImage(req, res, url),
          { timeoutMs: requestBudgetMsFor(req.method, url.pathname) });
      }
      if (url.pathname === '/api/telemetry/client') {
        return clientTelemetry(req, res, { json: sendJson,
          limit: request => enforcePublicLimit(request, 'telemetry', 12_000) });
      }
      const journal = createWriteJournal();
      const display = isDisplayRequest(req.method, url.pathname);
      try {
        return await withWriteJournal(journal, () => withHttpRequestBudget(req, res, () =>
          display ? withDisplayReads(() => api(req, res, url)) : api(req, res, url),
        { timeoutMs: requestBudgetMsFor(req.method, url.pathname) }));
      } finally {
        if (journal.size) for (const table of journal) invalidateWrittenSnapshots(table);
      }
    }
    if (await pdfAssets(req, res, url)) return;
    return staticFile(req, res, url);
  }

  return async function handle(req, res) {
    latency?.start(req, res);
    let handled;
    try {
      const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      if (url.pathname === '/healthz' || url.pathname === '/readyz' || url.pathname === '/metrics') {
        handled = await requestGate.run(() => dispatch(req, res, url));
      } else if (isTableGame(url.pathname) || liveTables.has(url.pathname)) {
        // SSE streams stay open for a room's lifetime; the game has its own
        // room cap, per-IP limiter and action token bucket.
        handled = await dispatch(req, res, url);
      } else if (url.pathname.startsWith('/api/')) {
        handled = await requestGate.run(() => dispatch(req, res, url));
      } else {
        handled = await dispatch(req, res, url);
      }
    } catch (error) {
      sendFailure(req, res, error);
      return;
    }
    if (handled === false && !res.writableEnded && !res.destroyed) {
      sendJson(res, 404, { ok: false, code: 'route_not_found', message: '接口不存在或请求方法不受支持。' });
    }
  };
}
