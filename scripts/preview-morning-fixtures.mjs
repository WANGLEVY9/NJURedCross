/**
 * 早安晚安（morning）域的本地合成 fixture 与路由。
 *
 * 存在的理由：`preview-workflow.mjs` 原本没有任何 morning 行，`/api/morning/cards`、
 * `/api/morning/card`、`/api/morning/favorites`、`/api/morning/invitations/mine` 全部 404，
 * 于是 `/morning/plaza` 渲染不出卡片链接、`/morning/plaza/:cardId` 在本地浏览器里不可达、
 * `/me` 的温暖连接 tab 只能验错误态。本模块只补服务端 fixture 缺口，不做产品功能。
 *
 * 实现方式：**复用生产 handler**，不手写假 payload。派发顺序与 server.js:5842 一致
 * （morningRoutes → morningTagRoutes → morningInvitationRoutes → morningPlazaRoutes），
 * ctx 组装对照 server.js:5832-5841。刻意不复刻的两处生产门槛：
 *   1. `WARMTH_MORNING_ENABLED` 的 503（server.js:5830-5831）——预览的目的就是让它可用；
 *   2. 真实 SMTP / NJUTable / 业务表写入——sendMail 是 noop，rows 是内存表。
 *
 * 未挂载 revisions / admin（`/api/community/morning/*`）：那是控制台命名空间，
 * 由 community 切片持有，且本次验收只需要公众端 happy path，不挂不需要的写操作。
 *
 * 所有身份都是合成的：昵称「合成同学·甲/乙/…」、学号 999996xxx、邮箱 @example.test。
 */
import { morningRoutes } from '../lib/morning/api.js';
import { morningTagRoutes, MORNING_TAG_TABLE } from '../lib/morning/tags.js';
import {
  morningInvitationRoutes,
  createInvitationToken,
  invitationTokenHash,
} from '../lib/morning/invitations.js';
import { morningPlazaRoutes } from '../lib/morning/plaza.js';
import { openMorningPlazaSnapshotStore } from '../lib/morning/plaza-snapshot-store.js';
import { readPagedRows } from '../lib/http/paged-rows.js';
import { assertCompleteRows } from '../lib/events/safety.js';
import {
  MORNING_CARD_TABLE,
  MORNING_COMMENT_TABLE,
  MORNING_BLACKLIST_TABLE,
  MORNING_INVITE_TABLE,
  MORNING_REVISION_TABLE,
  MORNING_CARD_STATUS,
  MORNING_INVITE_STATUS,
  MORNING_INVITE_TTL_MS,
  MORNING_REVISION_STATUS,
} from '../lib/morning/shared.js';

export const MORNING_TABLES = Object.freeze({
  card: MORNING_CARD_TABLE,
  comment: MORNING_COMMENT_TABLE,
  tag: MORNING_TAG_TABLE,
  blacklist: MORNING_BLACKLIST_TABLE,
  invite: MORNING_INVITE_TABLE,
  revision: MORNING_REVISION_TABLE,
});

/** 固定合成 secret：邀约 action token 可复现，不读 .env、不用 sessionSecret。 */
export const MORNING_PREVIEW_INVITE_SECRET = 'synthetic-morning-preview-invite-secret-0001';
/** 预览 member 账号（preview-workflow.mjs PREVIEW_ACCOUNTS.member）。 */
export const MORNING_PREVIEW_MEMBER = 'preview-member';

/** 供 sweep / 探针直接引用的合成主键，避免测试去猜 ID。 */
export const MORNING_PREVIEW_SEED = Object.freeze({
  memberCardId: 'MNG-PREVIEW-ME',
  otherCardIds: Object.freeze(['MNG-PREVIEW-A', 'MNG-PREVIEW-B', 'MNG-PREVIEW-C', 'MNG-PREVIEW-D', 'MNG-PREVIEW-E']),
  returnedCardId: 'MNG-PREVIEW-F',
  pendingCardId: 'MNG-PREVIEW-G',
  receivedInviteId: 'MNG-INV-PREVIEW-01',
  acceptedInviteId: 'MNG-INV-PREVIEW-03',
  expiredInviteId: 'MNG-INV-PREVIEW-05',
});

