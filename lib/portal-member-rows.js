import { displayRead, isDisplayRead } from './http/display-reads.js';
import { assertRequestActive } from './http/request-budget.js';
import { rowsByValues, RowsLimitExceeded } from './http/rows-by-values.js';
import { createBatchedRowRead } from './http/batched-rows.js';
import { assertCompleteRows, observeQueueStage } from './events/safety.js';

// Only the authenticated member summary uses these text columns. The existing
// admin, approval, ownership verification and mutation paths still read their own evidence.
const sources = new Map([
  ['活动报名表', {
    owner: '参与者引用',
    fields: ['报名ID', '活动ID', '场次ID', '报名状态', '候补序号', '提交时间', '签到时间', '取消时间'],
  }],
  ['宣传投稿表', {
    owner: '投稿人引用',
    fields: ['投稿ID', '来源', '标题', '类别', '审核状态', '审核意见', '提交时间', '附件引用'],
  }],
]);
const MAX_ROWS = 5000;

function unavailable() {
  return Object.assign(new Error('会员记录暂时无法完整读取，请稍后重试。'), {
    statusCode: 503, code: 'portal_member_read_unavailable',
  });
}

// Only authenticated account aliases, never query parameters.
const enqueue = createBatchedRowRead(queryRows, (table, row) => row[sources.get(table).owner], { maxWaitMs: 160 });

async function queryRows(client, table, refs, canSplit = false) {
  const { owner, fields } = sources.get(table);
  const columns = ['_id', owner, ...fields].map(field => '`' + field + '`').join(', ');
  try {
    const rows = await rowsByValues(client, table, owner, refs, columns, { maxRows: MAX_ROWS });
    const seen = new Set();
    return rows.map(row => {
      if (typeof row._id !== 'string' || !row._id || seen.has(row._id) || !refs.has(row[owner])) throw unavailable();
      seen.add(row._id);
      // An adapter may return more columns than requested. Drop them here.
      const summary = { [owner]: row[owner] };
      for (const key of fields) if (Object.hasOwn(row, key)) summary[key] = row[key];
      return summary;
    });
  } catch (error) {
    assertRequestActive();
    if (canSplit && error instanceof RowsLimitExceeded) throw error;
    throw unavailable();
  }
}

export async function readPortalMemberRows(client, table, aliases, fallback, ttlMs) {
  const source = sources.get(table);
  const refs = [...new Set(aliases)];
  if (!source || !refs.length || refs.length > 2 || refs.some(ref => typeof ref !== 'string' || !ref)) throw unavailable();
  assertRequestActive();
  // Older adapters and legacy identifiers unsupported by the SDK's SQL
  // interface use a bounded compatibility read. Never scan after a SQL error.
  if (typeof client.query !== 'function' || process.env.PLATFORM_PORTAL_READ_MODE === 'rows'
      || refs.some(ref => ref.length > 200 || /['"\\`\u0000-\u001f\u007f]/.test(ref))) {
    const rows = await fallback();
    assertRequestActive();
    assertCompleteRows(rows);
    return rows.filter(row => refs.includes(String(row[source.owner] || '')));
  }
  const batch = isDisplayRead() && ttlMs > 0;
  const load = () => observeQueueStage('member-data', () => batch
    ? enqueue(client, table, refs)
    : queryRows(client, table, new Set(refs)));
  if (!batch) return load();
  // Same-owner waiters can share a bounded read. Never store a response,
  // an access decision or full submission text. A tracked write drops the projection.
  return displayRead(client, JSON.stringify(['portal-member', table, refs]), load,
    Math.min(5000, ttlMs), [table], { staleMs: 0 });
}
