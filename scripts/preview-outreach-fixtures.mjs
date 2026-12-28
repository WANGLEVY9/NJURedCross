/**
 * 宣传域（/console/outreach、/console/showcase）的合成 fixture 与路由。
 *
 * 只在 `PREVIEW_CONSOLE_PHASE4C=1` 时由 preview-workflow.mjs 挂载；默认关闭，
 * 关闭时合成后端的路由、payload 与 404 与改动前逐字节一致。
 *
 * 形状来源：web/CONSOLE_OUTREACH_SPEC.md §1.3 端点全量表 + §8.1 冻结 ID。
 * 审核链、清单、轨迹、意见 Word 一律复用生产纯模块（lib/attachment/review.js、
 * review-policy.js、store.js），不手抄状态机；只有「邮件投递 / Box 存储 / 微信抓取」
 * 这些外部副作用用合成结果替代，绝不写真实业务表、绝不读 .env。
 *
 * 队列空/非空两套：GET 队列端点支持 `?empty=1`（等价 `?queue=empty`），
 * 只影响该次请求的投影，不改动内存行。
 */
import {
  ARTICLE_CATEGORIES,
  ATTACHMENT_STATUS,
  attachmentFromRow,
  CHECKLIST_SEED,
  CHECKLIST_TABLE,
  LIAISON_TABLE,
  MEDIA_DELETE_STATUS,
  MEDIA_KEEP_STATUS,
  MEDIA_PICK_STATUS,
  MEDIA_TABLE,
  PUBLISH_FORMS,
  REVIEW_STATUS,
  SHOWCASE_GROUPS,
  SHOWCASE_TABLE,
  SKILL_TABLE,
  SUBMISSION_ATTACHMENT_TABLE,
  canReturnAtLevel,
  canSchedule,
  formatSkillSoftwares,
  groupBySection,
  mediaFromRow,
  mediaPortalView,
  mergeReviewTrailEntry,
  normalizePublishForm,
  parseAttachmentRefs,
  parseReviewTrail,
  sanitizeDirname,
  showcaseFromRow,
  submissionKindFor,
} from '../lib/attachment/store.js';
import * as reviewFlow from '../lib/attachment/review.js';
import { applyReviewStep, authorizeOpinionExport, authorizeOpinionResend } from '../lib/attachment/review-policy.js';
import { consoleTaskRoutes, skillRow } from '../lib/attachment/tasks.js';
import { consoleShowcaseRoutes } from '../lib/attachment/showcase.js';
import { memberCandidateOf, normalizeMemberQuery, RESULT_LIMIT } from '../lib/attachment/members.js';
import { isWrittenArticleSubmission } from '../lib/attachment/template-sync.js';

export const OUTREACH_SUBMISSION_TABLE = '宣传投稿表';
export const OUTREACH_PUBLICATION_TABLE = '宣传发布任务表';
export const OUTREACH_TEMPLATE_TABLE = '新媒体审核表';
export const OUTREACH_MEMBER_TABLE = '全体成员表（26~27学年）';
/** server.js:1090 publicSubmissionSource —— 表里「来源」列的真值（看板展示文案另算）。 */
export const PUBLIC_SUBMISSION_SOURCE = '公众投稿';
/** 合成审核身份：对接人表邮箱与预览账号邮箱一致，任何控制台预览账号都能推进审核链。 */
export const OUTREACH_PREVIEW_EMAIL = 'preview-outreach@example.test';
const SUBMISSION_TABLES = [OUTREACH_SUBMISSION_TABLE, OUTREACH_PUBLICATION_TABLE, OUTREACH_TEMPLATE_TABLE, OUTREACH_MEMBER_TABLE, CHECKLIST_TABLE, LIAISON_TABLE, SUBMISSION_ATTACHMENT_TABLE, MEDIA_TABLE, SHOWCASE_TABLE, SKILL_TABLE];
const EXTRACT_MAX_LINKS = 30;
const BATCH_MAX_FILES = 30;
const BATCH_IMAGE_MAX_BYTES = 20 * 1024 * 1024;
const DAY = 86_400_000;

const iso = (now, days) => new Date(now - days * DAY).toISOString();
const emptyVariant = url => url.searchParams.get('empty') === '1' || url.searchParams.get('queue') === 'empty';

/** 与 server.js:2951-2955 的 outreachSchema 逐字一致（只读结构预览用）。 */
const OUTREACH_SCHEMA = [
  { name: '宣传项目表', purpose: '宣传主题、征集窗口、受众与发布渠道', columns: ['项目ID', '项目名称', '项目类型', '征集开始', '征集截止', '目标受众', '发布渠道', '状态', '负责人', '授权版本'] },
  { name: '宣传投稿表', purpose: '公众投稿正文与授权，以及对既有内容的审核结论（同一张表按来源区分）', columns: ['投稿ID', '来源', '项目ID', '类别', '标题', '正文', '附件引用', '投稿人引用', '联系人', '联系邮箱', '对外署名', '公开范围', '原创确认', '肖像授权', '同意版本', '审核状态', '审核意见', '审核人', '提交时间', '审核时间'] },
  { name: '宣传发布任务表', purpose: '渠道排期、发布确认、链接与失败重试记录', columns: ['任务ID', '投稿ID', '发布渠道', '计划发布时间', '发布状态', '发布链接', '失败原因', '重试次数', '确认人', '完成时间', '备注', '创建人', '创建时间'] },
];
/** 合成 Base 的「实际列」：一张缺列、一张全命中、一张不存在，覆盖 exists 与 missing/extra 非空。 */
const SCHEMA_METADATA = [
  { name: '宣传投稿表', _id: 'synthetic-schema-submission', columns: [...OUTREACH_SCHEMA[1].columns.filter(column => !['原创确认', '同意版本'].includes(column)), '合成备注列'].map(name => ({ name })) },
  { name: '宣传发布任务表', _id: 'synthetic-schema-publication', columns: OUTREACH_SCHEMA[2].columns.map(name => ({ name })) },
];

function schemaPreview() {
  const current = new Map(SCHEMA_METADATA.map(table => [table.name, table]));
  return OUTREACH_SCHEMA.map(definition => {
    const table = current.get(definition.name);
    const existing = new Set((table?.columns || []).map(column => column.name));
    return {
      ...definition,
      exists: Boolean(table),
      tableId: table?._id || null,
      matchedColumns: definition.columns.filter(column => existing.has(column)),
      missingColumns: definition.columns.filter(column => !existing.has(column)),
      extraColumns: table ? (table.columns || []).map(column => column.name).filter(column => !definition.columns.includes(column)) : [],
    };
  });
}

/** 21 项检查清单（CHECKLIST_SEED 逐字），order 升序、分组顺序稳定。 */
function checklistRows() {
  return CHECKLIST_SEED.map((item, index) => ({
    _id: `synthetic-checklist-${index + 1}`,
    模板ID: `CHK-PREVIEW-${String(index + 1).padStart(2, '0')}`,
    适用类型: '全部',
    类别: item.category,
    检查项: item.item,
    标准: item.standard,
    排序: String(index + 1),
    启用: '是',
  }));
}
const checklistView = rows => rows
  .filter(row => String(row['启用'] ?? '是') !== '否')
  .map(row => ({ id: String(row['模板ID'] || ''), kind: String(row['适用类型'] || ''), category: String(row['类别'] || ''), item: String(row['检查项'] || ''), standard: String(row['标准'] || ''), order: Number(row['排序']) || 0 }))
  .sort((a, b) => (a.order || 0) - (b.order || 0));

/** 对接人表：活动预热/活动总结/文创设计「配齐」，健康小蓝鲸「缺审核人」。 */
function liaisonRows() {
  const seed = [
    ['LSN-PREVIEW-01', '合成对接人·甲', '活动预热', '对接人'],
    ['LSN-PREVIEW-02', '合成对接人·甲', '活动总结', '对接人'],
    ['LSN-PREVIEW-03', '合成对接人·丙', '文创设计', '对接人'],
    ['LSN-PREVIEW-04', '合成审核人·乙', '活动预热', '审核人'],
    ['LSN-PREVIEW-05', '合成审核人·乙', '活动总结', '审核人'],
    ['LSN-PREVIEW-06', '合成审核人·丁', '文创设计', '审核人'],
    ['LSN-PREVIEW-07', '合成对接人·戊', '健康小蓝鲸', '对接人'],
    ['LSN-PREVIEW-08', '合成已停用对接人', '心灵慢车', '对接人', '否'],
  ];
  return seed.map(([id, name, category, role, enabled], index) => ({
    _id: `synthetic-liaison-${index + 1}`,
    对接人ID: id, 姓名: name, 负责栏目: category, 角色: role,
    邮箱: enabled === '否' ? '' : OUTREACH_PREVIEW_EMAIL, 启用: enabled || '是',
  }));
}

