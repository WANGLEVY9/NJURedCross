/** Activity rooms use the business Base. All periods are Beijing wall-clock minutes. */
import { createHash, randomUUID } from 'node:crypto';
import { assertCompleteRows, createMutationQueue } from '../events/safety.js';
import { assertRequestActive } from '../http/request-budget.js';
import {
  VENUE_ROOM_TABLE as ROOMS, VENUE_APPLICATION_TABLE as APPLICATIONS, VENUE_APPLICATION_STATUS as STATUS,
  VENUE_ROOM_STATUS as ROOM, VENUE_INTEGRATION_STATUS, venueFailure, planVenueSchema,
} from './venue-schema.js';

export { VENUE_ROOM_COLUMNS, VENUE_APPLICATION_COLUMNS, VENUE_ROOM_STATUS, VENUE_APPLICATION_STATUS } from './venue-schema.js';

const text = value => String(value ?? '').trim();
const integration = { status: VENUE_INTEGRATION_STATUS, external: null, note: '第三方「指间管理」尚未对接，占用日历仅在本平台内维护。' };
const queues = new WeakMap();
const formatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const nowStamp = () => formatter.format(new Date());

function fail(status, message, code) { throw venueFailure(status, message, code); }
function unconfirmed() { fail(502, '场地写入结果尚未确认，请刷新核对，重试时沿用原请求。', 'venue_write_unconfirmed'); }
function notReady() { fail(503, '场地借用暂未配置完成，请联系场地管理员。', 'venue_not_ready'); }

export const VENUE_ACTIVE_STATUS = new Set([STATUS.PENDING, STATUS.APPROVED]);
export function isOccupyingVenue(status) { return VENUE_ACTIVE_STATUS.has(text(status)); }
export function venueOverlap(aStart, aEnd, bStart, bEnd) { return aStart < bEnd && aEnd > bStart; }