const DAY = 86_400_000;
const iso = (now, days) => new Date(now - days * DAY).toISOString();
const REVIEWER = 'preview-admin';

/**
 * 合成名册（形状对齐 accountFromRow / preview-morning-invitations.mjs:33-35）。
 * accountId 与 username 同值：生产 `businessAccountRef` 在账号表查不到行时正是回退到
 * `session.username`（server.js:4312-4314），预览沿用同一回退语义，
 * 这样 member 与 admin 不会共用注入的 `getAccount()` 里那个固定 accountId。
 */
const ROSTER = Object.freeze([
  { accountId: 'preview-member', username: 'preview-member', realName: '合成同学·本人', studentId: '999996001', gender: '女', email: 'preview-member@example.test', notificationEmail: '', campus: '仙林', department: '合成文学院', grade: '2027级', qq: '', wechat: '', role: 'member', status: '启用', emailVerified: true },
  { accountId: 'preview-admin', username: 'preview-admin', realName: '合成管理员·值班', studentId: '999996002', gender: '男', email: 'preview-admin@example.test', notificationEmail: '', campus: '鼓楼', department: '合成红十字会', grade: '2024级', qq: '', wechat: '', role: 'platform_admin', status: '启用', emailVerified: true },
  { accountId: 'synthetic-morning-a', username: 'synthetic-morning-a', realName: '合成同学·甲', studentId: '999996011', gender: '女', email: 'synthetic-morning-a@example.test', notificationEmail: '', campus: '仙林', department: '合成计算机学院', grade: '2026级', qq: '', wechat: '', role: 'member', status: '启用', emailVerified: true },
  { accountId: 'synthetic-morning-b', username: 'synthetic-morning-b', realName: '合成同学·乙', studentId: '999996012', gender: '男', email: 'synthetic-morning-b@example.test', notificationEmail: '', campus: '鼓楼', department: '合成医学院', grade: '2025级', qq: '', wechat: '', role: 'member', status: '启用', emailVerified: true },
  { accountId: 'synthetic-morning-c', username: 'synthetic-morning-c', realName: '合成同学·丙', studentId: '999996013', gender: '女', email: 'synthetic-morning-c@example.test', notificationEmail: '', campus: '苏州', department: '合成商学院', grade: '2028级', qq: '', wechat: '', role: 'member', status: '启用', emailVerified: true },
  { accountId: 'synthetic-morning-d', username: 'synthetic-morning-d', realName: '合成同学·丁', studentId: '999996014', gender: '男', email: 'synthetic-morning-d@example.test', notificationEmail: '', campus: '浦口', department: '合成外国语学院', grade: '2027级', qq: '', wechat: '', role: 'member', status: '启用', emailVerified: true },
  { accountId: 'synthetic-morning-e', username: 'synthetic-morning-e', realName: '合成同学·戊', studentId: '999996015', gender: '女', email: 'synthetic-morning-e@example.test', notificationEmail: '', campus: '仙林', department: '合成物理学院', grade: '2029级', qq: '', wechat: '', role: 'member', status: '启用', emailVerified: true },
  { accountId: 'synthetic-morning-f', username: 'synthetic-morning-f', realName: '合成同学·己', studentId: '999996016', gender: '男', email: 'synthetic-morning-f@example.test', notificationEmail: '', campus: '鼓楼', department: '合成化学学院', grade: '2026级', qq: '', wechat: '', role: 'member', status: '启用', emailVerified: true },
  { accountId: 'synthetic-morning-g', username: 'synthetic-morning-g', realName: '合成同学·庚', studentId: '999996017', gender: '女', email: 'synthetic-morning-g@example.test', notificationEmail: '', campus: '苏州', department: '合成天文学院', grade: '2030级', qq: '', wechat: '', role: 'member', status: '启用', emailVerified: true },
]);
const rosterByRef = ref => {
  const key = String(ref ?? '').trim();
  if (!key) return null;
  return ROSTER.find(entry => entry.accountId === key || entry.username === key) || null;
};

