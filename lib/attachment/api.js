/**
 * 内容投稿附件域路由：槽位申请、服务端中转上传、删除与审核端读取。
 *
 * 挂载前缀：
 *   · /api/public/attachments*          —— 门户侧（登录 + CSRF + 分桶限流）
 *   · /api/outreach/public-submissions/:id/attachments —— 控制台 outreach scope
 *
 * ctx 注入契约（对齐 lib/events/api.js 的 eventsOpsRoutes 模式）：
 *   json / readJson / getBase / recordAudit / enforceLimit /
 *   requirePortalSession / requireCsrf / requireConsoleAccess /
 *   ownsBusinessRef / tables{ attachment, submission, project } / config{ njubox* }
 *
 * v3.1 存储架构（Table 元数据 + NJU Box 文件云存储双备份）：
 *   · 写路径（上传/删除）只走 lib/attachment/box.js（box.nju.edu.cn Seafile）
 *   · Box 路径布局：/<部门>/<活动名>/<附件ID>/<安全文件名>
 *     （部门与活动由投稿表单必填，申请槽位时写入附件表「中心」「活动名」两列）
 *   · 活动名白名单：必须命中活动项目表在该部门下的候选（v3.2 起服务端强制，禁手填）
 *   · 表内坐标：存储提供商='njubox'，Bucket=资料库ID，对象Key=Box 完整路径
 *   · 读侧按「存储提供商」列分派：njubox → Box 临时直链（现取现用）；
 *     aliyun-oss 历史行保留签名链接兼容（v2 起不再产生新的 OSS 行）
 *   · Box 未配置时上传端点返回 503，投稿页自动退回「贴链接」模式
 *
 * 上传仍走服务端中转：浏览器只与本站通信，CSP 保持 connect-src 'self'。
 * 2026-11-26 起大文件优先浏览器直传 NJU Box；中转仅作兜底。
 */

import * as box from './box.js';
import * as oss from './oss.js';
import { assertActivityFromCatalog } from './activities.js';
import { readPagedRows } from '../http/paged-rows.js';
import { rowsByValues } from '../http/rows-by-values.js';
import { ALLOWED_UPLOAD_HINT as ALLOWED_MIME_HINT, DIRECT_UPLOAD_MAX_BYTES,
  DIRECT_UPLOAD_THRESHOLD_BYTES, RELAY_UPLOAD_MAX_BYTES,
  fileRuleFor as uploadRuleFor } from '../../public/app/shared/upload-limits.js';
import {
  ARCHIVE_REQUIRED_CATEGORIES,
  ARTICLE_CATEGORIES,
  ATTACHMENT_PROVIDER_NJUBOX,
  ATTACHMENT_STATUS,
  attachmentFromRow,
  attachmentIdentifier,
  attachmentRow,
  DEFAULT_ARCHIVE_CENTER,
  DEFAULT_ARCHIVE_ACTIVITY,
  DEFAULT_ARCHIVE_PATH,
  DESIGN_WORKGROUP_PATH,
  MEDIA_CENTERS,
  archiveRequiredForCategory,
  defaultArchiveTarget,
  isDefaultArchiveTarget,
  normalizeMediaCenter,
  sanitizeDirname,
  sanitizeFilename,
  submissionStoragePath,
} from './store.js';

/** 服务端中转上限，直传文件另按共享策略校验。 */
const MAX_UPLOAD_BYTES = RELAY_UPLOAD_MAX_BYTES + 8 * 1024 * 1024;
/** 每篇投稿最多可绑定附件数。2026-12-01 由 6 提到 12（用户要求）。 */
export const MAX_FILES_PER_SUBMISSION = 12;
/** 每账号「待上传/已上传未绑定」并存上限（防囤积）。不能低于单篇上限，
    否则一篇投 12 个附件时，第 11 个会先被配额挡住。 */
export const MAX_UNBOUND_PER_ACCOUNT = 12;
/** 槽位申请限流（次/小时/客户端）。 */
export const SLOT_LIMIT_PER_HOUR = 20;

export { SPREADSHEET_MIME_PATTERN } from '../../public/app/shared/upload-limits.js';

const ruleFor = uploadRuleFor;
const directRuleFor = (mimeType, filename) => {
  const rule = uploadRuleFor(mimeType, filename);
  return rule && rule.maxSize <= DIRECT_UPLOAD_MAX_BYTES ? rule : null;
};

