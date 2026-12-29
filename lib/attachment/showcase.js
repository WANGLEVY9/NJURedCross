/**
 * 宣传展示板块路由：纯展示（长方形卡片：封面图 + 标题 + 超链接）。
 *
 * 挂载前缀：
 *   /api/public/showcase*   —— 公开读取（无需登录）
 *   /api/console/showcase*  —— 控制台维护（登录 + 权限，写操作走 CSRF）
 *
 * v2 架构：
 *   · 数据源双方案共用同一张「宣传展示表」：
 *       来源='手动导入'  ← scripts/import-showcase.mjs（后台批量导入 JSON/CSV）
 *       来源='公众号抓取' ← lib/attachment/showcase-source.js（适配层）
 *   · 封面图实体存 NJU Box /宣传展示/；封面 URL 经本服务 302 到新鲜
 *     seafhttp 直链，浏览器 <img> 直接加载（CSP img-src https: 已放开）
 *   · 无硬编码路径：Box 目录与库 ID 全走 .env 配置
 *
 * v3 S7（N2 / D12）：新增控制台半自动导入接口，把「粘几条公众号链接 →
 * 一键抓封面 + 正文图 → 落展示表」搬到网页端，取代原来的 .exe 脚本。
 *
 * ctx 注入契约（公开域）：
 *   json / getBase / tables{ showcase } / config{ njubox* } / enforceLimit
 * ctx 注入契约（控制台域）：
 *   上述全部 + session / readJson / recordAudit / boxConfig
 */

import * as box from './box.js';
import * as showcaseImport from './showcase-import.js';
import { readCoverAttachments, readCoverSubmissions } from './design-cover-rows.js';
import { coverFilenameFromUrl } from './showcase-source.js';
import { displayRead } from '../http/display-reads.js';
import { readPagedRows } from '../http/paged-rows.js';
import { assertRequestActive } from '../http/request-budget.js';
import { safeExternalUrl } from '../http/url-safety.js';
import {
  DESIGN_CATEGORIES,
  SHOWCASE_GROUPS,
  groupBySection,
  parseAttachmentRefs,
  sanitizeDirname,
  showcaseFromRow,
  showcaseRow,
} from './store.js';

const MAX_ROWS = 20_000;
const PUBLIC_BOARD_TTL_MS = 5_000;

/**
 * 读取控制台展示行。
 *
 * 与 lib/attachment/api.js 的 listAttachmentRows 同因同治：SeaTable 单次 listRows
 * 只回一页（服务端上限 1000）且不带截断标记，写成 listRows(..., 2000) 实际仍只拿到
 * 前 1000 行 —— 展示表越千行后，广场尾部条目、控制台列表、文创展示板会静默漏数据。
 * 展示列表容忍部分结果。文创封面由 design-cover-rows.js 单独要求完整读。
 */
async function readTableRows(ctx, table) {
  const client = await ctx.getBase();
  return readPagedRows(client, table, { maxRows: MAX_ROWS });
}

// 两块展示板独立失效。截断时保留原有的部分展示能力，下一次请求重新取数。
// 仅保留公开投影和普通封面的路径索引。文创封面仍逐次核验审核状态和附件。
function readBoard(client, table, kind, project, ttlMs) {
  return displayRead(client, `showcase:${kind}:${table}`, async () => {
    const rows = await readPagedRows(client, table, { maxRows: MAX_ROWS });
    return { ...project(rows), truncated: rows.readMeta.truncated };
  }, ttlMs, [table], { staleMs: 0, cacheIf: board => !board.truncated });
}