/** 95 字合成留言：> MORNING_PLAZA_NOTE_PREVIEW_LENGTH(80)，用来验截断与 hasMoreNote。 */
const LONG_NOTE = '合成留言：仅用于本地界面验收，验证同行广场卡片的留言截断与展开更多分支。'.repeat(3).slice(0, 95);

/** [名片ID, 账号, 昵称, 校区, 标签, 留言, 状态, 提交距今天数, 展示院系, 展示年级] */
const CARD_SEED = Object.freeze([
  ['MNG-PREVIEW-A', 'synthetic-morning-a', '合成同学·甲', '仙林', ['摄影', '跑步', '咖啡'], LONG_NOTE, MORNING_CARD_STATUS.PUBLISHED, 9, true, true],
  ['MNG-PREVIEW-B', 'synthetic-morning-b', '合成同学·乙', '鼓楼', ['音乐', '电影'], '合成留言：想在鼓楼找一起听现场、聊老电影的同学。', MORNING_CARD_STATUS.PUBLISHED, 8, true, false],
  ['MNG-PREVIEW-C', 'synthetic-morning-c', '合成同学·丙', '苏州', ['读书', '博物馆', '志愿'], '合成留言：苏州校区，周末常去博物馆，也想一起做公益。', MORNING_CARD_STATUS.PUBLISHED, 7, false, true],
  ['MNG-PREVIEW-D', 'synthetic-morning-d', '合成同学·丁', '浦口', ['编程', '桌游', '动漫'], '合成留言：浦口校区，写代码之余喜欢桌游和动漫，欢迎同好。', MORNING_CARD_STATUS.PUBLISHED, 6, true, true],
  ['MNG-PREVIEW-E', 'synthetic-morning-e', '合成同学·戊', '仙林', ['旅行', '健身', '羽毛球'], '合成留言：仙林校区，傍晚打羽毛球，假期喜欢短途旅行。', MORNING_CARD_STATUS.PUBLISHED, 5, false, false],
  ['MNG-PREVIEW-F', 'synthetic-morning-f', '合成同学·己', '鼓楼', ['公益', '咖啡'], '合成留言：这一版留言太笼统，已被管理员退回修改。', MORNING_CARD_STATUS.RETURNED, 4, true, true],
  ['MNG-PREVIEW-G', 'synthetic-morning-g', '合成同学·庚', '苏州', ['读书', '旅行'], '合成留言：刚提交报名，还在等待管理员审核。', MORNING_CARD_STATUS.PENDING, 1, true, true],
  ['MNG-PREVIEW-ME', MORNING_PREVIEW_MEMBER, '合成同学·本人', '仙林', ['读书', '摄影', '公益'], '合成留言：这是当前预览 member 账号本人的名片，已发布。', MORNING_CARD_STATUS.PUBLISHED, 10, true, true],
]);

function cardRows(now) {
  return CARD_SEED.map(([id, ref, nickname, campus, tags, note, status, days, showDepartment, showGrade], index) => {
    const member = rosterByRef(ref);
    const published = status === MORNING_CARD_STATUS.PUBLISHED;
    const reviewed = status !== MORNING_CARD_STATUS.PENDING;
    return {
      _id: `synthetic-morning-card-${index + 1}`,
      名片ID: id,
      账号ID: member.accountId,
      真实姓名快照: member.realName,
      学号快照: member.studentId,
      性别快照: member.gender,
      院系快照: member.department,
      年级快照: member.grade,
      展示院系: showDepartment ? '是' : '否',
      展示年级: showGrade ? '是' : '否',
      校区: campus,
      昵称: nickname,
      兴趣标签: JSON.stringify(tags),
      备注: note,
      审核状态: status,
      审核意见: status === MORNING_CARD_STATUS.RETURNED ? '合成退回意见：请把留言写得更具体一些，再重新提交。' : '',
      审核人: reviewed ? REVIEWER : '',
      审核时间: reviewed ? iso(now, days - 1) : '',
      提交时间: iso(now, days),
      发布时间: published ? iso(now, days - 1) : '',
      更新时间: iso(now, reviewed ? days - 1 : days),
    };
  });
}

