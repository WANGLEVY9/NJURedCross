/**
 * 财务报销（/reimbursements、/console/reimbursements）的合成数据。
 *
 * 只造行，不造路由：preview 挂真实的 `createReimbursementLocalHandler`
 * （lib/reimbursements/local-http.js:20），服务本体是 `createLocalReimbursementService`
 * 的默认实现——发票解析、材料命名、初审/复审/退回、打款与台账全部走生产同一份逻辑。
 * 凭证用 pdf-lib 现造真实 PDF，不 stub processFiles，因此上传与合并路径也是真的。
 * 全部保存在本次进程内存，重启即清空，不触 SeaTable、Box 与邮件。
 */
import { PDFDocument } from 'pdf-lib';
import { createLocalReimbursementService } from '../../lib/reimbursements/local-service.js';

const DAY = 86_400_000;

/** 与 preview 会话同名，「我的报销」才认得出这些记录。 */
export const REIMBURSEMENT_PREVIEW_ACTOR = Object.freeze({
  id: 'preview-admin', memberCode: 'PREVIEW-ADMIN', canReview: true,
  redCrossDepartment: '工作组主任团', financePermissions: ['initial', 'final', 'view', 'payment'],
});

const MEMBER = Object.freeze({ id: 'preview-member', memberCode: 'PREVIEW-MEMBER' });

async function evidence(pages = 1) {
  const pdf = await PDFDocument.create();
  for (let index = 0; index < pages; index += 1) pdf.addPage([420, 297]);
  return Buffer.from(await pdf.save());
}

function day(now, offset) {
  return new Date(now - offset * DAY).toISOString().slice(0, 10);
}

/** 近 30 天内外的活动都要有：表单只允许关联近 30 天的活动。
 *  category 必须取自 ACTIVITY_CATEGORY_OPTIONS 的七个组织类别，否则一律归「未分类」。 */
export function reimbursementActivities(now = Date.now()) {
  return [
    { id: 'RB-ACT-01', name: '仙林校区献血车志愿服务', date: day(now, 3), timeSlot: '10:00', campus: '南京', location: '仙林校区大学生活动中心', category: '献血车专项', participantCount: 42, description: '献血车进驻校园，志愿者引导与登记。' },
    // 同日第二班次：下拉靠时段区分。
    { id: 'RB-ACT-02', name: '仙林校区献血车志愿服务', date: day(now, 3), timeSlot: '13:00', campus: '南京', location: '仙林校区大学生活动中心', category: '献血车专项', participantCount: 38, description: '下午班次，含收尾与物资清点。' },
    { id: 'RB-ACT-03', name: '鼓楼社区急救宣讲', date: day(now, 9), campus: '南京', location: '鼓楼社区服务中心', category: '生命中心', participantCount: 60, description: '心肺复苏与 AED 实操宣讲。' },
    { id: 'RB-ACT-04', name: '苏州校区同伴教育工作坊', date: day(now, 16), campus: '苏州', location: '苏州校区报告厅', category: '博爱中心', participantCount: 55, description: '同伴教育主持人培训。' },
    { id: 'RB-ACT-05', name: '世界艾滋病日主题宣传', date: day(now, 27), campus: '南京', location: '鼓楼校区喷泉广场', category: '博爱中心', participantCount: 120, description: '主题摊位与知识问答。' },
    // 字典外的类别，且在窗口内：分组应落到「未分类（待核对）」而不是被丢弃。
    { id: 'RB-ACT-06', name: '换届筹备协调会', date: day(now, 5), campus: '南京', location: '仙林校区会议室', category: '临时专项', participantCount: 12, description: '换届材料与时程协调。' },
    // 超出 30 天：表单不应把它列为可关联活动。
    { id: 'RB-ACT-07', name: '暑期社会实践总结会', date: day(now, 64), campus: '南京', location: '仙林校区会议室', category: '主席团专项', participantCount: 25, description: '暑期实践成果汇报。' },
  ];
}

