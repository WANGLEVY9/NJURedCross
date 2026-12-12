/**
 * 影像库（/photos）与会员技能（/me 技能 tab）的合成 fixture。
 *
 * 只造行与注入 ctx，路由一律交给生产 handler：
 *   · mediaRoutes（lib/attachment/media.js:423）吃下整个 /api/public/media*
 *   · portalSkillRoutes（lib/attachment/tasks.js:446）吃下 /api/portal/skills*
 * 归属过滤、排序、文件夹聚合、精选统计、技能字典与 401/403 因此与线上同一份逻辑。
 *
 * 归属判定照 server.js:4312-4317 的语义：businessAccountRef 先查账号目录取 accountId，
 * 查不到回退 session.username；ownsBusinessRef 同时接受登录名与 accountId。本人照片刻意
 * 混用两种写法（accountId / 登录名），任一写法失效都会让「我的照片」变成空列表。
 *
 * 云盘是合成的：config.njuboxFetch 拦截全部 Box 请求，只应答「换直链」与「取字节」两条
 * 读路径，字节取 scripts/fixtures/demo-attendance.png（仓库已有的合成图，不是学生照片）；
 * 建目录 / 上传 / 删除一律 503，写路径不在本模块覆盖范围。不连 NJU Box、不读 .env、
 * 不写真实业务表、不发邮件。
 *
 * 表映射与 accountStars 复用任务域同一份（fixtures/tasks-base.mjs），技能与任务不会各说各话。
 * 播种按业务 ID 合并：宣传域切片已经写过 影像素材表 / 成员技能表 时保留它的行，只补缺口；
 * 活动项目表已有同名或同 ID 活动时直接复用，不重复播种。
 */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import {
  ATTACHMENT_PROVIDER_NJUBOX,
  MEDIA_DELETE_STATUS,
  MEDIA_KEEP_STATUS,
  MEDIA_PICK_STATUS,
  MEDIA_TABLE,
  SKILL_STATUS,
  SKILL_TABLE,
  mediaRow,
  mediaStoragePath,
  picksStoragePath,
} from '../lib/attachment/store.js';
import { mediaRoutes } from '../lib/attachment/media.js';
import { portalSkillRoutes, skillRow } from '../lib/attachment/tasks.js';
import { ACCOUNT_TABLE } from '../lib/identity/store.js';
import { TASK_PREVIEW_TABLES, previewAccountStars } from './fixtures/tasks-base.mjs';

/** server.js:2895 eventProjectTable —— 活动候选的唯一来源。 */
export const MEDIA_PROJECT_TABLE = '活动项目表';

/** 影像 + 技能两个域共用任务域已有的 task/claim 映射，补齐 media/project/skill/account。 */
export const MEDIA_SKILL_TABLES = Object.freeze({
  ...TASK_PREVIEW_TABLES,
  media: MEDIA_TABLE,
  project: MEDIA_PROJECT_TABLE,
  skill: SKILL_TABLE,
  account: ACCOUNT_TABLE,
});

/** 预览 member 与「他人」账号；全部是合成身份，姓名/学号/邮箱一眼可辨。 */
export const MEDIA_PREVIEW_MEMBER = 'preview-member';
export const MEDIA_PREVIEW_STRANGER = 'synthetic-service-1';

/**
 * 合成账号目录（生产 accountsByUsername 的等价物）。accountId 与登录名刻意不同，
 * 这样 businessAccountRef 的查表分支真的被走到，而不是退化成恒等映射。
 */
const ACCOUNTS = new Map([
  [MEDIA_PREVIEW_MEMBER, { accountId: 'synthetic-media-member', realName: '合成影像成员', studentId: '999995001', email: '999995001@example.test' }],
  ['preview-admin', { accountId: 'synthetic-media-admin', realName: '合成影像管理员', studentId: '999995002', email: '999995002@example.test' }],
  ['synthetic-reviewer', { accountId: 'synthetic-media-reviewer', realName: '合成影像审核人', studentId: '999995003', email: '999995003@example.test' }],
  [MEDIA_PREVIEW_STRANGER, { accountId: 'synthetic-media-other', realName: '合成摄影同学乙', studentId: '999995004', email: '999995004@example.test' }],
]);

const DAY = 86_400_000;
const iso = (now, days) => new Date(now - days * DAY).toISOString();

/** 四个归档中心各一个合成活动：活动名必须落在活动项目表里，上传白名单才认。 */
const ACTIVITIES = Object.freeze([
  { id: 'EVT-MEDIA-PREVIEW-01', name: '合成生命教育宣传', center: '生命中心', status: '报名中' },
  { id: 'EVT-MEDIA-PREVIEW-02', name: '合成博爱青春集市', center: '博爱中心', status: '已结束' },
  { id: 'EVT-MEDIA-PREVIEW-03', name: '合成综事物资整理', center: '综事中心', status: '进行中' },
  { id: 'EVT-MEDIA-PREVIEW-04', name: '合成主席团例会', center: '主席团活动', status: '草稿' },
]);

