import { displayRead } from '../http/display-reads.js';
import { assertRequestActive } from '../http/request-budget.js';
import { rowsByValues } from '../http/rows-by-values.js';
import { REGISTRATION_TABLE, cellText } from './registration-schema.js';
import { observeQueueStage } from './safety.js';

const OCCUPYING = ['已确认', '已签到', '待筛选'];
const COLUMNS = '`_id`, `活动ID`, `报名状态`, `报名ID`';
const PROJECT_STATUSES = ['已确认', '候补'];
const PROJECT_COLUMNS = '`_id`, `活动ID`, `报名状态`, `场次ID`';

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
async function load(base, { table, statuses, columns, maxRows, project }) {
  try {
    assertRequestActive();
    const rows = await rowsByValues(base, table, '报名状态', statuses, columns, { maxRows, orderedById: !project });
    assertRequestActive();
    const seen = new Set();
    return rows.map(row => {
      const status = cellText(row['报名状态']);
      if (!statuses.includes(status) || typeof row._id !== 'string' || !row._id || seen.has(row._id)
          || !Object.hasOwn(row, '活动ID')) throw unavailable();
      seen.add(row._id);
      if (project) return { 活动ID: row['活动ID'], 报名状态: status, 场次ID: row['场次ID'] };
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
  const read = () => observeQueueStage('activity-read', () => load(base, {
    table: REGISTRATION_TABLE, statuses: OCCUPYING, columns: COLUMNS, maxRows: 100_000,
  }));
  return ttlMs ? displayRead(base, 'public:registration-columns', read, ttlMs, [REGISTRATION_TABLE]) : read();
}

// The older project/session table counts waitlists, not checked-in records.
// Never use this projection for signup, ownership, attendance or moderation.
export function readProjectRegistrationRows(base, table, ttlMs) {
  const read = () => observeQueueStage('activity-read', () => load(base, {
    table, statuses: PROJECT_STATUSES, columns: PROJECT_COLUMNS, maxRows: 5000, project: true,
  }));
  return displayRead(base, 'public:project-registration:' + table, read, ttlMs, [table]);
}