/**
 * 邀约行。`反馈令牌哈希` 用真实 createInvitationToken/invitationTokenHash 生成，
 * 因此 `/api/morning/invitations/mine` 的 received[].actionToken 与
 * `/morning/invite-feedback?token=…` 都能走通真实校验。
 */
function invitationRows(now) {
  const cards = cardRows(now);
  const cardOf = ref => cards.find(row => row['账号ID'] === ref);
  const seed = [
    // [邀约ID, 发起人, 收件人, 状态, 创建距今天数, 是否已过期, 附言]
    ['MNG-INV-PREVIEW-01', 'synthetic-morning-a', MORNING_PREVIEW_MEMBER, MORNING_INVITE_STATUS.SENT, 1, false, '合成附言：看到你也喜欢摄影，想约一次仙林晨拍。'],
    ['MNG-INV-PREVIEW-02', MORNING_PREVIEW_MEMBER, 'synthetic-morning-b', MORNING_INVITE_STATUS.SENT, 2, false, '合成附言：本人发出的邀约，想一起聊聊老电影。'],
    ['MNG-INV-PREVIEW-03', 'synthetic-morning-c', MORNING_PREVIEW_MEMBER, MORNING_INVITE_STATUS.FEEDBACK, 6, false, '合成附言：已同意的一次邀约，用来验展示对方邮箱的分支。'],
    ['MNG-INV-PREVIEW-04', MORNING_PREVIEW_MEMBER, 'synthetic-morning-d', MORNING_INVITE_STATUS.REJECTED, 5, false, '合成附言：已被拒绝的一次邀约。'],
    ['MNG-INV-PREVIEW-05', 'synthetic-morning-e', MORNING_PREVIEW_MEMBER, MORNING_INVITE_STATUS.SENT, 9, true, '合成附言：超过三天有效期，用来验已过期分支。'],
  ];
  return seed.map(([id, fromRef, toRef, status, days, expired, message], index) => {
    const from = rosterByRef(fromRef);
    const to = rosterByRef(toRef);
    const inviterCard = cardOf(fromRef);
    const createdAt = iso(now, days);
    const expiresAt = expired ? iso(now, days - 4) : new Date(Date.parse(createdAt) + MORNING_INVITE_TTL_MS).toISOString();
    const token = createInvitationToken({ invitationId: id, expiresAt, secret: MORNING_PREVIEW_INVITE_SECRET });
    const decided = [MORNING_INVITE_STATUS.FEEDBACK, MORNING_INVITE_STATUS.REJECTED].includes(status);
    return {
      _id: `synthetic-morning-invite-${index + 1}`,
      邀约ID: id,
      名片ID: inviterCard['名片ID'],
      发起人校区: inviterCard['校区'],
      发起人账号ID: from.accountId,
      发起人昵称: inviterCard['昵称'],
      发起人邮箱: from.email,
      收件人账号ID: to.accountId,
      收件人昵称: cardOf(toRef)?.['昵称'] || to.realName,
      收件人邮箱: to.email,
      邀约附言: message,
      状态: status,
      邮件状态: '已发送',
      反馈令牌哈希: invitationTokenHash(token),
      过期时间: expiresAt,
      反馈时间: decided ? iso(now, days - 1) : '',
      反馈人账号ID: decided ? to.accountId : '',
      协调人通知状态: decided ? '已发送' : '',
      创建时间: createdAt,
      更新时间: decided ? iso(now, days - 1) : createdAt,
    };
  });
}

