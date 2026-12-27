/**
 * 个人中心（/me 报名·投稿·温暖连接三个列表）与「我写出的祝福 / 我收到的祝福」的合成 fixture。
 *
 * 只造行与注入 ctx，路由一律交给生产代码：
 *   · portalRoutes 的 /api/portal/me 分支（server.js:5314-5361）
 *   · publicRoutes 的 /api/public/warmth/blessings/{mine,delivered,sent}（server.js:4856-4973）
 * 这四段都是大函数体内的 inline if，没有可 import 的 handler，所以按锚点切出源码放进 vm，
 * 归属过滤、额度统计、举报横幅、去重与排序因此与线上同一份逻辑，不在这里重写。
 *
 * 归属判定照 server.js:4312-4317 的语义：businessAccountRef 先查账号目录取 accountId，
 * 查不到回退 session.username；ownsBusinessRef 同时接受登录名与 accountId。本人的报名 /
 * 投稿 / 登记刻意混用两种写法，任一写法失效都会让对应列表变成空。
 * 注意「我写出的祝福」是例外：生产按 提交人 === session.username 精确匹配（server.js:4866），
 * 所以祝福投稿行只用登录名，混写法在这里不是可选项。
 *
 * 写路径（投稿、举报、确认、报名提交/取消）不在覆盖范围，owns 只认这四条 GET，
 * 其余一律交回宿主 404。不读 .env、不连 SeaTable、不写真实业务表、不发邮件。
 */
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { readCommunityRows } from '../lib/community/scoped-rows.js';
import { shanghaiDate as friendDeliveryDate } from '../lib/community/friend-blessings.js';
import { readPagedRows } from '../lib/http/paged-rows.js';
import { displayRead } from '../lib/http/display-reads.js';
import { readPortalMemberRows } from '../lib/portal-member-rows.js';
import { assertCompleteRows } from '../lib/events/safety.js';
import { parseAttachmentRefs } from '../lib/attachment/store.js';
import { normalizePermissions } from '../lib/permissions.js';
import { productionFinancePermissions, reimbursementFeatureEnabled } from '../lib/reimbursements/production-api.js';

/** 表名与 server.js:1081/1092/1152/1167/1176/2895-2897 的生产常量一致，运行时以切片取回的常量为准。 */
export const PORTAL_ME_TABLES = Object.freeze({
  project: '活动项目表',
  session: '活动场次表',
  registration: '活动报名表',
  submission: '宣传投稿表',
  enrollment: '温暖连接参加表',
  blessing: '温暖连接投稿表',
  library: '温暖祝福库表',
  delivery: '温暖祝福投递表',
  report: '温暖祝福举报表',
});

/** 与晨读切片同一位本人（preview-morning-fixtures.mjs ROSTER），两个 tab 的身份才对得上。 */
export const PORTAL_ME_PREVIEW_MEMBER = 'preview-member';
export const PORTAL_ME_PREVIEW_STRANGER = 'synthetic-me-other';
export const PORTAL_ME_MEMBER_ACCOUNT_ID = 'synthetic-me-member';
export const PORTAL_ME_MEMBER_STUDENT_ID = '999996001';

/**
 * 合成账号目录（生产 accountsByUsername 的等价物）。accountId 与登录名刻意不同，
 * 这样 businessAccountRef 的查表分支真的被走到，而不是退化成恒等映射。
 * 学号避开 999995xxx / 999996001-017 / 999997xxx 三段已被兄弟切片占用的号。
 */
const ACCOUNTS = new Map([
  [PORTAL_ME_PREVIEW_MEMBER, {
    accountId: PORTAL_ME_MEMBER_ACCOUNT_ID, username: PORTAL_ME_PREVIEW_MEMBER,
    realName: '合成同学·本人', label: '合成同学·本人', studentId: PORTAL_ME_MEMBER_STUDENT_ID,
    email: 'preview-member@example.test', campus: '仙林', role: 'member', permissions: [],
  }],
  ['preview-admin', {
    accountId: 'synthetic-me-admin', username: 'preview-admin',
    realName: '合成管理员·值班', label: '合成管理员·值班', studentId: '999996002',
    email: 'preview-admin@example.test', campus: '鼓楼', role: 'platform_admin', permissions: [],
  }],
  [PORTAL_ME_PREVIEW_STRANGER, {
    accountId: 'synthetic-me-other-id', username: PORTAL_ME_PREVIEW_STRANGER,
    realName: '合成同学·他人', label: '合成同学·他人', studentId: '999996031',
    email: 'synthetic-me-other@example.test', campus: '鼓楼', role: 'member', permissions: [],
  }],
]);