function postBoard(rows) {
  const covers = new Map();
  const items = rows.filter(isVisible).map(showcaseFromRow);
  for (const item of items) {
    item.link = safeExternalUrl(item.link) || '';
    // 与原来的 find 一样，重复编号取表中首个带封面的条目，不受展示排序影响。
    if (item.coverPath && !covers.has(item.id)) covers.set(item.id, item.coverPath);
  }
  const cards = items
    .filter(item => item.title && (item.link || item.coverPath))
    .sort((a, b) => (a.order - b.order) || b.createdAt.localeCompare(a.createdAt))
    .map(item => ({
      id: item.id,
      title: item.title,
      link: item.link,
      group: item.showGroup || item.group || '',
      coverUrl: item.coverPath ? `/api/public/showcase/covers/${encodeURIComponent(item.id)}` : null,
      source: item.source,
    }));
  const groups = groupBySection(cards, { key: 'group', preferred: SHOWCASE_GROUPS, fallback: '精选推荐' });
  return { groups, total: cards.length, covers };
}

function designBoard(rows) {
  const cards = [];
  for (const row of rows) {
    if (String(row['类别'] || '') !== '文创设计' || String(row['审核状态'] || '') !== '已通过') continue;
    const title = String(row['作品标题'] || row['标题'] || '');
    if (!title) continue;
    const id = String(row['投稿ID'] || '');
    cards.push({
      id, title,
      penName: String(row['笔名'] || row['对外署名'] || '') || '匿名创作者',
      group: String(row['文创类别'] || ''),
      coverUrl: String(row['附件引用'] || '').trim() ? `/api/public/showcase/design-cover/${encodeURIComponent(id)}` : null,
    });
  }
  const groups = groupBySection(cards, { key: 'group', preferred: DESIGN_CATEGORIES, fallback: '其他' });
  return { groups, total: cards.length };
}

/**
 * 展示板块路由总入口（公开）。返回 false 表示路径不属于本域。
 * GET /api/public/showcase           —— 分组卡片数据
 * GET /api/public/showcase/covers/:id —— 封面 302 到 Box 新鲜直链
 */
export async function showcaseRoutes(req, res, url, ctx) {
  const tail = decodeURIComponent(url.pathname.replace(/^\/api\/public\/showcase\/?/, ''));
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  const ttlMs = req.method === 'GET' ? Math.min(ctx.readTtlMs ?? PUBLIC_BOARD_TTL_MS, PUBLIC_BOARD_TTL_MS) : 0;

  if (tail === '') {
    ctx.enforceLimit(req, 'showcase', 120);
    const client = await ctx.getBase();
    const [posts, designs] = await Promise.all([
      readBoard(client, ctx.tables.showcase, 'posts', postBoard, ttlMs),
      ctx.tables.submission ? readBoard(client, ctx.tables.submission, 'designs', designBoard, ttlMs) : { groups: [], total: 0 },
    ]);
    assertRequestActive();

    return ctx.json(res, 200, {
      ok: true,
      // 兼容旧客户端：groups 保留为「公众号推文」分节；新增 boards 双板结构。
      groups: posts.groups,
      boards: {
        posts: { title: '公众号推文', groups: posts.groups, total: posts.total },
        designs: { title: '文创展示', groups: designs.groups, total: designs.total },
      },
      total: posts.total + designs.total,
    });
  }

  const coverMatch = tail.match(/^covers\/([A-Za-z0-9-]+)$/);
  if (coverMatch) {
    ctx.enforceLimit(req, 'showcase', 240);
    const posts = await readBoard(await ctx.getBase(), ctx.tables.showcase, 'posts', postBoard, ttlMs);
    assertRequestActive();
    const coverPath = posts.covers.get(coverMatch[1]);
    if (!coverPath) {
      res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, message: '封面不存在。' }));
      return true;
    }
    const status = box.boxStatus(ctx.config);
    if (!status.configured) {
      res.writeHead(503, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, message: '封面存储未配置。' }));
      return true;
    }
    try {
      // v3：资料库级令牌自带库身份，不再按行取 repoId；旧行（带 repoId 的主库）同样走主库。
      const link = await box.fileLink(ctx.config, coverPath);
      res.writeHead(302, { location: link, 'cache-control': 'no-store' });
      res.end();
    } catch {
      res.writeHead(502, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, message: '封面暂时无法访问，请稍后重试。' }));
    }
    return true;
  }

  // GET /api/public/showcase/design-cover/:submissionId —— 文创作品封面 302（已通过投稿的首张图片附件）
  const designCoverMatch = tail.match(/^design-cover\/([A-Za-z0-9-]+)$/);
  if (designCoverMatch) {
    ctx.enforceLimit(req, 'showcase', 240);
    const status = box.boxStatus(ctx.config);
    if (!status.configured) {
      res.writeHead(503, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, message: '封面存储未配置。' }));
      return true;
    }
    const submissionId = designCoverMatch[1];
    // 每次核验审核状态。同一轮内一起到达的请求可合并查询，后续请求不复用本轮结果。
    const client = await ctx.getBase();
    const submissions = await readCoverSubmissions(client, ctx.tables.submission, [submissionId], ttlMs > 0);
    assertRequestActive();
    const submission = submissions.find(row => row['投稿ID'] === submissionId
      && row['类别'] === '文创设计' && row['审核状态'] === '已通过');
    if (!submission) {
      res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, message: '作品不存在或未通过审核。' }));
      return true;
    }
    const attachmentIds = parseAttachmentRefs(submission['附件引用']);
    if (!attachmentIds.length || !ctx.tables.attachment) {
      res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, message: '作品暂无封面图片。' }));
      return true;
    }
    const attachments = await readCoverAttachments(client, ctx.tables.attachment, attachmentIds, ttlMs > 0);
    assertRequestActive();
    // 历史附件可能没有绑定列，已明确绑定到其他投稿的文件不可作为本作品封面。
    const cover = attachments.find(row => attachmentIds.includes(row['附件ID'])
      && (!row['投稿ID'] || row['投稿ID'] === submissionId)
      && String(row['MIME类型'] || '').startsWith('image/') && row['上传状态'] === '已上传' && row['对象Key']);
    if (!cover) {
      res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, message: '作品封面图片不可用。' }));
      return true;
    }
    try {
      const link = await box.fileLink(ctx.config, cover['对象Key']);
      res.writeHead(302, { location: link, 'cache-control': 'no-store' });
      res.end();
    } catch {
      res.writeHead(502, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, message: '封面暂时无法访问，请稍后重试。' }));
    }
    return true;
  }

  return false;
}

