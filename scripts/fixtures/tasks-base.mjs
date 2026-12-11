/**
 * 任务申领（/tasks）的合成数据。
 *
 * 只造行，不造路由：preview 把真实的 `publicTaskRoutes`
 * （lib/attachment/tasks.js:355）挂上去，所以排序、统计、申领审核态、
 * 409「没抢到」与 CSRF 全部走生产同一份逻辑。行映射同样复用
 * `taskRow` / `claimRow`，列名不手抄。
 */
import { CLAIM_STATUS, TASK_CLAIM_TABLE, TASK_STATUS, TASK_TABLE } from '../../lib/attachment/store.js';
import { claimRow, taskRow } from '../../lib/attachment/tasks.js';

export const TASK_PREVIEW_TABLES = Object.freeze({ task: TASK_TABLE, claim: TASK_CLAIM_TABLE });

const DAY = 86_400_000;

/** 两个预览账号都给出「我申领的」记录，切换账号即可看到三种审核态。 */
export function seedTaskRows(now = Date.now()) {
  const at = (days) => new Date(now - days * DAY).toISOString();

  const tasks = [
    { id: 'TSK-PREVIEW-01', title: '献血车现场纪实摄影', description: '12 月献血车进驻仙林校区，需要两名摄影同学记录现场与志愿者工作照，当天交付原图。', type: '摄影摄像', stars: 5, publisher: 'preview-admin', status: TASK_STATUS.open, publishedAt: at(2), skillRequirement: '图片处理', skillStars: 4 },
    { id: 'TSK-PREVIEW-02', title: '急救培训推文排版', description: '把培训回顾稿排成公众号推文，配图已备好，需要在秀米里完成并给出预览链接。', type: '推文排版', stars: 4, publisher: 'preview-admin', status: TASK_STATUS.open, publishedAt: at(5), skillRequirement: '公众号排版', skillStars: 3 },
    // 与 02 同星级、发布更早：验证同星级按发布时间升序。
    { id: 'TSK-PREVIEW-03', title: '世界艾滋病日主视觉海报', description: '主视觉海报一版，含尺寸适配（公众号封面 + 易拉宝）。', type: '平面设计', stars: 4, publisher: 'synthetic-reviewer', status: TASK_STATUS.open, publishedAt: at(9), skillRequirement: '海报设计', skillStars: 4 },
    { id: 'TSK-PREVIEW-04', title: '志愿服务月总结稿撰写', type: '文字撰写', stars: 3, publisher: 'preview-admin', status: TASK_STATUS.open, publishedAt: at(1), skillRequirement: '其他', skillStars: 2 },
    // 无技能要求：卡片不渲染技能 chip。
    { id: 'TSK-PREVIEW-05', title: '物资仓库季度盘点协助', description: '两人一组清点耗材并录入表格，现场有人带。', type: '现场执行', stars: 1, publisher: 'synthetic-reviewer', status: TASK_STATUS.open, publishedAt: at(3) },
    // 类型留空：原生退回「未分类」。
    { id: 'TSK-PREVIEW-06', title: '红十字会知识库条目校对', description: '校对急救常识条目中的表述与数字。', stars: 2, publisher: 'preview-admin', status: TASK_STATUS.open, publishedAt: at(4) },
    { id: 'TSK-PREVIEW-07', title: '新生宣讲会开场动画', description: '15 秒开场动画，已有分镜。', type: '平面设计', stars: 5, publisher: 'preview-admin', status: TASK_STATUS.reviewing, publishedAt: at(12), skillRequirement: '动画与 live 2D', skillStars: 5 },
    { id: 'TSK-PREVIEW-08', title: '毕业季合影修图', description: '约 60 张合影的统一调色与瑕疵修复。', type: '摄影摄像', stars: 3, publisher: 'synthetic-reviewer', status: TASK_STATUS.claimed, publishedAt: at(26), claimedBy: 'preview-member', claimedAt: at(20), skillRequirement: '图片处理', skillStars: 3 },
    { id: 'TSK-PREVIEW-09', title: '旧版宣传折页重排', description: '折页信息已过期，本轮关闭不再申领。', type: '推文排版', stars: 2, publisher: 'preview-admin', status: TASK_STATUS.closed, publishedAt: at(40), skillRequirement: '公众号排版', skillStars: 2 },
  ].map((task, index) => ({ _id: `synthetic-task-${index + 1}`, ...taskRow(task) }));

  const claims = [
    { id: 'TSK-PREVIEW-C1', taskId: 'TSK-PREVIEW-07', claimant: 'preview-admin', status: CLAIM_STATUS.pending, at: at(6), note: '分镜我看过，可以按现有节奏做。' },
    { id: 'TSK-PREVIEW-C2', taskId: 'TSK-PREVIEW-08', claimant: 'preview-admin', status: CLAIM_STATUS.approved, at: at(22), note: '有 Lightroom 批处理经验。', reviewer: 'synthetic-reviewer', reviewedAt: at(21), reviewNote: '通过，交付时间按活动周安排。' },
    { id: 'TSK-PREVIEW-C3', taskId: 'TSK-PREVIEW-09', claimant: 'preview-admin', status: CLAIM_STATUS.rejected, at: at(38), reviewer: 'synthetic-reviewer', reviewedAt: at(37), reviewNote: '该折页已停用，本轮不再重排。' },
    // 任务已删除：原生渲染「（任务已删除）」而不是空白标题。
    { id: 'TSK-PREVIEW-C4', taskId: 'TSK-PREVIEW-GONE', claimant: 'preview-admin', status: CLAIM_STATUS.approved, at: at(50), note: '历史申领，任务行已清理。' },
    { id: 'TSK-PREVIEW-C5', taskId: 'TSK-PREVIEW-08', claimant: 'preview-member', status: CLAIM_STATUS.approved, at: at(23), note: '我可以负责调色。', reviewer: 'synthetic-reviewer', reviewedAt: at(20), reviewNote: '通过。' },
    { id: 'TSK-PREVIEW-C6', taskId: 'TSK-PREVIEW-02', claimant: 'preview-member', status: CLAIM_STATUS.pending, at: at(2) },
  ].map((claim, index) => ({ _id: `synthetic-claim-${index + 1}`, ...claimRow(claim) }));

  return { tasks, claims };
}

/** 账号表「技能星级」的预览值：管理员有星级，普通用户走「还没有星级」提示分支。 */
export function previewAccountStars(session) {
  return session?.username === 'preview-admin' ? 3 : 0;
}