import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  mediaRoutes,
  clearUploadTickets,
  clearActivityCache,
  clearThumbCache,
  resolveThumb,
} from '../lib/attachment/media.js';
import { fileRuleFor, DIRECT_UPLOAD_MAX_BYTES } from '../public/app/shared/upload-limits.js';

/* -------------------------------------------------------------------------- *
 * 2026-12-01：影像库支持压缩包
 *
 * 需求原话：「宣传广场的影像投稿，再支持一个压缩包的提交」。
 *
 * 摄影志愿者从相机导出的整批素材通常是一个 zip；逐张挑着传既慢又容易漏。
 * 但压缩包不是照片，四处「照片前提」必须显式处理，否则会静默出错：
 *   1. 类型判定（原来写死 image/*）
 *   2. 缩略图（压缩包没有画面，既不该生成也不该跨境回源）
 *   3. 精选（3-5 张是给精选图片库挑图，压缩包进去没法展示）
 *   4. 批量更名（照片顺序编号，zip 占掉号段会看起来像缺图）
 * -------------------------------------------------------------------------- */

const ARCHIVE_LIMIT = fileRuleFor('application/zip').maxSize;
const IMAGE_LIMIT = fileRuleFor('image/jpeg').maxSize;

/** 假 Seafile：内存目录树 + 记录调用，够跑 ensureDir / upload-link / listDir / rename。 */
function createFakeBox() {
  const tree = new Map([['/', []]]);
  const calls = [];
  const addDir = (parent, name) => {
    const list = tree.get(parent) || [];
    if (!list.some((item) => item.type === 'dir' && item.name === name)) list.push({ type: 'dir', name });
    tree.set(parent, list);
  };

  const fetchImpl = async (url, init = {}) => {
    const text = String(url);
    calls.push({ url: text, method: init.method || 'GET' });
    const parsed = new URL(text);
    const path = parsed.searchParams.get('path');
    if (parsed.pathname.endsWith('/dir/')) {
      if (init.method === 'POST') {
        const parent = path.slice(0, path.lastIndexOf('/')) || '/';
        addDir(parent, path.slice(path.lastIndexOf('/') + 1));
        tree.set(path, tree.get(path) || []);
        return new Response(JSON.stringify({ success: true }));
      }
      const entries = tree.get(path);
      if (!entries) return new Response(JSON.stringify({ detail: 'not found' }), { status: 404 });
      return new Response(JSON.stringify({ dirent_list: entries }));
    }
    if (parsed.pathname.endsWith('/upload-link/')) {
      const slug = Buffer.from(path, 'utf8').toString('base64url');
      return new Response(JSON.stringify(`https://box.example/seafhttp/upload-api/${slug}?replace=1`));
    }
    if (parsed.pathname.endsWith('/file/') && init.method === 'POST') {
      // 重命名：只回 success，路径由调用方自己推导（与真实 Seafile 行为一致）。
      return new Response(JSON.stringify({ success: true }));
    }
    return new Response(JSON.stringify({ detail: 'not found' }), { status: 404 });
  };
  return { tree, calls, fetchImpl };
}

const ACTIVITY_ROW = { 活动名称: '11.8 手语拍摄（鼓楼）', 中心: '博爱中心', 状态: '已结束' };

/**
 * @param {object} options
 * @param {Array} options.mediaRows 影像素材表内容（需要 _id 才能被写路径定位）
 */
function createCtx(fetchImpl, { mediaRows = [], realName = '张三' } = {}) {
  const appended = [];
  const updated = [];
  const audits = [];
  const client = {
    listRows: async (table) => {
      if (table === '影像素材表') return mediaRows;
      if (table === '活动项目表') return [ACTIVITY_ROW];
      return [];
    },
    appendRow: async (table, row) => {
      appended.push({ table, row });
      return { _id: `row-${appended.length}` };
    },
    updateRow: async (table, id, patch) => {
      updated.push({ table, id, patch });
      return { success: true };
    },
  };
  return {
    appended,
    updated,
    audits,
    ctx: {
      json: (res, status, payload) => { res.status = status; res.body = payload; return payload; },
      readJson: async (req) => req.body,
      getBase: async () => client,
      recordAudit: async (...args) => { audits.push(args); },
      enforceLimit: () => {},
      requirePortalSession: () => ({ username: 'volunteer1' }),
      requireCsrf: () => true,
      ownsBusinessRef: (session, ref) => ref === `account:${session.username}`,
      businessAccountRef: (session) => `account:${session.username}`,
      resolveRealName: () => realName,
      tables: { media: '影像素材表', project: '活动项目表' },
      workflowActivities: async () => [],
      config: { njuboxToken: 'token', njuboxPicksToken: 'picks', njuboxServerUrl: 'https://box.example', njuboxFetch: fetchImpl },
    },
  };
}