const DAY = 86_400_000;
const iso = (now, days) => new Date(now - days * DAY).toISOString();
const shanghaiDay = ms => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date(ms));

/** 与 preview-materials-agent-fixtures.mjs:218 同一手法：锚点缺失即抛，绝不静默降级成空列表。 */
function productionSlice(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start);
  if (start < 0 || end < start) throw new Error(`合成个人中心 fixture 缺少生产代码锚点：${startMarker}`);
  return source.slice(start, end).trim();
}

/** vm 里顶层 const/let 不会挂到沙箱上，必须显式取回再写进 box，后续切片才看得到。 */
function productionBindings(source, startMarker, endMarker, names, box) {
  const code = productionSlice(source, startMarker, endMarker);
  Object.assign(box, vm.runInNewContext(`${code}\n;({ ${names.join(', ')} });`, box));
}

function projectRows(now) {
  return [
    ['EVT-ME-PREVIEW-01', '合成校园急救宣讲', '仙林', '合成仙林学生活动中心', '已结束', 5, 40],
    // 活动名刻意避开影像切片的「合成博爱青春集市」：两边都按 活动ID + 活动名称 合并，
    // 同名会让后构造的一方整行被跳过，报名就只能显示「未命名活动」。
    ['EVT-ME-PREVIEW-02', '合成博爱青春义卖集市', '鼓楼', '合成鼓楼社区广场', '已结束', 18, 60],
    ['EVT-ME-PREVIEW-03', '合成生命教育课堂', '仙林', '合成仙林教学楼 A101', '报名中', -4, 30],
  ].map(([id, name, campus, place, status, days, capacity], index) => ({
    _id: `synthetic-me-project-${index + 1}`, 活动ID: id, 活动名称: name, 活动类型: '志愿服务',
    活动简介: '合成活动简介：仅用于界面测试，不是真实活动。', 校区: campus, 地点: place,
    报名开始: iso(now, days + 15), 报名截止: iso(now, days + 2), 活动开始: iso(now, days), 活动结束: iso(now, days),
    容量: capacity, 负责人: 'preview-admin', 状态: status, 公开范围: '全会', 中心: '合成中心',
  }));
}

function sessionRows(now) {
  return [
    ['SES-ME-PREVIEW-01', 'EVT-ME-PREVIEW-01', '合成仙林学生活动中心', 5],
    ['SES-ME-PREVIEW-02', 'EVT-ME-PREVIEW-03', '合成仙林教学楼 A101', -4],
  ].map(([id, projectId, place, days], index) => ({
    _id: `synthetic-me-session-${index + 1}`, 场次ID: id, 活动ID: projectId,
    开始时间: iso(now, days), 结束时间: iso(now, days), 地点: place, 容量: 30,
    签到开放: 'true', 签到方式: '扫码', 状态: '已结束',
  }));
}

function registrationRows(now) {
  const seed = [
    ['REG-ME-PREVIEW-01', 'EVT-ME-PREVIEW-01', 'SES-ME-PREVIEW-01', PORTAL_ME_MEMBER_ACCOUNT_ID, '已签到', 0, 6, 5, ''],
    ['REG-ME-PREVIEW-02', 'EVT-ME-PREVIEW-02', '', PORTAL_ME_PREVIEW_MEMBER, '已取消', 0, 20, '', 18],
    ['REG-ME-PREVIEW-03', 'EVT-ME-PREVIEW-03', 'SES-ME-PREVIEW-02', PORTAL_ME_MEMBER_ACCOUNT_ID, '候补', 2, 2, '', ''],
    ['REG-ME-PREVIEW-X1', 'EVT-ME-PREVIEW-01', 'SES-ME-PREVIEW-01', PORTAL_ME_PREVIEW_STRANGER, '已确认', 0, 7, '', ''],
    ['REG-ME-PREVIEW-X2', 'EVT-ME-PREVIEW-03', 'SES-ME-PREVIEW-02', 'synthetic-me-other-id', '候补', 1, 1, '', ''],
  ];
  return seed.map(([id, projectId, sessionId, ref, status, waitlist, submitted, checkedIn, cancelled], index) => ({
    _id: `synthetic-me-registration-${index + 1}`, 报名ID: id, 活动ID: projectId, 场次ID: sessionId,
    参与者引用: ref, 显示姓名: '合成同学', 南大邮箱: `${ref}@example.test`, 校区: '仙林',
    报名答案: '{"note":"合成备注：仅用于界面测试。"}', 同意版本: 'v1', 报名状态: status, 候补序号: String(waitlist),
    签到码摘要: '', 提交时间: iso(now, submitted),
    取消时间: cancelled === '' ? '' : iso(now, cancelled), 签到时间: checkedIn === '' ? '' : iso(now, checkedIn),
  }));
}

