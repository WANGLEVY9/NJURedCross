import { displayRead } from '../http/display-reads.js';
import { assertRequestActive } from '../http/request-budget.js';
import { rowsByValues } from '../http/rows-by-values.js';
import { REGISTRATION_TABLE, cellText } from './registration-schema.js';
import { observeQueueStage } from './safety.js';

const OCCUPYING = ['已确认', '已签到', '待筛选'];
const COLUMNS = '`_id`, `活动ID`, `报名状态`, `报名ID`';

function unavailable() {
  return Object.assign(new Error('活动报名统计暂时不可用'), {
    statusCode: 503, code: 'public_registration_read_unavailable',
  });
}

/**
 * For the two anonymous projections only. Keep row IDs long enough to check
 * page overlap. The booking reference is needed to deduplicate blood shifts
 * against the source roster and is discarded before the public snapshot.
 * The adapter handles quoting, bounded pagination and throttling. A failed SQL
 * query must not trigger a second, unbounded read of the registration table.
 */
async function load(base) {
  try {
    assertRequestActive();
    const rows = await rowsByValues(base, REGISTRATION_TABLE, '报名状态', OCCUPYING, COLUMNS);
    assertRequestActive();
    const seen = new Set();
    return rows.map(row => {
      const status = cellText(row['报名状态']);
      if (!OCCUPYING.includes(status) || typeof row._id !== 'string' || !row._id || seen.has(row._id)
          || !Object.hasOwn(row, '活动ID')) throw unavailable();
      seen.add(row._id);
      return {
        活动ID: cellText(row['活动ID']), 报名状态: status,
        ...(Object.hasOwn(row, '报名ID') ? { 报名ID: cellText(row['报名ID']) } : {}),
      };
    });
  } catch {
    assertRequestActive();
    throw unavailable();
  }
}

export function readPublicRegistrationRows(base, ttlMs) {
  const read = () => observeQueueStage('activity-read', () => load(base));
  return ttlMs ? displayRead(base, 'public:registration-columns', read, ttlMs, [REGISTRATION_TABLE]) : read();
}