function callRoute(ctx, method, path, body) {
  const res = {};
  const req = { method, headers: {}, body };
  const url = new URL(`https://njuredcross.cn${path}`);
  return mediaRoutes(req, res, url, ctx).then((returned) => ({ res, returned }));
}

/** 一行影像素材（默认是压缩包，测试里按需覆盖）。 */
function mediaRowOf(overrides = {}) {
  return {
    _id: 'row-zip',
    照片ID: 'PHO-ZIP',
    中心: '博爱中心',
    活动名: '11.8 手语拍摄（鼓楼）',
    摄影师: '张三',
    文件名: '素材包.zip',
    MIME类型: 'application/zip',
    大小: '104857600',
    校验和: '',
    存储提供商: 'njubox',
    库ID: 'main',
    文件路径: '/博爱中心/11.8 手语拍摄（鼓楼）/11.8 手语拍摄（鼓楼）-照片/素材包.zip',
    留用状态: '待处理',
    上传人: 'account:volunteer1',
    上传时间: '2026-12-01T02:00:00.000Z',
    精选状态: '未申请',
    删除申请状态: '未申请',
    ...overrides,
  };
}

const PHOTO_ROW = mediaRowOf({
  _id: 'row-photo',
  照片ID: 'PHO-IMG',
  文件名: 'e07da40d.jpg',
  MIME类型: 'image/jpeg',
  文件路径: '/博爱中心/11.8 手语拍摄（鼓楼）/11.8 手语拍摄（鼓楼）-照片/e07da40d.jpg',
});

/* ---------------------------- 类型与上限 ---------------------------- */

test('压缩包沿用共用上传规则：500MB 上限，且不超过单文件直传上限', () => {
  assert.equal(fileRuleFor('application/zip').kind, 'archive');
  assert.equal(fileRuleFor('application/x-7z-compressed').kind, 'archive');
  assert.equal(ARCHIVE_LIMIT, 500 * 1024 * 1024);
  // 直传上限也是 500MB，所以「有效上限」就是两者取小，不需要额外放宽。
  assert.ok(Math.min(ARCHIVE_LIMIT, DIRECT_UPLOAD_MAX_BYTES) >= 400 * 1024 * 1024);
  assert.equal(IMAGE_LIMIT, 100 * 1024 * 1024, '图片上限不能跟着压缩包一起涨');
});

/* ---------------------------- 直传票据 ---------------------------- */

test('直传票据：压缩包可以申请，落照片同目录且不签发缩略图直链', async () => {
  clearUploadTickets();
  clearActivityCache();
  const fake = createFakeBox();
  const { ctx, appended } = createCtx(fake.fetchImpl);

  const issued = await callRoute(ctx, 'POST', '/api/public/media/upload-ticket', {
    center: '博爱中心',
    activity: '11.8 手语拍摄（鼓楼）',
    filename: '2026-11-08_献血周素材.zip',
    size: 300 * 1024 * 1024,
    contentType: 'application/zip',
  });
  assert.equal(issued.res.status, 201, JSON.stringify(issued.res.body));
  const ticket = issued.res.body.ticket;
  // 与照片同一个三级目录：元数据/留用/删除审核/批量下载都挂在行上，分目录只会多出分支。
  assert.equal(ticket.dir, '/博爱中心/11.8 手语拍摄（鼓楼）/11.8 手语拍摄（鼓楼）-照片');
  assert.equal(ticket.thumbDir, '', '压缩包不建缩略图目录');
  assert.equal(ticket.thumbUploadUrl, '', '压缩包不签发缩略图直链');
  assert.equal(appended.length, 0, '发票据时不能写表');
  // 目录只建了一个，没有顺手建 _thumbnails。
  const dirCreates = fake.calls.filter((call) => call.method === 'POST' && call.url.includes('/dir/'));
  assert.ok(dirCreates.length >= 1);
  assert.equal(dirCreates.some((call) => decodeURIComponent(call.url).includes('_thumbnails')), false);

  // 浏览器直传完成 → 复核落表
  fake.tree.get(ticket.dir).push({ type: 'file', name: '2026-11-08_献血周素材.zip', size: 300 * 1024 * 1024, mtime: '2026-12-01T10:00:00+08:00' });
  const confirmed = await callRoute(ctx, 'POST', '/api/public/media/confirm', { ticketId: ticket.id });
  assert.equal(confirmed.res.status, 201, JSON.stringify(confirmed.res.body));
  assert.equal(appended.length, 1);
  assert.equal(appended[0].row.文件名, '2026-11-08_献血周素材.zip');
  assert.equal(appended[0].row.MIME类型, 'application/zip');
  assert.equal(appended[0].row.照片ID, ticket.photoId);
  // 压缩包不该为「取缩略图填缓存」白跑一趟下载。
  assert.equal(fake.calls.some((call) => call.url.includes('/download-link/')), false);
});