/** 供导入脚本/适配层复用的行写入（appendRow 的领域封装）。 */
export async function appendShowcaseItem(ctx, item) {
  const client = await ctx.getBase();
  return client.appendRow(ctx.tables.showcase, {
    条目ID: item.id,
    分组: item.group || '',
    标题: item.title,
    链接: item.link,
    封面路径: item.coverPath || '',
    库ID: item.repoId || '',
    排序: String(Number.isFinite(Number(item.order)) ? Number(item.order) : 0),
    来源: item.source || '手动导入',
    创建时间: item.createdAt || new Date().toISOString(),
  });
}

/* ==========================================================================
   v3 S7（N2 / D12）：控制台宣传展示维护
   --------------------------------------------------------------------------
   鉴权由 server.js 前置把关（requireConsoleAccess + 写操作 requireCsrf），
   本模块只负责业务；每条写操作都记审计。

   接口一览：
     POST   /api/console/showcase/extract        —— 粘链接 → 抓取 + 导入
     GET    /api/console/showcase/items          —— 列表（分栏目，带库状态）
     PATCH  /api/console/showcase/items/:id      —— 改栏目 / 排序 / 上下架
     DELETE /api/console/showcase/items/:id      —— 删除条目不删文件
   ========================================================================== */

/** 单次最多导入多少条链接（防止一次粘贴几百条把服务器拖住）。 */
const EXTRACT_MAX_LINKS = 30;

async function listShowcaseRowsWithId(ctx) {
  return readTableRows(ctx, ctx.tables.showcase);
}