function submissionRows(now) {
  return [
    {
      _id: 'synthetic-me-submission-1', 投稿ID: 'SUB-ME-PREVIEW-01', 来源: '公众投稿', 项目ID: '',
      类别: '文字稿件', 推文类别: '活动回顾', 发布形式: '大推文', 标题: '合成推文·校园急救宣讲回顾',
      正文: '合成正文：本篇回顾合成校园急救宣讲的流程与现场反馈，全部文字仅用于界面测试。',
      附件引用: '["ATT-ME-PREVIEW-01","ATT-ME-PREVIEW-02"]', 投稿人引用: PORTAL_ME_PREVIEW_MEMBER,
      联系人: '合成同学·本人', 学号: PORTAL_ME_MEMBER_STUDENT_ID, 联系邮箱: 'preview-member@example.test',
      对外署名: '合成同学·本人', 公开范围: '全会', 原创确认: '是', 肖像授权: '已确认', 同意版本: 'v3',
      审核状态: '已通过', 审核意见: '', 审核人: 'preview-admin', 审核层级: '2', 审核轨迹: '[]', 美编人: '',
      提交时间: iso(now, 8), 审核时间: iso(now, 7),
    },
    {
      _id: 'synthetic-me-submission-2', 投稿ID: 'SUB-ME-PREVIEW-02', 来源: '公众投稿', 项目ID: '',
      类别: '文创设计', 文创类别: '徽章', 标题: '合成文创·红十字徽章贴纸',
      正文: '合成正文：徽章贴纸二稿，线稿与上色稿为合成示例，不是真实参赛稿。',
      附件引用: '[]', 投稿人引用: PORTAL_ME_MEMBER_ACCOUNT_ID, 联系人: '合成同学·本人',
      学号: PORTAL_ME_MEMBER_STUDENT_ID, 联系邮箱: 'preview-member@example.test', 对外署名: '合成笔名·南舟',
      公开范围: '全会', 原创确认: '是', 肖像授权: '未涉及', 同意版本: 'v3',
      审核状态: '需修改', 审核意见: '合成退回意见：请补充配色说明。', 审核人: 'preview-admin', 审核层级: '1',
      审核轨迹: '[]', 美编人: '', 提交时间: iso(now, 3), 审核时间: iso(now, 2),
    },
    {
      // 非「公众投稿」来源：readPublicSubmissions 的来源过滤必须把它挡在「我的投稿」之外。
      _id: 'synthetic-me-submission-3', 投稿ID: 'SUB-ME-PREVIEW-03', 来源: '历史导入', 项目ID: '',
      类别: '文字稿件', 标题: '合成历史导入稿·不应出现在我的投稿', 正文: '合成正文：历史导入行。',
      附件引用: '[]', 投稿人引用: PORTAL_ME_PREVIEW_MEMBER, 联系人: '合成同学·本人',
      学号: PORTAL_ME_MEMBER_STUDENT_ID, 对外署名: '合成同学·本人', 审核状态: '已通过',
      审核意见: '', 审核人: 'preview-admin', 提交时间: iso(now, 1), 审核时间: iso(now, 1),
    },
    {
      _id: 'synthetic-me-submission-4', 投稿ID: 'SUB-ME-PREVIEW-X1', 来源: '公众投稿', 项目ID: '',
      类别: '文字稿件', 推文类别: '活动预热', 发布形式: '大推文', 标题: '合成推文·他人稿件',
      正文: '合成正文：他人投稿，用于验证归属过滤。', 附件引用: '[]', 投稿人引用: PORTAL_ME_PREVIEW_STRANGER,
      联系人: '合成同学·他人', 学号: '999996031', 联系邮箱: 'synthetic-me-other@example.test',
      对外署名: '合成同学·他人', 公开范围: '全会', 原创确认: '是', 肖像授权: '已确认', 同意版本: 'v3',
      审核状态: '待审核', 审核意见: '', 审核人: '', 审核层级: '0', 审核轨迹: '[]', 美编人: '',
      提交时间: iso(now, 4), 审核时间: '',
    },
  ];
}