function fields(body, allowed) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || !Object.keys(body).length ||
      Object.keys(body).some(key => !allowed.includes(key))) fail(400, '请核对场地申请或编辑字段。');
}
function field(value, label, max, required = false) {
  if (typeof (value ?? '') !== 'string' || text(value).length > max || (required && !text(value))) {
    fail(400, label + (required ? '应为 1 至 ' : '不能超过 ') + max + ' 个字符。');
  }
  return text(value);
}
function capacity(value) {
  if (value === undefined || value === '') return 0;
  if (!['string', 'number'].includes(typeof value) || !/^\d+$/.test(String(value)) || !Number.isSafeInteger(Number(value))) {
    fail(400, '容量应为非负整数。');
  }
  return Number(value);
}
function validDay(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(day + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}
const validHm = hm => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(hm);
const validTime = stamp => stamp.length === 16 && stamp[10] === ' ' && validDay(stamp.slice(0, 10)) && validHm(stamp.slice(11));
function checkPeriod(start, end) {
  if (!validTime(start) || !validTime(end)) fail(400, '请填写有效的借用日期和时间（YYYY-MM-DD HH:mm）。');
  if (start >= end) fail(400, '结束时间必须晚于开始时间。');
}
function checkWindow(open, close) {
  if (!open && !close) return;
  if (!validHm(open) || !validHm(close) || open >= close) fail(400, '可借时段需同时填写开始与结束时间（HH:mm），且开始早于结束。');
}
function bound(value, end) {
  if (!value || validTime(value)) return value;
  if (!validDay(value)) fail(400, '请填写有效的日历起止日期。');
  // A date-only upper bound includes the entire last day.
  return value + (end ? ' 24:00' : ' 00:00');
}
function checkAvailability(data, roomId, start, end, excludeId) {
  const room = data.rooms.find(item => item._id === roomId);
  if (!room) fail(404, '场地不存在。');
  if (text(room['状态']) !== ROOM.ENABLED) fail(409, '该场地已停用或尚未启用。');
  const open = text(room['可借开始时间']), close = text(room['可借结束时间']);
  if (open || close) {
    checkWindow(open, close);
    if (start.slice(0, 10) !== end.slice(0, 10) || start.slice(11) < open || end.slice(11) > close) {
      fail(409, '借用时段需在该场地同一天的可借时段（' + open + '–' + close + '）内。');
    }
  }
  for (const row of data.applications) {
    if (row._id === excludeId || text(row['场地ID']) !== roomId) continue;
    if ([STATUS.REJECTED, STATUS.CANCELLED].includes(text(row['状态']))) continue;
    const from = text(row['开始时间']), to = text(row['结束时间']);
    if (!isOccupyingVenue(row['状态']) || !validTime(from) || !validTime(to) || from >= to) {
      fail(503, '场地现有申请信息不完整，请联系管理员核对。');
    }
    if (venueOverlap(start, end, from, to)) fail(409, '该时段与已有申请冲突，请调整借用时间。', 'venue_conflict');
  }
  return room;
}

function roomSummary(row, activeBookings) {
  return {
    id: row._id, name: text(row['场地名称']) || '未命名场地', location: text(row['地点']) || '未标注',
    openTime: text(row['可借开始时间']) || null, closeTime: text(row['可借结束时间']) || null,
    capacity: Number(row['容量']) || 0, status: text(row['状态']) || ROOM.DISABLED,
    enabled: text(row['状态']) === ROOM.ENABLED, note: text(row['备注']), activeBookings,
  };
}
function roomList(data, enabledOnly, now) {
  const counts = new Map();
  for (const row of data.applications) {
    const id = text(row['场地ID']);
    if (isOccupyingVenue(row['状态']) && text(row['结束时间']) > now) counts.set(id, (counts.get(id) || 0) + 1);
  }
  return data.rooms.filter(row => !enabledOnly || text(row['状态']) === ROOM.ENABLED)
    .map(row => roomSummary(row, counts.get(row._id) || 0));
}
function applicationSummary(row, now) {
  return {
    id: row._id, code: 'ROOM-' + row._id, roomId: text(row['场地ID']),
    roomName: text(row['场地名称']) || '未标注',
    applicant: text(row['申请人姓名']) || '未填写', applicantAccount: text(row['申请人账号']),
    start: text(row['开始时间']), end: text(row['结束时间']), purpose: text(row['用途']) || '未填写',
    status: text(row['状态']), reviewer: text(row['审批人']), reviewedAt: text(row['审批时间']),
    rejectReason: text(row['不通过理由']), note: text(row['备注']), submittedAt: text(row['提交时间']),
    ended: Boolean(row['结束时间']) && text(row['结束时间']) <= now,
  };
}

const digest = fields => createHash('sha256').update(JSON.stringify(fields)).digest('hex');
function receiptFor(actorId, requestId, values) {
  // Old forms omit requestId. A generated key still reconciles a lost storage acknowledgement.
  const request = requestId === undefined ? randomUUID() : field(requestId, '请求标识', 128, true);
  return digest([actorId, request]) + ':' + digest(values);
}
function previous(rows, column, receipt) {
  const key = receipt.split(':')[0] + ':';
  const found = rows.filter(row => text(row[column]).startsWith(key));
  if (found.length > 1) unconfirmed();
  if (found.length && found[0][column] !== receipt) fail(409, '同一请求标识不能用于不同内容。', 'venue_request_conflict');
  return found[0];
}
function matches(row, patch) {
  return row && Object.entries(patch).every(([column, value]) => String(row[column] ?? '') === String(value ?? ''));
}
function intent(table, receipt) {
  const [id, fingerprint] = receipt.split(':');
  const key = 'venue:' + (table === ROOMS ? 'room:' : 'application:') + id;
  return { key, fingerprint };
}

// One queue per business client or explicitly shared map, including requests from different actors.
export function createVenueService({ client = {}, getClient = () => client, listRows, receipts,
  actor = '管理员', actorId, locks = client, now = nowStamp } = {}) {
  if (!queues.has(locks)) queues.set(locks, createMutationQueue({ keyOf: key => key }));
  const write = queues.get(locks);
  const actorName = () => {
    const value = typeof actor === 'function' ? actor() : actor;
    return text(value?.realName || value?.id || value);
  };
  async function ready() {
    const active = await getClient();
    if (typeof active.getMetadata !== 'function') return;
    let metadata;
    try { metadata = await active.getMetadata(); }
    catch { assertRequestActive(); fail(502, '无法核验场地数据，请稍后重试。', 'venue_storage_failed'); }
    if (planVenueSchema(metadata).length) notReady();
  }
  async function list(table) {
    let rows;
    try { rows = await listRows(table); }
    catch (error) {
      assertRequestActive();
      if (error?.code === 'incomplete_operational_data') throw error;
      if (error?.statusCode === 503 || error?.statusCode === 404) notReady();
      fail(502, '场地数据读取失败，请稍后重试。', 'venue_storage_failed');
    }
    assertCompleteRows(rows);
    const ids = new Set(rows.map(row => row?._id));
    if (ids.size !== rows.length || rows.some(row => !text(row?._id)) || rows.readMeta?.total > rows.length) {
      fail(503, '场地数据不完整，请联系管理员核对。', 'incomplete_operational_data');
    }
    return rows;
  }
  async function bundle() {
    const [rooms, applications] = await Promise.all([list(ROOMS), list(APPLICATIONS)]);
    return { rooms, applications };
  }
  async function readRow(table, id) {
    const active = await getClient();
    if (!active.getRow) return (await list(table)).find(row => row._id === id);
    try {
      const row = await active.getRow(table, id);
      return row?._id === id ? row : undefined;
    } catch (error) {
      assertRequestActive();
      if (error?.response?.status === 404 || error?.statusCode === 404) return undefined;
      fail(502, '场地记录读取失败，请稍后重试。', 'venue_storage_failed');
    }
  }
  async function confirmReplay(table, receipt, existing) {
    if (!receipts) return;
    // Late visibility after a lost acknowledgement also completes the local intent.
    const { key, fingerprint } = intent(table, receipt);
    const observed = async () => ({ _id: existing._id });
    const outcome = await receipts.onceForVenue(key, fingerprint, observed, observed);
    if (outcome?._id !== existing._id) unconfirmed();
  }
  async function append(table, row, column) {
    const active = await getClient();
    const { key, fingerprint } = intent(table, row[column]);
    let saved, declined = false;
    const verify = record => {
      saved = record;
      return matches(record, row) ? { _id: record._id } : null;
    };
    const reconcile = async () => {
      assertRequestActive();
      return verify(previous(await list(table), column, row[column]));
    };
    const attempt = async () => {
      assertRequestActive();
      let result;
      try { result = await active.appendRow(table, { ...row }); }
      catch (error) {
        const confirmed = await reconcile();
        // Transport errors, server errors and partial rows are ambiguous. Only an
        // explicit rejection AND a complete empty read permit another fresh attempt.
        if (!saved && [400, 401, 403, 404, 405, 413, 415, 422, 429].includes(error?.response?.status)) {
          declined = true;
          return { declined: true };
        }
        return confirmed;
      }
      return result?._id ? verify(await readRow(table, result._id)) : reconcile();
    };
    assertRequestActive();
    let outcome;
    try {
      outcome = receipts ? await receipts.onceForVenue(key, fingerprint, attempt, reconcile) : await attempt();
    } catch (error) {
      assertRequestActive();
      if (error?.statusCode === 409 && error.code === 'materials_workflow_invalid') {
        fail(409, '同一请求标识不能用于不同内容。', 'venue_request_conflict');
      }
      if (!declined) unconfirmed();
    }
    if (declined) fail(502, '场地保存请求被拒绝，请核对后重试。', 'venue_write_declined');
    // A prior success may still be missing from a briefly stale list.
    if (!saved && outcome?._id) saved = await readRow(table, outcome._id);
    if (!matches(saved, row)) unconfirmed();
    return saved;
  }
  async function update(table, id, patch) {
    const active = await getClient();
    assertRequestActive();
    try { await active.updateRow(table, id, { ...patch }); } catch { assertRequestActive(); }
    const saved = await readRow(table, id);
    if (!matches(saved, patch)) unconfirmed();
    return saved;
  }
  async function rooms(enabledOnly = false) {
    await ready();
    const data = await bundle();
    return { ok: true, integration, rooms: roomList(data, enabledOnly, now()) };
  }
  // Management reads a single consistent snapshot for the list, approval table and calendar.
  // Decisions still reload the authoritative rows inside the room queue.
  async function workspace() {
    await ready();
    const data = await bundle(), time = now();
    const applications = data.applications.map(row => ({
      ...applicationSummary(row, time), occupying: isOccupyingVenue(row['状态']),
    })).sort((a, b) => b.start.localeCompare(a.start));
    return { ok: true, integration, rooms: roomList(data, false, time), applications };
  }
  async function listApplications(params = {}, ownerId = null) {
    const get = key => text(typeof params.get === 'function' ? params.get(key) : params[key]);
    const roomId = get('roomId'), status = get('status'), query = get('q').toLowerCase(), time = now();
    if (ownerId !== null && !text(ownerId)) fail(403, '无法确认申请人身份。');
    await ready();
    const applications = (await list(APPLICATIONS))
      .filter(row => ownerId === null || text(row['申请人账号']) === text(ownerId))
      .filter(row => !roomId || text(row['场地ID']) === roomId)
      .filter(row => !status || text(row['状态']) === status)
      .filter(row => !query || [row['用途'], row['申请人姓名'], row['场地名称']].some(value => text(value).toLowerCase().includes(query)))
      .map(row => applicationSummary(row, time)).sort((a, b) => b.start.localeCompare(a.start));
    return { ok: true, applications, total: applications.length };
  }
  async function calendar(params = {}) {
    const get = key => text(typeof params.get === 'function' ? params.get(key) : params[key]);
    const from = bound(get('from'), false), to = bound(get('to'), true), roomId = get('roomId');
    if (from && to && from >= to) fail(400, '日历结束时间必须晚于开始时间。');
    await ready();
    const data = await bundle(), time = now();
    const bookings = data.applications.filter(row => isOccupyingVenue(row['状态']))
      .filter(row => !roomId || text(row['场地ID']) === roomId)
      .filter(row => (!from || text(row['结束时间']) > from) && (!to || text(row['开始时间']) < to))
      .map(row => applicationSummary(row, time)).sort((a, b) => a.start.localeCompare(b.start));
    return { ok: true, integration, rooms: roomList(data, false, time), bookings };
  }

  async function submitApplication(body, submitter) {
    fields(body, ['roomId', 'purpose', 'note', 'start', 'end', 'requestId']);
    const owner = text(submitter?.id || submitter?.account);
    if (!owner) fail(403, '无法确认申请人身份。');
    const roomId = field(body.roomId, '场地编号', 160, true);
    const start = field(body.start, '开始时间', 16, true), end = field(body.end, '结束时间', 16, true);
    checkPeriod(start, end);
    const purpose = field(body.purpose, '用途', 200, true), note = field(body.note, '备注', 500);
    const receipt = receiptFor(owner, body.requestId, [roomId, start, end, purpose, note]);
    // Lock the request before the room: a concurrent retry could name a different room.
    return write(() => write(async () => {
      await ready();
      const data = await bundle(), time = now();
      const existing = previous(data.applications, '提交回执', receipt);
      const inputs = { '申请人账号': owner, '场地ID': roomId, '开始时间': start, '结束时间': end, '用途': purpose, '备注': note };
      if (existing) {
        if (!matches(existing, inputs) || !Object.values(STATUS).includes(existing.状态) ||
            !text(existing.场地名称) || !text(existing.申请人姓名) || !validTime(text(existing.提交时间))) unconfirmed();
        await confirmReplay(APPLICATIONS, receipt, existing);
        return { ok: true, replayed: true, application: applicationSummary(existing, time), message: '申请已提交。' };
      }
      if (start < time) fail(400, '不能申请已经开始的时段。');
      const room = checkAvailability(data, roomId, start, end);
      const row = await append(APPLICATIONS, {
        ...inputs, '申请人姓名': text(submitter.realName || submitter.name) || '未填写',
        '场地名称': text(room['场地名称']), '状态': STATUS.PENDING, '提交时间': time, '提交回执': receipt,
      }, '提交回执');
      return { ok: true, application: applicationSummary(row, time), message: '申请已提交，等待审批。' };
    }, 'room:' + roomId), 'request:' + receipt.split(':')[0]);
  }

  // The first lookup only locates the queue. Reload all decision data after acquiring it.
  async function changeApplication(id, change) {
    const initial = await readRow(APPLICATIONS, id);
    if (!initial) fail(404, '借用申请不存在。');
    const roomId = text(initial['场地ID']);
    if (!roomId) fail(409, '申请未关联场地，请核对。');
    return write(async () => {
      await ready();
      const data = await bundle();
      const row = data.applications.find(item => item._id === id);
      if (!row) fail(404, '借用申请不存在。');
      if (text(row['场地ID']) !== roomId) fail(409, '申请对应的场地已变化，请刷新后重试。');
      const time = now();
      const { patch, message } = change(row, data, time, roomId);
      const saved = await update(APPLICATIONS, id, patch);
      return { ok: true, application: applicationSummary(saved, time), message };
    }, 'room:' + roomId);
  }

  async function reviewApplication(id, body) {
    fields(body, ['approve', 'reason']);
    if (typeof body.approve !== 'boolean') fail(400, '请明确选择审批结果。');
    const reason = body.approve ? '' : field(body.reason, '不通过理由', 200, true);
    return changeApplication(id, (row, data, time, roomId) => {
      if (text(row['状态']) !== STATUS.PENDING) fail(409, '只能审批待审批的申请。');
      if (body.approve) {
        const start = text(row['开始时间']), end = text(row['结束时间']);
        checkPeriod(start, end);
        if (end <= time) fail(409, '借用时段已经结束，无法审批通过。');
        checkAvailability(data, roomId, start, end, id);
      }
      return {
        patch: { '状态': body.approve ? STATUS.APPROVED : STATUS.REJECTED, '审批人': actorName(), '审批时间': time, '不通过理由': reason },
        message: body.approve ? '申请已通过审批。' : '申请已拒绝。',
      };
    });
  }

  async function cancelApplication(id, actorRef, { admin = false } = {}) {
    return changeApplication(id, row => {
      if (!admin && (!text(actorRef) || text(row['申请人账号']) !== text(actorRef))) fail(403, '只能取消本人提交的申请。');
      if (!isOccupyingVenue(row['状态'])) fail(409, '该申请当前状态不可取消。');
      return { patch: { '状态': STATUS.CANCELLED }, message: '申请已取消。' };
    });
  }

  const roomFields = ['name', 'location', 'openTime', 'closeTime', 'capacity', 'note'];
  function roomPatch(body, row) {
    const patch = {};
    if (!row || Object.hasOwn(body, 'name')) patch['场地名称'] = field(body.name, '场地名称', 120, true);
    if (!row || Object.hasOwn(body, 'location')) patch['地点'] = field(body.location, '地点', 200);
    if (!row || Object.hasOwn(body, 'capacity')) patch['容量'] = capacity(body.capacity);
    if (!row || Object.hasOwn(body, 'note')) patch['备注'] = field(body.note, '备注', 500);
    if (!row || Object.hasOwn(body, 'openTime') || Object.hasOwn(body, 'closeTime')) {
      const open = Object.hasOwn(body, 'openTime') ? field(body.openTime, '开放时间', 5) : text(row?.['可借开始时间']);
      const close = Object.hasOwn(body, 'closeTime') ? field(body.closeTime, '关闭时间', 5) : text(row?.['可借结束时间']);
      checkWindow(open, close);
      patch['可借开始时间'] = open;
      patch['可借结束时间'] = close;
    }
    if (Object.hasOwn(body, 'status')) {
      if (![ROOM.ENABLED, ROOM.DISABLED].includes(body.status)) fail(400, '场地状态只能为启用或停用。');
      patch['状态'] = body.status;
    }
    return patch;
  }
  async function createRoom(body) {
    fields(body, [...roomFields, 'requestId']);
    const inputs = roomPatch(body);
    const receipt = receiptFor(actorId || actor?.id || actorName(), body.requestId, inputs);
    return write(async () => {
      await ready();
      const existing = previous(await list(ROOMS), '创建回执', receipt);
      if (existing) {
        if (!text(existing.场地名称) || !Object.values(ROOM).includes(existing.状态)) unconfirmed();
        await confirmReplay(ROOMS, receipt, existing);
        const data = { rooms: [existing], applications: await list(APPLICATIONS) };
        return { ok: true, replayed: true, room: roomList(data, false, now())[0], message: '场地已创建。' };
      }
      const row = await append(ROOMS, { ...inputs, '状态': ROOM.ENABLED, '创建回执': receipt }, '创建回执');
      return { ok: true, room: roomSummary(row, 0), message: '场地已创建。' };
    }, 'create:' + receipt.split(':')[0]);
  }
  async function updateRoom(id, body) {
    fields(body, [...roomFields, 'status']);
    return write(async () => {
      await ready();
      const data = await bundle();
      const row = data.rooms.find(item => item._id === id);
      if (!row) fail(404, '场地不存在。');
      const saved = await update(ROOMS, id, roomPatch(body, row));
      const [room] = roomList({ rooms: [saved], applications: data.applications }, false, now());
      return { ok: true, room, message: '场地已更新。' };
    }, 'room:' + id);
  }
  return { rooms, workspace, listApplications, submitApplication, reviewApplication, cancelApplication, calendar, createRoom, updateRoom };
}
