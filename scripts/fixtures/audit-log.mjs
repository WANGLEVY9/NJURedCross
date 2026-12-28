/**
 * Synthetic 操作审计表 rows for the isolated console preview.
 *
 * `AUDIT_BOARDS`, `auditBoardOf`, `auditEntryOf` and the read semantics are
 * transcribed from server.js:1780-1887 so the preview drives the real filter,
 * paging and board-chip behaviour. Timestamps are generated relative to `now`
 * because the console's default range is 近 7 天 — fixed dates would render an
 * empty grid and look like a broken page.
 *
 * In-memory only: no .env, no SeaTable, no writes to real business tables.
 */
/** server.js:1780-1794 — order and prefixes are load-bearing for board chips. */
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
  { key: 'script', label: '脚本运行', prefix: 'script.' },
  { key: 'system', label: '系统与数据', prefix: 'system.' },
]);

/** server.js:1795-1799 — an unmatched action is `other`, which is not a board. */
export function auditBoardOf(action) {
  const text = String(action || '');
  const hit = AUDIT_BOARDS.find((board) => text.startsWith(board.prefix));
  return hit ? hit.key : 'other';
}

/** server.js:1800-1808 — time conditions reach SQL, so the format is strict. */
export function auditTimeLiteral(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  if (!/^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(text)) {
    const error = new Error('时间范围格式无效');
    error.statusCode = 400;
    throw error;
  }
  return text;
}

/** server.js:1835-1855. `actors` maps a lowercased login to identity-library facts. */
export function auditEntryOf(row, actors = null) {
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

const HOUR = 3_600_000;

/** Login → identity facts, so actorName/actorAccount/actorEmail are exercised. */
export const AUDIT_ACTORS = new Map([
  ['preview-admin', { name: '合成管理员', accountId: 'ACC-0001', email: 'admin@example.test' }],
  ['synthetic-organizer', { name: '合成活动负责人', accountId: 'ACC-0002', email: 'organizer@example.test' }],
  ['synthetic-blood-chair', { name: '合成献血专项负责人', accountId: 'ACC-0003', email: 'blood@example.test' }],
]);

/**
 * 60 rows spread over 20 days: enough to page at limit=50, to make the 近 7 天
 * default a strict subset, and to cover every board plus all three results.
 */
export function seedAuditRows(now = Date.now()) {
  const templates = [
    ['identity.login', 'preview-admin', 'platform_admin', 'success', '管理平台会话', { method: 'password' }],
    ['identity.logout', 'synthetic-organizer', 'organizer', 'success', '管理平台会话', {}],
    ['identity.login', 'unknown-account', 'unknown', 'rejected', '管理平台会话', { reason: 'console_forbidden' }],
    ['event.create', 'synthetic-organizer', 'organizer', 'success', '仙林献血车志愿服务', { eventId: 'evt-01' }],
    ['event.registration.approve', 'preview-admin', 'platform_admin', 'success', 'reg-07', { seat: 12 }],
    ['event.registration.reject', 'preview-admin', 'platform_admin', 'rejected', 'reg-08', { reason: '名额已满' }],
    ['workflow.draft.publish', 'synthetic-organizer', 'organizer', 'success', 'draft-03', { version: 4 }],
    ['workflow.draft.publish', 'synthetic-organizer', 'organizer', 'failed', 'draft-04', { reason: '审批未通过' }],
    ['hours.preview', 'synthetic-blood-chair', 'blood_chair', 'success', 'reg-03', { selected: 3 }],
    ['hours.entry.commit', 'synthetic-blood-chair', 'blood_chair', 'success', 'reg-01', { hours: 3 }],
    ['hours.entry.commit', 'synthetic-blood-chair', 'blood_chair', 'failed', 'reg-11', { reason: '时长格式无效' }],
    ['materials.application.approve', 'preview-admin', 'platform_admin', 'success', 'mat-02', { items: 4 }],
    ['materials.checkout', 'synthetic-organizer', 'organizer', 'success', 'mat-02', {}],
    ['community.blessing.deliver', 'preview-admin', 'platform_admin', 'success', 'blessing-07', {}],
    ['community.blacklist.add', 'preview-admin', 'platform_admin', 'rejected', 'account-19', { reason: '缺少依据' }],
    ['outreach.submission.review', 'synthetic-organizer', 'organizer', 'success', 'submission-11', { decision: 'adopt' }],
    ['reimbursement.summary.approve', 'preview-admin', 'platform_admin', 'success', 'reimb-05', { amount: 268 }],
    ['reimbursement.summary.approve', 'preview-admin', 'platform_admin', 'failed', 'reimb-06', { reason: '票据缺失' }],
    ['media.asset.upload', 'synthetic-organizer', 'organizer', 'success', 'asset-31', { bytes: 482_113 }],
    ['morning.card.publish', 'preview-admin', 'platform_admin', 'success', 'card-22', {}],
    ['public.feedback.resolve', 'synthetic-organizer', 'organizer', 'success', 'feedback-09', {}],
    ['public.crane.create', 'anonymous', 'unknown', 'success', 'crane-14', {}],
    ['script.sync.run', 'preview-admin', 'platform_admin', 'success', 'sync:volunteer', { rows: 148 }],
    ['script.sync.run', 'preview-admin', 'platform_admin', 'failed', 'sync:hours', { reason: '读取不完整' }],
    ['system.settings.update', 'preview-admin', 'platform_admin', 'success', 'mail-settings', {}],
    ['system.data.export', 'preview-admin', 'platform_admin', 'rejected', 'volunteer-base', { reason: 'permission_denied' }],
    ['legacy.migration', 'preview-admin', 'platform_admin', 'success', 'batch-01', {}],
  ];
  return Array.from({ length: 60 }, (_, index) => {
    const [action, actor, role, result, target, metadata] = templates[index % templates.length];
    // Newest first, ~8h apart: 60 rows reach back ~20 days.
    const at = new Date(now - index * 8 * HOUR).toISOString();
    return {
      _id: `audit-row-${String(index + 1).padStart(3, '0')}`,
      审计ID: `AUD-${String(2600 + index).padStart(5, '0')}`,
      时间: at,
      操作人: actor,
      角色: role,
      动作: action,
      对象: target,
      结果: result,
      IP: `10.0.${Math.floor(index / 12)}.${20 + (index % 12)}`,
      备注: JSON.stringify(metadata),
    };
  });
}

/**
 * server.js:1860-1887 — limit clamped to 1..200, time window exclusive `before`
 * and inclusive `after`, the four identity filters in memory, and `hasMore`
 * derived from the 4x over-read the SQL uses.
 */
export function readAuditSnapshot(rows, { limit = 50, before = '', after = '', actor = '', role = '', board = '', result = '' } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const beforeText = auditTimeLiteral(before);
  const afterText = auditTimeLiteral(after);
  const scanned = rows
    .filter((row) => !beforeText || String(row['时间']) < beforeText)
    .filter((row) => !afterText || String(row['时间']) >= afterText)
    .slice(0, safeLimit * 4);
  const entries = scanned.map((row) => auditEntryOf(row, AUDIT_ACTORS))
    .filter((entry) => !actor || entry.actor === actor)
    .filter((entry) => !role || entry.role === role)
    .filter((entry) => !board || entry.board === board)
    .filter((entry) => !result || entry.result === result);
  return { entries: entries.slice(0, safeLimit), hasMore: entries.length > safeLimit || scanned.length >= safeLimit * 4, scanned: scanned.length };
}