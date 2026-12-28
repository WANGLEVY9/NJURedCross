/**
 * 活动域（/console/events 活动管理）合成 fixture：补上 CONSOLE_ACTIVITY_SPEC.md §3.4 取证的三处能力缺口。
 *
 * 只在 `PREVIEW_CONSOLE_PHASE4C=1` 时由 preview-workflow.mjs 挂载：
 *   1. 给控制台预览账号补「全范围」名单证据 → organizationAuthority 的 global/statisticsRegions 成立；
 *   2. 宿主据此设置 ctx.getEventAuthority → workflow-api.js:91-131 整块解锁
 *      （catalog.canManageActivities、management-tools.capabilities.activityStatistics、activity-statistics）；
 *   3. 播种可编辑草稿 / 已删除草稿，让「草稿分支」与「回收站恢复」可验收（此前 drafts 恒为空）。
 *
 * 关闭时名单、草稿与 ctx 都不变，catalog / management-tools / activity-statistics 与改动前一致。
 * 全部为合成身份与合成活动，不写真实业务表。
 */
import { organizationAuthority } from '../lib/events/organization-authority.js';

/** 需要活动管理资格的控制台预览账号（与宿主 PREVIEW_ACCOUNTS 对齐）。 */
const CONSOLE_ACCOUNTS = Object.freeze(['preview-admin', 'preview-super', 'synthetic-reviewer', 'synthetic-super', 'synthetic-events-only']);
const REGIONS = Object.freeze(['nanjing', 'suzhou']);
const draftContent = (name, region, category, owner, reviewers) => ({
  qqGroup: '123456789', name, region, category,
  projectOwnerId: owner, responsibleId: owner, responsibleIds: [owner], reviewerIds: reviewers,
  bookingMode: 'unified', date: '2030-03-05', endDate: '2030-03-05', start: '09:00', end: '11:30',
  deadline: '2030-03-01T18:00', location: '合成活动室', capacity: '20',
  serviceHours: '2.5', trainingHours: '0', travelHours: '0',
  work: '合成服务：现场引导与物资发放', notice: '合成通知，仅供本地界面测试，不是真实活动。',
});

/**
 * @param {object} deps 宿主注入：rows/workspaceRoster/drafts/account/getSession/getPermissions/base/workflow
 * @returns {Promise<{getEventAuthority:Function, manifest:object}>}
 */
export async function createActivityPreview(deps) {
  const { workspaceRoster, drafts, account, getSession, getPermissions, base, workflow } = deps;
  // 名单证据：global + categories:[] → workspaceRosterEvidence 视为该地区全部中心可用。
  // 活动权限保存接口会整体重建 roster.rows，因此每次取权威前都重新补齐（幂等）。
  const ensureRoster = () => {
    for (const accountId of CONSOLE_ACCOUNTS) {
      for (const region of REGIONS) {
        if (workspaceRoster.rows.some(row => row.accountId === accountId && row.region === region)) continue;
        workspaceRoster.rows.push({ accountId, region, role: 'global', active: true, categories: [], name: `合成全范围管理员·${accountId}`, email: `${accountId}@example.test`, emailVerified: true });
      }
    }
  };
  ensureRoster();
  const owner = 'preview-admin';
  const created = [];
  const seed = [
    { requestId: 'synthetic-activity-draft-editable-01', content: draftContent('合成草稿 · 仙林急救培训（可编辑）', 'nanjing', '生命中心', owner, ['synthetic-super']) },
    { requestId: 'synthetic-activity-draft-editable-02', content: draftContent('合成草稿 · 苏州公益分享会（可编辑）', 'suzhou', '生命中心', owner, ['synthetic-suzhou-chair']) },
    { requestId: 'synthetic-activity-draft-recycled-03', content: draftContent('合成草稿 · 已移入回收站', 'nanjing', '博爱中心', owner, ['synthetic-super']) },
  ];
  for (const item of seed) {
    try {
      const row = await drafts.create(item, owner);
      created.push({ id: row.id, requestId: item.requestId, name: item.content.name, stage: row.stage, version: row.version, region: item.content.region, category: item.content.category });
    } catch (error) {
      created.push({ requestId: item.requestId, name: item.content.name, error: error.message, code: error.code || null });
    }
  }
  const recycled = created.find(item => item.requestId === 'synthetic-activity-draft-recycled-03' && item.id);
  if (recycled) {
    try {
      await drafts.remove(recycled.id, { expectedVersion: recycled.version, requestId: 'synthetic-activity-draft-remove-03' }, owner);
      recycled.stage = '已归档';
      recycled.removed = true;
    } catch (error) {
      recycled.removeError = error.message;
    }
  }
  const getEventAuthority = async () => {
    ensureRoster();
    const session = getSession();
    const events = (await workflow.publicRead()).events;
    return organizationAuthority(
      { ...account, accountId: session.username, username: session.username, role: session.role, status: '启用', permissions: getPermissions() },
      base, events, { workspaceRoster },
    );
  };
  return {
    getEventAuthority,
    manifest: { ok: true, synthetic: true, owner, drafts: created, statisticsRegions: REGIONS, note: '草稿 ID 由服务端在启动时生成，探针先读一次本清单再硬编码。' },
  };
}