function enrollmentRows(now) {
  const seed = [
    ['WARM-ME-PREVIEW-01', PORTAL_ME_MEMBER_ACCOUNT_ID, 'birthday', 'weekly', '已确认', '仙林', '03-12', '合成昵称·本人', 'preview-member@example.test', 12],
    ['WARM-ME-PREVIEW-02', PORTAL_ME_PREVIEW_MEMBER, 'morning', 'once', '待人工确认', '仙林', '03-12', '合成昵称·本人', 'preview-member@example.test', 4],
    ['WARM-ME-PREVIEW-X1', PORTAL_ME_PREVIEW_STRANGER, 'birthday', 'once', '已确认', '鼓楼', '07-04', '合成昵称·他人', 'synthetic-me-other@example.test', 16],
    ['WARM-ME-PREVIEW-X2', 'synthetic-me-other-id', 'birthday', 'weekly', '已确认', '鼓楼', '07-04', '合成昵称·他人', 'synthetic-me-other@example.test', 15],
  ];
  return seed.map(([id, ref, program, frequency, status, campus, birthday, nickname, email, days], index) => ({
    _id: `synthetic-me-enrollment-${index + 1}`, 登记ID: id, 来源: '公众端', 项目: program, 频率: frequency,
    昵称: nickname, 参与者标识: ref, 邮箱: email, 校区: campus, 生日月日: birthday, 生日历法: 'solar',
    备注: '合成备注：仅用于界面测试。', 内容模式: 'reviewed', 状态: status, 同意版本: 'v3', 提交时间: iso(now, days),
    处理人: status === '待人工确认' ? '' : 'preview-admin', 处理时间: status === '待人工确认' ? '' : iso(now, days - 1),
  }));
}

const BLESSING_CONTENT = {
  'CARE-ME-PREVIEW-01': '合成祝福：愿你在仙林的每个清晨都被温柔对待，实验顺利、论文早成，也记得按时吃饭、早点休息。这段文字仅用于界面测试，不是真实祝福。',
  'CARE-ME-PREVIEW-02': '合成祝福：生日快乐，愿你被这个世界温柔以待。',
  'CARE-ME-PREVIEW-03': '合成祝福：这一版语气偏冷，请改得更温暖一些。',
  'CARE-ME-PREVIEW-04': '合成祝福：给挚友的一句话，谢谢你一直以来的陪伴。',
  'CARE-ME-PREVIEW-05': '合成祝福：含联系方式，直接拒绝。',
  'CARE-ME-PREVIEW-X1': '合成祝福：陌生人写给你的一句话，愿你今天也顺利。',
  'CARE-ME-PREVIEW-X2': '合成祝福：来自祝福仓库的一条问候，愿你平安喜乐。',
};