/** 名册：唯一命中 / 同名多人 / 查无此人 / 学号不全（5 位）四种检索case。 */
function memberRows(now) {
  const rows = [
    { _id: 'synthetic-member-1', 姓名: '合成美编', 学号: '999995001', 院系: '合成文学院', 邮箱: '999995001@smail.nju.edu.cn' },
    { _id: 'synthetic-member-2', 姓名: '合成美编', 学号: '999995001', 院系: '合成文学院', 邮箱: '999995001@smail.nju.edu.cn' },
    { _id: 'synthetic-member-3', 姓名: '合成同名', 学号: '999995002', 院系: '合成医学院', 邮箱: '999995002@smail.nju.edu.cn' },
    { _id: 'synthetic-member-4', 姓名: '合成同名', 学号: '999995003', 院系: '合成商学院', 邮箱: '999995003@smail.nju.edu.cn' },
    { _id: 'synthetic-member-5', 姓名: '合成同名', 学号: '999995004', 院系: '合成物理学院', 邮箱: '999995004@smail.nju.edu.cn' },
    { _id: 'synthetic-member-6', 姓名: '合成学号不全', 学号: '999995', 院系: '合成外国语学院', 邮箱: '999995@smail.nju.edu.cn' },
  ];
  // 21 条同名行 → 触发 truncated（RESULT_LIMIT=20）。
  for (let index = 0; index < 21; index += 1) {
    rows.push({ _id: `synthetic-member-bulk-${index}`, 姓名: '合成多命中', 学号: String(999996000 + index), 院系: '合成院系', 邮箱: `${999996000 + index}@smail.nju.edu.cn`, 提交时间: iso(now, index) });
  }
  return rows;
}

function submissionRows(now) {
  const trail = entries => JSON.stringify(entries);
  return [
    {
      _id: 'synthetic-submission-0', 投稿ID: 'submission:preview-0', 来源: PUBLIC_SUBMISSION_SOURCE, 项目ID: 'PRJ-PREVIEW-01',
      类别: '文字稿件', 推文类别: '活动预热', 发布形式: '大推文', 标题: '合成投稿·献血车进驻仙林预热',
      正文: '合成正文：本周献血车进驻仙林校区，欢迎同学了解无偿献血知识。第一段说明活动时间与地点，第二段说明志愿者分工，第三段给出报名方式与注意事项。本段文字仅用于界面测试，不是真实投稿。',
      附件引用: '["ATT-PREVIEW-01","ATT-PREVIEW-02"]', 投稿人引用: 'ACC-SYNTHETIC-0', 联系人: '合成投稿人甲', 学号: '999995001',
      联系邮箱: 'submitter-0@example.test', 对外署名: '合成投稿人甲', 公开范围: '全会', 原创确认: '是', 肖像授权: '已确认', 同意版本: 'v3',
      审核状态: REVIEW_STATUS.pending, 审核意见: '', 审核人: '', 审核层级: '0', 审核轨迹: trail([]), 美编人: '', 美编学号: '',
      提交时间: iso(now, 2), 审核时间: '',
    },
    {
      _id: 'synthetic-submission-1', 投稿ID: 'submission:preview-1', 来源: PUBLIC_SUBMISSION_SOURCE, 项目ID: 'PRJ-PREVIEW-01',
      类别: '文字稿件', 推文类别: '活动总结', 发布形式: '大推文', 标题: '合成投稿·鼓楼社区急救宣讲回顾',
      正文: '合成正文：鼓楼社区急救宣讲已结束，本篇回顾活动流程、参与人数与现场反馈。数据与图片均为合成，仅用于管理端界面测试。',
      附件引用: '["ATT-PREVIEW-03"]', 投稿人引用: 'ACC-SYNTHETIC-1', 联系人: '合成投稿人乙', 学号: '999995002',
      联系邮箱: 'submitter-1@example.test', 对外署名: '合成投稿人乙', 公开范围: '全会', 原创确认: '是', 肖像授权: '已确认', 同意版本: 'v3',
      审核状态: REVIEW_STATUS.approved, 审核意见: '', 审核人: 'preview-admin', 审核层级: '2',
      审核轨迹: trail([
        { level: 1, name: '对接人初审（含美编招募）', role: 'outreach_liaison', decision: 'approve', note: '合成初审通过。', reviewer: 'preview-admin', reviewerName: '合成预览审核人', at: iso(now, 4), round: 1, checklist: CHECKLIST_SEED.map((_, index) => `CHK-PREVIEW-${String(index + 1).padStart(2, '0')}`), manualEditor: { name: '合成美编', studentId: '999995001', faculty: '合成文学院', email: '999995001@smail.nju.edu.cn' } },
        { level: 2, name: '审核人终审', role: 'outreach_reviewer', decision: 'approve', note: '', reviewer: 'preview-admin', reviewerName: '合成预览审核人', at: iso(now, 3), round: 1, checklist: CHECKLIST_SEED.map((_, index) => `CHK-PREVIEW-${String(index + 1).padStart(2, '0')}`) },
      ]),
      美编人: '合成美编', 美编学号: '999995001', 提交时间: iso(now, 6), 审核时间: iso(now, 3),
    },
    {
      _id: 'synthetic-submission-2', 投稿ID: 'submission:preview-2', 来源: PUBLIC_SUBMISSION_SOURCE, 项目ID: 'PRJ-PREVIEW-02',
      类别: '文创设计', 文创类别: '徽章', 推文类别: '', 发布形式: '', 标题: '合成投稿·小蓝鲸徽章二稿',
      正文: '合成正文：徽章二稿已按初审意见调整配色，线稿与上色稿见附件。本作品为合成示例，不是真实参赛稿。',
      附件引用: '[]', 投稿人引用: 'ACC-SYNTHETIC-2', 联系人: '合成创作者', 学号: '999995003',
      联系邮箱: '', 对外署名: '合成笔名·南舟', 公开范围: '全会', 原创确认: '是', 肖像授权: '未涉及', 同意版本: 'v3',
      审核状态: REVIEW_STATUS.returned, 审核意见: '合成退回意见：配色对比不足，请提高主色饱和度。', 审核人: 'preview-admin', 审核层级: '1',
      审核轨迹: trail([
        { level: 1, name: '草稿/线稿定稿', role: 'outreach_liaison', decision: 'approve', note: '', reviewer: 'preview-admin', reviewerName: '合成预览审核人', at: iso(now, 8), round: 1, checklist: CHECKLIST_SEED.map((_, index) => `CHK-PREVIEW-${String(index + 1).padStart(2, '0')}`) },
        { level: 2, name: '上色铺色', role: 'outreach_liaison', decision: 'return', note: '合成退回意见：配色对比不足，请提高主色饱和度。', reviewer: 'preview-admin', reviewerName: '合成预览审核人', at: iso(now, 7), round: 1, checklist: [], opinions: [{ position: '第 2 段', problem: '主色与底色对比不足', requirement: '提高主色饱和度并补一版夜间预览', fixed: false }], delivery: { status: 'partial', at: iso(now, 7), recipients: [{ to: OUTREACH_PREVIEW_EMAIL, tag: 'liaison' }], failures: [{ tag: 'submitter', reason: 'no_submitter' }] } },
      ]),
      美编人: '', 美编学号: '', 提交时间: iso(now, 9), 审核时间: iso(now, 7),
    },
    {
      _id: 'synthetic-submission-3', 投稿ID: 'submission:preview-3', 来源: PUBLIC_SUBMISSION_SOURCE, 项目ID: 'PRJ-PREVIEW-01',
      类别: '小绿书', 推文类别: '健康小蓝鲸', 发布形式: '小绿书', 标题: '合成投稿·冬季呼吸道防护小绿书',
      正文: '合成正文：三张图文卡片讲清冬季呼吸道防护要点。该栏目在合成对接人表里缺审核人，用于验「未配置，暂停审核」。',
      附件引用: '[]', 投稿人引用: 'ACC-SYNTHETIC-3', 联系人: '合成投稿人丁', 学号: '999995004',
      联系邮箱: 'submitter-3@example.test', 对外署名: '合成投稿人丁', 公开范围: '全会', 原创确认: '是', 肖像授权: '未涉及', 同意版本: 'v3',
      审核状态: REVIEW_STATUS.pending, 审核意见: '', 审核人: '', 审核层级: '0', 审核轨迹: trail([]), 美编人: '', 美编学号: '',
      提交时间: iso(now, 1), 审核时间: '',
    },
  ];
}

