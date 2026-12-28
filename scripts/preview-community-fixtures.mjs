/**
 * 社区域（/console/community 生日祝福分支 + legacy 参加登记）的合成 fixture 与路由。
 *
 * 只在 `PREVIEW_CONSOLE_PHASE4C=1` 时由 preview-workflow.mjs 挂载。
 * **默认关闭时 `/api/public/warmth/capabilities` 仍然 404**，社区页保持 legacy 分支——
 * 这一点是刻意的：另一个切片正在移植 legacy，不能因为本模块存在就被翻到 birthday 分支。
 *
 * 形状来源：web/CONSOLE_COMMUNITY_SPEC.md §1.3（门控）、§3.1 端点清单、§3.2 响应形状，
 * 以及 server.js:6727-6960 的 legacy / birthday 两套投影（状态词表逐字一致）。
 * capabilities 复用生产工厂 lib/community/capabilities.js + inspectBirthdaySchema，
 * 元数据由 lib/production-schema.js 的 STATE_SCHEMA 合成，不连 NJUTable、不读 .env。
 *
 * 派发矩阵探针（§9 A1）可直接用查询参数造态，无需 Playwright route-fulfill：
 *   ?birthday=0 / ?ready=0 / ?morning=1 / ?fail=1 / ?delay=9000
 */
import { createWarmthCapabilities } from '../lib/community/capabilities.js';
import { BIRTHDAY_TABLE_NAMES } from '../lib/community/birthday-rollout.js';
import { STATE_SCHEMA } from '../lib/production-schema.js';

export const COMMUNITY_TABLES = Object.freeze({
  enrollment: '温暖连接参加表',
  submission: '温暖连接投稿表',
  library: '温暖祝福库表',
  delivery: '温暖祝福投递表',
  report: '温暖祝福举报表',
  blacklist: '温暖连接黑名单表',
  lock: '温暖连接操作锁表',
});
const PORTAL_SOURCE = '公众端';
const CONSOLE_SOURCE = '控制台';
const STATUS = Object.freeze({ pending: '待人工确认', confirmed: '已确认', withdrawn: '已退出', kicked: '已踢出' });
const SUBMISSION = Object.freeze({ pending: '待审核', approved: '已通过', returned: '需修改', rejected: '已拒绝' });
const VIEW_STATUSES = Object.freeze({ active: [SUBMISSION.pending], revision: [SUBMISSION.returned], approved: [SUBMISSION.approved], rejected: [SUBMISSION.rejected] });
const REPORT = Object.freeze({ pending: '待处理', handled: '已处理', dismissed: '已驳回' });
const BLACKLIST = Object.freeze({ active: '生效', released: '已解除' });
const LIBRARY = Object.freeze({ active: '在库', withdrawn: '已撤下', deleted: '作者已删除' });
const CATEGORY = Object.freeze({ repository: '祝福仓库', random: '一对一随机', sent: '一对一已发过的', friend: '写给挚友', offline: '已下线的' });
const DELIVERY_LABELS = Object.freeze({ random: '随机匹配', repository: '祝福仓库', friend: '写给挚友' });
const DAY = 86_400_000;
const iso = (now, days) => new Date(now - days * DAY).toISOString();
const emptyVariant = url => url.searchParams.get('empty') === '1' || url.searchParams.get('queue') === 'empty';

/** 合成成员名册：全部是合成身份，不是真人。 */
const MEMBERS = Object.freeze([
  { accountId: 'synthetic-warmth-1', username: 'synthetic-warmth-1', realName: '合成祝福同学甲', studentId: '999997001', email: '999997001@smail.nju.edu.cn', department: '合成文学院', grade: '2029级', gender: '女', memberCode: 'SYN-0001', campus: '仙林', birthdayMonthDay: '03-12', birthdayCalendar: 'solar' },
  { accountId: 'synthetic-warmth-2', username: 'synthetic-warmth-2', realName: '合成祝福同学乙', studentId: '999997002', email: '999997002@smail.nju.edu.cn', department: '合成医学院', grade: '2030级', gender: '男', memberCode: 'SYN-0002', campus: '鼓楼', birthdayMonthDay: '11-03', birthdayCalendar: 'solar' },
  { accountId: 'synthetic-warmth-3', username: 'synthetic-warmth-3', realName: '合成祝福同学丙', studentId: '999997003', email: '999997003@smail.nju.edu.cn', department: '合成商学院', grade: '2028级', gender: '女', memberCode: 'SYN-0003', campus: '苏州', birthdayMonthDay: '07-21', birthdayCalendar: 'lunar' },
  { accountId: 'synthetic-warmth-4', username: 'synthetic-warmth-4', realName: '合成祝福同学丁', studentId: '999997004', email: '999997004@smail.nju.edu.cn', department: '合成物理学院', grade: '2030级', gender: '男', memberCode: 'SYN-0004', campus: '仙林', birthdayMonthDay: '', birthdayCalendar: 'solar' },
  { accountId: 'synthetic-warmth-5', username: 'synthetic-warmth-5', realName: '合成祝福同学戊', studentId: '999997005', email: '999997005@smail.nju.edu.cn', department: '合成外国语学院', grade: '2029级', gender: '女', memberCode: 'SYN-0005', campus: '仙林', birthdayMonthDay: '01-30', birthdayCalendar: 'solar' },
  { accountId: 'synthetic-warmth-6', username: 'synthetic-warmth-6', realName: '合成祝福同学己', studentId: '999997006', email: '999997006@smail.nju.edu.cn', department: '合成化学学院', grade: '2027级', gender: '男', memberCode: 'SYN-0006', campus: '鼓楼', birthdayMonthDay: '05-06', birthdayCalendar: 'solar' },
]);
const memberByRef = ref => {
  const key = String(ref || '').trim();
  if (!key) return null;
  return MEMBERS.find(member => [member.accountId, member.username, member.studentId, member.memberCode].includes(key)) || null;
};