function blessingRows(now) {
  const seed = [
    ['CARE-ME-PREVIEW-01', PORTAL_ME_PREVIEW_MEMBER, '随机匹配', '待审核', 1, ''],
    ['CARE-ME-PREVIEW-02', PORTAL_ME_PREVIEW_MEMBER, '祝福仓库', '已通过', 9, ''],
    ['CARE-ME-PREVIEW-03', PORTAL_ME_PREVIEW_MEMBER, '随机匹配', '需修改', 6, '合成退回意见：请让语气更温暖。'],
    ['CARE-ME-PREVIEW-04', PORTAL_ME_PREVIEW_MEMBER, '写给挚友', '已通过', 5, ''],
    ['CARE-ME-PREVIEW-05', PORTAL_ME_PREVIEW_MEMBER, '祝福仓库', '已拒绝', 11, '合成拒绝理由：含个人联系方式。'],
    ['CARE-ME-PREVIEW-X1', PORTAL_ME_PREVIEW_STRANGER, '随机匹配', '已通过', 14, ''],
    ['CARE-ME-PREVIEW-X2', PORTAL_ME_PREVIEW_STRANGER, '祝福仓库', '已通过', 17, ''],
  ];
  return seed.map(([id, ref, delivery, status, days, note], index) => {
    const friend = delivery === '写给挚友';
    const member = ACCOUNTS.get(ref);
    return {
      _id: `synthetic-me-blessing-${index + 1}`, 投稿ID: id, 项目: 'birthday', 内容: BLESSING_CONTENT[id], 语气: '温暖',
      提交人: ref, 署名昵称: member.realName.replace('合成同学', '合成昵称'), 投递方式: delivery, 投递条件: '可投递',
      目标学号: '', 附件: '', 状态: status, 审核意见: note,
      审核人: status === '待审核' ? '' : 'preview-admin', 提交时间: iso(now, days),
      审核时间: status === '待审核' ? '' : iso(now, days - 1), 同意版本: 'v3', 学号: member.studentId,
      挚友昵称: friend ? '合成挚友·小蓝鲸' : '', 挚友邮箱: friend ? 'friend@example.test' : '',
      挚友生日: friend ? '09-18' : '', 挚友生日历法: friend ? 'solar' : '', 计划投递日期: friend ? '2030-09-18' : '',
    };
  });
}

function libraryRows(now) {
  const seed = [
    ['LIB-ME-PREVIEW-01', 'CARE-ME-PREVIEW-02', '祝福仓库', '在库', PORTAL_ME_PREVIEW_MEMBER, 8],
    ['LIB-ME-PREVIEW-02', 'CARE-ME-PREVIEW-04', '写给挚友', '在库', PORTAL_ME_PREVIEW_MEMBER, 4],
    ['LIB-ME-PREVIEW-03', 'CARE-ME-PREVIEW-X1', '一对一随机', '在库', PORTAL_ME_PREVIEW_STRANGER, 13],
    ['LIB-ME-PREVIEW-04', 'CARE-ME-PREVIEW-X2', '祝福仓库', '已撤下', PORTAL_ME_PREVIEW_STRANGER, 16],
  ];
  return seed.map(([id, submissionId, category, status, ref, days], index) => ({
    _id: `synthetic-me-library-${index + 1}`, 入库ID: id, 投稿ID: submissionId, 分类: category, 状态: status,
    项目: 'birthday', 内容: BLESSING_CONTENT[submissionId], 署名昵称: ACCOUNTS.get(ref).realName.replace('合成同学', '合成昵称'),
    来源投稿人: ref, 目标学号: '', 审核人: 'preview-admin', 入库时间: iso(now, days), 更新时间: iso(now, days),
    // 温暖控制台切片按 祝福ID / 提交人 投影（preview-community-fixtures.mjs:230），
    // 同一行带上两套列名，两个界面才不会各看到一半空白。
    祝福ID: id, 提交人: ref,
  }));
}

function deliveryRows(now) {
  const seed = [
    ['DLV-ME-PREVIEW-01', 'CARE-ME-PREVIEW-X1', PORTAL_ME_MEMBER_STUDENT_ID, PORTAL_ME_MEMBER_ACCOUNT_ID, '一对一随机', '已投递', '已发送', 2],
    ['DLV-ME-PREVIEW-02', 'CARE-ME-PREVIEW-X2', PORTAL_ME_MEMBER_STUDENT_ID, PORTAL_ME_PREVIEW_MEMBER, '祝福仓库', '已投递', '已发送', 1],
    // 同一份祝福的历史投递：收件列表按 submissionId 去重后只应保留最近一次。
    ['DLV-ME-PREVIEW-03', 'CARE-ME-PREVIEW-X1', PORTAL_ME_MEMBER_STUDENT_ID, PORTAL_ME_MEMBER_ACCOUNT_ID, '一对一随机', '已投递', '已发送', 10],
    ['DLV-ME-PREVIEW-04', 'CARE-ME-PREVIEW-04', '', '', '写给挚友', '', '已发送', 4],
    ['DLV-ME-PREVIEW-05', 'CARE-ME-PREVIEW-X1', PORTAL_ME_MEMBER_STUDENT_ID, PORTAL_ME_MEMBER_ACCOUNT_ID, '一对一随机', '待投递', '待发送', ''],
    ['DLV-ME-PREVIEW-X1', 'CARE-ME-PREVIEW-02', '999996031', 'synthetic-me-other-id', '祝福仓库', '已投递', '已发送', 7],
  ];
  return seed.map(([id, submissionId, studentId, ref, source, siteStatus, mailStatus, days], index) => ({
    _id: `synthetic-me-delivery-${index + 1}`, 投递ID: id, 投稿ID: submissionId, 收件人学号: studentId,
    收件人标识: ref, 触发日期: days === '' ? '' : shanghaiDay(now - days * DAY), 来源: source,
    邮件状态: mailStatus, 站内状态: siteStatus, 投递时间: days === '' ? '' : iso(now, days), 失败原因: '',
  }));
}