/** GET /api/console/showcase/items —— 全量列表 + 分栏目 + 库配置状态。 */
async function handleConsoleList(res, ctx) {
  const rows = await listShowcaseRowsWithId(ctx);
  const items = rows
    .map((row) => ({ rowId: row._id, ...showcaseFromRow(row) }))
    .sort((a, b) => (a.order - b.order) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  const groups = groupBySection(
    items.map((item) => ({ ...item, group: item.showGroup || item.group || '' })),
    { key: 'group', preferred: SHOWCASE_GROUPS, fallback: '精选推荐' },
  );
  return ctx.json(res, 200, {
    ok: true,
    items,
    total: items.length,
    groups,
    categories: SHOWCASE_GROUPS,
    libraries: box.boxLibrariesStatus(ctx.boxConfig || ctx.config || {}),
  });
}

/**
 * POST /api/console/showcase/extract
 * body: { links: string[] | string, category, withBodyImages, order? }
 * 逐条回显成功 / 失败 / 已存在，失败绝不静默。
 */
async function handleExtract(req, res, ctx, session) {
  ctx.enforceLimit?.(req, 'showcase', 60);
  const body = await ctx.readJson(req).catch(() => ({}));
  const raw = Array.isArray(body.links) ? body.links : String(body.links || '').split(/\r?\n/);
  const links = raw.map((line) => String(line || '').trim()).filter(Boolean);
  if (!links.length) {
    return ctx.json(res, 400, { ok: false, code: 'showcase_links_missing', message: '请至少粘贴一条文章链接（每行一条）。' });
  }
  if (links.length > EXTRACT_MAX_LINKS) {
    return ctx.json(res, 413, {
      ok: false, code: 'showcase_links_too_many',
      message: `单次最多导入 ${EXTRACT_MAX_LINKS} 条链接（当前 ${links.length} 条）。`,
    });
  }
  const category = String(body.category || '').trim();
  if (category && !SHOWCASE_GROUPS.includes(category)) {
    return ctx.json(res, 400, {
      ok: false, code: 'showcase_category_invalid',
      message: `展示分类必须是：${SHOWCASE_GROUPS.join(' / ')}。`,
    });
  }
  const withBodyImages = body.withBodyImages === true || body.withBodyImages === 'true';

  let result;
  try {
    result = await showcaseImport.extractAndImport(ctx, { links, category, withBodyImages });
  } catch (error) {
    await ctx.recordAudit?.(req, session, 'showcase.extract', category || '(未分类)', 'failure', { links: links.length, error: error?.message }).catch(() => {});
    return ctx.json(res, 500, { ok: false, code: 'showcase_extract_failed', message: error?.message || '导入过程中出错。' });
  }

  await ctx.recordAudit?.(req, session, 'showcase.extract', category || '(未分类)', result.imported.length ? 'success' : 'failure', {
    requested: result.requested, imported: result.imported.length, failed: result.failed.length, skipped: result.skipped,
  }).catch(() => {});

  const message = result.imported.length
    ? `成功导入 ${result.imported.length} 条${result.failed.length ? `，${result.failed.length} 条失败` : ''}${result.skipped ? `，${result.skipped} 条已存在跳过` : ''}。`
    : (result.skipped ? '全部内容已存在，未重复导入。' : '没有成功导入任何条目，请查看逐条结果。');
  return ctx.json(res, 200, { ...result, message, categories: SHOWCASE_GROUPS });
}

/**
 * POST /api/console/showcase/manual
 * body: { link, title, coverUrl?, category?, order? }
 *
 * 公众号抓取的**降级通道**：生产服务器在境外，微信只回「环境异常」占位页
 * （`/s?...` 返回 ~18KB、无 og:title），所以线上抓取必然失败。但图床
 * mmbiz.qpic.cn 从境外可正常下载，因此允许运营在控制台手动补标题 + 封面图地址：
 * 服务端照样把封面落到 Box /宣传展示/<栏目>/ 再写入展示表，流程不中断。
 */
async function handleManual(req, res, ctx, session) {
  ctx.enforceLimit?.(req, 'showcase', 120);
  const body = await ctx.readJson(req).catch(() => ({}));
  const link = safeExternalUrl(body.link);
  const title = String(body.title || '').trim();
  const coverUrl = safeExternalUrl(body.coverUrl);
  const category = String(body.category || '').trim();
  if (!link) {
    return ctx.json(res, 400, { ok: false, code: 'showcase_link_invalid', message: '请填写文章链接（以 http/https 开头）。' });
  }
  if (!title) {
    return ctx.json(res, 400, { ok: false, code: 'showcase_title_missing', message: '请填写文章标题。' });
  }
  if (typeof body.coverUrl === 'string' && body.coverUrl.trim() && !coverUrl) {
    return ctx.json(res, 400, { ok: false, code: 'showcase_cover_invalid', message: '封面图地址必须以 http/https 开头。' });
  }
  if (category && !SHOWCASE_GROUPS.includes(category)) {
    return ctx.json(res, 400, { ok: false, code: 'showcase_category_invalid', message: `展示分类必须是：${SHOWCASE_GROUPS.join(' / ')}。` });
  }
  const group = category || '精选推荐';
  const plan = [{
    title,
    link,
    coverUrl,
    coverFilename: coverUrl ? coverFilenameFromUrl(coverUrl) : '',
    group,
    showcaseGroup: category || '',
    order: Number(body.order) || 0,
    source: '手动补全',
  }];
  const result = await showcaseImport.importShowcaseItems(ctx, { plan });
  const ok = result.imported.length > 0;
  await ctx.recordAudit?.(req, session, 'showcase.manual', title, ok ? 'success' : 'failure', {
    link, category: group, hasCover: Boolean(coverUrl), failed: result.failed.length, skipped: result.skipped,
  }).catch(() => {});
  if (!ok) {
    const reason = result.failed[0]?.error || (result.skipped ? '该条目已存在（同标题同链接），未重复导入。' : '写入展示表失败。');
    return ctx.json(res, 200, { ok: false, code: 'showcase_manual_failed', message: reason, ...result });
  }
  return ctx.json(res, 201, {
    ok: true,
    message: `已导入「${title}」${coverUrl ? '（含封面）' : '（无封面）'}。`,
    ...result,
  });
}

/**
 * POST /api/console/showcase/batch —— 批量上传封面图入库（multipart）
 *
 * 为什么有这条通道：生产服务器在新加坡，微信对机房 IP 一律回「环境异常」占位页，
 * 服务端抓 HTML 必然失败（UA/Referer 怎么换都没用，实测 4 种组合全部 18KB 占位）。
 * 而运营习惯用的《南大红会 公众号推文图片提取器》跑在**国内电脑**上，能正常抓到封面，
 * 并且以**文章标题命名图片**。于是把「抓」留在运营本机、「存」交给服务器：
 * 把提取器下载的那批图片直接拖进这里，文件名就是标题，一次入库多条。
 *
 * 字段：category（栏目名，必填）、files（多个图片）
 * 返回：imported / failed / skipped，逐条回显，失败不静默。
 */
const BATCH_MAX_FILES = 30;
const BATCH_IMAGE_MAX_BYTES = 20 * 1024 * 1024;

/** 读取 multipart 请求体（简单实现，仅供本模块批量上传使用）。 */
async function readMultipartForm(req, maxBytes) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) {
      const error = new Error(`上传总量超过 ${Math.floor(maxBytes / (1024 * 1024))}MB 上限`);
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  const body = Buffer.concat(chunks);
  try {
    return await new Response(body, { headers: { 'content-type': req.headers['content-type'] } }).formData();
  } catch {
    const error = new Error('无法解析上传表单。');
    error.statusCode = 400;
    throw error;
  }
}