function enrollmentRows(now) {
  const seed = [
    ['WARM-PREVIEW-01', 'synthetic-warmth-1', 'birthday', 'weekly', STATUS.confirmed, 12],
    ['WARM-PREVIEW-02', 'synthetic-warmth-2', 'birthday', 'once', STATUS.confirmed, 10],
    ['WARM-PREVIEW-03', 'synthetic-warmth-3', 'birthday', 'weekly', STATUS.pending, 3],
    ['WARM-PREVIEW-04', 'synthetic-warmth-4', 'birthday', 'weekly', STATUS.withdrawn, 20],
    ['WARM-PREVIEW-05', 'synthetic-warmth-5', 'birthday', 'once', STATUS.kicked, 18],
    ['WARM-PREVIEW-06', 'synthetic-warmth-6', 'morning', 'weekly', STATUS.confirmed, 8],
  ];
  return seed.map(([id, ref, program, frequency, status, days], index) => {
    const member = memberByRef(ref);
    return {
      _id: `synthetic-enrollment-${index + 1}`, 登记ID: id, 来源: PORTAL_SOURCE, 项目: program, 频率: frequency,
      昵称: `合成昵称·${member.realName.slice(-1)}`, 参与者标识: ref, 邮箱: member.email, 校区: member.campus,
      生日月日: member.birthdayMonthDay, 生日历法: member.birthdayCalendar, 备注: '合成备注：仅用于界面测试。',
      内容模式: 'reviewed', 状态: status, 同意版本: 'v3', 提交时间: iso(now, days),
      处理人: status === STATUS.pending ? '' : 'preview-admin', 处理时间: status === STATUS.pending ? '' : iso(now, days - 1),
    };
  });
}

function submissionRows(now) {
  const seed = [
    ['CARE-PREVIEW-01', 'synthetic-warmth-1', '随机匹配', SUBMISSION.pending, 1, '合成祝福：愿你在仙林的每个清晨都被温柔对待。'],
    ['CARE-PREVIEW-02', 'synthetic-warmth-2', '祝福仓库', SUBMISSION.pending, 2, '合成祝福：生日快乐，愿实验顺利、论文早成。'],
    ['CARE-PREVIEW-03', 'synthetic-warmth-3', '写给挚友', SUBMISSION.pending, 2, '合成祝福：给挚友的一句话，谢谢你一直以来的陪伴。'],
    ['CARE-PREVIEW-04', 'synthetic-warmth-1', '随机匹配', SUBMISSION.returned, 6, '合成祝福：这一版语气偏冷，请改得更温暖一些。'],
    ['CARE-PREVIEW-05', 'synthetic-warmth-2', '祝福仓库', SUBMISSION.approved, 9, '合成祝福：已通过的祝福，进入祝福仓库等待投递。'],
    ['CARE-PREVIEW-06', 'synthetic-warmth-6', '随机匹配', SUBMISSION.approved, 14, '合成祝福：已投递的一对一随机祝福。'],
    ['CARE-PREVIEW-07', 'synthetic-warmth-5', '祝福仓库', SUBMISSION.rejected, 11, '合成祝福：含联系方式，直接拒绝。'],
    ['CARE-PREVIEW-08', 'synthetic-warmth-4', '随机匹配', SUBMISSION.approved, 22, '合成祝福：作者已删除的历史祝福。'],
  ];
  return seed.map(([id, ref, delivery, status, days, content], index) => {
    const member = memberByRef(ref);
    const friend = delivery === '写给挚友';
    return {
      _id: `synthetic-community-submission-${index + 1}`, 投稿ID: id, 项目: 'birthday', 内容: content, 语气: '温暖',
      提交人: ref, 署名昵称: `合成昵称·${member.realName.slice(-1)}`, 投递方式: delivery, 投递条件: '可投递',
      目标学号: '', 附件: '', 状态: status,
      审核意见: status === SUBMISSION.returned ? '合成退回意见：请让语气更温暖。' : status === SUBMISSION.rejected ? '合成拒绝理由：含个人联系方式。' : '',
      审核人: status === SUBMISSION.pending ? '' : 'preview-admin',
      提交时间: iso(now, days), 审核时间: status === SUBMISSION.pending ? '' : iso(now, days - 1),
      同意版本: 'v3', 学号: member.studentId,
      挚友昵称: friend ? '合成挚友·小蓝鲸' : '', 挚友邮箱: friend ? 'friend@example.test' : '',
      挚友生日: friend ? '09-18' : '', 挚友生日历法: friend ? 'solar' : '', 计划投递日期: friend ? '2030-09-18' : '',
    };
  });
}

function libraryRows(now) {
  const seed = [
    ['LIB-PREVIEW-01', 'CARE-PREVIEW-05', CATEGORY.repository, LIBRARY.active, 'synthetic-warmth-2', 8],
    ['LIB-PREVIEW-02', 'CARE-PREVIEW-06', CATEGORY.sent, LIBRARY.active, 'synthetic-warmth-6', 13],
    ['LIB-PREVIEW-03', 'CARE-PREVIEW-01', CATEGORY.random, LIBRARY.active, 'synthetic-warmth-1', 1],
    ['LIB-PREVIEW-04', 'CARE-PREVIEW-03', CATEGORY.friend, LIBRARY.active, 'synthetic-warmth-3', 2],
    ['LIB-PREVIEW-05', 'CARE-PREVIEW-07', CATEGORY.offline, LIBRARY.withdrawn, 'synthetic-warmth-5', 10],
    ['LIB-PREVIEW-06', 'CARE-PREVIEW-08', CATEGORY.offline, LIBRARY.deleted, 'synthetic-warmth-4', 21],
  ];
  return seed.map(([id, submissionId, category, status, ref, days], index) => {
    const submission = submissionRows(now).find(row => row['投稿ID'] === submissionId);
    return {
      _id: `synthetic-library-${index + 1}`, 祝福ID: id, 投稿ID: submissionId, 分类: category, 状态: status,
      内容: submission?.['内容'] || '合成祝福内容', 署名昵称: submission?.['署名昵称'] || '合成昵称', 提交人: ref,
      入库时间: iso(now, days), 更新时间: iso(now, days),
    };
  });
}