/** 直传票据记录与中转行分开存放：只有本人、未绑定的槽位能领票据。 */
const uploadTickets = new Map();
const UPLOAD_TICKET_TTL_MS = 60 * 60 * 1000;
const UPLOAD_TICKET_LIMIT = 500;

/** 测试与运维用：清空直传票据。 */
export function clearAttachmentUploadTickets() { uploadTickets.clear(); }

function readUploadTicket(id, now = Date.now()) {
  const ticket = uploadTickets.get(String(id || ''));
  if (!ticket) return null;
  if (ticket.expiresAt <= now || (ticket.confirmedAt && Date.now() - ticket.confirmedAt > 5 * 60 * 1000)) {
    uploadTickets.delete(ticket.id);
    return null;
  }
  return ticket;
}

function pruneUploadTickets(now = Date.now()) {
  for (const [id, ticket] of uploadTickets) if (ticket.expiresAt <= now) uploadTickets.delete(id);
  while (uploadTickets.size > UPLOAD_TICKET_LIMIT) uploadTickets.delete(uploadTickets.keys().next().value);
}

/** 收集请求体为 Buffer，超出上限抛 413（对齐 lib/events/api.js 的 readBodyBuffer）。 */
async function readBodyBuffer(req, maxBytes = MAX_UPLOAD_BYTES) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) {
      const error = new Error(`上传文件超过 ${Math.floor(maxBytes / (1024 * 1024))}MB 上限`);
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/**
 * 读「投稿附件表」全部行。
 *
 * 必须翻页：SeaTable 的 listRows 是**单次请求**，服务端单页上限 1000，且返回值不带
 * 任何截断标记（见 node_modules/seatable-api/lib/api-gateway.js 与 lib/http/paged-rows.js）。
 * 所以写成 `listRows(表, '', '', false, '', 1000)` 时，这张只增不删的累积表一旦越过
 * 1000 行，页外的行在下面五个调用点上会**整批失联**：
 *   · GET /mine                    → 新上传的附件不出现，「待绑定附件」恒为空
 *   · POST 上传槽位 / DELETE 附件   → 报「槽位不存在 / 附件不存在」，重传永远过不去
 *   · GET 审核端附件                → 审核人看不到近期投稿的附件
 *   · 槽位配额统计                  → 少算，形同放开上限
 *
 * 因此统一走 readPagedRows 并**要求读全**：宁可明确 503，也不拿半张表做归属判定
 * （与 server.js 的 readSubmissionAttachmentRows 同口径）。
 */
async function listAttachmentRows(ctx) {
  const client = await ctx.getBase();
  return readPagedRows(client, ctx.tables.attachment, { requireComplete: true, maxRows: 20_000 });
}

/**
 * Point lookups must not read the whole attachment table. SeaTable's SQL
 * endpoint is throttled separately with a bounded retry; any incomplete or
 * throttled result fails closed so ownership is never decided from half a table.
 */
async function attachmentRowsById(ctx, ids) {
  const client = await ctx.getBase();
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return [];
  if (!client.query) return listAttachmentRows(ctx);
  const rows = await rowsByValues(client, ctx.tables.attachment, '附件ID', unique);
  if (rows.length > unique.length) throw new Error('attachment_index_ambiguous');
  return rows;
}

/** 门户视图：只暴露展示所需字段，不泄露对象存储内部坐标。 */
function toPortalView(record) {
  return {
    id: record.id,
    filename: record.filename,
    mimeType: record.mimeType,
    size: record.size,
    status: record.status,
    uploadedAt: record.uploadedAt || null,
  };
}

/** 审核视图：附带校验和与对象坐标，便于人工核验与运维排查。 */
function toConsoleView(record) {
  return {
    id: record.id,
    filename: record.filename,
    mimeType: record.mimeType,
    size: record.size,
    checksum: record.checksum,
    bucket: record.bucket,
    objectKey: record.objectKey,
    status: record.status,
    uploader: record.uploader,
    uploadedAt: record.uploadedAt || null,
    boundAt: record.boundAt || null,
  };
}

/** 附件配置公告：前端据此渲染上传区与降级提示。 */
function attachmentConfig(ctx) {
  const status = box.boxStatus(ctx.config);
  return {
    storageConfigured: status.configured,
    provider: ATTACHMENT_PROVIDER_NJUBOX,
    maxFilesPerSubmission: MAX_FILES_PER_SUBMISSION,
    maxUnboundPerAccount: MAX_UNBOUND_PER_ACCOUNT,
    acceptedHint: ALLOWED_MIME_HINT,
    directUpload: true,
    directUploadThreshold: DIRECT_UPLOAD_THRESHOLD_BYTES,
    directUploadMaxBytes: DIRECT_UPLOAD_MAX_BYTES,
    relayUploadMaxBytes: RELAY_UPLOAD_MAX_BYTES,
    // 文创设计投稿的固定归档目录（前端只做提示，真正落点由服务端决定）。
    designWorkgroupDir: DESIGN_WORKGROUP_PATH,
    // 2026-11-09：非活动类栏目的固定归档目录。前端据此渲染折叠态，
    // 服务端在申请槽位时同样按这套字典强制改写，两边只认这一份来源。
    defaultArchiveDir: DEFAULT_ARCHIVE_PATH,
    defaultArchive: { center: DEFAULT_ARCHIVE_CENTER, activity: DEFAULT_ARCHIVE_ACTIVITY },
    archiveRequiredCategories: ARCHIVE_REQUIRED_CATEGORIES,
  };
}

/**
 * 门户侧路由总入口。返回 false 表示路径不属于本域，交还 server.js。
 * 所有子路由都要求登录；写操作额外过 CSRF。
 */
export async function attachmentRoutes(req, res, url, ctx) {
  const tail = decodeURIComponent(url.pathname.replace(/^\/api\/public\/attachments\/?/, ''));
  const session = ctx.requirePortalSession(req, res);
  if (!session) return;

  // POST /api/public/attachments/:id/upload-ticket —— 浏览器直传 NJU Box 的短期票据
  const ticketMatch = tail.match(/^([A-Za-z0-9-]+)\/(upload-ticket|confirm)$/);
  if (ticketMatch && req.method === 'POST') {
    if (!ctx.requireCsrf(req, res, session)) return;
    return ticketMatch[2] === 'upload-ticket'
      ? handleUploadTicket(req, res, ctx, session, ticketMatch[1])
      : handleUploadConfirm(req, res, ctx, session, ticketMatch[1]);
  }

  // GET /api/public/attachments/mine —— 我的待绑定附件 + 配置公告
  if (req.method === 'GET' && tail === 'mine') {
    const rows = await listAttachmentRows(ctx);
    const mine = rows
      .filter((row) => String(row['投稿ID'] || '') === '' && String(row['上传状态'] || '') !== ATTACHMENT_STATUS.deleted)
      .map((row) => attachmentFromRow(row))
      .filter((record) => ctx.ownsBusinessRef(session, record.uploader))
      .sort((a, b) => String(b.uploadedAt || '').localeCompare(String(a.uploadedAt || '')));
    return ctx.json(res, 200, { ok: true, attachments: mine.map(toPortalView), config: attachmentConfig(ctx) });
  }

  // POST /api/public/attachments —— 申请上传槽位
  if (req.method === 'POST' && tail === '') {
    if (!ctx.requireCsrf(req, res, session)) return;
    return handleSlot(req, res, ctx, session);
  }

  const idMatch = tail.match(/^([A-Za-z0-9-]+)$/);
  if (!idMatch) return false;

  // POST /api/public/attachments/:id —— 中转上传（multipart，file 字段）
  if (req.method === 'POST') {
    if (!ctx.requireCsrf(req, res, session)) return;
    return handleUpload(req, res, ctx, session, idMatch[1]);
  }

  // DELETE /api/public/attachments/:id —— 删除（本人 + 未绑定）
  if (req.method === 'DELETE') {
    if (!ctx.requireCsrf(req, res, session)) return;
    return handleDelete(req, res, ctx, session, idMatch[1]);
  }

  return false;
}

/** 申请槽位：只登记元数据与「待上传」状态，不触碰对象存储。 */
async function handleSlot(req, res, ctx, session) {
  ctx.enforceLimit(req, 'attachments', SLOT_LIMIT_PER_HOUR);
  const body = await ctx.readJson(req);
  const filename = sanitizeFilename(body.filename);
  const mimeType = String(body.mimeType || '').trim().toLowerCase();
  const size = Number(body.size);
  if (!filename) return ctx.json(res, 400, { ok: false, message: '缺少有效文件名。' });
  const rule = ruleFor(mimeType, filename);
  if (!rule) return ctx.json(res, 415, { ok: false, code: 'attachment_type_unsupported', message: `暂不支持该文件类型。支持：${ALLOWED_MIME_HINT}。` });
  if (!Number.isFinite(size) || size <= 0) return ctx.json(res, 400, { ok: false, message: '文件大小无效。' });
  if (size > rule.maxSize) {
    return ctx.json(res, 413, { ok: false, code: 'attachment_too_large', message: `${rule.label} 以内的文件才能上传。` });
  }

  const rows = await listAttachmentRows(ctx);
  const mine = rows
    .map((row) => attachmentFromRow(row))
    .filter((record) => ctx.ownsBusinessRef(session, record.uploader)
      && !record.submissionId
      && record.status !== ATTACHMENT_STATUS.deleted);
  if (mine.length >= MAX_UNBOUND_PER_ACCOUNT) {
    return ctx.json(res, 429, { ok: false, code: 'attachment_quota_exceeded', message: `待绑定附件已有 ${mine.length} 个（上限 ${MAX_UNBOUND_PER_ACCOUNT}），请先提交投稿或删除不需要的文件。` });
  }

  // v3.1 存储归位：部门（白名单）+ 活动名决定 Box 落点，申请槽位时即校验。
  // 2026-10-27：文创设计（track='design'）不再选部门/活动，固定落
  // /内容投稿/文创设计工作组/<附件ID>；文字稿件（默认）仍强制部门 + 活动。
  // 2026-11-09：文字稿件再分两路——只有「活动预热 / 活动总结」按表单的
  // 部门 + 活动归档；其余 9 个栏目投稿页已折叠这两项，服务端强制落到
  // /主席团活动/宣新工作组，不看客户端传什么。栏目缺失/未知时按旧口径校验，
  // 保证历史客户端与直接调用 API 的脚本行为不变。
  const track = String(body.track || '').trim() === 'design' ? 'design' : 'article';
  const articleCategory = String(body.articleCategory || '').trim();
  const categoryKnown = ARTICLE_CATEGORIES.includes(articleCategory);
  const fixedArchive = track === 'article' && categoryKnown && !archiveRequiredForCategory(articleCategory);
  let center = '';
  let activity = '';
  if (track === 'article' && fixedArchive) {
    ({ center, activity } = defaultArchiveTarget());
  } else if (track === 'article') {
    center = normalizeMediaCenter(body.center);
    if (!center) {
      return ctx.json(res, 400, { ok: false, code: 'attachment_center_invalid', message: `请先选择所属部门（可选：${MEDIA_CENTERS.join('、')}）。` });
    }
    activity = sanitizeDirname(body.activity);
    if (!activity) {
      return ctx.json(res, 400, { ok: false, code: 'attachment_activity_missing', message: '请先选择所属活动，再上传附件。' });
    }
    // v3.2：活动名必须命中活动项目表在该部门下的候选（与影像模块同一份字典）。
    // 前端已改成纯下拉，这里再兜一道，保证「部门/活动」两级目录不会出现表外名称。
    // 例外：固定归档目标（/主席团活动/宣新工作组）是运营预建的工作组目录，
    // 不是活动项目表里的活动，故跳过白名单校验。
    if (!isDefaultArchiveTarget(center, activity)) {
      try {
        await assertActivityFromCatalog(ctx, center, activity);
      } catch (error) {
        return ctx.json(res, error.statusCode || 400, { ok: false, code: error.code || 'attachment_activity_not_allowed', message: error.message });
      }
    }
  }

  const record = {
    id: attachmentIdentifier(),
    submissionId: '',
    filename,
    mimeType,
    size,
    checksum: '',
    bucket: '',
    objectKey: '',
    status: ATTACHMENT_STATUS.pending,
    uploader: ctx.businessAccountRef(session),
    uploadedAt: '',
    boundAt: '',
    center,
    activity,
  };
  const client = await ctx.getBase();
  await client.appendRow(ctx.tables.attachment, attachmentRow(record));
  await ctx.recordAudit(req, session, 'submission.attachment.slot', record.id, 'success', { filename, mimeType, size, track, center, activity });
  return ctx.json(res, 201, { ok: true, attachment: toPortalView(record), config: attachmentConfig(ctx) });
}

/** 中转上传：multipart → Box 上传 → 回写「已上传」。失败保持待上传可重试。 */
async function handleUpload(req, res, ctx, session, attachmentId) {
  ctx.enforceLimit(req, 'attachments', SLOT_LIMIT_PER_HOUR);
  const rows = await attachmentRowsById(ctx, [attachmentId]);
  const found = rows.find((row) => String(row['附件ID'] || '') === attachmentId);
  if (!found) return ctx.json(res, 404, { ok: false, message: '附件槽位不存在，请刷新后重试。' });
  const record = attachmentFromRow(found);
  if (!ctx.ownsBusinessRef(session, record.uploader)) {
    return ctx.json(res, 403, { ok: false, code: 'attachment_not_owned', message: '仅上传人本人可以操作这个附件。' });
  }
  if (record.submissionId) return ctx.json(res, 409, { ok: false, code: 'attachment_bound', message: '附件已绑定投稿，不能重复上传。' });
  if (record.status === ATTACHMENT_STATUS.deleted) {
    return ctx.json(res, 409, { ok: false, code: 'attachment_deleted', message: '附件已删除。' });
  }

  const status = box.boxStatus(ctx.config);
  if (!status.configured) {
    return ctx.json(res, 503, { ok: false, code: 'njubox_not_configured', message: '文件直传暂未开放（NJU Box 存储未配置），请把作品链接写在正文中投稿。' });
  }

  let buffer;
  try {
    buffer = await readBodyBuffer(req);
  } catch (error) {
    return ctx.json(res, error.statusCode === 413 ? 413 : 400, { ok: false, code: 'attachment_body_invalid', message: error.message });
  }
  let form;
  try {
    form = await new Response(buffer, { headers: { 'content-type': req.headers['content-type'] } }).formData();
  } catch {
    return ctx.json(res, 400, { ok: false, code: 'attachment_form_unparseable', message: '无法解析上传表单。' });
  }
  const file = form.get('file');
  if (!file || !file.size) return ctx.json(res, 400, { ok: false, code: 'attachment_file_missing', message: '缺少上传文件。' });
  const rule = ruleFor(file.type, file.name);
  if (!rule) return ctx.json(res, 415, { ok: false, code: 'attachment_type_unsupported', message: `暂不支持该文件类型。支持：${ALLOWED_MIME_HINT}。` });
  if (file.size > rule.maxSize) {
    return ctx.json(res, 413, { ok: false, code: 'attachment_too_large', message: `${rule.label} 以内的文件才能上传。` });
  }

  const filename = sanitizeFilename(file.name);
  if (!filename) return ctx.json(res, 400, { ok: false, code: 'attachment_name_invalid', message: '文件名无效。' });
  const bufferData = Buffer.from(await file.arrayBuffer());
  // v3.1 落点：/<部门>/<活动名>/<附件ID>/<文件名>
  // 部门与活动在申请槽位时写入附件行（投稿表单必填）。
  const storagePath = submissionStoragePath({
    center: record.center,
    activity: record.activity,
    attachmentId,
  });
  let stored;
  try {
    stored = await box.uploadBuffer(ctx.config, {
      dir: storagePath.dir,
      filename,
      buffer: bufferData,
      contentType: String(file.type || 'application/octet-stream'),
    });
  } catch (error) {
    // Box 失败时保持「待上传」，槽位可重试；错误细节走审计。
    await ctx.recordAudit(req, session, 'submission.attachment.upload', attachmentId, 'failure', { message: error?.message || String(error) });
    return ctx.json(res, error.statusCode || 502, { ok: false, code: error.code || 'njubox_request_failed', message: error.message });
  }

  const now = new Date().toISOString();
  const updated = {
    ...record,
    filename,
    mimeType: String(file.type || record.mimeType || 'application/octet-stream'),
    size: bufferData.length,
    checksum: box.checksum(bufferData),
    provider: ATTACHMENT_PROVIDER_NJUBOX,
    bucket: box.boxStatus(ctx.config).library,
    objectKey: stored.path,
    status: ATTACHMENT_STATUS.uploaded,
    uploadedAt: now,
  };
  const patch = {
    文件名: updated.filename,
    MIME类型: updated.mimeType,
    大小: String(updated.size),
    校验和: updated.checksum,
    存储提供商: ATTACHMENT_PROVIDER_NJUBOX,
    Bucket: updated.bucket,
    对象Key: updated.objectKey,
    上传状态: ATTACHMENT_STATUS.uploaded,
    上传时间: now,
  };
  const client = await ctx.getBase();
  await client.updateRow(ctx.tables.attachment, found._id, patch);
  await ctx.recordAudit(req, session, 'submission.attachment.upload', attachmentId, 'success', { filename, size: updated.size, checksum: updated.checksum, objectKey: stored.path });
  return ctx.json(res, 200, { ok: true, attachment: toPortalView(updated) });
}

/**
 * 大文件直传：服务端只签票据与建目录，浏览器把字节直送 NJU Box。
 * 票据绑定槽位与上传人，落表前必须 listDir 复核真实文件名和大小。
 */
async function attachmentSlotFor(ctx, session, attachmentId) {
  const rows = await attachmentRowsById(ctx, [attachmentId]);
  const found = rows.find((row) => String(row['附件ID'] || '') === attachmentId);
  if (!found) return null;
  const record = attachmentFromRow(found);
  if (!ctx.ownsBusinessRef(session, record.uploader)) return { forbidden: true };
  if (record.submissionId || record.status === ATTACHMENT_STATUS.deleted) return { conflict: true };
  return { found, record };
}

async function handleUploadTicket(req, res, ctx, session, attachmentId) {
  ctx.enforceLimit(req, 'attachments', SLOT_LIMIT_PER_HOUR);
  const located = await attachmentSlotFor(ctx, session, attachmentId);
  if (!located) return ctx.json(res, 404, { ok: false, code: 'attachment_not_found', message: '附件槽位不存在，请刷新后重试。' });
  if (located.forbidden) return ctx.json(res, 403, { ok: false, code: 'attachment_not_owned', message: '仅上传人本人可以操作这个附件。' });
  if (located.conflict) return ctx.json(res, 409, { ok: false, code: 'attachment_unavailable', message: '该附件不能重复上传。' });
  const status = box.boxStatus(ctx.config);
  if (!status.configured) return ctx.json(res, 503, { ok: false, code: 'njubox_not_configured', message: '文件直传暂未开放。' });

  const body = await ctx.readJson(req).catch(() => null);
  const filename = sanitizeFilename(body?.filename);
  if (!filename || filename !== located.record.filename) {
    return ctx.json(res, 400, { ok: false, code: 'attachment_filename_mismatch', message: '文件名与附件槽位不一致，请刷新后重试。' });
  }
  const mimeType = String(body?.mimeType || located.record.mimeType || '').trim().toLowerCase();
  const rule = directRuleFor(mimeType, filename);
  if (!rule) return ctx.json(res, 415, { ok: false, code: 'attachment_type_unsupported', message: `暂不支持该文件类型。支持：${ALLOWED_MIME_HINT}。` });
  const size = Number(body?.size);
  if (!Number.isFinite(size) || size <= 0 || size > DIRECT_UPLOAD_MAX_BYTES) {
    return ctx.json(res, 413, { ok: false, code: 'attachment_too_large', message: `直传文件最大 ${Math.floor(DIRECT_UPLOAD_MAX_BYTES / (1024 * 1024))}MB。` });
  }

  const storagePath = submissionStoragePath({
    center: located.record.center,
    activity: located.record.activity,
    attachmentId,
  });
  try {
    await box.ensureUploadDir(ctx.config, storagePath.dir);
    const uploadUrl = await box.uploadLink(ctx.config, storagePath.dir);
    pruneUploadTickets();
    const ticket = {
      id: `ATT-TKT-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(16).slice(2, 10).toUpperCase()}`,
      attachmentId,
      owner: located.record.uploader,
      filename,
      mimeType,
      size,
      dir: storagePath.dir,
      uploadUrl,
      libraryId: status.library,
      createdAt: Date.now(),
      expiresAt: Date.now() + UPLOAD_TICKET_TTL_MS,
      confirmedAt: 0,
    };
    uploadTickets.set(ticket.id, ticket);
    return ctx.json(res, 201, { ok: true, ticket: {
      id: ticket.id, uploadUrl: ticket.uploadUrl, dir: ticket.dir,
      filename: ticket.filename, expiresAt: new Date(ticket.expiresAt).toISOString(),
    } });
  } catch (error) {
    return ctx.json(res, error.statusCode || 502, { ok: false, code: error.code || 'njubox_request_failed', message: error.message });
  }
}

async function handleUploadConfirm(req, res, ctx, session, attachmentId) {
  ctx.enforceLimit(req, 'attachments', SLOT_LIMIT_PER_HOUR);
  const body = await ctx.readJson(req).catch(() => null);
  const ticket = readUploadTicket(body?.ticketId);
  if (!ticket || ticket.attachmentId !== attachmentId) {
    return ctx.json(res, 409, { ok: false, code: 'attachment_ticket_expired', message: '上传凭据已过期，请重新申请。' });
  }
  if (!ctx.ownsBusinessRef(session, ticket.owner)) {
    return ctx.json(res, 403, { ok: false, code: 'attachment_ticket_not_owned', message: '只能确认自己上传的附件。' });
  }
  const located = await attachmentSlotFor(ctx, session, attachmentId);
  if (!located || located.forbidden || located.conflict) {
    return ctx.json(res, 409, { ok: false, code: 'attachment_unavailable', message: '附件槽位已变化，请刷新后重试。' });
  }
  let entries;
  try {
    entries = await box.listDir(ctx.config, ticket.dir, { libraryId: ticket.libraryId });
  } catch (error) {
    return ctx.json(res, error.statusCode || 502, { ok: false, code: error.code || 'njubox_request_failed', message: error.message });
  }
  const found = (entries || []).find((entry) => entry.type === 'file' && entry.name === ticket.filename);
  if (!found) return ctx.json(res, 409, { ok: false, code: 'attachment_upload_incomplete', message: '云盘里还没看到这个文件，请重新上传。' });
  if (found.size && Math.abs(found.size - ticket.size) > 1) {
    return ctx.json(res, 409, { ok: false, code: 'attachment_upload_size_mismatch', message: '云盘文件大小与本次上传不一致，请重新上传。' });
  }
  // 票据已校验文件与大小；校验收尾可能跨境读取 500MB，失败不能让已上传的文件变成
  // 「待上传」。直接采用槽位申请时声明的 SHA-256 不可信，所以标为空并由后续对账补算。
  const checksum = '';
  const now = new Date().toISOString();
  const updated = {
    ...located.record,
    filename: ticket.filename,
    mimeType: ticket.mimeType,
    size: ticket.size,
    checksum,
    provider: ATTACHMENT_PROVIDER_NJUBOX,
    bucket: ticket.libraryId,
    objectKey: `${ticket.dir}/${ticket.filename}`,
    status: ATTACHMENT_STATUS.uploaded,
    uploadedAt: now,
  };
  const client = await ctx.getBase();
  try {
    await client.updateRow(ctx.tables.attachment, located.found._id, {
      文件名: updated.filename,
      MIME类型: updated.mimeType,
      大小: String(updated.size),
      校验和: checksum,
      存储提供商: ATTACHMENT_PROVIDER_NJUBOX,
      Bucket: updated.bucket,
      对象Key: updated.objectKey,
      上传状态: ATTACHMENT_STATUS.uploaded,
      上传时间: now,
    });
  } catch (error) {
    await ctx.recordAudit(req, session, 'submission.attachment.upload', attachmentId, 'failure',
      { message: error?.message || String(error), reason: 'metadata_write_failed' });
    return ctx.json(res, 502, { ok: false, code: 'attachment_metadata_failed',
      message: '文件已存入云盘，但附件记录写入失败；不用重传，请联系管理员补录。' });
  }
  ticket.confirmedAt = Date.now();
  await ctx.recordAudit(req, session, 'submission.attachment.upload', attachmentId, 'success',
    { filename: ticket.filename, size: updated.size, checksum, mode: 'direct' });
  return ctx.json(res, 200, { ok: true, attachment: toPortalView(updated) });
}

/** 删除：仅本人且未绑定；先删 Box 文件与附件目录，再回写「已删除」（幂等）。 */
async function handleDelete(req, res, ctx, session, attachmentId) {
  const rows = await attachmentRowsById(ctx, [attachmentId]);
  const found = rows.find((row) => String(row['附件ID'] || '') === attachmentId);
  if (!found) return ctx.json(res, 404, { ok: false, message: '附件不存在。' });
  const record = attachmentFromRow(found);
  if (!ctx.ownsBusinessRef(session, record.uploader)) {
    return ctx.json(res, 403, { ok: false, code: 'attachment_not_owned', message: '仅上传人本人可以操作这个附件。' });
  }
  if (record.submissionId) {
    return ctx.json(res, 409, { ok: false, code: 'attachment_bound', message: '附件已绑定投稿，删除需通过投稿撤回流程。' });
  }
  if (record.status === ATTACHMENT_STATUS.deleted) {
    return ctx.json(res, 200, { ok: true });
  }
  const status = box.boxStatus(ctx.config);
  if (record.objectKey && status.configured && record.provider === ATTACHMENT_PROVIDER_NJUBOX) {
    try {
      await box.deleteFile(ctx.config, record.objectKey);
      // v3.1：附件专属目录 <部门>/<活动名>/<附件ID> 已空时顺手清掉；失败不影响删除语义。
      // 严格用「记录里的部门+活动」重算落点比对，绝不误删二级活动目录。
      // 缺部门/活动的历史行重算后不匹配 → 只删文件、保留目录。
      const dirPath = record.objectKey.slice(0, record.objectKey.lastIndexOf('/'));
      const expected = submissionStoragePath({
        center: record.center,
        activity: record.activity,
        attachmentId: record.id,
      }).dir;
      if (dirPath && dirPath === expected) {
        await box.deleteDir(ctx.config, dirPath).catch(() => {});
      }
    } catch (error) {
      await ctx.recordAudit(req, session, 'submission.attachment.delete', attachmentId, 'failure', { message: error?.message || String(error) });
      return ctx.json(res, error.statusCode || 502, { ok: false, code: error.code || 'njubox_request_failed', message: `NJU Box 删除失败，请稍后重试。${error.message}` });
    }
  }
  const client = await ctx.getBase();
  await client.updateRow(ctx.tables.attachment, found._id, { 上传状态: ATTACHMENT_STATUS.deleted });
  await ctx.recordAudit(req, session, 'submission.attachment.delete', attachmentId, 'success', { filename: record.filename });
  return ctx.json(res, 200, { ok: true });
}

/**
 * 审核端读取：GET /api/outreach/public-submissions/:id/attachments。
 * 守卫（outreach scope）由 server.js 的通用控制台守卫完成，这里只做读取。
 * 附件以「投稿ID」列为主索引；链接按「存储提供商」分派：
 *   njubox → Box 临时直链（现取现用，有时效）；aliyun-oss 历史行 → V4 签名链接。
 */
export async function outreachSubmissionAttachments(req, res, ctx, submissionId) {
  const client = await ctx.getBase();
  const rows = client.query
    ? await rowsByValues(client, ctx.tables.attachment, '投稿ID', [submissionId])
    : await listAttachmentRows(ctx);
  const records = rows
    .map((row) => attachmentFromRow(row))
    .filter((record) => record.submissionId === submissionId && record.status !== ATTACHMENT_STATUS.deleted)
    .sort((a, b) => String(a.uploadedAt || '').localeCompare(String(b.uploadedAt || '')));
  const status = box.boxStatus(ctx.config);
  const links = {};
  if (records.length && status.configured) {
    for (const record of records) {
      if (record.status !== ATTACHMENT_STATUS.uploaded || !record.objectKey) continue;
      if (record.provider === ATTACHMENT_PROVIDER_NJUBOX) {
        try {
          links[record.id] = await box.fileLink(ctx.config, record.objectKey);
        } catch { /* 单个文件直链失败不阻塞整批返回 */ }
      } else if (oss.ossStatus(ctx.config).configured) {
        links[record.id] = oss.signedUrl(ctx.config, record.objectKey);
      }
    }
  }
  return ctx.json(res, 200, {
    ok: true,
    attachments: records.map(toConsoleView),
    links,
    storageConfigured: status.configured,
    provider: ATTACHMENT_PROVIDER_NJUBOX,
  });
}

/** 投稿提交时的附件绑定校验：返回可绑定记录；任何不满足即抛 400/403/409。 */
export function validateAttachmentBinding(session, body, rows, { ownsBusinessRef }) {
  const requested = Array.isArray(body?.attachmentIds) ? body.attachmentIds : [];
  const ids = [...new Set(requested.map((id) => String(id || '').trim()).filter(Boolean))];
  if (!ids.length) return [];
  if (ids.length > MAX_FILES_PER_SUBMISSION) {
    const error = new Error(`每篇投稿最多绑定 ${MAX_FILES_PER_SUBMISSION} 个附件。`);
    error.statusCode = 400;
    throw error;
  }
  const byId = new Map(rows.map((row) => [String(row['附件ID'] || ''), row]));
  const bound = [];
  for (const id of ids) {
    const row = byId.get(id);
    if (!row) {
      const error = new Error(`附件 ${id} 不存在，请移除后重新提交。`);
      error.statusCode = 400;
      throw error;
    }
    const record = attachmentFromRow(row);
    if (!ownsBusinessRef(session, record.uploader)) {
      const error = new Error(`附件 ${record.filename || id} 不属于当前账号。`);
      error.statusCode = 403;
      throw error;
    }
    if (record.submissionId) {
      const error = new Error(`附件 ${record.filename || id} 已绑定其他投稿。`);
      error.statusCode = 409;
      throw error;
    }
    if (record.status !== ATTACHMENT_STATUS.uploaded) {
      const error = new Error(`附件 ${record.filename || id} 尚未完成上传，请先上传或移除。`);
      error.statusCode = 400;
      throw error;
    }
    bound.push({ row, record });
  }
  return bound;
}
