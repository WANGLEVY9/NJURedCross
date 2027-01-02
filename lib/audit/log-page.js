/** Shared by the server and the in-memory console fixture. Keep the scan bounded. */
/** 审计板块：按动作前缀归类，供「操作日志」板块筛选。 */
export const AUDIT_BOARDS = Object.freeze([
  { key: 'identity', label: '账号与登录', prefix: 'identity.' },
  { key: 'event', label: '活动与报名', prefix: 'event.' },
  { key: 'workflow', label: '活动工作流', prefix: 'workflow.' },
  { key: 'hours', label: '志愿时长', prefix: 'hours.' },
  { key: 'materials', label: '物资管理', prefix: 'materials.' },
  { key: 'community', label: '内建关怀', prefix: 'community.' },
  { key: 'outreach', label: '宣传投稿', prefix: 'outreach.' },
  { key: 'finance', label: '财务报销', prefix: 'reimbursement.' },
  { key: 'media', label: '影像素材', prefix: 'media.' },
  { key: 'morning', label: '早安晚安', prefix: 'morning.' },
  { key: 'public', label: '公众提交', prefix: 'public.' },
  { key: 'portal', label: '用户端', prefix: 'portal.' },
  { key: 'data', label: '数据结构', prefix: 'data.' },
  { key: 'messages', label: '留言墙', prefix: 'messages.' },
  { key: 'cranes', label: '纸鹤', prefix: 'cranes.' },
  { key: 'mail', label: '邮件设置', prefix: 'mail.' },
  { key: 'feedback', label: '问题反馈', prefix: 'feedback.' },
  { key: 'admin', label: '系统与数据', prefix: 'admin.' },
  { key: 'agent', label: '工作助手', prefix: 'agent.' },
  { key: 'script', label: '脚本运行', prefix: 'script.' },
  { key: 'system', label: '系统与数据', prefix: 'system.' },
]);
function auditBoardOf(action) {
  const text = String(action || '');
  const hit = AUDIT_BOARDS.find(board => text.startsWith(board.prefix));
  return hit ? hit.key : 'other';
}

function invalidInput(message) {
  return Object.assign(new Error(message), { statusCode: 400 });
}

function auditTimeLiteral(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  // 只接受 ISO 日期/时间；时间条件会进入 SQL，必须严格校验。
  if (!/^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(text)) {
    throw invalidInput('时间范围格式无效');
  }
  return text;
}

function auditEntryOf(row, actors = null) {
  const actor = String(row['操作人'] || 'anonymous');
  const person = actors?.get(actor.trim().toLowerCase()) || null;
  return {
    id: String(row['审计ID'] || row._id || ''),
    at: row['时间'] || null,
    actor,
    actorName: person?.name || '',
    actorAccount: person?.accountId || '',
    actorEmail: person?.email || '',
    role: String(row['角色'] || 'unknown'),
    action: String(row['动作'] || ''),
    target: String(row['对象'] || ''),
    result: String(row['结果'] || ''),
    ip: String(row['IP'] || ''),
    board: auditBoardOf(row['动作']),
    metadata: (() => {
      try { return row['备注'] ? JSON.parse(row['备注']) : {}; } catch { return {}; }
    })(),
  };
}

/** Time and opaque row id are the only user-supplied values admitted to the query. */
export function auditWindow({ limit = 50, before, beforeId, after } = {}) {
  const pageSize = Math.min(Math.max(Math.trunc(Number(limit) || 50), 1), 200);
  const time = auditTimeLiteral(before);
  const id = String(beforeId || '');
  if (id && (!time || !/^[A-Za-z0-9_-]{1,200}$/.test(id))) throw invalidInput('日志翻页位置无效');
  return { pageSize, scanLimit: pageSize * 4, before: time, beforeId: id, after: auditTimeLiteral(after) };
}

function normalized(value) {
  return String(value || '').trim().toLowerCase();
}

// Keep original result values for audit details. Only the UI's failure
// filter groups the spellings produced by the attachment and mail services.
function matchesResult(raw, filter) {
  if (!filter || raw === filter) return true;
  return filter === 'failed' && (raw === 'failure' || raw === 'mail-failed');
}

/**
 * The last row of a full scan is lookahead. Resume after the last displayed
 * match if there are more matches, otherwise after the last examined row.
 * This also makes progress when the whole window misses a selective filter.
 */
export function auditPage(rows, actors, { pageSize, scanLimit }, { actor, role, board, result } = {}) {
  const search = normalized(actor);
  const entries = [];
  const scanned = Math.min(rows.length, scanLimit - 1);
  let lastMatch;
  let overflow = false;
  for (const row of rows.slice(0, scanned)) {
    const entry = auditEntryOf(row, actors);
    if ((role && entry.role !== role) || (board && entry.board !== board) || !matchesResult(entry.result, result)) continue;
    if (search) {
      const login = actors.get(normalized(entry.actor))?.username;
      const aliases = [entry.actor, entry.actorName, entry.actorAccount, entry.actorEmail, login];
      if (!aliases.some(value => normalized(value) === search)) continue;
    }
    if (entries.length === pageSize) {
      overflow = true;
      break;
    }
    entries.push(entry);
    lastMatch = row;
  }
  const boundary = overflow ? lastMatch : rows[scanned - 1];
  const more = overflow || rows.length > scanned;
  const nextCursor = more && boundary?.['时间']
    ? { before: boundary['时间'], beforeId: String(boundary._id || '') }
    : null;
  return { entries, hasMore: Boolean(nextCursor), nextCursor, scanned };
}
