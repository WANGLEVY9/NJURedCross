// Loopback-only practice server. Uses the real room handlers without business accounts,
// database connections, .env files or external telemetry.
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { createRequestMiddleware } from '../lib/http/request-middleware.js';
import { createRequestConcurrencyGate } from '../lib/http/request-limits.js';
import { createStaticHandler } from '../lib/http/static.js';

export function createTablePreview() {
  const noop = () => {};
  const handler = createRequestMiddleware({
    api: async (req, res, url) => {
      res.setHeader('content-type', 'application/json');
      if (url.pathname === '/api/auth/session') return res.end(JSON.stringify({ authenticated: false, ok: true }));
      res.statusCode = 503;
      res.end(JSON.stringify({ ok: false }));
    },
    staticFile: createStaticHandler(fileURLToPath(new URL('../public/', import.meta.url))), pdfAssets: async () => false,
    backgroundGate: { mark: noop }, requestGate: createRequestConcurrencyGate({ limit: 3, queueLimit: 2 }),
    createWriteJournal: () => new Set(), withWriteJournal: (_log, task) => task(),
    withHttpRequestBudget: (_req, _res, task) => task(), withDisplayReads: task => task(),
    isDisplayRequest: () => false, invalidateWrittenSnapshots: noop, requestBudgetMsFor: () => 30000,
    assertApiRequestPath: noop, clientTelemetry: async (req, res) => { res.writeHead(204); res.end(); },
    enforcePublicLimit: noop, handleGame: () => false,
  });
  return createServer(handler);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  const server = createTablePreview();
  server.listen(port, '127.0.0.1', () => console.log('本机房间已启动 http://127.0.0.1:' + server.address().port));
}
