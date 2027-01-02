/**
 * Synthetic 操作审计表 rows for the isolated console preview.
 *
 * Uses the server's board map, actor matching and page boundaries. Timestamps
 * are relative to now so the seven-day filter always has examples.
 * In-memory only: no .env, no SeaTable, no writes to real business tables.
 */
import { auditPage, auditWindow } from '../../lib/audit/log-page.js';
export { AUDIT_BOARDS } from '../../lib/audit/log-page.js';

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
    ['identity.register', 'preview-admin', 'platform_admin', 'mail-failed', '合成新账号', {}],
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
    ['showcase.extract', 'preview-admin', 'platform_admin', 'failure', '合成展示导入', {}],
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

/** Mirror the two-column server order and the same bounded scan in memory. */
export function readAuditSnapshot(rows, options = {}) {
  const window = auditWindow(options);
  const { before, beforeId, after, scanLimit } = window;
  const newestFirst = (a, b) => a > b ? -1 : a < b ? 1 : 0;
  const scanned = rows
    .filter(row => !before || row['时间'] < before || (row['时间'] === before && beforeId && row._id < beforeId))
    .filter(row => !after || row['时间'] >= after)
    .sort((a, b) => newestFirst(a['时间'], b['时间']) || newestFirst(a._id, b._id))
    .slice(0, scanLimit);
  return auditPage(scanned, AUDIT_ACTORS, window, options);
}