function reportRows(now) {
  const seed = [
    ['RPT-ME-PREVIEW-01', 'CARE-ME-PREVIEW-X1', PORTAL_ME_MEMBER_ACCOUNT_ID, PORTAL_ME_PREVIEW_MEMBER, PORTAL_ME_MEMBER_STUDENT_ID, '待处理', '合成举报理由：内容疑似广告。', '', 1, ''],
    ['RPT-ME-PREVIEW-02', 'CARE-ME-PREVIEW-X2', PORTAL_ME_MEMBER_ACCOUNT_ID, PORTAL_ME_PREVIEW_MEMBER, PORTAL_ME_MEMBER_STUDENT_ID, '已处理', '合成举报理由：含个人联系方式。', '合成处理意见：已撤下该祝福并提醒作者。', 0, 0],
    ['RPT-ME-PREVIEW-X1', 'CARE-ME-PREVIEW-02', 'synthetic-me-other-id', PORTAL_ME_PREVIEW_STRANGER, '999996031', '待处理', '合成举报理由：署名让人不适。', '', 3, ''],
  ];
  return seed.map(([id, submissionId, ref, username, studentId, status, reason, note, days, handled], index) => ({
    _id: `synthetic-me-report-${index + 1}`, 举报ID: id, 投稿ID: submissionId, 举报人标识: ref,
    原因: reason, 状态: status, 处理人: status === '待处理' ? '' : 'preview-admin', 处理意见: note,
    处理时间: handled === '' ? '' : iso(now, handled), 举报人确认时间: handled === '' ? '' : iso(now, handled),
    提交时间: iso(now, days),
    // 同上：温暖控制台按 理由 / 举报人 / 举报人学号 / 确认时间 投影（preview-community-fixtures.mjs:245-251）。
    理由: reason, 举报人: username, 举报人学号: studentId, 确认时间: handled === '' ? '' : iso(now, handled),
  }));
}

/**
 * 依赖：base、rows、getSession、json（与兄弟切片同一份宿主 ctx）。
 * 可选：now（毫秒时间戳，默认 Date.now()，给探针钉住相对日期用）。
 * 会员端只读，不消费 hasScope / readJson / requireCsrf / audit；未登录由 requirePortalSession 回 401。
 *
 * 工厂是 async：要 await readFile('../server.js') 才能切出生产代码，宿主必须 await。
 */