function tagRows(now) {
  return [
    { _id: 'synthetic-morning-tag-1', 标签ID: 'MNG-TAG-PREVIEW-01', 标签: '合成观星', 来源账号ID: 'synthetic-morning-g', 状态: '启用', 创建时间: iso(now, 3), 更新时间: iso(now, 3) },
    { _id: 'synthetic-morning-tag-2', 标签ID: 'MNG-TAG-PREVIEW-02', 标签: '合成手冲', 来源账号ID: 'synthetic-morning-a', 状态: '启用', 创建时间: iso(now, 4), 更新时间: iso(now, 4) },
    { _id: 'synthetic-morning-tag-3', 标签ID: 'MNG-TAG-PREVIEW-03', 标签: '合成停用', 来源账号ID: 'synthetic-morning-f', 状态: '停用', 创建时间: iso(now, 12), 更新时间: iso(now, 6) },
  ];
}

function blacklistRows(now) {
  // 只播一条「已解除」：生效中的拉黑会 403 挡住本人报名，happy path 不需要。
  return [{
    _id: 'synthetic-morning-blacklist-1', 黑名单ID: 'MNG-BL-PREVIEW-01', 账号ID: 'synthetic-morning-f',
    昵称快照: '合成同学·己', 真实姓名快照: '合成同学·己', 学号快照: '999996016',
    原因: '合成拉黑原因：误操作，已解除。', 来源: '控制台', 状态: '已解除',
    操作人: REVIEWER, 拉黑时间: iso(now, 20), 解除时间: iso(now, 15), 更新时间: iso(now, 15),
  }];
}

function revisionRows(now) {
  // 他人名片的待审核修订：本人 GET /api/morning/card 的 revision 仍为 null，
  // 不污染 happy path，同时让修订表非空、pendingRevisionForCard 走真实查询。
  const card = cardRows(now).find(row => row['名片ID'] === 'MNG-PREVIEW-B');
  return [{
    _id: 'synthetic-morning-revision-1', 修订ID: 'MNG-REV-PREVIEW-01', 版本号: 1,
    名片ID: card['名片ID'], 账号ID: card['账号ID'],
    真实姓名快照: card['真实姓名快照'], 学号快照: card['学号快照'], 性别快照: card['性别快照'],
    院系快照: card['院系快照'], 年级快照: card['年级快照'], 展示院系: '是', 展示年级: '是',
    校区: '鼓楼', 昵称: '合成同学·乙', 兴趣标签: JSON.stringify(['音乐', '电影', '桌游']),
    备注: '合成修订留言：想再加一个桌游标签，等待管理员审核。',
    审核状态: MORNING_REVISION_STATUS.PENDING, 审核意见: '', 审核人: '', 审核时间: '',
    提交时间: iso(now, 2), 更新时间: iso(now, 2),
  }];
}

/** 与 server.js:5842 同序；只挂公众端需要的四个真实 handler。 */
const HANDLERS = Object.freeze([morningRoutes, morningTagRoutes, morningInvitationRoutes, morningPlazaRoutes]);

