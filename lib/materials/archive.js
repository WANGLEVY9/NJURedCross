import { createHash } from 'node:crypto';
import { assertCompleteRows } from '../events/safety.js';
import { updateRows } from '../http/batch-write.js';
import { assertRequestActive } from '../http/request-budget.js';
import { VENUE_ROOM_TABLE, VENUE_APPLICATION_TABLE } from './venue-schema.js';
import {
  MATERIAL_FLOWS_TABLE as FLOWS, MATERIAL_FLOW_ARCHIVE_TABLE as BACKUPS,
  MATERIAL_FLOW_ARCHIVE_COLUMN as COLUMN, MATERIAL_FLOW_ARCHIVE_STATUS as STATUS,
  materialArchiveFailure, planMaterialArchiveSchema, isArchivedFlow,
} from './archive-schema.js';

const BATCH_SIZE = 100;
const fail = (...args) => { throw materialArchiveFailure(...args); };
const digest = value => createHash('sha256').update(value).digest('hex');
const isDay = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

function operationDay(value) {
  if (typeof value !== 'string' || !isDay(value.slice(0, 10))) return null;
  if (value.length === 10) return value;
  if (!/^[\d-]{10}[T ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?$/.test(value)) return null;
  if (!/(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return value.slice(0, 10);
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time + 8 * 3600_000).toISOString().slice(0, 10) : null;
}

// A different column order on the next read must not invalidate an unchanged preview.
function snapshot(row) {
  return JSON.stringify(row, (_, value) => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]])) : value);
}

async function metadata(client) {
  assertRequestActive();
  try { return await client.getMetadata(); }
  catch { assertRequestActive(); fail(503, '暂时无法读取物资表结构，请稍后重试。'); }
}

// Only aggregate the fixed business tables. Never fetch unrelated rows or count text as disk space.
export async function readMaterialCapacity(client, tables) {
  const data = await metadata(client);
  const names = (data?.metadata || data)?.tables;
  if (!Array.isArray(names)) fail(503, '无法核对数据表清单。');
  const allowed = [...Object.values(tables), BACKUPS, VENUE_ROOM_TABLE, VENUE_APPLICATION_TABLE];
  const present = allowed.filter(name => names.some(table => table.name === name));
  const result = [];
  async function count(table) {
    assertRequestActive();
    if (names.filter(item => item.name === table).length === 1 && typeof client.query === 'function') {
      try {
        const rows = await client.query('SELECT COUNT(*) AS `count` FROM `' + table + '`');
        assertRequestActive();
        const raw = rows?.[0]?.count;
        const total = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : raw;
        if (Array.isArray(rows) && rows.length === 1 && Number.isSafeInteger(total) && total >= 0) {
          return { table, rows: total, readable: true };
        }
      } catch { assertRequestActive(); }
    }
    return { table, rows: null, readable: false };
  }
  for (let i = 0; i < present.length; i += 3) result.push(...await Promise.all(present.slice(i, i + 3).map(count)));
  result.sort((a, b) => (b.rows ?? -1) - (a.rows ?? -1));
  const measured = result.filter(item => item.readable);
  return { ok: true, totalTables: result.length, measuredTables: measured.length, tables: result,
    totalRows: measured.length ? measured.reduce((sum, item) => sum + item.rows, 0) : null, top5: measured.slice(0, 5) };
}

