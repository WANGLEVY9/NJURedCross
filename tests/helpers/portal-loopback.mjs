import { createServer } from 'node:http';
import { once } from 'node:events';
import { createWriteJournal, withWriteJournal } from '../../lib/cache/write-tracker.js';
import { isDisplayRequest, withDisplayReads, invalidateDisplayReads } from '../../lib/http/display-reads.js';
import { createRequestMiddleware } from '../../lib/http/request-middleware.js';
import { withHttpRequestBudget } from '../../lib/http/request-budget.js';
import { createRequestConcurrencyGate } from '../../lib/http/request-limits.js';
import { assertApiRequestPath } from '../../lib/http/request-path.js';

// Exercise real request scoping, budgets, error mapping and response headers.
// The callers supply synthetic sessions and adapters, never a production server.
export async function portalLoopback(t, api, timeout = () => 5000) {
  const unused = () => { throw new Error('Unexpected test route'); };
  const server = createServer(createRequestMiddleware({
    api, staticFile: unused, pdfAssets: unused, clientTelemetry: unused, enforcePublicLimit: unused, handleGame: unused,
    backgroundGate: { mark() {} }, requestGate: createRequestConcurrencyGate(),
    withHttpRequestBudget, requestBudgetMsFor: timeout, assertApiRequestPath,
    withDisplayReads, isDisplayRequest, createWriteJournal, withWriteJournal,
    invalidateWrittenSnapshots: table => invalidateDisplayReads([table]),
  }));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const base = 'http://127.0.0.1:' + server.address().port;
  return (path, headers) => fetch(base + path, { headers });
}