function projectRows() {
  return ACTIVITIES.map((activity, index) => ({
    _id: `synthetic-media-project-${index + 1}`,
    活动ID: activity.id,
    活动名称: activity.name,
    活动类型: '志愿服务',
    活动简介: '合成活动：仅用于影像库与技能页的本地验收。',
    校区: '仙林',
    地点: '合成活动地点',
    容量: '20',
    负责人: 'preview-admin',
    状态: activity.status,
    中心: activity.center,
    公开范围: '公开',
  }));
}

/**
 * 8 条本人照片 + 2 条他人照片。
 * 默认列表（不含已精选、不含已删除）回 6 条；showPicked=1 回 7 条；
 * /picks 回 3 条（待确认 / 已驳回 / 已精选各一），他人那两条一律不出现。
 */
function mediaRows(now) {
  const member = ACCOUNTS.get(MEDIA_PREVIEW_MEMBER);
  const stranger = ACCOUNTS.get(MEDIA_PREVIEW_STRANGER);
  const seed = [
    { id: 'PHO-MP-01', activity: 0, keep: MEDIA_KEEP_STATUS.keep, pick: MEDIA_PICK_STATUS.none, days: 1, uploader: member.accountId, ext: 'jpg' },
    { id: 'PHO-MP-02', activity: 0, keep: MEDIA_KEEP_STATUS.pending, pick: MEDIA_PICK_STATUS.none, days: 2, uploader: member.accountId, ext: 'jpg' },
    { id: 'PHO-MP-03', activity: 1, keep: MEDIA_KEEP_STATUS.keep, pick: MEDIA_PICK_STATUS.pending, days: 3, uploader: member.accountId, ext: 'jpg' },
    { id: 'PHO-MP-04', activity: 1, keep: MEDIA_KEEP_STATUS.drop, pick: MEDIA_PICK_STATUS.none, days: 4, uploader: MEDIA_PREVIEW_MEMBER, ext: 'jpg' },
    { id: 'PHO-MP-05', activity: 2, keep: MEDIA_KEEP_STATUS.pending, pick: MEDIA_PICK_STATUS.rejected, days: 5, uploader: member.accountId, ext: 'jpg' },
    { id: 'PHO-MP-06', activity: 3, keep: MEDIA_KEEP_STATUS.keep, pick: MEDIA_PICK_STATUS.none, days: 6, uploader: member.accountId, ext: 'png' },
    { id: 'PHO-MP-07', activity: 0, keep: MEDIA_KEEP_STATUS.keep, pick: MEDIA_PICK_STATUS.picked, days: 8, uploader: MEDIA_PREVIEW_MEMBER, ext: 'jpg' },
    { id: 'PHO-MP-08', activity: 2, keep: MEDIA_KEEP_STATUS.deleted, pick: MEDIA_PICK_STATUS.none, days: 9, uploader: member.accountId, ext: 'jpg', deleteStatus: MEDIA_DELETE_STATUS.rejected, deleteReason: '合成删除理由：误传，审核驳回后由本人标记删除。' },
    // 他人上传：登录名与 accountId 两种写法都不该串进「我的照片」。
    { id: 'PHO-MP-X1', activity: 1, keep: MEDIA_KEEP_STATUS.keep, pick: MEDIA_PICK_STATUS.pending, days: 2, uploader: MEDIA_PREVIEW_STRANGER, ext: 'jpg', photographer: stranger.realName },
    { id: 'PHO-MP-X2', activity: 0, keep: MEDIA_KEEP_STATUS.keep, pick: MEDIA_PICK_STATUS.picked, days: 3, uploader: stranger.accountId, ext: 'jpg', photographer: stranger.realName },
  ];
  return seed.map((item, index) => {
    const activity = ACTIVITIES[item.activity];
    const filename = `${activity.name}_${String(index + 1).padStart(3, '0')}.${item.ext}`;
    const dir = mediaStoragePath(activity.name, activity.center, { subdir: 'photo' }).dir;
    const confirmed = item.pick === MEDIA_PICK_STATUS.picked || item.pick === MEDIA_PICK_STATUS.rejected;
    return {
      _id: `synthetic-media-preview-${index + 1}`,
      ...mediaRow({
        id: item.id,
        center: activity.center,
        activity: activity.name,
        photographer: item.photographer || member.realName,
        filename,
        mimeType: item.ext === 'png' ? 'image/png' : 'image/jpeg',
        size: 1_800_000 + index * 120_000,
        checksum: `synthetic-sha256-${item.id.toLowerCase()}`,
        provider: ATTACHMENT_PROVIDER_NJUBOX,
        libraryId: 'synthetic-preview-main',
        path: `${dir}/${filename}`,
        keepStatus: item.keep,
        uploader: item.uploader,
        uploadedAt: iso(now, item.days),
        pickStatus: item.pick,
        pickRequestedAt: item.pick === MEDIA_PICK_STATUS.none ? '' : iso(now, item.days - 1),
        pickConfirmedBy: confirmed ? 'preview-admin' : '',
        pickConfirmedAt: confirmed ? iso(now, item.days - 2) : '',
        pickPath: item.pick === MEDIA_PICK_STATUS.picked ? `${picksStoragePath(activity.name).dir}/${filename}` : '',
        pickLibraryId: item.pick === MEDIA_PICK_STATUS.picked ? 'synthetic-preview-picks' : '',
        deleteStatus: item.deleteStatus || MEDIA_DELETE_STATUS.none,
        deleteReason: item.deleteReason || '',
        deleteReviewedBy: item.deleteStatus ? 'preview-admin' : '',
        deleteReviewedAt: item.deleteStatus ? iso(now, item.days - 1) : '',
      }),
    };
  });
}