/** 用文件名当标题：去扩展名、去掉「(1)」「副本」这类重复标记、压缩空白。 */
function titleFromFilename(filename) {
  const base = String(filename || '').replace(/\.[A-Za-z0-9]{1,5}$/, '');
  return base
    .replace(/\s*[（(]\d+[)）]$/, '')
    .replace(/\s*(副本|copy)$/i, '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, 120);
}

async function handleBatchUpload(req, res, ctx, session) {
  ctx.enforceLimit?.(req, 'showcase', 120);
  let form;
  try {
    form = await readMultipartForm(req, BATCH_MAX_FILES * BATCH_IMAGE_MAX_BYTES + 256 * 1024);
  } catch (error) {
    return ctx.json(res, error.statusCode || 400, { ok: false, code: 'showcase_form_unparseable', message: error.message });
  }
  const category = String(form.get('category') || '').trim();
  if (category && !SHOWCASE_GROUPS.includes(category)) {
    return ctx.json(res, 400, { ok: false, code: 'showcase_category_invalid', message: `展示分类必须是：${SHOWCASE_GROUPS.join(' / ')}。` });
  }
  const group = category || '精选推荐';
  const status = box.boxStatus(ctx.boxConfig || ctx.config || {});
  if (!status.configured) {
    return ctx.json(res, 503, { ok: false, code: 'njubox_not_configured', message: '云盘存储未配置，暂时无法上传封面图。' });
  }
  const files = form.getAll('files').filter((item) => item && typeof item === 'object' && item.size);
  if (!files.length) {
    return ctx.json(res, 400, { ok: false, code: 'showcase_files_missing', message: '请选择要上传的封面图片。' });
  }
  if (files.length > BATCH_MAX_FILES) {
    return ctx.json(res, 413, { ok: false, code: 'showcase_files_too_many', message: `单次最多 ${BATCH_MAX_FILES} 张（当前 ${files.length} 张）。` });
  }

  const client = await ctx.getBase();
  const existing = await showcaseImport.loadExistingTitleGroups(ctx);
  const imported = [];
  const failed = [];
  let skipped = 0;

  for (const file of files) {
    const name = String(file.name || '');
    const title = titleFromFilename(name);
    const type = String(file.type || '').toLowerCase();
    if (!/^image\//.test(type)) {
      failed.push({ title: title || name, error: '不是图片文件（支持 JPG/PNG/GIF/WebP）。' });
      continue;
    }
    if (file.size > BATCH_IMAGE_MAX_BYTES) {
      failed.push({ title: title || name, error: '单张上限 20MB。' });
      continue;
    }
    if (!title) {
      failed.push({ title: name, error: '文件名不能作为标题，请改个名字再传。' });
      continue;
    }
    // 同名同栏目视为重复（批量上传没有链接，用「标题 + 栏目」查重）。
    const dedupeKey = `${title}|${group}`;
    if (existing.has(dedupeKey)) {
      skipped += 1;
      continue;
    }
    try {
      const buffer = Buffer.from(await file.arrayBuffer());
      const ext = (type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
      const filename = `${sanitizeDirname(title) || 'cover'}.${ext}`;
      const stored = await box.uploadBuffer(ctx.boxConfig || ctx.config, {
        dir: status.dirs.showcase,
        relativePath: sanitizeDirname(group) || '默认',
        filename,
        buffer,
        contentType: type,
      });
      await client.appendRow(ctx.tables.showcase, {
        条目ID: showcaseImport.makeShowcaseId(),
        分组: group,
        标题: title,
        链接: '',
        封面路径: stored.path,
        库ID: status.library,
        排序: '0',
        来源: '手动导入',
        创建时间: new Date().toISOString(),
        展示分类: category || '',
      });
      existing.add(dedupeKey);
      imported.push({ title, group, hasCover: true });
    } catch (error) {
      failed.push({ title, error: error?.message || String(error) });
    }
  }

  await ctx.recordAudit?.(req, session, 'showcase.batchUpload', group, imported.length ? 'success' : 'failure', {
    requested: files.length, imported: imported.length, failed: failed.length, skipped,
  }).catch(() => {});

  const message = imported.length
    ? `已上传 ${imported.length} 张${failed.length ? `，${failed.length} 张失败` : ''}${skipped ? `，${skipped} 张已存在跳过` : ''}。`
    : (skipped ? '这些图片都已存在，未重复导入。' : '没有成功导入任何图片，请查看逐条结果。');
  return ctx.json(res, imported.length ? 201 : 200, { ok: imported.length > 0, imported, failed, skipped, message });
}

/** PATCH /api/console/showcase/items/:id —— 改栏目 / 排序 / 上下架。 */async function handleConsoleUpdate(req, res, ctx, session, itemId) {
  const body = await ctx.readJson(req).catch(() => ({}));
  const rows = await listShowcaseRowsWithId(ctx);
  const row = rows.find((entry) => String(entry['条目ID'] || '') === itemId);
  if (!row) {
    return ctx.json(res, 404, { ok: false, code: 'showcase_not_found', message: '展示条目不存在。' });
  }
  const patch = {};
  if (body.showGroup !== undefined) {
    const showGroup = String(body.showGroup || '').trim();
    if (showGroup && !SHOWCASE_GROUPS.includes(showGroup)) {
      return ctx.json(res, 400, { ok: false, code: 'showcase_category_invalid', message: `展示分类必须是：${SHOWCASE_GROUPS.join(' / ')}。` });
    }
    patch.展示分类 = showGroup;
  }
  if (body.order !== undefined) {
    const order = Number(body.order);
    if (!Number.isFinite(order)) {
      return ctx.json(res, 400, { ok: false, code: 'showcase_order_invalid', message: '排序必须是数字。' });
    }
    patch.排序 = String(order);
  }
  if (body.visible !== undefined) {
    patch.上架 = body.visible === true || body.visible === 'true' ? '是' : '否';
  }
  if (!Object.keys(patch).length) {
    return ctx.json(res, 400, { ok: false, code: 'showcase_patch_empty', message: '没有需要更新的字段。' });
  }
  const client = await ctx.getBase();
  await client.updateRow(ctx.tables.showcase, row._id, patch);
  await ctx.recordAudit?.(req, session, 'showcase.update', itemId, 'success', patch).catch(() => {});
  return ctx.json(res, 200, { ok: true, message: '已更新。', patch });
}

/** DELETE /api/console/showcase/items/:id —— 只删展示条目，不动 Box 封面文件。 */
async function handleConsoleDelete(req, res, ctx, session, itemId) {
  const rows = await listShowcaseRowsWithId(ctx);
  const row = rows.find((entry) => String(entry['条目ID'] || '') === itemId);
  if (!row) {
    return ctx.json(res, 404, { ok: false, code: 'showcase_not_found', message: '展示条目不存在。' });
  }
  const client = await ctx.getBase();
  await client.deleteRow(ctx.tables.showcase, row._id);
  await ctx.recordAudit?.(req, session, 'showcase.delete', itemId, 'success', { title: String(row['标题'] || '') }).catch(() => {});
  return ctx.json(res, 200, { ok: true, message: '展示条目已删除（Box 封面文件仍保留）。' });
}

/** 兼容辅助：把「上架」列（可能不存在）视为默认可见。 */
function isVisible(row) {
  const value = String(row['上架'] ?? '').trim();
  return value !== '否';
}

export { isVisible };

/**
 * 控制台路由总入口：/api/console/showcase*
 * 返回 false 表示路径不属于本域（由 server.js 继续下派）。
 */
export async function consoleShowcaseRoutes(req, res, url, ctx) {
  const tail = decodeURIComponent(url.pathname.replace(/^\/api\/console\/showcase\/?/, ''));
  const session = ctx.session;

  if (req.method === 'POST' && tail === 'extract') {
    return handleExtract(req, res, ctx, session);
  }
  if (req.method === 'POST' && tail === 'manual') {
    return handleManual(req, res, ctx, session);
  }
  if (req.method === 'POST' && tail === 'batch') {
    return handleBatchUpload(req, res, ctx, session);
  }
  if (req.method === 'GET' && (tail === '' || tail === 'items')) {
    return handleConsoleList(res, ctx);
  }
  const itemMatch = tail.match(/^items\/([^/]+)$/);
  if (itemMatch) {
    if (req.method === 'PATCH' || req.method === 'PUT') return handleConsoleUpdate(req, res, ctx, session, itemMatch[1]);
    if (req.method === 'DELETE') return handleConsoleDelete(req, res, ctx, session, itemMatch[1]);
  }
  return false;
}

/** 供 CLI/测试复用：单条写入的映射（与 showcaseRow 一致）。 */
export { showcaseRow };