function reportRows(now) {
  const seed = [
    ['RPT-PREVIEW-01', 'CARE-PREVIEW-05', REPORT.pending, '合成举报理由：内容疑似广告。', 2, ''],
    ['RPT-PREVIEW-02', 'CARE-PREVIEW-06', REPORT.pending, '合成举报理由：署名让人不适。', 1, ''],
    ['RPT-PREVIEW-03', 'CARE-PREVIEW-07', REPORT.handled, '合成举报理由：含联系方式。', 9, '合成处理意见：已撤下该祝福并提醒作者。'],
    ['RPT-PREVIEW-04', 'CARE-PREVIEW-08', REPORT.dismissed, '合成举报理由：重复内容。', 15, '合成处理意见：举报不成立，内容保留。'],
  ];
  return seed.map(([id, submissionId, status, reason, days, note], index) => ({
    _id: `synthetic-report-${index + 1}`, 举报ID: id, 投稿ID: submissionId, 理由: reason, 状态: status,
    举报人学号: '999997002', 举报人: 'synthetic-warmth-2', 处理意见: note,
    处理人: status === REPORT.pending ? '' : 'preview-admin', 处理时间: status === REPORT.pending ? '' : iso(now, days - 1),
    提交时间: iso(now, days), 确认时间: status === REPORT.pending ? '' : iso(now, days - 1),
  }));
}

function blacklistRows(now) {
  return [
    { _id: 'synthetic-blacklist-1', 黑名单ID: 'BL-PREVIEW-01', 参与者标识: 'synthetic-warmth-5', 学号: '999997005', 原因: '合成拉黑原因：多次发送含联系方式的内容。', 状态: BLACKLIST.active, 处理人: 'preview-admin', 创建时间: iso(now, 17), 解除时间: '' },
    { _id: 'synthetic-blacklist-2', 黑名单ID: 'BL-PREVIEW-02', 参与者标识: 'synthetic-warmth-4', 学号: '999997004', 原因: '合成拉黑原因：误操作，已解除。', 状态: BLACKLIST.released, 处理人: 'preview-admin', 创建时间: iso(now, 30), 解除时间: iso(now, 25) },
  ];
}

function deliveryRows(now) {
  return [{ _id: 'synthetic-delivery-1', 投递ID: 'DLV-PREVIEW-01', 投稿ID: 'CARE-PREVIEW-06', 收件人学号: '999997003', 站内状态: '已投递', 邮件状态: '已发送', 投递时间: iso(now, 12) }];
}

/** 合成元数据：7 张生日表全部按 STATE_SCHEMA 建齐、列类型 text → inspectBirthdaySchema().ready === true。 */
function birthdayMetadata() {
  const definitions = new Map(STATE_SCHEMA.map(table => [table.name, table]));
  return {
    tables: BIRTHDAY_TABLE_NAMES.map(name => ({
      name,
      _id: `synthetic-birthday-${name}`,
      columns: (definitions.get(name)?.columns || []).map(column => ({ name: column, type: 'text' })),
    })),
  };
}