/** 3 条本人技能（已通过 / 待审核 / 已驳回，星级 3/4/2）+ 1 条他人技能。 */
function skillRows(now) {
  const seed = [
    { id: 'SKL-MP-01', account: MEDIA_PREVIEW_MEMBER, name: '公众号排版', softwares: ['秀米', 'Canva'], selfStars: 3, status: SKILL_STATUS.approved, days: 10, description: '合成说明：可独立完成推文排版、夜间模式检查与封面尺寸适配。', reviewer: 'synthetic-reviewer', reviewNote: '合成通过意见：排版规范，交付及时。' },
    { id: 'SKL-MP-02', account: MEDIA_PREVIEW_MEMBER, name: '绘图与二创', softwares: ['Procreate', 'PS'], selfStars: 4, status: SKILL_STATUS.pending, days: 2, description: '合成说明：负责活动主视觉二创与表情包绘制，附往期作品链接。', proof: 'https://example.test/synthetic-portfolio-drawing' },
    { id: 'SKL-MP-03', account: MEDIA_PREVIEW_MEMBER, name: '动画与 live 2D', softwares: ['AE', 'Live2D Cubism Editor'], selfStars: 2, status: SKILL_STATUS.rejected, days: 16, description: '合成说明：完成入门教程，可制作简单开场动画。', reviewer: 'synthetic-reviewer', reviewNote: '合成驳回意见：请补充完整作品后再提交。' },
    { id: 'SKL-MP-X1', account: MEDIA_PREVIEW_STRANGER, name: '3D建模', softwares: ['Blender', 'Tinkercad'], selfStars: 5, status: SKILL_STATUS.approved, days: 12, description: '合成说明：他人技能，用于验证「我的技能」只回本人行。', reviewer: 'synthetic-reviewer', reviewNote: '合成通过意见。' },
  ];
  return seed.map((skill, index) => ({
    _id: `synthetic-skill-preview-${index + 1}`,
    ...skillRow({ ...skill, submittedAt: iso(now, skill.days) }),
  }));
}

/** 合成云盘源：.invalid 是保留顶级域，永远解析不到真实主机。 */
const SYNTHETIC_BOX_ORIGIN = 'https://box.preview.invalid';

/**
 * 全部 Box 请求都被 njuboxFetch 接住，进程内应答，不出网：
 *   · /download-link/ → 合成直链（box.fileLink 剥引号后交给取字节那一步）
 *   · 合成直链        → demo-attendance.png 字节，缩略图与高清预览共用
 *   · 其余（建目录 / 上传直链 / 删除）→ 503，写路径明确失败而不是假装成功
 */
function syntheticBoxConfig(thumbBytes) {
  return {
    njuboxServerUrl: SYNTHETIC_BOX_ORIGIN,
    njuboxToken: 'synthetic-preview-main-token',
    njuboxPicksToken: 'synthetic-preview-picks-token',
    njuboxFetch: async input => {
      const href = String(typeof input === 'string' ? input : input?.url || '');
      if (href.includes('/download-link/')) {
        const path = new URL(href).searchParams.get('path') || 'synthetic-preview';
        return Response.json(`${SYNTHETIC_BOX_ORIGIN}/seafhttp/synthetic-preview/${encodeURIComponent(path)}`);
      }
      if (href.startsWith(`${SYNTHETIC_BOX_ORIGIN}/seafhttp/`)) {
        const bytes = await thumbBytes();
        return new Response(bytes, { status: 200, headers: { 'content-type': 'image/png', 'content-length': String(bytes.length) } });
      }
      return Response.json({ error: 'synthetic_preview_read_only' }, { status: 503 });
    },
  };
}

