import { RowsLimitExceeded } from './rows-by-values.js';
import { assertRequestActive, awaitWithinRequest, currentRequestBudget, withRequestBudget, withoutRequestBudget } from './request-budget.js';

// One queue per projection, client and table. Bound the number of requests
// and the IN list separately, keeping all aliases of a request in one query.
const MAX_JOBS = 32;
const MAX_VALUES = 100;

export function createBatchedRowRead(load, keyOf, { maxWaitMs = 0 } = {}) {
  if (!Number.isInteger(maxWaitMs) || maxWaitMs < 0 || maxWaitMs > 200) throw new TypeError('Invalid burst interval');
  const waiting = new WeakMap();

  async function settle(client, table, jobs) {
    const active = jobs.filter(job => !job.signal?.aborted);
    if (!active.length) return;
    try {
      assertRequestActive();
      const values = new Set(active.flatMap(job => job.values));
      const rows = await load(client, table, values, active.length > 1);
      assertRequestActive();
      // Retain table order even when one request has several identifiers.
      for (const job of active) job.resolve(rows.filter(row => job.values.includes(keyOf(table, row))));
    } catch (error) {
      // A per-request bound is not a shared allowance. Never multiply upstream
      // errors, throttling or malformed pages into more queries.
      if (active.length > 1 && error instanceof RowsLimitExceeded) {
        const mid = Math.ceil(active.length / 2);
        await settle(client, table, active.slice(0, mid));
        await settle(client, table, active.slice(mid));
        return;
      }
      for (const job of active) job.reject(error);
    }
  }

  return (client, table, values) => {
    assertRequestActive();
    if (!Array.isArray(values) || !values.length || values.length > MAX_VALUES) throw new TypeError('Invalid batch size');
    let queues = waiting.get(client);
    if (!queues) { queues = new Map(); waiting.set(client, queues); }
    let state = queues.get(table);
    if (!state) { state = { current: null, running: 0 }; queues.set(table, state); }
    let batch = state.current;
    if (!batch || batch.count + values.length > MAX_VALUES) {
      batch?.flush?.();
      batch = { jobs: [], count: 0 };
      state.current = batch;
      const dispatch = () => {
        // No result cache. A request arriving after the read started must
        // recheck approval and ownership, even while earlier readers wait.
        if (state.current === batch) state.current = null;
        state.running++;
        const run = () => settle(client, table, batch.jobs);
        void withoutRequestBudget(() => withRequestBudget(run))
          .catch(error => { for (const job of batch.jobs) job.reject(error); })
          .finally(() => {
            state.running--;
            if (!state.running) state.current?.flush?.();
          });
      };
      // Start at once on an idle table. While a query is running, coalesce
      // arrivals until the table is idle, the batch fills, or the timer expires.
      // A slow upstream must not indefinitely delay the next group.
      if (maxWaitMs && state.running) {
        const timer = setTimeout(() => { batch.flush = null; dispatch(); }, maxWaitMs);
        batch.flush = () => {
          batch.flush = null;
          clearTimeout(timer);
          setImmediate(dispatch);
        };
      } else setImmediate(dispatch);
    }
    const job = Promise.withResolvers();
    batch.jobs.push({ ...job, values: [...values], signal: currentRequestBudget()?.signal });
    batch.count += values.length;
    if (batch.jobs.length === MAX_JOBS || batch.count === MAX_VALUES) {
      state.current = null;
      batch.flush?.();
    }
    return awaitWithinRequest(job.promise);
  };
}