function attachmentRows(now) {
  const seed = [
    ['ATT-PREVIEW-01', 'submission:preview-0', '合成配图-01.png', 'image/png', 184_320],
    ['ATT-PREVIEW-02', 'submission:preview-0', '合成正文稿.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 42_112],
    ['ATT-PREVIEW-03', 'submission:preview-1', '合成活动现场.jpg', 'image/jpeg', 963_201],
  ];
  return seed.map(([id, submissionId, filename, mimeType, size], index) => ({
    _id: `synthetic-attachment-${index + 1}`, 附件ID: id, 投稿ID: submissionId, 文件名: filename, MIME类型: mimeType,
    大小: String(size), 校验和: `synthetic-checksum-${id}`.toLowerCase(), 存储提供商: 'njubox', Bucket: '', 对象Key: `/内容投稿/合成活动/${id}`,
    上传状态: '已上传', 上传人: '合成投稿人', 上传时间: iso(now, 3 + index), 绑定时间: iso(now, 3 + index), 中心: '主席团活动', 活动名: '宣新工作组',
  }));
}

function mediaRows(now) {
  const seed = [
    ['MED-PREVIEW-01', MEDIA_PICK_STATUS.pending, MEDIA_DELETE_STATUS.none, ''],
    ['MED-PREVIEW-02', MEDIA_PICK_STATUS.pending, MEDIA_DELETE_STATUS.none, ''],
    ['MED-PREVIEW-03', MEDIA_PICK_STATUS.pending, MEDIA_DELETE_STATUS.none, ''],
    ['MED-PREVIEW-04', MEDIA_PICK_STATUS.picked, MEDIA_DELETE_STATUS.none, ''],
    ['MED-PREVIEW-05', MEDIA_PICK_STATUS.none, MEDIA_DELETE_STATUS.pending, '合成删除理由：画面模糊，且包含未打码的服务对象。'],
    ['MED-PREVIEW-06', MEDIA_PICK_STATUS.none, MEDIA_DELETE_STATUS.pending, '合成删除理由：重复上传。'],
    ['MED-PREVIEW-07', MEDIA_PICK_STATUS.none, MEDIA_DELETE_STATUS.rejected, '合成删除理由：误传。'],
  ];
  return seed.map(([id, pickStatus, deleteStatus, deleteReason], index) => ({
    _id: `synthetic-media-${index + 1}`, 照片ID: id, 中心: index % 2 ? '生命中心' : '博爱中心', 活动名: '合成影像验收活动',
    摄影师: '合成摄影师', 文件名: `${id}.jpg`, MIME类型: 'image/jpeg', 大小: String(400_000 + index * 1_000),
    校验和: `synthetic-media-${id}`, 存储提供商: 'njubox', 库ID: 'synthetic-repo', 文件路径: `/博爱中心/合成影像验收活动/合成影像验收活动-照片/${id}.jpg`,
    留用状态: MEDIA_KEEP_STATUS.keep, 上传人: '合成上传同学', 上传时间: iso(now, 5 + index),
    精选状态: pickStatus, 精选申请时间: pickStatus === MEDIA_PICK_STATUS.none ? '' : iso(now, 2 + index),
    精选确认人: pickStatus === MEDIA_PICK_STATUS.picked ? 'preview-admin' : '', 精选确认时间: pickStatus === MEDIA_PICK_STATUS.picked ? iso(now, 1) : '',
    精选库路径: pickStatus === MEDIA_PICK_STATUS.picked ? `/南大红会精选图片库/${id}.jpg` : '', 精选库ID: pickStatus === MEDIA_PICK_STATUS.picked ? 'synthetic-picks-repo' : '',
    删除申请状态: deleteStatus, 删除理由: deleteReason,
    删除审核人: deleteStatus === MEDIA_DELETE_STATUS.rejected ? 'preview-admin' : '', 删除审核时间: deleteStatus === MEDIA_DELETE_STATUS.rejected ? iso(now, 1) : '',
  }));
}

function skillRows(now) {
  const seed = [
    { id: 'SKL-PREVIEW-01', account: 'preview-member', name: '图片处理', softwares: ['PS', 'Lightroom'], selfStars: 4, status: '待审核', description: '合成说明：负责活动照片的统一调色与瑕疵修复，附往期作品链接。', proof: 'https://example.test/synthetic-portfolio-01', at: iso(now, 2) },
    { id: 'SKL-PREVIEW-02', account: 'synthetic-service-1', name: '公众号排版', softwares: ['秀米'], selfStars: 3, status: '待审核', description: '合成说明：可独立完成推文排版与夜间模式检查。', proof: '', at: iso(now, 4) },
    { id: 'SKL-PREVIEW-03', account: 'preview-member', name: '海报设计', softwares: ['AI', 'Canva'], selfStars: 5, status: '已通过', description: '合成说明：主视觉与尺寸适配。', proof: '', at: iso(now, 12), reviewer: 'synthetic-reviewer', reviewNote: '合成通过意见。' },
    { id: 'SKL-PREVIEW-04', account: 'synthetic-service-2', name: '3D建模', softwares: ['Blender'], selfStars: 2, status: '已驳回', description: '合成说明：仅完成入门教程。', proof: '', at: iso(now, 16), reviewer: 'synthetic-reviewer', reviewNote: '合成驳回意见：请补充作品。' },
  ];
  return seed.map((skill, index) => ({
    _id: `synthetic-skill-${index + 1}`,
    ...skillRow({ id: skill.id, account: skill.account, name: skill.name, description: skill.description, proof: skill.proof, selfStars: skill.selfStars, status: skill.status, reviewer: skill.reviewer || '', reviewNote: skill.reviewNote || '', submittedAt: skill.at, softwares: skill.softwares }),
    常用软件: formatSkillSoftwares(skill.softwares),
  }));
}

/** 历史来源（策划案 / 纪念品大赛）：没有 chain，只有 review。 */
function legacyCampaigns(now) {
  return [
    { id: 'planning:preview-1', type: '策划案', title: '合成策划案·博爱青春线下答辩', status: '已收集', source: '博爱青春策划案 线下答辩', author: '合成负责人', submittedAt: iso(now, 20), summary: '合成摘要：仅用于管理端界面预览。', authorization: '已授权' },
    { id: 'creative:preview-1', type: '文创征集', title: '合成文创·纪念品大赛参赛稿', status: '已收集', source: '博爱青春纪念品大赛', author: '合成作者', submittedAt: iso(now, 24), summary: '合成摘要：仅用于管理端界面预览。', authorization: '未采集' },
  ];
}

function publicationRows(now) {
  return [{
    _id: 'synthetic-publication-1', 任务ID: 'PUB-PREVIEW-01', 投稿ID: 'submission:preview-1', 发布渠道: 'wechat', 发布形式: '大推文',
    计划发布时间: iso(now, -1), 发布状态: '待人工发布', 发布链接: '', 失败原因: '', 重试次数: '0', 确认人: '', 完成时间: '',
    备注: '合成排期备注：需要配图，发布前请负责人确认文案。', 创建人: 'preview-admin', 创建时间: iso(now, 3),
  }];
}

const publicationView = row => ({
  taskId: String(row['任务ID'] || ''), contentId: String(row['投稿ID'] || ''), channel: String(row['发布渠道'] || ''),
  publishForm: String(row['发布形式'] || ''), plannedAt: row['计划发布时间'] || null, status: String(row['发布状态'] || ''),
  note: String(row['备注'] || ''), createdBy: String(row['创建人'] || ''), createdAt: row['创建时间'] || null,
  resultAt: row['完成时间'] || null, publishedLink: String(row['发布链接'] || ''), failureReason: String(row['失败原因'] || ''),
  retryCount: Number(row['重试次数']) || 0, resultBy: String(row['确认人'] || ''),
});

/** server.js:2137-2158 reviewShapeOf 的等价投影（列名逐字）。 */
function shapeOf(row) {
  const source = row || {};
  return {
    id: String(source['投稿ID'] || source.id || ''),
    title: String(source['标题'] || source.title || ''),
    category: String(source['类别'] || source.category || ''),
    publishForm: normalizePublishForm(source['发布形式'] || source.publishForm),
    reviewLevel: String(source['审核层级'] ?? source.reviewLevel ?? ''),
    reviewTrail: String(source['审核轨迹'] ?? source.reviewTrail ?? ''),
    status: String(source['审核状态'] || source.status || REVIEW_STATUS.pending),
    editor: String(source['美编人'] || source.editor || ''),
    editorStudentId: String(source['美编学号'] || source.editorStudentId || ''),
    articleCategory: String(source['推文类别'] || source.articleCategory || ''),
    submitterEmail: String(source['联系邮箱'] || source.contactEmail || ''),
    contactName: String(source['联系人'] || source.contactName || ''),
    studentId: String(source['学号'] || source.studentId || ''),
    author: String(source['联系人'] || source['对外署名'] || ''),
    summary: String(source['正文'] || '').slice(0, 120),
    authorization: String(source['肖像授权'] || '已采集'),
    submittedAt: source['提交时间'] || null,
  };
}

/** server.js:2176-2201 reviewChainView 的等价投影，链状态全部来自生产纯模块。 */
function chainView(row, assignees) {
  const shape = shapeOf(row);
  const kind = submissionKindFor({ category: shape.category, publishForm: shape.publishForm });
  const state = reviewFlow.chainStateFor(shape);
  const category = reviewFlow.reviewScopeOf(shape);
  const trail = parseReviewTrail(shape.reviewTrail);
  const currentLevel = state.current?.level || state.total;
  const initialApproval = trail.find(entry => Number(entry?.level) === 1 && entry?.decision === 'approve');
  const manualEditor = initialApproval?.manualEditor || (shape.editor ? { name: shape.editor, studentId: shape.editorStudentId } : null);
  return {
    kind,
    kindLabel: { article: '文字稿件 · 两级审核', design: '文创设计 · 三级审核', brief: '小绿书 · 两级审核' }[kind] || '审核链',
    status: shape.status,
    category,
    categoryMissing: !category,
    contentCategory: shape.category,
    publishForm: shape.publishForm,
    passed: state.passed,
    total: state.total,
    done: state.done,
    manualEditor: manualEditor || null,
    schedulable: canSchedule({ kind, reviewLevel: shape.reviewLevel, reviewTrail: shape.reviewTrail, status: shape.status }),
    canReturn: !state.done && canReturnAtLevel(shape.reviewTrail, currentLevel).allowed,
    steps: state.chain.map(step => ({
      ...step,
      done: trail.some(entry => entry.level === step.level && entry.decision === 'approve'),
      returnRounds: trail.filter(entry => entry.level === step.level && entry.decision === 'return').length,
    })),
    current: state.current,
    assignees: reviewFlow.assigneesForCategory(assignees, category),
    trail,
  };
}

/** 与 server.js:3043-3053 逐字一致（前端 parity 测试断言全字符串）。 */
const maskedApplicant = value => {
  const name = String(value || '').trim();
  return name ? `${name.slice(0, 1)}${name.length > 1 ? '＊'.repeat(Math.min(name.length - 1, 3)) : ''}` : '未填写';
};
const maskedEmail = value => {
  const email = String(value || '').trim();
  const at = email.indexOf('@');
  if (at < 1) return email ? '已隐藏' : '未填写';
  const local = email.slice(0, at);
  return `${local.slice(0, 2)}${'＊'.repeat(Math.max(1, Math.min(local.length - 2, 4)))}@${email.slice(at + 1)}`;
};

/**
 * @param {object} deps 宿主注入：base/rows/getSession/getAccount/hasScope/json/readJson/requireCsrf/audit/realNameForRef/tables/showcaseBase/thumbBytes
 */
export function createOutreachPreview(deps) {
  const { base, rows, getSession, getAccount, hasScope, json, readJson, requireCsrf, audit, realNameForRef, tables, showcaseBase, thumbBytes } = deps;
  // 技能队列「提交人」列要显示真实姓名；合成账号不在审批名册里，这里补合成姓名（不是真人）。
  const syntheticNames = { 'preview-member': '合成成员同学', 'preview-admin': '合成预览管理员', 'synthetic-service-1': '合成服务同学甲', 'synthetic-service-2': '合成服务同学乙', 'synthetic-reviewer': '合成审核同学' };
  const nameForRef = ref => syntheticNames[ref] || realNameForRef(ref);
  const now = Date.now();
  for (const table of SUBMISSION_TABLES) if (!rows[table]) rows[table] = [];
  rows[CHECKLIST_TABLE] = checklistRows();
  rows[LIAISON_TABLE] = liaisonRows();
  rows[OUTREACH_MEMBER_TABLE] = memberRows(now);
  rows[SUBMISSION_ATTACHMENT_TABLE] = attachmentRows(now);
  rows[MEDIA_TABLE] = mediaRows(now);
  rows[SKILL_TABLE] = skillRows(now);
  rows[OUTREACH_SUBMISSION_TABLE] = [
    ...submissionRows(now),
    ...(showcaseBase?.submissions || []).map((row, index) => ({
      _id: `synthetic-design-${index + 1}`,
      来源: PUBLIC_SUBMISSION_SOURCE,
      标题: String(row['作品标题'] || row['标题'] || ''),
      联系人: String(row['笔名'] || '合成创作者'),
      对外署名: String(row['笔名'] || ''),
      提交时间: iso(now, 12 + index),
      审核时间: iso(now, 10 + index),
      审核人: 'preview-admin',
      ...row,
    })),
  ];
  rows[OUTREACH_PUBLICATION_TABLE] = publicationRows(now);
  rows[SHOWCASE_TABLE] = (showcaseBase?.showcase || []).map((row, index) => ({ _id: `synthetic-showcase-${index + 1}`, ...row }));
  // sc-08 是「已知下架」；其余行没有「上架」列 → 前端只能视为未知（D12）。
  const delisted = rows[SHOWCASE_TABLE].find(row => row['条目ID'] === 'sc-08');
  if (delisted) delisted['上架'] = '否';
  const legacyReviews = new Map();
  let showcaseSeq = 13;
  let publicationSeq = 1;
  let templateSeq = 0;

  const client = {
    ...base,
    async deleteRow(table, id) {
      const list = rows[table] || [];
      const index = list.findIndex(row => row._id === id);
      if (index >= 0) list.splice(index, 1);
    },
  };
  const clientFor = empty => (empty ? { ...client, async listRows(table, ...args) { return SUBMISSION_TABLES.includes(table) || table === tables.task || table === tables.claim ? [] : client.listRows(table, ...args); } } : client);
  const assignees = () => rows[LIAISON_TABLE];
  const submissions = () => rows[OUTREACH_SUBMISSION_TABLE];
  const publications = () => Object.fromEntries(rows[OUTREACH_PUBLICATION_TABLE].map(row => [String(row['投稿ID'] || ''), publicationView(row)]));
  const findSubmission = id => submissions().find(row => String(row['投稿ID'] || '') === id);
  const findPublicationRow = id => rows[OUTREACH_PUBLICATION_TABLE].find(row => String(row['投稿ID'] || '') === id);
  const memberLookup = query => {
    // 生产走 SQL LIMIT RESULT_LIMIT，截断发生在去重之前（members.js:52,88-98）。
    const found = rows[OUTREACH_MEMBER_TABLE]
      .filter(row => String(row['姓名'] || '') === query || String(row['学号'] || '') === query)
      .slice(0, RESULT_LIMIT);
    const byStudentId = new Map();
    for (const row of found) {
      const member = memberCandidateOf(row);
      if (member && !byStudentId.has(member.studentId)) byStudentId.set(member.studentId, member);
    }
    return { query, members: [...byStudentId.values()], truncated: found.length >= RESULT_LIMIT };
  };
  const readMember = async query => memberLookup(query);
  const campaignRows = () => legacyCampaigns(now).map(item => ({ ...item, review: legacyReviews.get(item.id) || null, publication: publications()[item.id] || null, status: legacyReviews.get(item.id)?.decision === 'approve' ? '已通过' : legacyReviews.get(item.id)?.decision === 'return' ? '待修改' : item.status }));
  const submissionCampaigns = () => submissions().map(row => {
    const shape = shapeOf(row);
    const chain = chainView(row, assignees());
    return {
      id: shape.id, type: shape.category || '内容投稿', kind: chain.kind, title: shape.title || '未命名投稿',
      status: chain.done ? '已通过' : chain.status, source: '公众端内容投稿',
      author: shape.author || '', submittedAt: shape.submittedAt || null, summary: shape.summary || '',
      authorization: shape.authorization || '已采集', reviewLevel: shape.reviewLevel, reviewTrail: shape.reviewTrail,
      publishForm: shape.publishForm, chain,
      review: chain.passed > 0 || chain.done ? { decision: chain.done ? 'approve' : 'return', reviewer: '', note: chain.status, reviewedAt: shape.submittedAt } : null,
      publication: publications()[shape.id] || null,
    };
  });
  const overviewPayload = empty => {
    const campaigns = empty ? [] : [...campaignRows(), ...submissionCampaigns()];
    const notices = empty ? [] : [
      { type: '志愿服务', title: '合成报名通知·校园急救培训', status: '待发布', group: '123456789' },
      { type: '献血车专项', title: '合成报名通知·献血车志愿服务', status: '已发布', group: '987654321' },
    ];
    return {
      ok: true,
      stats: {
        contentCount: campaigns.length, planningCount: empty ? 0 : 1, creativeCount: empty ? 0 : 1,
        submissionCount: campaigns.filter(item => item.source === '公众端内容投稿').length, noticeCount: notices.length,
        reviewPending: campaigns.filter(item => !item.review).length,
        reviewApproved: campaigns.filter(item => item.review?.decision === 'approve').length,
        reviewReturned: campaigns.filter(item => item.review?.decision === 'return').length,
        publicationPending: campaigns.filter(item => item.publication?.status === '待人工发布').length,
      },
      campaigns,
      notices,
      sources: ['博爱青春策划案 线下答辩', '博爱青春纪念品大赛', '公众端内容投稿', '报名通知（志愿服务 Base）'],
    };
  };
  const publicSubmissionsPayload = empty => {
    const list = (empty ? [] : submissions().filter(row => String(row['来源'] || '') === PUBLIC_SUBMISSION_SOURCE))
      .slice()
      .sort((a, b) => String(b['提交时间'] || '').localeCompare(String(a['提交时间'] || '')));
    const items = list.map(row => {
      const shape = shapeOf(row);
      const refs = parseAttachmentRefs(String(row['附件引用'] || ''));
      const decision = shape.status === REVIEW_STATUS.approved ? 'approve' : shape.status === REVIEW_STATUS.returned ? 'return' : null;
      return {
        id: shape.id, title: shape.title, category: shape.category, articleCategory: shape.articleCategory || '',
        kind: submissionKindFor({ category: shape.category, publishForm: shape.publishForm }),
        signature: String(row['对外署名'] || ''), excerpt: String(row['正文'] || '').slice(0, 220), content: String(row['正文'] || ''),
        contact: maskedApplicant(shape.contactName), contactEmail: maskedEmail(shape.submitterEmail),
        portraitConfirm: String(row['肖像授权'] || '') === '已确认', attachmentCount: Array.isArray(refs) ? refs.length : 0,
        status: shape.status, submittedAt: row['提交时间'] || null,
        review: decision ? { decision, note: String(row['审核意见'] || ''), reviewer: String(row['审核人'] || ''), reviewedAt: row['审核时间'] || null } : null,
      };
    });
    return {
      ok: true,
      stats: {
        total: items.length,
        pending: items.filter(item => item.status === REVIEW_STATUS.pending).length,
        approved: items.filter(item => item.status === REVIEW_STATUS.approved).length,
        returned: items.filter(item => item.status === REVIEW_STATUS.returned).length,
      },
      submissions: items.slice(0, 60),
    };
  };
  const guard = (req, res, scope) => {
    const session = getSession();
    if (!session) { json(res, 401, { ok: false, code: 'login_required', message: '请先登录管理平台。' }); return null; }
    if (!hasScope(scope)) { json(res, 403, { ok: false, code: 'permission_denied', requiredScope: scope, message: '当前账号没有该模块权限。' }); return null; }
    if (!['GET', 'HEAD'].includes(req.method) && !requireCsrf(req, res)) return null;
    return session;
  };
  const taskCtx = (session, empty) => ({
    session, json, readJson, getBase: async () => clientFor(empty), tables: { ...tables, skill: SKILL_TABLE },
    recordAudit: audit, enforceLimit: () => {}, businessAccountRef: actor => actor.username,
    displayName: actor => getAccount(actor)?.realName || actor.username, realNameForRef: nameForRef,
    applyAccountStars: async () => {}, accountStars: async () => 0, config: {},
  });
  const showcaseCtx = (session, empty) => ({
    session, json, readJson, getBase: async () => clientFor(empty), tables: { showcase: SHOWCASE_TABLE, submission: OUTREACH_SUBMISSION_TABLE, attachment: SUBMISSION_ATTACHMENT_TABLE },
    recordAudit: audit, enforceLimit: () => {}, boxConfig: {}, config: {},
  });
  const mediaQueue = (empty, kind) => {
    const list = empty ? [] : rows[MEDIA_TABLE].map(mediaFromRow).filter(media => media.keepStatus !== MEDIA_KEEP_STATUS.deleted && (kind === 'picks' ? media.pickStatus === MEDIA_PICK_STATUS.pending : media.deleteStatus === MEDIA_DELETE_STATUS.pending));
    list.sort((a, b) => String(b.pickRequestedAt || b.uploadedAt || '').localeCompare(String(a.pickRequestedAt || a.uploadedAt || '')));
    return list.map(media => ({
      ...mediaPortalView(media), uploader: media.uploader, path: media.path,
      ...(kind === 'deletes' ? { center: media.center, activity: media.activity, deleteReason: media.deleteReason || '' } : {}),
    }));
  };
  // Shape must match lib/attachment/box.js:155 boxLibrariesStatus(), which the real
  // handler returns at lib/attachment/showcase.js:273. Callers read `libraries.main`
  // (native showcase.js:375); a flat-only object makes the unconfigured notice unreachable.
  const syntheticLibrary = (id, name) => ({
    provider: 'njubox', library: id, libraryName: name, configured: false,
    serverUrl: '', hasToken: false, dirs: { showcase: '/宣传展示' }, reason: 'synthetic_preview',
  });
  const libraries = {
    main: syntheticLibrary('main', '主库'), picks: syntheticLibrary('picks', '精选库'),
    configured: false, picksConfigured: false, mainConfigured: false,
    dirs: { showcase: '/宣传展示' }, reason: 'synthetic_preview',
  };
  const nextShowcaseId = () => { showcaseSeq += 1; return `sc-${String(showcaseSeq).padStart(2, '0')}`; };
  const appendShowcase = ({ title, link, coverPath, group, source }) => {
    const id = nextShowcaseId();
    const row = { _id: `synthetic-showcase-${id}`, 条目ID: id, 分组: group, 标题: title, 链接: link || '', 封面路径: coverPath || '', 库ID: 'synthetic-repo', 排序: '0', 来源: source, 创建时间: new Date().toISOString(), 展示分类: group };
    rows[SHOWCASE_TABLE].push(row);
    return row;
  };
  const titleFromFilename = filename => String(filename || '').replace(/\.[a-z0-9]+$/i, '').replace(/\s*[（(]\d+[)）]$/, '').replace(/\s*(副本|copy)$/i, '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 120);
  const multipartForm = async req => {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > BATCH_MAX_FILES * BATCH_IMAGE_MAX_BYTES + 256 * 1024) throw Object.assign(new Error('上传总量超过上限'), { statusCode: 413 });
      chunks.push(chunk);
    }
    try {
      return await new Response(Buffer.concat(chunks), { headers: { 'content-type': req.headers['content-type'] } }).formData();
    } catch {
      throw Object.assign(new Error('无法解析上传表单。'), { statusCode: 400 });
    }
  };

  async function handle(req, res, url) {
    const path = url.pathname;
    const empty = emptyVariant(url);
    /* ---- 宣传审核 / 看板 ---- */
    if (path === '/api/outreach/overview' && req.method === 'GET') {
      if (!guard(req, res, 'outreach')) return true;
      json(res, 200, overviewPayload(empty));
      return true;
    }
    if (path === '/api/outreach/public-submissions' && req.method === 'GET') {
      if (!guard(req, res, 'outreach')) return true;
      json(res, 200, publicSubmissionsPayload(empty));
      return true;
    }
    if (path === '/api/outreach/schema-preview' && req.method === 'GET') {
      if (!guard(req, res, 'outreach')) return true;
      json(res, 200, { ok: true, mode: 'dry-run', writes: false, tables: schemaPreview() });
      return true;
    }
    if (path === '/api/outreach/checklist' && req.method === 'GET') {
      if (!guard(req, res, 'outreach')) return true;
      json(res, 200, { ok: true, checklist: checklistView(rows[CHECKLIST_TABLE]) });
      return true;
    }
    if (path === '/api/outreach/assignees' && req.method === 'GET') {
      if (!guard(req, res, 'outreach')) return true;
      const category = String(url.searchParams.get('category') || '').trim();
      json(res, 200, { ok: true, category, ...reviewFlow.assigneesForCategory(assignees(), category), directory: assignees(), categories: ARTICLE_CATEGORIES });
      return true;
    }
    if (path === '/api/outreach/members' && req.method === 'GET') {
      if (!guard(req, res, 'outreach')) return true;
      const query = String(url.searchParams.get('q') || '').trim();
      if (!normalizeMemberQuery(query)) { json(res, 400, { ok: false, message: '请填写要检索的姓名或学号（不支持引号等特殊字符，最长 32 字）。' }); return true; }
      json(res, 200, { ok: true, ...memberLookup(query) });
      return true;
    }
    const attachmentsMatch = path.match(/^\/api\/outreach\/public-submissions\/([^/]+)\/attachments$/);
    if (attachmentsMatch && req.method === 'GET') {
      if (!guard(req, res, 'outreach')) return true;
      const id = decodeURIComponent(attachmentsMatch[1]);
      // 与 lib/attachment/api.js:outreachSubmissionAttachments 同形状：预览没有 Box，
      // storageConfigured=false → links 为空，前端渲染「存储未配置」降级提示（不虚构直链）。
      const records = rows[SUBMISSION_ATTACHMENT_TABLE]
        .map(attachmentFromRow)
        .filter(record => record.submissionId === id && record.status !== ATTACHMENT_STATUS.deleted)
        .sort((a, b) => String(a.uploadedAt || '').localeCompare(String(b.uploadedAt || '')));
      json(res, 200, {
        ok: true,
        attachments: records.map(record => ({ id: record.id, filename: record.filename, mimeType: record.mimeType, size: record.size, checksum: record.checksum, bucket: record.bucket, objectKey: record.objectKey, status: record.status, uploader: record.uploader, uploadedAt: record.uploadedAt || null, boundAt: record.boundAt || null })),
        links: {},
        storageConfigured: false,
        provider: 'njubox',
      });
      return true;
    }
    const chainMatch = path.match(/^\/api\/outreach\/reviews\/([^/]+)\/chain$/);
    if (chainMatch && req.method === 'GET') {
      if (!guard(req, res, 'outreach')) return true;
      const id = decodeURIComponent(chainMatch[1]);
      const row = findSubmission(id);
      if (row) { json(res, 200, { ok: true, chain: chainView(row, assignees()) }); return true; }
      const legacy = campaignRows().find(item => item.id === id);
      if (!legacy) { json(res, 404, { ok: false, message: '内容不存在' }); return true; }
      json(res, 200, { ok: true, chain: chainView({ 投稿ID: id, 标题: legacy.title, 类别: legacy.type, 审核状态: '已通过' }, assignees()) });
      return true;
    }
    const stepMatch = path.match(/^\/api\/outreach\/reviews\/([^/]+)\/step$/);
    if (stepMatch && req.method === 'POST') {
      const session = guard(req, res, 'outreach');
      if (!session) return true;
      const id = decodeURIComponent(stepMatch[1]);
      const body = await readJson(req);
      if (!['approve', 'return'].includes(body.decision)) { json(res, 400, { ok: false, message: '审核结果必须是 approve 或 return' }); return true; }
      const account = getAccount(session);
      let result;
      try {
        result = await applyReviewStep({
          client, table: OUTREACH_SUBMISSION_TABLE, contentId: id, body, account, reviewer: session.username,
          readRows: async () => submissions(), readAssignees: async () => assignees(),
          readChecklist: async () => checklistView(rows[CHECKLIST_TABLE]), readMember, shapeOf, deferWrite: true,
        });
      } catch (error) {
        json(res, error.statusCode || 500, { ok: false, code: error.code || 'review_failed', message: error.message, ...(error.missing ? { missing: error.missing } : {}), ...(error.candidates ? { candidates: error.candidates } : {}) });
        return true;
      }
      const { existing, shape, advance, publishDate, isFinalLevel } = result;
      // 制度 2026-11-11：退回只直投投稿人（改稿第一责任人）；对接人/审核人走 08:00 / 20:00 汇总。
      // 合成预览不发信，只按真实收件人规则生成投递结果（含 no_submitter / not_configured 分支）。
      const deliver = advance.entry.decision === 'return'
        ? [shape.submitterEmail
          ? { ok: true, to: shape.submitterEmail, tag: 'submitter' }
          : { ok: false, skipped: true, reason: 'no_submitter', tag: 'submitter' }]
        : [];
      const deliveryStatus = advance.entry.decision === 'return' ? reviewFlow.deliveryOutcome(deliver) : 'digest';
      if (advance.entry.decision === 'return') {
        advance.patch.审核轨迹 = mergeReviewTrailEntry(advance.patch.审核轨迹, { level: advance.entry.level, at: advance.entry.at, decision: 'return' }, { delivery: reviewFlow.deliveryRecord(deliver) });
        const merged = parseReviewTrail(advance.patch.审核轨迹).find(entry => entry.level === advance.entry.level && entry.at === advance.entry.at);
        if (merged) advance.entry = merged;
      }
      await client.updateRow(OUTREACH_SUBMISSION_TABLE, existing._id, advance.patch);
      let templateSync = null;
      if (advance.entry.decision === 'approve' && advance.done && isWrittenArticleSubmission(shape)) {
        templateSeq += 1;
        rows[OUTREACH_TEMPLATE_TABLE].push({ _id: `synthetic-template-${templateSeq}`, 类别: shape.articleCategory, 预期发布时间: publishDate, 推文标题: shape.title, 文编姓名: shape.contactName, 文编学号: shape.studentId, 美编姓名: advance.manualEditor?.name || shape.editor, 美编学号: advance.manualEditor?.studentId || shape.editorStudentId, 美编终审人: account.realName || session.username });
        templateSync = { ok: true, skipped: false, reason: '' };
      }
      await audit(req, session, `outreach.review.step.${advance.entry.decision}`, id, 'success', { level: advance.entry.level, done: advance.done });
      const suffix = !templateSync ? '' : templateSync.ok ? (templateSync.skipped ? '；新媒体审核表已有同一行，未重复写入' : '；已写入新媒体审核表') : `；但新媒体审核表未写入（${templateSync.message || '原因未知'}）`;
      json(res, 200, {
        ok: true, step: advance.entry, done: advance.done, status: advance.status,
        chain: chainView({ ...existing, 审核状态: advance.status, 审核层级: advance.patch.审核层级, 审核轨迹: advance.patch.审核轨迹 }, assignees()),
        delivered: deliver, deliveryStatus, templateSync,
        message: advance.entry.decision === 'approve'
          ? (advance.done ? `终审通过，内容可排期发布（对接人将在 08:00 / 20:00 汇总中收到排期提醒）${suffix}` : `第 ${advance.entry.level} 级通过，进入「${advance.next?.name || '下一级'}」（汇总提醒 08:00 / 20:00）`)
          : `第 ${advance.entry.level} 级已退回修改（${reviewFlow.deliverySummary(deliveryStatus)}）`,
      });
      return true;
    }
    const opinionMatch = path.match(/^\/api\/outreach\/reviews\/([^/]+)\/opinion$/);
    if (opinionMatch && req.method === 'POST') {
      const session = guard(req, res, 'outreach');
      if (!session) return true;
      const id = decodeURIComponent(opinionMatch[1]);
      const row = findSubmission(id);
      if (!row) { json(res, 404, { ok: false, message: '投稿不存在' }); return true; }
      const body = await readJson(req);
      const shape = shapeOf(row);
      try { authorizeOpinionExport(shape, getAccount(session), assignees()); } catch (error) { json(res, error.statusCode || 403, { ok: false, code: error.code, message: error.message }); return true; }
      const template = checklistView(rows[CHECKLIST_TABLE]);
      const checked = new Set((Array.isArray(body.checklist) ? body.checklist : []).filter(item => item?.checked).map(item => String(item.id)));
      const docx = reviewFlow.buildOpinionDocx({
        submission: { title: shape.title, articleCategory: reviewFlow.reviewScopeOf(shape) || '未登记', editor: shape.editor || '', reviewLevelText: `第 ${body.level || 1} 级 · ${body.levelName || ''}` },
        checklist: template.map(item => ({ ...item, checked: checked.has(item.id) })),
        opinions: reviewFlow.normalizeOpinions(body.opinions),
        meta: { level: Number(body.level) || 1, generatedAt: new Date().toISOString() },
      });
      const filename = `审核意见-${String(shape.title || shape.id || '未命名稿件').replace(/[\\/:*?"<>|]/g, '_').slice(0, 40)}.docx`;
      res.writeHead(200, {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'Content-Disposition': `attachment; filename="opinion.docx"; filename*=UTF-8''${encodeURIComponent(filename)}`,
        'Cache-Control': 'no-store',
      });
      res.end(docx);
      return true;
    }
    const resendMatch = path.match(/^\/api\/outreach\/reviews\/([^/]+)\/opinion\/resend$/);
    if (resendMatch && req.method === 'POST') {
      const session = guard(req, res, 'outreach');
      if (!session) return true;
      const id = decodeURIComponent(resendMatch[1]);
      const row = findSubmission(id);
      if (!row) { json(res, 404, { ok: false, message: '投稿不存在' }); return true; }
      const body = await readJson(req);
      const shape = shapeOf(row);
      try { authorizeOpinionResend(shape, getAccount(session), assignees()); } catch (error) { json(res, error.statusCode || 403, { ok: false, code: error.code, message: error.message }); return true; }
      const trail = parseReviewTrail(shape.reviewTrail);
      const entry = trail.find(item => String(item.at || '') === String(body.at || '') && item.decision === 'return');
      if (!entry) { json(res, 404, { ok: false, message: '找不到该轮退回意见' }); return true; }
      const attempt = Number(entry.delivery?.attempt || 0) + 1;
      const deliver = [{ ok: true, to: shape.submitterEmail || OUTREACH_PREVIEW_EMAIL, tag: 'submitter' }];
      const record = { ...reviewFlow.deliveryRecord(deliver), attempt, by: session.username };
      const merged = mergeReviewTrailEntry(row['审核轨迹'], { level: entry.level, at: entry.at, decision: 'return' }, { delivery: record });
      await client.updateRow(OUTREACH_SUBMISSION_TABLE, row._id, { 审核轨迹: merged });
      json(res, 200, { ok: true, delivery: record, deliveryStatus: record.status, attempt, chain: chainView({ ...row, 审核轨迹: merged }, assignees()), message: `第 ${attempt} 次重发：${reviewFlow.deliverySummary(record.status)}` });
      return true;
    }
    const scheduleMatch = path.match(/^\/api\/outreach\/publications\/([^/]+)\/schedule$/);
    if (scheduleMatch && req.method === 'POST') {
      const session = guard(req, res, 'outreach');
      if (!session) return true;
      const id = decodeURIComponent(scheduleMatch[1]);
      const row = findSubmission(id);
      if (row) {
        const shape = shapeOf(row);
        const kind = submissionKindFor({ category: shape.category, publishForm: shape.publishForm });
        if (!canSchedule({ kind, reviewLevel: shape.reviewLevel, reviewTrail: shape.reviewTrail, status: shape.status })) {
          const chain = chainView(row, assignees());
          json(res, 409, { ok: false, code: 'outreach_not_fully_reviewed', message: `只有走完全部审核（当前 ${chain.passed}/${chain.total} 级）的内容才能排期`, chain });
          return true;
        }
      } else if (legacyReviews.get(id)?.decision !== 'approve') {
        json(res, 409, { ok: false, message: '只有审核通过的内容才能排期' });
        return true;
      }
      const body = await readJson(req);
      const channel = String(body.channel || '').trim();
      if (!['site', 'email', 'wechat', 'qq'].includes(channel)) { json(res, 400, { ok: false, message: '不支持该发布渠道' }); return true; }
      const plannedAt = new Date(String(body.plannedAt || ''));
      if (!body.plannedAt || Number.isNaN(plannedAt.getTime())) { json(res, 400, { ok: false, message: '请输入有效的计划发布时间' }); return true; }
      const publishForm = normalizePublishForm(body.publishForm ?? body.form);
      if (!publishForm) { json(res, 400, { ok: false, code: 'publish_form_required', message: `请选择发布形式（可选：${PUBLISH_FORMS.join(' / ')}）` }); return true; }
      const existingRow = findPublicationRow(id);
      const note = String(body.note || '').trim();
      // 与 server.js:6636-6672 同语义：每次排期都新建任务号（saveOutreachPublication 按投稿ID upsert），
      // retryCount 归零；不额外发明幂等键，免得前端把「重复排期」当成无操作。
      const task = {
        taskId: `PUB-PREVIEW-${String(++publicationSeq).padStart(2, '0')}`,
        contentId: id, channel, publishForm, plannedAt: plannedAt.toISOString(), status: '待人工发布', note,
        createdBy: session.username, createdAt: new Date().toISOString(), retryCount: 0,
      };
      const patch = { 任务ID: task.taskId, 投稿ID: id, 发布渠道: channel, 发布形式: publishForm, 计划发布时间: task.plannedAt, 发布状态: task.status, 备注: note, 创建人: task.createdBy, 创建时间: task.createdAt, 重试次数: '0', 发布链接: '', 失败原因: '', 确认人: '', 完成时间: '' };
      if (existingRow) await client.updateRow(OUTREACH_PUBLICATION_TABLE, existingRow._id, patch);
      else rows[OUTREACH_PUBLICATION_TABLE].push({ _id: `synthetic-publication-${id}`, ...patch });
      if (row) await client.updateRow(OUTREACH_SUBMISSION_TABLE, row._id, { 发布形式: publishForm });
      await audit(req, session, 'outreach.publication.schedule', task.taskId, 'success', { contentId: id, channel });
      json(res, 201, { ok: true, task: publicationView(findPublicationRow(id)), message: '发布任务已排期，等待人工确认' });
      return true;
    }
    const resultMatch = path.match(/^\/api\/outreach\/publications\/([^/]+)\/result$/);
    if (resultMatch && req.method === 'POST') {
      const session = guard(req, res, 'outreach');
      if (!session) return true;
      const id = decodeURIComponent(resultMatch[1]);
      const body = await readJson(req);
      const status = String(body.status || '').trim();
      if (!['published', 'failed'].includes(status)) { json(res, 400, { ok: false, message: '发布结果必须是 published 或 failed' }); return true; }
      const row = findPublicationRow(id);
      if (!row) { json(res, 404, { ok: false, message: '发布任务不存在' }); return true; }
      const failureReason = String(body.failureReason || '').trim();
      if (status === 'failed' && !failureReason) { json(res, 400, { ok: false, message: '发布失败必须填写原因' }); return true; }
      const publishedLink = String(body.publishedLink || '').trim();
      // 与 server.js:6684 同语义：failed 每次登记都累加重试次数，published 保留原值。
      const patch = {
        发布状态: status === 'published' ? '已发布' : '发布失败待重试',
        完成时间: new Date().toISOString(),
        发布链接: publishedLink, 失败原因: failureReason,
        重试次数: String(status === 'failed' ? (Number(row['重试次数']) || 0) + 1 : Number(row['重试次数']) || 0),
        确认人: session.username,
      };
      await client.updateRow(OUTREACH_PUBLICATION_TABLE, row._id, patch);
      await audit(req, session, `outreach.publication.${status}`, String(row['任务ID']), 'success', { contentId: id });
      json(res, 200, { ok: true, task: publicationView(findPublicationRow(id)), message: status === 'published' ? '已记录发布结果' : '已记录失败，可人工重试' });
      return true;
    }
    const legacyReviewMatch = path.match(/^\/api\/outreach\/reviews\/([^/]+)$/);
    if (legacyReviewMatch && req.method === 'POST') {
      const session = guard(req, res, 'outreach');
      if (!session) return true;
      const id = decodeURIComponent(legacyReviewMatch[1]);
      if (!/^(planning|creative):[A-Za-z0-9_-]+$/.test(id)) { json(res, 400, { ok: false, message: '投稿标识格式不正确' }); return true; }
      const body = await readJson(req);
      const decision = String(body.decision || '').trim();
      if (!['approve', 'return'].includes(decision)) { json(res, 400, { ok: false, message: '审核结果必须是 approve 或 return' }); return true; }
      const note = String(body.note || '').trim();
      if (decision === 'return' && !note) { json(res, 400, { ok: false, message: '退回修改必须填写审核意见' }); return true; }
      if (!campaignRows().some(item => item.id === id)) { json(res, 404, { ok: false, message: '内容不存在，无法审核' }); return true; }
      const review = { decision, note, reviewer: session.username, reviewedAt: new Date().toISOString() };
      legacyReviews.set(id, review);
      json(res, 200, { ok: true, review, message: decision === 'approve' ? '内容审核通过' : '内容已退回修改' });
      return true;
    }
    /* ---- 任务 / 技能：复用生产路由 ---- */
    if (path === '/api/console/tasks' || path.startsWith('/api/console/tasks/') || path === '/api/console/skills' || path.startsWith('/api/console/skills/')) {
      const session = guard(req, res, 'outreach');
      if (!session) return true;
      const handled = await consoleTaskRoutes(req, res, url, taskCtx(session, empty));
      if (handled !== false) return true;
      json(res, 404, { ok: false, message: '合成界面测试不提供此接口' });
      return true;
    }
    /* ---- 影像审核 ---- */
    if (path === '/api/console/media/picks' && req.method === 'GET') {
      if (!guard(req, res, 'outreach')) return true;
      const queue = mediaQueue(empty, 'picks');
      json(res, 200, { ok: true, queue, total: queue.length, libraries });
      return true;
    }
    if (path === '/api/console/media/deletes' && req.method === 'GET') {
      if (!guard(req, res, 'outreach')) return true;
      const queue = mediaQueue(empty, 'deletes');
      json(res, 200, { ok: true, queue, total: queue.length });
      return true;
    }
    if (path === '/api/console/media/picks/confirm' && req.method === 'POST') {
      const session = guard(req, res, 'outreach');
      if (!session) return true;
      const body = await readJson(req);
      const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
      if (!ids.length) { json(res, 400, { ok: false, code: 'media_ids_missing', message: '先勾选照片' }); return true; }
      const confirmed = [];
      const failed = [];
      for (const id of ids) {
        const row = rows[MEDIA_TABLE].find(item => String(item['照片ID']) === id);
        if (!row) { failed.push({ id, filename: id, reason: '照片不存在。' }); continue; }
        const media = mediaFromRow(row);
        if (media.pickStatus !== MEDIA_PICK_STATUS.pending) { failed.push({ id, filename: media.filename, reason: `该照片已处理（${media.pickStatus}）。` }); continue; }
        await client.updateRow(MEDIA_TABLE, row._id, { 精选状态: MEDIA_PICK_STATUS.picked, 精选确认人: session.username, 精选确认时间: new Date().toISOString(), 精选库路径: `/南大红会精选图片库/${media.filename}`, 精选库ID: 'synthetic-picks-repo' });
        confirmed.push({ id, filename: media.filename });
      }
      json(res, confirmed.length ? 200 : 502, { ok: failed.length === 0, confirmed, failed, message: `已确认 ${confirmed.length} 张进入精选库（原库文件与路径未改动）${failed.length ? `，失败 ${failed.length} 张` : ''}。` });
      return true;
    }
    const deleteReviewMatch = path.match(/^\/api\/console\/media\/([A-Za-z0-9-]+)\/delete-review$/);
    const deleteQueueMatch = path.match(/^\/api\/console\/media\/delete-queue\/([A-Za-z0-9-]+)$/);
    if ((deleteReviewMatch && req.method === 'POST') || (deleteQueueMatch && req.method === 'DELETE')) {
      const session = guard(req, res, 'outreach');
      if (!session) return true;
      const id = decodeURIComponent((deleteReviewMatch || deleteQueueMatch)[1]);
      const body = deleteQueueMatch ? await readJson(req) : await readJson(req);
      const decision = String(body.decision || '').trim();
      if (!['approve', 'reject'].includes(decision)) { json(res, 400, { ok: false, code: 'media_decision_invalid', message: '审核结论必须是通过或驳回。' }); return true; }
      const row = rows[MEDIA_TABLE].find(item => String(item['照片ID']) === id);
      if (!row) { json(res, 404, { ok: false, code: 'media_not_found', message: '照片不存在。' }); return true; }
      const media = mediaFromRow(row);
      if (media.deleteStatus !== MEDIA_DELETE_STATUS.pending) { json(res, 409, { ok: false, code: 'media_already_reviewed', message: `该删除申请已处理（${media.deleteStatus}）。` }); return true; }
      const at = new Date().toISOString();
      if (decision === 'approve') {
        // 合成预览只在内存里标记删除，绝不触碰云盘文件。
        await client.updateRow(MEDIA_TABLE, row._id, { 删除申请状态: MEDIA_DELETE_STATUS.approved, 留用状态: MEDIA_KEEP_STATUS.deleted, 删除审核人: session.username, 删除审核时间: at });
        json(res, 200, { ok: true, decision, message: '已通过删除申请（合成预览只在内存标记，不删除云盘文件）。' });
        return true;
      }
      await client.updateRow(MEDIA_TABLE, row._id, { 删除申请状态: MEDIA_DELETE_STATUS.rejected, 删除审核人: session.username, 删除审核时间: at });
      json(res, 200, { ok: true, decision, message: '已驳回删除申请，照片保留。' });
      return true;
    }
    const mediaAssetMatch = path.match(/^\/api\/console\/media\/([A-Za-z0-9-]+)\/(thumb|raw|link)$/);
    if (mediaAssetMatch && ['GET', 'POST'].includes(req.method)) {
      const session = guard(req, res, 'outreach');
      if (!session) return true;
      const [, id, kind] = mediaAssetMatch;
      const row = rows[MEDIA_TABLE].find(item => String(item['照片ID']) === id);
      if (!row) { json(res, 404, { ok: false, message: '照片不存在。' }); return true; }
      const media = mediaFromRow(row);
      if (kind === 'link') { json(res, 200, { ok: true, id: media.id, filename: media.filename, link: `/api/console/media/${encodeURIComponent(media.id)}/raw` }); return true; }
      if (kind === 'raw' && Number(media.size) > 8 * 1024 * 1024) { json(res, 413, { ok: false, code: 'media_raw_too_large', message: '照片超过 8MB，无法在浏览器里生成预览。' }); return true; }
      if (kind === 'thumb' && req.method === 'POST') {
        // 回填缩略图：只记录「已回填」，不写云盘。
        await readJson(req).catch(() => ({}));
        json(res, 200, { ok: true, id: media.id, message: '缩略图已回填（合成预览）。' });
        return true;
      }
      const bytes = await thumbBytes();
      res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': String(bytes.length), 'Cache-Control': 'private, max-age=300' });
      res.end(bytes);
      return true;
    }
    /* ---- 宣传展示 ---- */
    if (path === '/api/console/showcase/extract' && req.method === 'POST') {
      const session = guard(req, res, 'outreach');
      if (!session) return true;
      const body = await readJson(req);
      const raw = Array.isArray(body.links) ? body.links : String(body.links || '').split(/\r?\n/);
      const links = raw.map(line => String(line || '').trim()).filter(Boolean);
      if (!links.length) { json(res, 400, { ok: false, code: 'showcase_links_missing', message: '请至少粘贴一条文章链接（每行一条）。' }); return true; }
      if (links.length > EXTRACT_MAX_LINKS) { json(res, 413, { ok: false, code: 'showcase_links_too_many', message: `单次最多导入 ${EXTRACT_MAX_LINKS} 条链接（当前 ${links.length} 条）。` }); return true; }
      const category = String(body.category || '').trim();
      if (category && !SHOWCASE_GROUPS.includes(category)) { json(res, 400, { ok: false, code: 'showcase_category_invalid', message: `展示分类必须是：${SHOWCASE_GROUPS.join(' / ')}。` }); return true; }
      const group = category || '精选推荐';
      const withBodyImages = body.withBodyImages === true || body.withBodyImages === 'true';
      const imported = [];
      const failed = [];
      let skipped = 0;
      for (const link of links) {
        const title = `合成导入推文·${link.slice(-12)}`;
        if (!/^https?:\/\//.test(link)) { failed.push({ title, url: link, error: '链接必须以 http/https 开头。' }); continue; }
        if (rows[SHOWCASE_TABLE].some(row => String(row['链接'] || '') === link)) { skipped += 1; continue; }
        if (/fail|invalid/i.test(link)) { failed.push({ title, url: link, error: '合成抓取失败：环境异常占位页。' }); continue; }
        appendShowcase({ title, link, coverPath: `/宣传展示/${group}/synthetic.webp`, group, source: '公众号抓取' });
        imported.push({ title, group, hasCover: true, bodyCount: withBodyImages ? 3 : 0 });
      }
      const message = imported.length ? `成功导入 ${imported.length} 条${failed.length ? `，${failed.length} 条失败` : ''}${skipped ? `，${skipped} 条已存在跳过` : ''}。` : (skipped ? '全部内容已存在，未重复导入。' : '没有成功导入任何条目，请查看逐条结果。');
      json(res, 200, { ok: true, imported, failed, skipped, message, categories: SHOWCASE_GROUPS });
      return true;
    }
    if (path === '/api/console/showcase/manual' && req.method === 'POST') {
      const session = guard(req, res, 'outreach');
      if (!session) return true;
      const body = await readJson(req);
      const link = String(body.link || '').trim();
      const title = String(body.title || '').trim();
      const coverUrl = String(body.coverUrl || '').trim();
      const category = String(body.category || '').trim();
      if (!/^https?:\/\//.test(link)) { json(res, 400, { ok: false, code: 'showcase_link_invalid', message: '请填写文章链接（以 http/https 开头）。' }); return true; }
      if (!title) { json(res, 400, { ok: false, code: 'showcase_title_missing', message: '请填写文章标题。' }); return true; }
      if (coverUrl && !/^https?:\/\//.test(coverUrl)) { json(res, 400, { ok: false, code: 'showcase_cover_invalid', message: '封面图地址必须以 http/https 开头。' }); return true; }
      if (category && !SHOWCASE_GROUPS.includes(category)) { json(res, 400, { ok: false, code: 'showcase_category_invalid', message: `展示分类必须是：${SHOWCASE_GROUPS.join(' / ')}。` }); return true; }
      const group = category || '精选推荐';
      if (rows[SHOWCASE_TABLE].some(row => String(row['标题'] || '') === title && String(row['链接'] || '') === link)) {
        json(res, 200, { ok: false, code: 'showcase_manual_failed', message: '该条目已存在（同标题同链接），未重复导入。', imported: [], failed: [], skipped: 1 });
        return true;
      }
      appendShowcase({ title, link, coverPath: coverUrl ? `/宣传展示/${group}/${sanitizeDirname(title) || 'cover'}.webp` : '', group, source: '手动补全' });
      json(res, 201, { ok: true, message: `已导入「${title}」${coverUrl ? '（含封面）' : '（无封面）'}。`, imported: [{ title, group, hasCover: Boolean(coverUrl) }], failed: [], skipped: 0 });
      return true;
    }
    if (path === '/api/console/showcase/batch' && req.method === 'POST') {
      const session = guard(req, res, 'outreach');
      if (!session) return true;
      let form;
      try { form = await multipartForm(req); } catch (error) { json(res, error.statusCode || 400, { ok: false, code: 'showcase_form_unparseable', message: error.message }); return true; }
      const category = String(form.get('category') || '').trim();
      if (category && !SHOWCASE_GROUPS.includes(category)) { json(res, 400, { ok: false, code: 'showcase_category_invalid', message: `展示分类必须是：${SHOWCASE_GROUPS.join(' / ')}。` }); return true; }
      const group = category || '精选推荐';
      const files = form.getAll('files').filter(item => item && typeof item === 'object' && item.size);
      if (!files.length) { json(res, 400, { ok: false, code: 'showcase_files_missing', message: '请选择要上传的封面图片。' }); return true; }
      if (files.length > BATCH_MAX_FILES) { json(res, 413, { ok: false, code: 'showcase_files_too_many', message: `单次最多 ${BATCH_MAX_FILES} 张（当前 ${files.length} 张）。` }); return true; }
      const imported = [];
      const failed = [];
      let skipped = 0;
      for (const file of files) {
        const name = String(file.name || '');
        const title = titleFromFilename(name);
        const type = String(file.type || '').toLowerCase();
        if (!/^image\//.test(type)) { failed.push({ title: title || name, error: '不是图片文件（支持 JPG/PNG/GIF/WebP）。' }); continue; }
        if (file.size > BATCH_IMAGE_MAX_BYTES) { failed.push({ title: title || name, error: '单张上限 20MB。' }); continue; }
        if (!title) { failed.push({ title: name, error: '文件名不能作为标题，请改个名字再传。' }); continue; }
        if (rows[SHOWCASE_TABLE].some(row => String(row['标题'] || '') === title && String(row['展示分类'] || row['分组'] || '') === group)) { skipped += 1; continue; }
        appendShowcase({ title, link: '', coverPath: `/宣传展示/${group}/${sanitizeDirname(title) || 'cover'}.webp`, group, source: '手动导入' });
        imported.push({ title, group });
      }
      const message = imported.length ? `已上传 ${imported.length} 张${failed.length ? `，${failed.length} 张失败` : ''}${skipped ? `，${skipped} 张已存在跳过` : ''}。` : (skipped ? '这些图片都已存在，未重复导入。' : '没有成功导入任何图片，请查看逐条结果。');
      json(res, imported.length ? 201 : 200, { ok: imported.length > 0, imported, failed, skipped, message });
      return true;
    }
    if (path === '/api/console/showcase' || path.startsWith('/api/console/showcase/')) {
      const session = guard(req, res, 'outreach');
      if (!session) return true;
      if (req.method === 'GET' && (path === '/api/console/showcase/items' || path === '/api/console/showcase')) {
        // 列表投影复用生产实现；额外给出「上架」列，让 D12 的已知下架可被断言。
        const items = rows[SHOWCASE_TABLE].map(row => ({ rowId: row._id, ...showcaseFromRow(row), ...(row['上架'] !== undefined ? { visible: String(row['上架']) !== '否' } : {}) }))
          .sort((a, b) => (a.order - b.order) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
        const visibleItems = empty ? [] : items;
        json(res, 200, { ok: true, items: visibleItems, total: visibleItems.length, groups: groupBySection(visibleItems.map(item => ({ ...item, group: item.showGroup || item.group || '' })), { key: 'group', preferred: SHOWCASE_GROUPS, fallback: '精选推荐' }), categories: SHOWCASE_GROUPS, libraries });
        return true;
      }
      const handled = await consoleShowcaseRoutes(req, res, url, showcaseCtx(session, empty));
      if (handled !== false) return true;
      json(res, 404, { ok: false, message: '合成界面测试不提供此接口' });
      return true;
    }
    return false;
  }
  const owns = path => path.startsWith('/api/outreach/') || path === '/api/console/tasks' || path.startsWith('/api/console/tasks/') || path === '/api/console/skills' || path.startsWith('/api/console/skills/') || path.startsWith('/api/console/media/') || path === '/api/console/showcase' || path.startsWith('/api/console/showcase/');
  return { handle, owns };
}