/**
 * @param {object} deps 宿主注入：base/rows/getSession/getAccount/json/readJson/requireCsrf/audit
 *   可选：tables（覆盖表映射）、accountStars（默认复用任务域 previewAccountStars）、
 *   thumbBytes（默认读 scripts/fixtures/demo-attendance.png）、realNameForRef、workflowActivities。
 *   会员端读路径不需要控制台 scope，故不消费 hasScope；未登录由 requirePortalSession 回 401。
 */
export function createMediaSkillsPreview(deps) {
  const { base, rows, getSession, getAccount, json, readJson, requireCsrf, audit } = deps;
  const now = Date.now();
  const tables = { ...MEDIA_SKILL_TABLES, ...(deps.tables || {}) };
  const recordAudit = typeof audit === 'function' ? audit : async () => {};
  const accountStars = typeof deps.accountStars === 'function' ? deps.accountStars : previewAccountStars;
  let bytesPromise = null;
  const thumbBytes = typeof deps.thumbBytes === 'function'
    ? deps.thumbBytes
    : () => (bytesPromise ||= readFile(fileURLToPath(new URL('./fixtures/demo-attendance.png', import.meta.url))));
  const config = syntheticBoxConfig(thumbBytes);

  const seeds = [
    [tables.project, projectRows(), ['活动ID', '活动名称']],
    [tables.media, mediaRows(now), ['照片ID']],
    [tables.skill, skillRows(now), ['技能ID']],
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
   * 构造时播一次；每次命中再补齐一次。宣传域切片是整表赋值
   * （rows[MEDIA_TABLE] = mediaRows(now)），若它在本模块之后构造就会覆盖掉本人行，
   * 请求前补齐让两种构造顺序都拿到同一份数据。
   */
  function ensureSeeded() {
    for (const [table, seed, keys] of seeds) merge(table, seed, keys);
  }
  ensureSeeded();

  const businessAccountRef = session => ACCOUNTS.get(session?.username)?.accountId || session?.username || '';
  const ownsBusinessRef = (session, value) => [session?.username, businessAccountRef(session)].includes(String(value || ''));
  const realNameFor = session => ACCOUNTS.get(session?.username)?.realName
    || String(getAccount?.()?.realName || session?.username || '');
  const realNameForRef = ref => {
    const key = String(ref || '');
    for (const [username, entry] of ACCOUNTS) {
      if (username === key || entry.accountId === key) return entry.realName;
    }
    return String(deps.realNameForRef?.(ref) || '');
  };

  // 生产 requirePortalSession 自己写 401（server.js:4286-4293）；预览宿主的
  // requirePortalSession 只返回 null，这里必须补上响应，否则请求会挂住。
  const requirePortalSession = (_req, res) => {
    const session = getSession();
    if (session) return session;
    json(res, 401, { ok: false, code: 'login_required', message: '该操作需要先登录活动平台。' });
    return null;
  };

  const shared = {
    json,
    readJson,
    getBase: async () => base,
    recordAudit,
    enforceLimit: () => {},
    requirePortalSession,
    requireCsrf,
    ownsBusinessRef,
    businessAccountRef,
    config,
  };

  const mediaCtx = {
    ...shared,
    resolveRealName: session => realNameFor(session),
    tables: { media: tables.media, project: tables.project },
    // 未注入时 listActivityNames 退化为只读本库活动项目表，与生产 ctx 缺能力时一致。
    ...(typeof deps.workflowActivities === 'function' ? { workflowActivities: deps.workflowActivities } : {}),
  };

  const skillCtx = {
    ...shared,
    accountStars,
    displayName: session => realNameFor(session),
    realNameForRef,
    // 预览不把星级写回账号表：审核写路径不在本模块覆盖范围。
    applyAccountStars: async () => {},
    tables: { task: tables.task, claim: tables.claim, skill: tables.skill, account: tables.account },
  };

  const owns = pathname => pathname === '/api/public/media'
    || pathname.startsWith('/api/public/media/')
    || pathname === '/api/portal/skills'
    || pathname.startsWith('/api/portal/skills/');

  async function handle(req, res, url) {
    if (!owns(url.pathname)) return false;
    ensureSeeded();
    const skills = url.pathname === '/api/portal/skills' || url.pathname.startsWith('/api/portal/skills/');
    const handled = skills
      ? await portalSkillRoutes(req, res, url, skillCtx)
      : await mediaRoutes(req, res, url, mediaCtx);
    return handled !== false;
  }

  return { handle, owns };
}