export async function createPortalMePreview(deps) {
  const { base, rows, getSession, json } = deps;
  const now = Number.isFinite(deps.now) ? deps.now : Date.now();
  const serverSource = (await readFile(new URL('../server.js', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');

  const client = { ...base };
  const box = {
    // 真实 lib helper 直接复用，不在沙箱里重写翻页 / 内建查询 / 展示读 / 附件解析 / 权限。
    readCommunityRows, readPagedRows, displayRead, readPortalMemberRows, assertCompleteRows, parseAttachmentRefs,
    normalizePermissions, productionFinancePermissions, reimbursementFeatureEnabled, friendDeliveryDate,
    accountsByUsername: ACCOUNTS,
    client,
    getBase: async () => client,
    json,
    // 生产 requirePortalSession 自己写 401（server.js:4286-4293）；预览宿主的
    // requirePortalSession 只返回 null，这里必须补上响应，否则请求会挂住。
    requirePortalSession: (_req, res) => {
      const session = getSession();
      if (session) return session;
      json(res, 401, { ok: false, code: 'login_required', message: '该操作需要先登录活动平台。' });
      return null;
    },
    // 合成账号不带头像键，真实 avatarService 会在 .write-state 落盘，这里只保留「无头像」这一分支。
    avatarService: { key: () => null },
    reimbursementConfig: {},
    currentFinanceBindings: () => ({}),
    currentAdditionalFinalReviewers: () => ({}),
    // 只给生产代码一个空 env：warmthStateMaxRows / listAllRows 因此走生产默认值，
    // 宿主的进程环境不会漏进沙箱。
    process: { env: {} },
  };

  const chunks = [
    ['const roleDefinitions = {', '/** Password complexity applies', ['roleDefinitions', 'consoleRoles']],
    ["const eventProjectTable = '活动项目表';", '/**\n * Tables whose rows are owned by a business state machine', ['eventProjectTable', 'eventSessionTable', 'eventRegistrationTable']],
    ["const outreachSubmissionTable = '宣传投稿表';", 'const outreachTaskTable = ', ['outreachSubmissionTable']],
    ['const communityEnrollmentTable = ', 'function accountByBusinessRef(ref) {', ['communityEnrollmentTable', 'communitySubmissionTable', 'publicSubmissionSource', 'portalEnrollmentSource', 'submissionStatusPending', 'submissionStatusApproved', 'submissionStatusReturned', 'submissionStatusRejected', 'enrollmentStatusConfirmed']],
    ['function accountByBusinessRef(ref) {', '/** 业务表行（报名/候补/物资）', ['accountByBusinessRef']],
    ['const WARMTH_SUBMISSION_LIMIT = 3;', 'async function readWarmthBlessings(', ['WARMTH_SUBMISSION_LIMIT', 'WARMTH_DELIVERY_KEYS', 'blessingLibraryTable', 'blessingDeliveryTable', 'blessingReportTable', 'DELIVERY_SITE_DONE', 'LIBRARY_STATUS_ACTIVE', 'LIBRARY_STATUS_WITHDRAWN', 'LIBRARY_CATEGORY_RANDOM', 'LIBRARY_CATEGORY_SENT', 'LIBRARY_CATEGORY_OFFLINE', 'REPORT_STATUS_PENDING', 'warmthStateMaxRows']],
    ['async function readWarmthBlessings(', 'async function readBlessingLibrary(', ['readWarmthBlessings']],
    ['async function readBlessingLibrary(', 'async function ingestApprovedBlessing(', ['readBlessingLibrary']],
    ['async function readWarmthReports(', 'function pickRandom(', ['readWarmthReports']],
    ['async function readWarmthDeliveries(', '/** 服务端所在时区无关的', ['readWarmthDeliveries']],
    ['function shanghaiOriginLabel(', '/** Asia/Shanghai 的年份', ['shanghaiOriginLabel']],
    ['function reviewDecisionFromStatus(', 'function statusFromReviewDecision(', ['reviewDecisionFromStatus']],
    ['async function listAllRows(', 'async function loadAllRows(', ['listAllRows', 'rowsReadMs']],
    ['async function loadAllRows(', 'function readMeta(rows) {', ['loadAllRows']],
    ['function reviewFromRow(row) {', 'function stateRows(client, tableName, maxRows = 5000) {', ['reviewFromRow']],
    ['function stateRows(client, tableName, maxRows = 5000) {', '/** Newest first.', ['stateRows', 'warmthRows', 'scopedWarmthRows']],
    ['function byDateDesc(field) {', 'function auditIdentityRef(', ['byDateDesc']],
    ['async function readOutreachSubmissionRows(client) {', '/**\n * 投稿附件全表', ['readOutreachSubmissionRows']],
    ['async function readPublicSubmissions(', 'function publicSubmissionRow(submission) {', ['readPublicSubmissions']],
    ['async function readEnrollmentRows(client, filter = null) {', '/** Console opt-ins', ['readEnrollmentRows']],
    ['async function readWarmthInterests(client, filter = null) {', '/** Confirmed participants', ['readWarmthInterests']],
    ['function toFiniteNumber(value) {', 'function shanghaiDay(', ['toFiniteNumber']],
    ['async function safeRows(client, tableName, maxRows = 5000) {', '/**\n * Collects the legacy content sources', ['safeRows']],
    ['function sanitizeAvatarKey(value) {', 'async function persistedAvatarUrl(account) {', ['sanitizeAvatarKey', 'avatarUrl']],
    ['function businessAccountRef(session) {', 'async function eventSessionPayload(session){', ['businessAccountRef', 'ownsBusinessRef', 'sessionPayload']],
  ];
  for (const [start, end, names] of chunks) productionBindings(serverSource, start, end, names, box);

  // portalRoutes 的开头（登录守卫 + getBase）与 /me 分支拼起来就是一个完整的生产函数，
  // 结尾的 404 与右花括号都是生产自己的，未登录 / 非 GET 的行为因此不需要另写。
  const portalMeRoute = vm.runInNewContext(`(${productionSlice(serverSource, 'async function portalRoutes(req, res, url) {', '// ---- v3 第 3/12 项：笔名绑定')}\n\n  ${productionSlice(serverSource, "if (req.method === 'GET' && url.pathname === '/api/portal/me') {", '/**\n * Wiring for the two development workstreams')})`, box);
  // 三条祝福 GET 在生产里是连续的，一次切出即可；client 由 publicRoutes 开头提供。
  const blessingsRoute = vm.runInNewContext(`(async function (req, res, url) {\n  const client = await getBase();\n${productionSlice(serverSource, "if (req.method === 'GET' && url.pathname === '/api/public/warmth/blessings/mine') {", 'const warmthBlessingReport = url.pathname.match')}\n})`, box);

  const tables = {
    project: box.eventProjectTable, session: box.eventSessionTable, registration: box.eventRegistrationTable,
    submission: box.outreachSubmissionTable, enrollment: box.communityEnrollmentTable, blessing: box.communitySubmissionTable,
    library: box.blessingLibraryTable, delivery: box.blessingDeliveryTable, report: box.blessingReportTable,
  };
  // 宿主 base.listRows 对未建表直接抛错，读到的每张表都必须先存在。
  for (const name of Object.values(tables)) if (!rows[name]) rows[name] = [];

  const seeds = [
    [tables.project, projectRows(now), ['活动ID', '活动名称']],
    [tables.session, sessionRows(now), ['场次ID']],
    [tables.registration, registrationRows(now), ['报名ID']],
    [tables.submission, submissionRows(now), ['投稿ID']],
    [tables.enrollment, enrollmentRows(now), ['登记ID']],
    [tables.blessing, blessingRows(now), ['投稿ID']],
    [tables.library, libraryRows(now), ['投稿ID']],
    [tables.delivery, deliveryRows(now), ['投递ID']],
    [tables.report, reportRows(now), ['举报ID']],
  ];

  /** 按业务键合并：兄弟切片已写入的行保留，只补自己缺的那几条。 */
  function merge(table, seed, keys) {
    const list = rows[table] || (rows[table] = []);
    const present = keys.map(key => new Set(list.map(row => String(row[key] || '')).filter(Boolean)));
    for (const row of seed) {
      if (keys.some((key, index) => present[index].has(String(row[key] || '')))) continue;
      list.push(row);
      keys.forEach((key, index) => {
        const value = String(row[key] || '');
        if (value) present[index].add(value);
      });
    }
  }

  /**
   * 构造时播一次；每次命中再补齐一次。温暖 / 宣传 / 影像三个切片都是整表赋值
   * （rows[COMMUNITY_TABLES.enrollment] = enrollmentRows(now) 等），若它们在本模块之后构造
   * 就会覆盖掉本人行，请求前补齐让任意构造顺序都拿到同一份数据。
   */
  function ensureSeeded() {
    for (const [table, seed, keys] of seeds) merge(table, seed, keys);
  }
  ensureSeeded();

  const owns = pathname => pathname === '/api/portal/me'
    || pathname === '/api/public/warmth/blessings/mine'
    || pathname === '/api/public/warmth/blessings/delivered'
    || pathname === '/api/public/warmth/blessings/sent';

  async function handle(req, res, url) {
    const path = url.pathname;
    if (!owns(path)) return false;
    ensureSeeded();
    if (path === '/api/portal/me') {
      await portalMeRoute(req, res, url);
      return true;
    }
    // 举报 / 确认等写路径不认领，交回宿主 404。
    if (req.method !== 'GET') return false;
    await blessingsRoute(req, res, url);
    return true;
  }

  return { handle, owns };
}