export function createFlowArchive({ client, readFresh, withLocks, today, actorName, actorId, isSyncPending }) {
  async function ready() {
    if (planMaterialArchiveSchema(await metadata(client)).length) {
      fail(503, '归档字段或备份表尚未就绪，请先联系管理员完成配置。', 'material_archive_not_ready');
    }
  }
  async function read(table, load = () => readFresh(table)) {
    assertRequestActive();
    let rows;
    try { rows = await load(); }
    catch { assertRequestActive(); fail(503, '无法核对物资记录，请刷新后重试。'); }
    assertRequestActive();
    assertCompleteRows(rows);
    if (rows.readMeta?.total != null && rows.readMeta.total !== rows.length) fail(503, '物资记录读取不完整。');
    return rows;
  }
  async function ledger() {
    const rows = await read(FLOWS);
    const byId = new Map(rows.map(row => [row?._id, row]));
    if (rows.length !== byId.size || rows.some(row => typeof row?._id !== 'string' || !row._id.trim())) {
      fail(503, '物资流水编号缺失或重复，请核查。');
    }
    return byId;
  }
  async function plan(before) {
    if (!isDay(before) || before > today()) fail(400, '请选择不晚于今天的有效归档日期。');
    const candidates = [];
    for (const row of (await ledger()).values()) {
      const date = operationDay(row['操作时间']);
      if (!date || date >= before || (row[COLUMN] && row[COLUMN] !== STATUS.ACTIVE) || isSyncPending(row)) continue;
      candidates.push({ row, date });
    }
    candidates.sort((a, b) => a.date.localeCompare(b.date) || a.row._id.localeCompare(b.row._id));
    const batch = candidates.slice(0, BATCH_SIZE).map(({ row }) => {
      const value = snapshot(row);
      if (value.length > 48000) fail(409, '存在超出备份字段长度的流水，请先人工核查。');
      return { row, value, key: 'ARC-' + digest(value) };
    });
    const token = digest(JSON.stringify([actorId || actorName(), before, candidates.length, batch.map(item => item.key)]));
    return { batch, token, remaining: candidates.length - batch.length };
  }
  async function archivePreview(before) {
    if (!isDay(before) || before > today()) fail(400, '请选择不晚于今天的有效归档日期。');
    await ready();
    const { batch, token, remaining } = await plan(before);
    return { ok: true, before, count: batch.length, remaining, previewToken: token,
      samples: batch.slice(0, 5).map(({ row }) => ({ operation: row['操作类型'], material: row['物资名称'], date: row['操作时间'] })) };
  }

  // Backups are addressed by the exact row version, so retrying after a lost acknowledgement is safe.
  async function knownBackups(batch) {
    const keys = batch.map(item => item.key);
    // Only application-generated ARC-<hex> values reach this predicate.
    const rows = typeof client.query === 'function'
      ? await read(BACKUPS, () => client.query("SELECT `备份ID`, `原流水ID`, `流水快照` FROM `" + BACKUPS +
        "` WHERE `备份ID` IN ('" + keys.join("','") + "') LIMIT " + (BATCH_SIZE + 1)))
      : await read(BACKUPS);
    const found = new Map();
    for (const row of rows) {
      const key = row['备份ID'];
      if (!keys.includes(key)) continue;
      if (found.has(key)) fail(409, '备份记录重复，请先核查。');
      found.set(key, row);
    }
    return batch.filter(({ row, value, key }) => {
      const entry = found.get(key);
      if (!entry) return true;
      if (entry['原流水ID'] !== row._id || entry['流水快照'] !== value) {
        fail(502, '流水备份与原始记录不一致，已停止归档。', 'material_archive_backup_failed');
      }
      return false;
    });
  }
  async function backup(batch) {
    const missing = await knownBackups(batch);
    if (!missing.length) return;
    const records = missing.map(({ row, key, value }) => ({
      '备份ID': key, '原流水ID': row._id, '归档时间': today(), '操作人': actorName(), '流水快照': value,
    }));
    assertRequestActive();
    try {
      if (records.length > 1 && typeof client.batchAppendRows === 'function') await client.batchAppendRows(BACKUPS, records);
      else for (const record of records) { assertRequestActive(); await client.appendRow(BACKUPS, record); }
    } catch { assertRequestActive(); }
    if ((await knownBackups(batch)).length) fail(502, '未能确认所有流水备份，已停止归档。', 'material_archive_backup_failed');
  }
  async function mark(ids, status) {
    assertRequestActive();
    try { await updateRows(client, FLOWS, ids.map(rowId => ({ rowId, fields: { [COLUMN]: status } }))); }
    catch { assertRequestActive(); }
    const verified = await ledger();
    const remaining = ids.filter(id => verified.get(id)?.[COLUMN] !== status).length;
    if (remaining) {
      const action = status === STATUS.ARCHIVED ? '归档' : '恢复';
      fail(502, `${action}未确认，${remaining} 条状态未核实。请刷新核对已处理范围。`, 'material_archive_unconfirmed');
    }
  }
  async function archiveFlows(before, body) {
    if (body?.confirm !== 'ARCHIVE-MATERIAL-FLOWS' || !/^[a-f0-9]{64}$/.test(body?.previewToken)) {
      fail(400, '请先预览归档范围并输入确认口令。');
    }
    return withLocks(['material-archive'], async () => {
      await ready();
      const current = await plan(before);
      const check = token => {
        if (token !== body.previewToken) fail(409, '归档范围已变化，请重新预览。', 'material_archive_stale');
      };
      check(current.token);
      const ids = current.batch.map(({ row }) => row._id);
      if (!ids.length) return { ok: true, archived: 0, backedUp: 0, message: '没有符合条件的流水。' };
      return withLocks(ids.map(id => 'flow:' + id), async () => {
        await backup(current.batch);
        check((await plan(before)).token);
        await mark(ids, STATUS.ARCHIVED);
        return { ok: true, archived: ids.length, backedUp: ids.length, remaining: current.remaining,
          message: `已核实备份并归档 ${ids.length} 条流水。` + (current.remaining ? '剩余流水请重新预览。' : '') };
      });
    });
  }
  async function restoreFlows(ids) {
    if (!Array.isArray(ids) || !ids.length || ids.length > BATCH_SIZE || new Set(ids).size !== ids.length ||
        ids.some(id => typeof id !== 'string' || !id.trim() || id.length > 256)) fail(400, '请选择有效且不重复的流水编号。');
    return withLocks(['material-archive'], () => withLocks(ids.map(id => 'flow:' + id), async () => {
      await ready();
      const rows = await ledger();
      if (ids.some(id => !rows.has(id))) fail(404, '部分流水不存在，请重新选择。');
      const archived = ids.filter(id => isArchivedFlow(rows.get(id)));
      if (archived.length) await mark(archived, STATUS.ACTIVE);
      return { ok: true, restored: archived.length, message: `已恢复 ${archived.length} 条流水。` };
    }));
  }
  return { archivePreview, archiveFlows, restoreFlows };
}