export function createCommunityPreview(deps) {
  const { base, rows, getSession, hasScope, json, readJson, requireCsrf, audit } = deps;
  const now = Date.now();
  for (const table of Object.values(COMMUNITY_TABLES)) if (!rows[table]) rows[table] = [];
  rows[COMMUNITY_TABLES.enrollment] = enrollmentRows(now);
  rows[COMMUNITY_TABLES.submission] = submissionRows(now);
  rows[COMMUNITY_TABLES.library] = libraryRows(now);
  rows[COMMUNITY_TABLES.report] = reportRows(now);
  rows[COMMUNITY_TABLES.blacklist] = blacklistRows(now);
  rows[COMMUNITY_TABLES.delivery] = deliveryRows(now);
  rows[COMMUNITY_TABLES.lock] = [];
  let seq = 0;
  const nextId = prefix => `${prefix}-PREVIEW-${String(++seq).padStart(2, '0')}`;
  const enrollments = () => rows[COMMUNITY_TABLES.enrollment];
  const submissions = () => rows[COMMUNITY_TABLES.submission];
  const blacklist = () => rows[COMMUNITY_TABLES.blacklist];
  const reports = () => rows[COMMUNITY_TABLES.report];
  const library = () => rows[COMMUNITY_TABLES.library];
  const activeBlacklistFor = item => {
    const member = memberByRef(item.participantRef);
    const keys = [item.participantRef, item.studentId, member?.accountId, member?.username, member?.studentId].filter(Boolean).map(String);
    return blacklist().find(entry => entry['状态'] === BLACKLIST.active && (keys.includes(String(entry['参与者标识'] || '')) || (entry['学号'] && keys.includes(String(entry['学号']))))) || null;
  };
  const interestView = row => {
    const member = memberByRef(row['参与者标识']);
    const item = {
      id: String(row['登记ID'] || ''), program: String(row['项目'] || ''), frequency: String(row['频率'] || ''),
      nickname: String(row['昵称'] || ''), participantRef: String(row['参与者标识'] || ''),
      studentId: String(member?.studentId || row['学号'] || ''), email: String(row['邮箱'] || ''),
      campus: String(row['校区'] || ''), birthdayMonthDay: String(row['生日月日'] || ''),
      birthdayCalendar: String(row['生日历法'] || 'solar'), note: String(row['备注'] || ''),
      status: String(row['状态'] || ''), submittedAt: row['提交时间'] || null,
      handledBy: row['处理人'] || null, handledAt: row['处理时间'] || null,
    };
    const active = activeBlacklistFor(item);
    return {
      ...item,
      displayStatus: active || item.status === STATUS.kicked ? '已拉黑' : item.status === STATUS.withdrawn ? '已退出' : '正常',
      blacklisted: Boolean(active), kicked: item.status === STATUS.kicked, blacklistId: active?.['黑名单ID'] || '',
      realName: member?.realName || '', contactEmail: item.email, department: member?.department || '',
      grade: member?.grade || '', gender: member?.gender || '', memberCode: member?.memberCode || '',
    };
  };
  const portalInterests = () => enrollments().filter(row => String(row['来源'] || '') === PORTAL_SOURCE).map(interestView);
  const submissionView = row => {
    const status = String(row['状态'] || '');
    const pending = status === SUBMISSION.pending;
    const reviewNote = String(row['审核意见'] || '');
    return {
      id: String(row['投稿ID'] || ''), program: String(row['项目'] || ''), content: String(row['内容'] || ''),
      tone: String(row['语气'] || ''), actor: String(row['提交人'] || ''), nickname: String(row['署名昵称'] || ''),
      delivery: String(row['投递方式'] || ''), status, submittedAt: row['提交时间'] || null,
      friendNickname: String(row['挚友昵称'] || ''), friendBirthday: String(row['挚友生日'] || ''),
      friendBirthdayCalendar: String(row['挚友生日历法'] || ''), friendEmail: String(row['挚友邮箱'] || ''),
      scheduledDate: String(row['计划投递日期'] || ''), deliveryState: String(row['投递条件'] || '可投递'),
      reviewNote: pending ? '' : reviewNote, reviewedAt: pending ? null : row['审核时间'] || null,
      previousReviewNote: pending ? reviewNote : '', previousReviewedAt: pending ? row['审核时间'] || null : null,
      review: pending ? null : { decision: status === SUBMISSION.approved ? 'approve' : status === SUBMISSION.rejected ? 'reject' : 'return', note: reviewNote, reviewer: String(row['审核人'] || ''), reviewedAt: row['审核时间'] || null },
    };
  };
  const libraryView = row => {
    const status = String(row['状态'] || '');
    const raw = String(row['分类'] || '');
    const sent = rows[COMMUNITY_TABLES.delivery].some(entry => String(entry['投稿ID']) === String(row['投稿ID']) && String(entry['站内状态']) === '已投递');
    const category = status === LIBRARY.active ? (raw === CATEGORY.random && sent ? CATEGORY.sent : raw) : CATEGORY.offline;
    return {
      id: String(row['祝福ID'] || ''), submissionId: String(row['投稿ID'] || ''), category, content: String(row['内容'] || ''),
      nickname: String(row['署名昵称'] || ''), status, storedAt: row['入库时间'] || null,
      submitter: String(row['提交人'] || ''),
    };
  };
  const reportView = row => {
    const entry = library().find(item => String(item['投稿ID']) === String(row['投稿ID']));
    const submission = submissions().find(item => String(item['投稿ID']) === String(row['投稿ID']));
    const author = String(entry?.['提交人'] || submission?.['提交人'] || '');
    const authorReports = reports().filter(item => {
      const other = submissions().find(s => String(s['投稿ID']) === String(item['投稿ID']));
      return String(other?.['提交人'] || '') === author;
    }).length;
    return {
      id: String(row['举报ID'] || ''), submissionId: String(row['投稿ID'] || ''),
      content: String(entry?.['内容'] || submission?.['内容'] || ''), reason: String(row['理由'] || ''),
      reporterStudentId: String(row['举报人学号'] || ''), status: String(row['状态'] || ''),
      submittedAt: row['提交时间'] || null, nickname: String(entry?.['署名昵称'] || submission?.['署名昵称'] || ''),
      category: String(entry?.['分类'] || submission?.['投递方式'] || ''), author,
      authorRef: memberByRef(author)?.accountId || '', authorReportCount: authorReports,
      resolutionNote: String(row['处理意见'] || ''), handledBy: row['处理人'] || null,
      handledAt: row['处理时间'] || null, acknowledgedAt: row['确认时间'] || null,
      blessingStatus: String(entry?.['状态'] || submission?.['状态'] || ''),
    };
  };
  const guard = (req, res, { public: isPublic = false } = {}) => {
    const session = getSession();
    if (!isPublic) {
      if (!session) { json(res, 401, { ok: false, code: 'login_required', message: '请先登录管理平台。' }); return null; }
      if (!hasScope('community')) { json(res, 403, { ok: false, code: 'permission_denied', requiredScope: 'community', message: '当前账号没有该模块权限。' }); return null; }
    }
    if (!['GET', 'HEAD'].includes(req.method) && !requireCsrf(req, res)) return null;
    return session || { username: 'synthetic-portal', role: 'member' };
  };
  const capabilities = createWarmthCapabilities({
    getBase: async () => ({ ...base, getMetadata: async () => birthdayMetadata() }),
    birthday: { enabled: true, automaticDelivery: false },
    morningEnabled: false,
  });

  async function handle(req, res, url) {
    const path = url.pathname;
    const empty = emptyVariant(url);
    /* --- 门控：公开可读，失败/慢响应由探针参数造态 --- */
    if (path === '/api/public/warmth/capabilities' && req.method === 'GET') {
      const delay = Number(url.searchParams.get('delay') || 0);
      if (delay > 0) await new Promise(resolve => setTimeout(resolve, Math.min(delay, 15_000)));
      if (url.searchParams.get('fail') === '1') { json(res, 500, { ok: false, message: '合成门控故障' }); return true; }
      const payload = await capabilities();
      const birthdayEnabled = url.searchParams.get('birthday') !== '0';
      const ready = url.searchParams.get('ready') !== '0' && birthdayEnabled;
      const morningEnabled = url.searchParams.get('morning') === '1';
      json(res, 200, {
        ok: true,
        birthday: { enabled: birthdayEnabled && payload.birthday.enabled, ready: ready && payload.birthday.ready, automaticDelivery: false },
        morning: { enabled: morningEnabled, ready: morningEnabled && payload.morning.ready },
      });
      return true;
    }
    /* --- 参与人员 --- */
    if (path === '/api/community/interests' && req.method === 'GET') {
      if (!guard(req, res)) return true;
      const list = empty ? [] : portalInterests();
      const bucket = item => item.displayStatus === '已拉黑' ? 'blacklisted' : item.displayStatus === '已退出' ? 'withdrawn' : 'normal';
      const buckets = list.map(bucket);
      json(res, 200, {
        ok: true, source: `seatable:${COMMUNITY_TABLES.enrollment}`,
        stats: { total: list.length, normal: buckets.filter(k => k === 'normal').length, withdrawn: buckets.filter(k => k === 'withdrawn').length, blacklisted: buckets.filter(k => k === 'blacklisted').length, pending: list.filter(i => i.status === STATUS.pending).length, accepted: list.filter(i => i.status === STATUS.confirmed).length },
        interests: list,
      });
      return true;
    }
    if (path === '/api/community/warmth-blacklist' && req.method === 'GET') {
      if (!guard(req, res)) return true;
      const entries = (empty ? [] : blacklist()).map(row => ({
        id: String(row['黑名单ID'] || ''), participantRef: String(row['参与者标识'] || ''), studentId: String(row['学号'] || ''),
        reason: String(row['原因'] || ''), status: String(row['状态'] || ''), handledBy: row['处理人'] || null,
        createdAt: row['创建时间'] || null, releasedAt: row['解除时间'] || null,
      }));
      json(res, 200, { ok: true, entries, stats: { total: entries.length, active: entries.filter(e => e.status === BLACKLIST.active).length, released: entries.filter(e => e.status === BLACKLIST.released).length } });
      return true;
    }
    /* --- 投稿池 --- */
    if (path === '/api/community/submissions' && req.method === 'GET') {
      if (!guard(req, res)) return true;
      const view = String(url.searchParams.get('view') || '').trim();
      const allowed = VIEW_STATUSES[view];
      const all = (empty ? [] : submissions()).map(submissionView);
      const list = allowed ? all.filter(item => allowed.includes(item.status)) : all;
      json(res, 200, {
        ok: true, source: `seatable:${COMMUNITY_TABLES.submission}`, view: allowed ? view : 'all',
        stats: { total: all.length, pending: all.filter(i => i.status === SUBMISSION.pending).length, returned: all.filter(i => i.status === SUBMISSION.returned).length, approved: all.filter(i => i.status === SUBMISSION.approved).length, rejected: all.filter(i => i.status === SUBMISSION.rejected).length },
        submissions: list,
      });
      return true;
    }
    /* --- 举报 / 祝福库 / 成员 --- */
    if (path === '/api/community/warmth-reports' && req.method === 'GET') {
      if (!guard(req, res)) return true;
      const list = empty ? [] : reports().map(reportView);
      json(res, 200, { ok: true, reports: list, stats: { total: list.length, pending: list.filter(r => r.status === REPORT.pending).length, handled: list.filter(r => r.status === REPORT.handled).length, dismissed: list.filter(r => r.status === REPORT.dismissed).length } });
      return true;
    }
    if (path === '/api/community/blessing-library' && req.method === 'GET') {
      if (!guard(req, res)) return true;
      const items = empty ? [] : library().map(libraryView);
      json(res, 200, { ok: true, items, categories: Object.values(CATEGORY), stats: { total: items.length, active: items.filter(i => i.status === LIBRARY.active).length } });
      return true;
    }
    const memberMatch = path.match(/^\/api\/community\/warmth-members\/([^/]+)$/);
    if (memberMatch && req.method === 'GET') {
      if (!guard(req, res)) return true;
      const ref = decodeURIComponent(memberMatch[1]);
      const member = memberByRef(ref);
      if (!member) { json(res, 404, { ok: false, code: 'member_not_found', message: '名册中没有这位成员。' }); return true; }
      const entry = enrollments().find(row => String(row['参与者标识']) === member.accountId && String(row['来源']) === PORTAL_SOURCE);
      const black = blacklist().find(row => String(row['参与者标识']) === member.accountId && row['状态'] === BLACKLIST.active);
      const mine = submissions().filter(row => String(row['提交人']) === member.accountId);
      const received = rows[COMMUNITY_TABLES.delivery].filter(row => String(row['收件人学号']) === member.studentId);
      const reported = reports().some(row => String(row['举报人学号']) === member.studentId);
      json(res, 200, {
        ok: true,
        member: {
          realName: member.realName, studentId: member.studentId, email: member.email, department: member.department,
          grade: member.grade, gender: member.gender, memberCode: member.memberCode, accountId: member.accountId, username: member.username,
          warmth: {
            enrollmentStatus: entry?.['状态'] || '未参加', reported, blacklisted: Boolean(black), blacklistReason: black?.['原因'] || '',
            written: mine.filter(row => row['状态'] === SUBMISSION.approved).length, received: received.length,
            joinedAt: entry?.['提交时间'] || null, birthdayMonthDay: member.birthdayMonthDay, birthdayCalendar: member.birthdayCalendar,
          },
        },
      });
      return true;
    }
    /* --- 匹配预览 / 我的参与 --- */
    if (path === '/api/community/matching-preview' && req.method === 'GET') {
      if (!guard(req, res)) return true;
      const active = empty ? [] : enrollments().filter(row => [STATUS.pending, STATUS.confirmed].includes(String(row['状态'])) && !activeBlacklistFor(interestView(row)));
      const birthdayActive = active.filter(row => row['项目'] === 'birthday');
      const approved = submissions().filter(row => row['状态'] === SUBMISSION.approved);
      const randomPool = approved.filter(row => row['投递方式'] === '随机匹配').length;
      const repositoryPool = library().filter(row => row['分类'] === CATEGORY.repository && row['状态'] === LIBRARY.active).length;
      const sentPool = library().filter(row => row['分类'] === CATEGORY.sent).length;
      const offlinePool = library().filter(row => row['分类'] === CATEGORY.offline).length;
      const missingBirthday = birthdayActive.filter(row => !String(row['生日月日'] || '')).length;
      const projected = Math.max(0, birthdayActive.length - missingBirthday);
      const previewRows = (empty ? [] : birthdayActive).map(row => {
        const view = interestView(row);
        const written = submissions().filter(item => String(item['提交人']) === view.participantRef && item['状态'] === SUBMISSION.approved).length;
        return {
          id: view.id, displayName: view.realName || view.nickname, campus: view.campus,
          birthday: view.birthdayMonthDay ? `${view.birthdayMonthDay}（${view.birthdayCalendar === 'lunar' ? '阴历' : '阳历'}）` : '未填写',
          written, projected: written > 0 ? '随机匹配' : '祝福仓库兜底',
          source: written > 0 ? '本人投稿' : '祝福仓库', status: view.birthdayMonthDay ? '可投递' : '缺生日',
        };
      });
      json(res, 200, {
        ok: true, mode: 'preview-only', generatedAt: new Date().toISOString(), requiresManualApproval: true,
        message: '当前仅生成候选统计，不创建匹配关系、不发送消息。',
        candidateCount: active.length,
        byProgram: ['birthday', 'morning'].map(program => ({ program, eligible: active.filter(row => row['项目'] === program).length, weekly: active.filter(row => row['项目'] === program && row['频率'] === 'weekly').length, projected: program === 'birthday' ? projected : 0, status: '仅预览' })),
        pairs: [],
        stats: { candidates: birthdayActive.length, projectedDeliveries: projected, randomMatched: Math.min(randomPool, projected), repositoryFallback: Math.max(0, projected - randomPool), shortfall: Math.max(0, projected - randomPool - repositoryPool), randomPool, repositoryPool, sentPool, offlinePool, writtenQuota: 3, missingBirthday },
        previewRows,
      });
      return true;
    }
    if (path === '/api/community/overview' && req.method === 'GET') {
      const session = guard(req, res);
      if (!session) return true;
      const all = enrollments().filter(row => [STATUS.pending, STATUS.confirmed].includes(String(row['状态'])));
      const mine = empty ? [] : all.filter(row => String(row['参与者标识']) === session.username || String(row['登记ID']) === `${session.username}:${row['项目']}`);
      json(res, 200, {
        ok: true, mode: 'admin-pilot', source: `seatable:${COMMUNITY_TABLES.enrollment}`, writesToSeaTable: false,
        stats: { active: all.length, currentUserActive: mine.length }, programs: ['birthday', 'morning'],
        current: mine.map(row => ({
          id: String(row['登记ID']), program: String(row['项目']), frequency: String(row['频率']),
          contentMode: String(row['内容模式'] || 'reviewed'), status: String(row['状态']), campus: String(row['校区'] || ''),
          birthdayMonthDay: String(row['生日月日'] || ''), birthdayCalendar: String(row['生日历法'] || 'solar'),
          submittedAt: row['提交时间'] || null, updatedAt: row['处理时间'] || row['提交时间'] || null,
        })),
      });
      return true;
    }
    /* --- 写操作 --- */
    const interestAction = path.match(/^\/api\/community\/interests\/([^/]+)\/(confirm|withdraw|kick|blacklist)$/);
    if (interestAction && req.method === 'POST') {
      const session = guard(req, res);
      if (!session) return true;
      const id = decodeURIComponent(interestAction[1]);
      const action = interestAction[2];
      const row = enrollments().find(item => String(item['登记ID']) === id);
      if (!row) { json(res, 404, { ok: false, message: '参加登记不存在' }); return true; }
      const body = await readJson(req).catch(() => ({}));
      const at = new Date().toISOString();
      if (action === 'blacklist' || action === 'kick') {
        const reason = String(body.reason || '').trim();
        if (action === 'blacklist' && !reason) { json(res, 400, { ok: false, message: '请填写拉黑原因' }); return true; }
        const member = memberByRef(row['参与者标识']);
        const entry = { _id: `synthetic-blacklist-${++seq}`, 黑名单ID: nextId('BL'), 参与者标识: String(row['参与者标识']), 学号: String(member?.studentId || ''), 原因: reason || '合成踢出：管理员操作。', 状态: BLACKLIST.active, 处理人: session.username, 创建时间: at, 解除时间: '' };
        blacklist().push(entry);
        Object.assign(row, { 状态: STATUS.kicked, 处理人: session.username, 处理时间: at });
        await audit(req, session, `community.interest.${action}`, id, 'success', {});
        json(res, 200, { ok: true, interest: { id, status: STATUS.kicked, displayStatus: '已拉黑', blacklistId: entry['黑名单ID'] }, entry: { id: entry['黑名单ID'], reason: entry['原因'], handledBy: session.username, createdAt: at }, message: action === 'blacklist' ? '已拉黑并踢出该计划。' : '已踢出该计划。' });
        return true;
      }
      const status = action === 'confirm' ? STATUS.confirmed : STATUS.withdrawn;
      Object.assign(row, { 状态: status, 处理人: session.username, 处理时间: at });
      await audit(req, session, `community.interest.${action}`, id, 'success', {});
      json(res, 200, { ok: true, interest: { id, status }, message: action === 'confirm' ? '已确认参加，仍需人工确认后才会发送内容。' : '已登记退出，不再进入任何匹配或发送队列。' });
      return true;
    }
    const submissionReview = path.match(/^\/api\/community\/submissions\/([^/]+)\/review$/);
    if (submissionReview && req.method === 'POST') {
      const session = guard(req, res);
      if (!session) return true;
      const id = decodeURIComponent(submissionReview[1]);
      const body = await readJson(req).catch(() => ({}));
      const decision = String(body.decision || '').trim();
      if (!['approve', 'return', 'reject', 'reopen'].includes(decision)) { json(res, 400, { ok: false, message: '审核结果必须是 approve、return、reject 或 reopen' }); return true; }
      const note = String(body.note || '').trim();
      if (decision === 'return' && !note) { json(res, 400, { ok: false, message: '退回投稿必须填写审核意见' }); return true; }
      if (decision === 'reject' && !note) { json(res, 400, { ok: false, message: '直接拒绝必须填写理由' }); return true; }
      const row = submissions().find(item => String(item['投稿ID']) === id);
      if (!row) { json(res, 404, { ok: false, message: '投稿不存在' }); return true; }
      const at = new Date().toISOString();
      const status = decision === 'approve' ? SUBMISSION.approved : decision === 'return' ? SUBMISSION.returned : decision === 'reject' ? SUBMISSION.rejected : SUBMISSION.pending;
      Object.assign(row, { 状态: status, 审核意见: decision === 'reopen' ? '' : note, 审核人: session.username, 审核时间: at });
      if (decision === 'approve') {
        const delivery = String(row['投递方式'] || '');
        const category = delivery === '写给挚友' ? CATEGORY.friend : delivery === '祝福仓库' ? CATEGORY.repository : CATEGORY.random;
        if (!library().some(item => String(item['投稿ID']) === id)) {
          library().push({ _id: `synthetic-library-${++seq}`, 祝福ID: nextId('LIB'), 投稿ID: id, 分类: category, 状态: LIBRARY.active, 内容: String(row['内容']), 署名昵称: String(row['署名昵称']), 提交人: String(row['提交人']), 入库时间: at, 更新时间: at });
        }
      }
      if (decision === 'reject') {
        const entry = library().find(item => String(item['投稿ID']) === id);
        if (entry) Object.assign(entry, { 状态: LIBRARY.withdrawn, 分类: CATEGORY.offline, 更新时间: at });
      }
      await audit(req, session, `community.submission.${decision}`, id, 'success', {});
      const view = submissionView(row);
      json(res, 200, { ok: true, submission: { id, status: view.status, review: view.review }, message: decision === 'approve' ? '投稿审核通过' : decision === 'return' ? '投稿已退回修改' : decision === 'reject' ? '已直接拒绝该投稿' : '已撤销拒绝，重新进入待审核' });
      return true;
    }
    const reportAction = path.match(/^\/api\/community\/warmth-reports\/([^/]+)\/(handle|dismiss)$/);
    if (reportAction && req.method === 'POST') {
      const session = guard(req, res);
      if (!session) return true;
      const id = decodeURIComponent(reportAction[1]);
      const action = reportAction[2];
      const body = await readJson(req).catch(() => ({}));
      const note = String(body.note || '').trim();
      if (!note) { json(res, 400, { ok: false, message: action === 'handle' ? '受理举报必须填写处理意见' : '请填写处理意见' }); return true; }
      const row = reports().find(item => String(item['举报ID']) === id);
      if (!row) { json(res, 404, { ok: false, code: 'report_not_found', message: '举报不存在' }); return true; }
      const at = new Date().toISOString();
      Object.assign(row, { 状态: action === 'handle' ? REPORT.handled : REPORT.dismissed, 处理意见: note, 处理人: session.username, 处理时间: at, 确认时间: at });
      if (action === 'handle') {
        const entry = library().find(item => String(item['投稿ID']) === String(row['投稿ID']));
        if (entry && entry['状态'] === LIBRARY.active) Object.assign(entry, { 状态: LIBRARY.withdrawn, 分类: CATEGORY.offline, 更新时间: at });
      }
      await audit(req, session, `community.report.${action}`, id, 'success', {});
      json(res, 200, { ok: true, report: { id, status: row['状态'], resolutionNote: note, handledBy: session.username, handledAt: at }, message: action === 'handle' ? '已受理举报，祝福已从祝福库撤下。' : '已驳回举报，内容保留。' });
      return true;
    }
    if (path === '/api/community/warmth-blacklist' && req.method === 'POST') {
      const session = guard(req, res);
      if (!session) return true;
      const body = await readJson(req).catch(() => ({}));
      const reason = String(body.reason || '').trim();
      if (!reason) { json(res, 400, { ok: false, message: '请填写拉黑原因' }); return true; }
      const ref = String(body.participantRef || '').trim();
      const member = memberByRef(ref);
      if (!member) { json(res, 404, { ok: false, code: 'member_not_found', message: '名册中没有这位成员。' }); return true; }
      if (blacklist().some(row => String(row['参与者标识']) === member.accountId && row['状态'] === BLACKLIST.active)) {
        json(res, 409, { ok: false, code: 'already_blacklisted', message: '该成员已在黑名单中。' });
        return true;
      }
      const at = new Date().toISOString();
      const entry = { _id: `synthetic-blacklist-${++seq}`, 黑名单ID: nextId('BL'), 参与者标识: member.accountId, 学号: member.studentId, 原因: reason, 状态: BLACKLIST.active, 处理人: session.username, 创建时间: at, 解除时间: '' };
      blacklist().push(entry);
      for (const row of enrollments()) if (String(row['参与者标识']) === member.accountId) Object.assign(row, { 状态: STATUS.kicked, 处理人: session.username, 处理时间: at });
      await audit(req, session, 'community.blacklist.create', entry['黑名单ID'], 'success', {});
      json(res, 201, { ok: true, entry: { id: entry['黑名单ID'], participantRef: member.accountId, studentId: member.studentId, reason, status: BLACKLIST.active, handledBy: session.username, createdAt: at }, message: '已拉黑该成员，并踢出全部计划。' });
      return true;
    }
    const releaseById = path.match(/^\/api\/community\/warmth-blacklist\/([^/]+)\/release$/);
    if ((releaseById && req.method === 'POST') || (path === '/api/community/warmth-blacklist/release' && req.method === 'POST')) {
      const session = guard(req, res);
      if (!session) return true;
      const body = await readJson(req).catch(() => ({}));
      const at = new Date().toISOString();
      const entry = releaseById
        ? blacklist().find(row => String(row['黑名单ID']) === decodeURIComponent(releaseById[1]))
        : blacklist().find(row => String(row['学号']) === String(body.studentId || '').trim() && row['状态'] === BLACKLIST.active);
      if (!entry) { json(res, 404, { ok: false, code: 'blacklist_not_found', message: '黑名单记录不存在' }); return true; }
      if (entry['状态'] !== BLACKLIST.active) { json(res, 409, { ok: false, code: 'blacklist_already_released', message: '该记录已解除。' }); return true; }
      Object.assign(entry, { 状态: BLACKLIST.released, 解除时间: at, 处理人: session.username });
      for (const row of enrollments()) {
        if (String(row['参与者标识']) === String(entry['参与者标识']) && String(row['状态']) === STATUS.kicked) Object.assign(row, { 状态: STATUS.confirmed, 处理人: session.username, 处理时间: at });
      }
      await audit(req, session, 'community.blacklist.release', entry['黑名单ID'], 'success', {});
      json(res, 200, { ok: true, entry: { id: entry['黑名单ID'], status: BLACKLIST.released, releasedAt: at }, message: '已解除拉黑，成员可重新参加。' });
      return true;
    }
    if (path === '/api/community/consent' && req.method === 'POST') {
      const session = guard(req, res);
      if (!session) return true;
      const body = await readJson(req).catch(() => ({}));
      const program = String(body.program || '').trim();
      if (!['birthday', 'morning'].includes(program)) { json(res, 400, { ok: false, message: '暂不支持该温暖连接项目' }); return true; }
      const frequency = String(body.frequency || '').trim();
      if (!['once', 'weekly'].includes(frequency)) { json(res, 400, { ok: false, message: '请选择有效的接收频率' }); return true; }
      if (body.consent !== true) { json(res, 400, { ok: false, message: '必须确认自愿参加、可随时退出和人工审核规则' }); return true; }
      const contentMode = String(body.contentMode || 'reviewed').trim();
      const key = `${session.username}:${program}`;
      const at = new Date().toISOString();
      const existing = enrollments().find(row => String(row['登记ID']) === key);
      const patch = { 来源: CONSOLE_SOURCE, 项目: program, 频率: frequency, 昵称: session.username, 参与者标识: session.username, 邮箱: '', 校区: '', 生日月日: '', 备注: '', 内容模式: contentMode, 状态: STATUS.confirmed, 同意版本: 'v1', 提交时间: at, 处理人: session.username, 处理时间: '' };
      if (existing) Object.assign(existing, patch);
      else enrollments().push({ _id: `synthetic-enrollment-${++seq}`, 登记ID: key, ...patch });
      await audit(req, session, 'community.consent.enable', key, 'success', {});
      json(res, 200, { ok: true, consent: { program, frequency, contentMode, enabled: true }, message: '已记录自愿参加意愿；真实发送仍需人工审核' });
      return true;
    }
    const consentWithdraw = path.match(/^\/api\/community\/consent\/([^/]+)\/withdraw$/);
    if (consentWithdraw && req.method === 'POST') {
      const session = guard(req, res);
      if (!session) return true;
      const program = decodeURIComponent(consentWithdraw[1]);
      const key = `${session.username}:${program}`;
      const row = enrollments().find(item => String(item['登记ID']) === key);
      if (row) Object.assign(row, { 状态: STATUS.withdrawn, 处理人: session.username, 处理时间: new Date().toISOString() });
      await audit(req, session, 'community.consent.withdraw', key, 'success', {});
      json(res, 200, { ok: true, message: '已退出该项目，后续不会进入匹配和发送队列' });
      return true;
    }
    if (path === '/api/public/warmth/interest' && req.method === 'POST') {
      const session = guard(req, res, { public: true });
      if (!session) return true;
      const body = await readJson(req).catch(() => ({}));
      const program = String(body.program || 'birthday').trim();
      if (!['birthday', 'morning'].includes(program)) { json(res, 400, { ok: false, message: '暂不支持该温暖连接项目' }); return true; }
      if (body.consent !== true) { json(res, 400, { ok: false, message: '必须确认自愿参加、可随时退出和人工审核规则' }); return true; }
      const campus = String(body.campus || '').trim();
      if (!campus) { json(res, 400, { ok: false, message: '请选择校区' }); return true; }
      const monthDay = String(body.birthdayMonthDay || '').trim();
      if (program === 'birthday' && !/^\d{2}-\d{2}$/.test(monthDay)) { json(res, 400, { ok: false, message: '请填写生日（MM-DD）' }); return true; }
      const nickname = String(body.nickname || '').trim();
      if (program === 'morning' && !nickname) { json(res, 400, { ok: false, message: '请填写昵称' }); return true; }
      const member = memberByRef(session.username) || MEMBERS[0];
      const at = new Date().toISOString();
      const id = nextId('WARM');
      enrollments().push({
        _id: `synthetic-enrollment-${++seq}`, 登记ID: id, 来源: PORTAL_SOURCE, 项目: program,
        频率: String(body.frequency || 'once'), 昵称: nickname || `合成昵称·${member.realName.slice(-1)}`,
        参与者标识: member.accountId, 邮箱: member.email, 校区: campus, 生日月日: monthDay,
        生日历法: String(body.birthdayCalendar || 'solar'), 备注: String(body.note || '').slice(0, 300),
        内容模式: 'reviewed', 状态: STATUS.pending, 同意版本: 'v3', 提交时间: at, 处理人: '', 处理时间: '',
      });
      json(res, 201, { ok: true, entry: { id, program, status: STATUS.pending }, message: '已提交参加意愿，等待管理员确认。' });
      return true;
    }
    const publicWithdraw = path.match(/^\/api\/public\/warmth\/interests\/([^/]+)\/withdraw$/);
    if (publicWithdraw && req.method === 'POST') {
      guard(req, res, { public: true });
      const id = decodeURIComponent(publicWithdraw[1]);
      const row = enrollments().find(item => String(item['登记ID']) === id);
      if (!row) { json(res, 404, { ok: false, message: '参加登记不存在' }); return true; }
      Object.assign(row, { 状态: STATUS.withdrawn, 处理时间: new Date().toISOString() });
      json(res, 200, { ok: true, entry: { id, status: STATUS.withdrawn }, message: '已退出，后续不会进入匹配和发送队列。' });
      return true;
    }
    return false;
  }
  const owns = path => path === '/api/public/warmth/capabilities'
    || path === '/api/public/warmth/interest'
    || path.startsWith('/api/public/warmth/interests/')
    || (path.startsWith('/api/community/') && !path.startsWith('/api/community/messages'));
  return { handle, owns };
}