test('直传票据：浏览器给不出 MIME 时按扩展名收压缩包', async () => {
  clearUploadTickets();
  clearActivityCache();
  const fake = createFakeBox();
  const { ctx } = createCtx(fake.fetchImpl);

  for (const [filename, contentType] of [['素材.7z', 'application/octet-stream'], ['素材.rar', ''], ['素材.tar.gz', '']]) {
    const issued = await callRoute(ctx, 'POST', '/api/public/media/upload-ticket', {
      center: '博爱中心', activity: '11.8 手语拍摄（鼓楼）', filename, size: 1024, contentType,
    });
    assert.equal(issued.res.status, 201, `${filename} 应被接受：${JSON.stringify(issued.res.body)}`);
  }
});

test('直传票据：合同/PDF 仍拒，压缩包超过 500MB 也拒', async () => {
  clearUploadTickets();
  clearActivityCache();
  const fake = createFakeBox();
  const { ctx } = createCtx(fake.fetchImpl);

  const pdf = await callRoute(ctx, 'POST', '/api/public/media/upload-ticket', {
    center: '博爱中心', activity: '11.8 手语拍摄（鼓楼）', filename: 'a.pdf', size: 1024, contentType: 'application/pdf',
  });
  assert.equal(pdf.res.status, 415);
  assert.equal(pdf.res.body.code, 'media_type_unsupported');
  assert.match(pdf.res.body.message, /图片或压缩包/);

  const huge = await callRoute(ctx, 'POST', '/api/public/media/upload-ticket', {
    center: '博爱中心', activity: '11.8 手语拍摄（鼓楼）', filename: 'a.zip', size: ARCHIVE_LIMIT + 1, contentType: 'application/zip',
  });
  assert.equal(huge.res.status, 413);
  assert.equal(huge.res.body.code, 'media_too_large');

  // 图片的上限没有被压缩包带大：101MB 的 jpg 仍要拒。
  const bigImage = await callRoute(ctx, 'POST', '/api/public/media/upload-ticket', {
    center: '博爱中心', activity: '11.8 手语拍摄（鼓楼）', filename: 'a.jpg', size: IMAGE_LIMIT + 1, contentType: 'image/jpeg',
  });
  assert.equal(bigImage.res.status, 413);
});

/* ---------------------------- 预览 / 缩略图 ---------------------------- */

test('压缩包没有在线预览：预览接口明确拒绝，缩略图直接 404 不回源', async () => {
  clearActivityCache();
  clearThumbCache();
  const fake = createFakeBox();
  const { ctx } = createCtx(fake.fetchImpl, { mediaRows: [mediaRowOf()] });

  const preview = await callRoute(ctx, 'GET', '/api/public/media/PHO-ZIP/preview');
  assert.equal(preview.res.status, 415);
  assert.equal(preview.res.body.code, 'media_preview_unsupported');

  let downloads = 0;
  const thumb = await resolveThumb(ctx, { username: 'volunteer1' }, 'PHO-ZIP', {
    download: async () => { downloads += 1; return Buffer.from('x'); },
  });
  assert.equal(thumb.status, 404);
  assert.equal(downloads, 0, '压缩包不该为缩略图跨境取一次文件');
});

/* ---------------------------- 精选 / 批量更名 ---------------------------- */

