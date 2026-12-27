import { createBatchedRowRead } from '../http/batched-rows.js';
import { readPagedRows } from '../http/paged-rows.js';
import { assertRequestActive } from '../http/request-budget.js';
import { rowsByValues, RowsLimitExceeded } from '../http/rows-by-values.js';
import { observer } from '../observability.js';

const MAX_ROWS = 20_000;

// Only requests waiting before a read starts may share it. There is no TTL,
// no reuse of list projections and no storage of approvals or signed URLs.
function coverReader(key, columns) {
  const keyOf = (_table, row) => String(row[key] || '');
  async function load(client, table, values, canSplit = false) {
    if (typeof client.query !== 'function' || process.env.PLATFORM_PORTAL_READ_MODE === 'rows'
        || values.size > 100 || [...values].some(id => !/^[A-Za-z0-9_-]{1,200}$/.test(id))) {
      const rows = await readPagedRows(client, table, { requireComplete: true, maxRows: MAX_ROWS });
      return rows.filter(row => values.has(keyOf(table, row)));
    }
    try {
      const rows = await rowsByValues(client, table, key, values, columns, { maxRows: MAX_ROWS });
      const seen = new Set();
      for (const row of rows) {
        if (typeof row._id !== 'string' || !row._id || seen.has(row._id) || !values.has(row[key])) {
          throw new Error('Invalid design lookup');
        }
        seen.add(row._id);
      }
      return rows;
    } catch (error) {
      assertRequestActive();
      if (canSplit && error instanceof RowsLimitExceeded) throw error;
      throw Object.assign(new Error('作品封面暂时无法核验。'), {
        statusCode: 503, code: 'design_cover_read_unavailable',
      });
    }
  }
  const enqueue = createBatchedRowRead(load, keyOf);
  return (client, table, ids, batch) => observer.dependency('content', 'read', () =>
    batch && ids.length <= 100 ? enqueue(client, table, ids) : load(client, table, new Set(ids)));
}

export const readCoverSubmissions = coverReader('投稿ID', '`_id`, `投稿ID`, `类别`, `审核状态`, `附件引用`');
export const readCoverAttachments = coverReader('附件ID', '`_id`, `附件ID`, `投稿ID`, `MIME类型`, `上传状态`, `对象Key`');
