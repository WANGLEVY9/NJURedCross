/**
 * abort-signals — signal composition, re-exported from the native core helper so
 * the read deadline and a caller's own cancellation combine the same way on both
 * surfaces (the fallback matters: the reason of the first aborted input is what
 * telemetry reads to tell `timeout` from `aborted`).
 */
export { combineSignals, downloadBudget } from '../../../public/app/core/abort-signals.js';