test('压缩包不进精选：3-5 张的精选申请会明确拒绝', async () => {
  clearActivityCache();
  const fake = createFakeBox();
  const second = mediaRowOf({ _id: 'row-photo-2', 照片ID: 'PHO-IMG2', 文件名: 'IMG_7701.jpg', MIME类型: 'image/jpeg',
    文件路径: '/博爱中心/11.8 手语拍摄（鼓楼）/11.8 手语拍摄（鼓楼）-照片/IMG_7701.jpg' });
  const { ctx, updated } = createCtx(fake.fetchImpl, { mediaRows: [mediaRowOf(), PHOTO_ROW, second] });

  const rejected = await callRoute(ctx, 'POST', '/api/public/media/picks', { ids: ['PHO-ZIP', 'PHO-IMG', 'PHO-IMG2'] });
  assert.equal(rejected.res.status, 400);
  assert.equal(rejected.res.body.code, 'media_pick_archive');
  assert.equal(updated.length, 0, '被拒时不能把其他照片改成待确认');
});

test('批量更名跳过压缩包：只给照片编号，全是压缩包则直接拒绝', async () => {
  clearActivityCache();
  const fake = createFakeBox();
  // Box 里先放好这两个文件，重命名时才不会被误判为不存在。
  const dir = '/博爱中心/11.8 手语拍摄（鼓楼）/11.8 手语拍摄（鼓楼）-照片';
  fake.tree.set(dir, [
    { type: 'file', name: '素材包.zip', size: 1024 },
    { type: 'file', name: 'e07da40d.jpg', size: 1024 },
  ]);
  const { ctx, updated } = createCtx(fake.fetchImpl, { mediaRows: [mediaRowOf(), PHOTO_ROW] });

  const mixed = await callRoute(ctx, 'POST', '/api/public/media/batch-rename', { ids: ['PHO-ZIP', 'PHO-IMG'] });
  assert.equal(mixed.res.status, 200, JSON.stringify(mixed.res.body));
  assert.equal(mixed.res.body.renamed.length, 1, '只更名照片');
  assert.equal(mixed.res.body.renamed[0].id, 'PHO-IMG');
  assert.match(mixed.res.body.renamed[0].newName, /\.jpg$/);
  assert.equal(updated.length, 1, '压缩包那一行不能被改写');
  assert.equal(updated[0].id, 'row-photo');

  const onlyArchive = createCtx(fake.fetchImpl, { mediaRows: [mediaRowOf()] });
  const none = await callRoute(onlyArchive.ctx, 'POST', '/api/public/media/batch-rename', { ids: ['PHO-ZIP'] });
  assert.equal(none.res.status, 400);
  assert.equal(none.res.body.code, 'media_rename_no_photo');
});

/* ---------------------------- 前端 ---------------------------- */

const portalSource = readFileSync(new URL('../public/app/portal/pages/photos.js', import.meta.url), 'utf8');
const consoleSource = readFileSync(new URL('../public/app/console/pages/outreach.js', import.meta.url), 'utf8');

test('影像库上传区确实放开压缩包，并沿用共用规则判类型', () => {
  assert.match(portalSource, /accept: 'image\/\*,[^']*\.zip/, '文件选择器要能选到压缩包');
  assert.match(portalSource, /MEDIA_KINDS = new Set\(\['image', 'archive'\]\)/, '白名单要显式列出 image 与 archive');
  assert.equal(/影像库只收图片。/.test(portalSource), false, '不能再对用户说「只收图片」');
  assert.match(portalSource, /压缩包/, '页面文案要提到压缩包');
});

test('压缩包不进精选、不做缩略图、不参与批量更名', () => {
  // 精选：勾选栏不渲染 checkbox，提交前再过滤一次。
  assert.match(portalSource, /isArchivePhoto\(photo\)/);
  assert.match(portalSource, /压缩包不能申请精选/);
  assert.match(portalSource, /所选文件里没有照片；压缩包不参与批量更名|压缩包不参与批量更名/);
  // 缩略图：压缩包跳过 canvas 解码（否则等于白解码一个 500MB 的 zip）。
  assert.match(portalSource, /isArchiveFile\(file\) \? null : await makeThumbnail/);
});

test('管理端审核页不为压缩包排队生成缩略图', () => {
  assert.match(consoleSource, /const isArchiveRow = \(photo\) => fileRuleFor\(photo\?\.mimeType, photo\?\.filename\)\?\.kind === 'archive'/);
  assert.match(consoleSource, /if \(isArchiveRow\(photo\)\) return;/, '缺图回填要跳过压缩包');
  assert.match(consoleSource, /压缩包不支持在线预览/);
});