export function createMorningPreview({ base, rows, getSession, getAccount, hasScope, json, readJson, requireCsrf, audit }) {
  const now = Date.now();
  for (const table of Object.values(MORNING_TABLES)) if (!rows[table]) rows[table] = [];
  rows[MORNING_TABLES.card] = cardRows(now);
  rows[MORNING_TABLES.invite] = invitationRows(now);
  rows[MORNING_TABLES.tag] = tagRows(now);
  rows[MORNING_TABLES.blacklist] = blacklistRows(now);
  rows[MORNING_TABLES.revision] = revisionRows(now);
  rows[MORNING_TABLES.comment] = [];

  // 真实 store（四个方法齐全，语义与生产一致）。openMorningPlazaSnapshotStore 是 async，
  // 工厂保持同步：构造时启动 :memory: 打开，首次请求前 await，打开失败则本域请求一律 503。
  let snapshotStore = null;
  const storeReady = openMorningPlazaSnapshotStore(':memory:').then(
    store => { snapshotStore = store; },
    () => { snapshotStore = null; },
  );

  const accountFor = session => {
    const username = String(session?.username ?? '').trim();
    return rosterByRef(username);
  };
  // 生产 actor = businessAccountRef(session) = 账号行的 accountId || session.username。
  const actor = session => accountFor(session)?.accountId || String(session?.username ?? '');

  const requirePortalSession = (req, res) => {
    const session = getSession();
    if (!session) {
      json(res, 401, { ok: false, code: 'login_required', message: '该操作需要先登录活动平台。' });
      return null;
    }
    return session;
  };
  const requirePortalWrite = (req, res) => {
    const session = requirePortalSession(req, res);
    if (!session) return null;
    if (!requireCsrf(req, res)) return null;
    return session;
  };
  const requireConsoleAccess = (req, res, scope) => {
    const session = requirePortalSession(req, res);
    if (!session) return null;
    if (!hasScope(scope)) {
      json(res, 403, { ok: false, code: 'permission_denied', requiredScope: scope, message: '当前账号没有该模块权限。' });
      return null;
    }
    return session;
  };

  async function handle(req, res, url) {
    const path = url.pathname;
    if (!owns(path)) return false;
    await storeReady;
    if (!snapshotStore) {
      json(res, 503, { ok: false, code: 'plaza_snapshot_unavailable', message: '同行广场今日名片暂不可用。' });
      return true;
    }
    // 邀约链接要能在本机点开：用请求自身的 Host，不读生产 PUBLIC_BASE_URL。
    const host = String(req.headers?.host || '').trim();
    const publicBaseUrl = host ? `http://${host}` : url.origin;
    const ctx = {
      getBase: async () => base,
      listRows: (client, table, options = {}) => readPagedRows(client, table, { requireComplete: true, ...options }),
      assertCompleteRows,
      readJsonObject: readJson,
      requirePortalSession,
      requirePortalWrite,
      requireConsoleAccess,
      requireCsrf,
      enforcePublicLimit: () => {},
      morningPlazaSnapshotStore: snapshotStore,
      actor,
      accountForSession: async session => {
        const known = accountFor(session);
        if (known) return known;
        // 预览可切换到名册外的账号（synthetic-reviewer 等）：回退到注入的 getAccount，
        // 但把 accountId 收敛到 username，避免 member/admin 共用注入账号的固定 accountId。
        const injected = typeof getAccount === 'function' ? await getAccount(session) : null;
        if (!injected) return null;
        return { ...injected, accountId: String(session?.username ?? ''), username: String(session?.username ?? '') };
      },
      accountForRef: async ref => rosterByRef(ref),
      // 预览没有资料/志愿者 Base：与生产 profileAccess=volunteerAccess=false 时同样返回 null，
      // 广场与详情于是回落到名片行的「年级快照」。
      resolveMorningGrades: async () => null,
      inviteSecret: MORNING_PREVIEW_INVITE_SECRET,
      publicBaseUrl,
      sendMail: async () => ({ ok: true, transport: 'synthetic' }),
      recordAudit: audit,
      json,
    };
    for (const handler of HANDLERS) {
      const result = await handler(req, res, url, ctx);
      if (result !== false) return true;
    }
    json(res, 404, { ok: false, message: '早安晚安接口不存在。' });
    return true;
  }

  // 纯函数、无副作用；与 server.js:5827 的 morning 门槛同一前缀。
  function owns(pathname) {
    return typeof pathname === 'string' && pathname.startsWith('/api/morning/');
  }

  return { owns, handle };
}