export async function seedReimbursements(now = Date.now(), { apiRoot = '/api/reimbursements' } = {}) {
  const service = createLocalReimbursementService({ apiRoot });
  const admin = REIMBURSEMENT_PREVIEW_ACTOR;
  for (const activity of reimbursementActivities(now)) await service.summaries.saveActivity(admin, activity);

  async function submit(actor, { amount, label, activityId, purpose, key, pages = 1, category = '物资采买' }) {
    const { bundle } = await service.preprocess(actor, [
      { name: '合成发票.pdf', bytes: await evidence(pages), kind: 'invoice', expenseItemId: 'item-1' },
    ]);
    return (await service.submit(actor, {
      bundleId: bundle.id, name: actor.id === admin.id ? '合成申请人' : '合成成员', purpose, amount,
      activityId, expenseItems: [{ id: 'item-1', category, label, amount }],
      expenseDate: reimbursementActivities(now).find(item => item.id === activityId)?.date || '',
      idempotencyKey: key,
    })).request;
  }

  const decision = (item, action, note = '') => ({ action, revision: item.revision, stateVersion: item.stateVersion, materialsChecked: true, note });

  const pending = await submit(admin, { amount: '128.50', label: '宣传物料印刷', activityId: 'RB-ACT-01', purpose: '献血车现场易拉宝与折页印刷', key: 'preview-rb-01', pages: 2, category: '打印材料' });
  const reviewing = await submit(admin, { amount: '360.00', label: '急救培训耗材', activityId: 'RB-ACT-03', purpose: '模拟人耗材与三角巾采购', key: 'preview-rb-02' });
  const returned = await submit(admin, { amount: '86.20', label: '工作坊文具', activityId: 'RB-ACT-04', purpose: '同伴教育工作坊文具与便签', key: 'preview-rb-03' });
  const approved = await submit(admin, { amount: '540.00', label: '主题宣传海报', activityId: 'RB-ACT-05', purpose: '艾滋病日主视觉海报与横幅', key: 'preview-rb-04', category: '打印材料' });
  const memberRequest = await submit(MEMBER, { amount: '45.00', label: '摊位耗材', activityId: 'RB-ACT-05', purpose: '知识问答小奖品', key: 'preview-rb-05' });

  await service.review(admin, reviewing.id, decision(reviewing, 'initial-approve', '发票与明细一致。'));
  await service.review(admin, returned.id, decision(returned, 'initial-return', '请补充付款截图。'));
  const approvedInitial = (await service.review(admin, approved.id, decision(approved, 'initial-approve', '已核对原票。'))).request;
  // v3 的复审只在活动汇总里做，逐份 final-approve 会被 workflow.js:30 拒绝。
  const activity = (await service.summaries.listActivities(admin)).activities.find(item => item.id === 'RB-ACT-05');
  const summaryBody = {
    activityId: activity.id, activityRevision: activity.revision,
    selections: [{ requestId: approvedInitial.id, revision: approvedInitial.revision, stateVersion: approvedInitial.stateVersion }],
    form: { handlerName: '合成经办', handlerPhone: '025-00000000', fillDate: day(now, 1) },
    idempotencyKey: 'preview-rb-summary-01',
  };
  const { summary } = await service.summaries.create(admin, summaryBody);
  await service.summaries.review(admin, summary.id, { action: 'approve', stateVersion: summary.stateVersion, materialsChecked: true, scopeConfirmed: true });

  // 审核会推进 revision/stateVersion，返回审核前的快照会让调用方拿着过期版本号去审核。
  const current = new Map((await service.list(admin, true)).requests.map(item => [item.id, item]));
  const settled = Object.fromEntries(Object.entries({ pending, reviewing, returned, approved, memberRequest })
    .map(([name, item]) => [name, current.get(item.id)]));
  return { service, requests: settled, summary: (await service.summaries.get(admin, summary.id)).summary };
}