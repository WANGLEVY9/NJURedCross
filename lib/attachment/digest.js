/**
 * 「每日待办汇总」邮件（2026-11-11 用户定案，2026-11-14 扩展到活动）。
 *
 * 背景：旧实现每推进一级就即时发信——退回一次最多 4 封（投稿人 + 对接人 +
 * 美编 + 下一级审核人），一条投稿走完审核链能发出十几封。用户要求改为
 * **集中发送**：早上 8 点、晚上 8 点各汇总一次，不再一个任务一封邮件。
 * 2026-11-14 再加一层：活动报名与活动请假也并入同一封，同一个人只收一封信。
 *
 * 口径（与用户确认）：
 *   · 收件人 = 按审核链「当前环节」定责任人：初审归对接人、复核归审核人、
 *     终审通过后归对接人排期。谁该动手，谁出现在当天那一封里。
 *   · 活动侧另算：待确认报名 / 待审批请假归活动负责人（见 lib/events/activity-digest.js），
 *     两边按邮箱合并——同一个人既管宣传又管活动时，只发一封。
 *   · 被退回的投稿**不进**对接人汇总（球在作者脚下）；作者的退回意见仍即时发，
 *     由 lib/attachment/review.js 的 deliverOpinion 负责。
 *   · 该人当天没有待办就不发信——不发「今日无待办」的空邮件。
 *   · 2026-11-13：**随邮件附上投稿附件**（用户定案「有就附」）。体积按
 *     DIGEST_ATTACHMENT_LIMITS 装填（单封 20MB / 最多 30 个；文档单个可到 20MB，
 *     图片视频仍 8MB），
 *     超限或读取失败的只在正文点名，不阻塞发信。活动待办没有附件。
 *
 * 这里只做纯计算与投递编排，不碰 SeaTable 与 HTTP，便于单测。
 */
import {
  REVIEW_STATUS,
  canSchedule,
  parseReviewTrail,
  submissionKindFor,
} from './store.js';
import { assigneesForCategory, chainStateFor, liaisonCategoryOf, reviewScopeOf } from './review.js';
import { mailSubject } from '../mail/subject.js';

/** 汇总时点（北京时间，24 小时制）。 */
export const DIGEST_HOURS = Object.freeze([8, 20]);
/**
 * 每个时段的宽限小时数：08 点段跑到 12:00，20 点段跑到次日 00:00。
 * 定 4 小时是因为两个时段相隔 12 小时，留足「早晨开机晚了」「晚间部署」的余量，
 * 又不会让迟到的提醒跨到下一个时段、把两封汇总叠在一起。
 */
export const DIGEST_GRACE_HOURS = 4;

/**
 * 汇总邮件的附件预算（2026-11-13 用户定案：标准档）。
 *
 * 为什么必须设上限：投稿附件单文件生产上限 210MB、每篇最多 12 个
 * （`lib/attachment/api.js` 的 MAX_UPLOAD_BYTES / MAX_FILES_PER_SUBMISSION），
 * 一封汇总理论能到 GB 级。而邮件超限会被对端**退信**——整封汇总连带正文一起丢，
 * 比不附附件更糟。20MB 原始字节编码后约 27MB，仍在常用企业邮箱 25–50MB 之内。
 *
 * 2026-11-13 再定案：审核人真正要看的是**稿件本体**（DOCX / PDF 这类文档），
 * 所以文档与图片分开限：文档可占满整封预算（20MB），图片/视频/压缩包仍是 8MB。
 * 否则「投稿页允许 20MB 的 PDF、邮件却只收 8MB」会把最该附的那份挡在门外。
 * 压缩包不算文档——素材包不该挤掉正文。
 *
 * 超预算的附件不下载、不附文件，只在正文列出文件名与大小，指向控制台。
 */
export const DIGEST_ATTACHMENT_LIMITS = Object.freeze({
  totalBytes: 20 * 1024 * 1024,
  fileBytes: 8 * 1024 * 1024,
  documentBytes: 20 * 1024 * 1024,
  maxFiles: 30,
});

/** 稿件文档的 MIME：进邮件正文前只需认得这几类，其余按「素材」处理。 */
const DOCUMENT_MIME = new Set([
  'application/pdf',
  'application/msword',
  'application/rtf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/wps-office.doc',
  'application/wps-office.docx',
  'application/wps-office.xls',
  'application/wps-office.xlsx',
  'application/wps-office.ppt',
  'application/wps-office.pptx',
]);

const DOCUMENT_EXT = /\.(?:pdf|docx?|xlsx?|pptx?|txt|md|csv|rtf|wps|odt|ods|odp)$/i;

/**
 * 这份附件是不是「稿件文档」（而不是配图/视频/素材包）。
 *
 * 优先信 MIME；投稿人上传的 MIME 常被浏览器写成 octet-stream，这时按扩展名兜底。
 * 注意与 `lib/mail/attachments.js` 的 `isDocumentType` 保持同口径——那边是出网前的
 * 最后一道闸，两边判定不一致会出现「装填层允许、投递层抛错，整封信发不出去」。
 */
export function isDigestDocument(file = {}) {
  const mime = String(file.contentType || file.mimeType || '').trim().toLowerCase();
  if (DOCUMENT_MIME.has(mime)) return true;
  if (mime.startsWith('text/')) return true;
  return DOCUMENT_EXT.test(String(file.filename || ''));
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** 单封邮件最多列多少条，超出折叠成「另有 N 条」。 */
export const DIGEST_MAX_ITEMS = 30;

const pad2 = (value) => String(value).padStart(2, '0');

/**
 * 判定当前时刻属于哪个汇总时段。
 *
 * 时区固定按 **UTC+8** 换算，不依赖服务器 TZ（生产机是 UTC，直接读
 * `new Date().getHours()` 会整体错 8 小时）。中国无夏令时，纯偏移即可。
 *
 * 2026-11-15：从「只认整点那一小时」放宽为 **4 小时宽限**。原来只要进程在 08:xx
 * 没有活着跑完（部署重启、SMTP 未配置、上一轮还在下载附件、进程整点前挂掉），
 * 上午那封汇总就整天不再尝试——而汇总本身就是「一天只提醒两次」的设计，丢一次
 * 等于当天没有任何人收到待办。幂等键是「时段 + 邮箱」，宽限期内重复调用只会在
 * 邮件记录里留一条幂等跳过，不会重复发信。
 *
 * @returns {{key:string,date:string,hour:number,slot:string,label:string,at:string,lateHours:number}|null}
 *   不在任何一个时段的宽限窗口内返回 null。
 */
export function digestSlot(now = new Date()) {
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) return null;
  const shifted = new Date(now.getTime() + 8 * HOUR_MS);
  const hour = shifted.getUTCHours();
  // 取「已经开始、且仍在宽限内」的时段。两个时段相隔 12 小时、宽限 4 小时，不会重叠。
  const slotHour = DIGEST_HOURS
    .filter((candidate) => hour >= candidate && hour < candidate + DIGEST_GRACE_HOURS)
    .pop();
  if (slotHour === undefined) return null;
  const date = `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())}`;
  const slot = pad2(slotHour);
  return {
    key: `${date}-${slot}`,
    date,
    hour: slotHour,
    slot,
    label: slotHour < 12 ? '早间汇总' : '晚间汇总',
    at: `${date} ${slot}:00`,
    // 0＝正处于整点那一小时；>0＝在宽限期内补发，用来区分「准点」与「迟到」的日志。
    lateHours: hour - slotHour,
  };
}

/** 投稿行 → 审核状态机形状（与 server.js reviewShapeOf 同口径）。 */
export function digestShapeOf(source = {}) {
  return {
    id: String(source['投稿ID'] || source.id || ''),
    title: String(source['标题'] || source.title || ''),
    category: String(source['类别'] || source.category || ''),
    publishForm: String(source['发布形式'] || source.publishForm || ''),
    reviewLevel: String(source['审核层级'] ?? source.reviewLevel ?? ''),
    reviewTrail: String(source['审核轨迹'] ?? source.reviewTrail ?? ''),
    status: String(source['审核状态'] || source.status || REVIEW_STATUS.pending),
    articleCategory: String(source['推文类别'] || source.articleCategory || ''),
    submitterEmail: String(source['联系邮箱'] || source.contactEmail || ''),
    submittedAt: String(source['提交时间'] || source.submittedAt || ''),
  };
}

/** 最近一次轨迹时间（用于「已等待多久」），没有轨迹就回落到提交时间。 */
function waitingSinceOf(shape, trail = []) {
  const last = trail.length ? trail[trail.length - 1] : null;
  return String(last?.at || shape.submittedAt || '');
}

/** 人话时长：小于 1 小时说「刚刚」，当天说小时，跨天说天数。 */
export function waitingLabel(sinceIso = '', now = new Date()) {
  const at = Date.parse(sinceIso);
  if (!Number.isFinite(at)) return '';
  const gap = Math.max(0, now.getTime() - at);
  if (gap < HOUR_MS) return '刚刚';
  if (gap < DAY_MS) return `已等待 ${Math.floor(gap / HOUR_MS)} 小时`;
  return `已等待 ${Math.floor(gap / DAY_MS)} 天`;
}

function labelOf(shape, category) {
  if (category) return category;
  const kind = submissionKindFor({ category: shape.category, publishForm: shape.publishForm });
  if (kind === 'design') return '文创设计（不挂栏目）';
  return '未登记栏目';
}

/**
 * 按「谁该动手」把当前所有在办投稿归集成每人一封。
 *
 * @param {{rows?:Array, assignees?:Array, publications?:object, now?:Date, attachments?:object}} input
 *   rows         宣传投稿表原始行（中文列名）
 *   assignees    宣传对接人表原始行
 *   publications 宣传发布任务表按投稿ID索引的对象；已有排期记录的稿件不再提醒排期
 *   sources      只统计这些「来源」的行，默认公众投稿（既有内容审核结论不产生 v3 待办）
 *   attachments  按投稿ID索引的附件元数据数组（`{id, filename, size, contentType}`）。
 *                只放「已上传、可取到对象键」的记录；取内容与体积判定由调用方和
 *                planDigestAttachments 负责，这里只负责把它挂到对应待办上。
 * @returns {Array<{email:string,name:string,roles:string[],items:Array}>}
 */
export function buildDigest({
  rows = [], assignees = [], publications = {}, now = new Date(),
  sources = ['公众投稿'], attachments = {},
} = {}) {
  const buckets = new Map();
  const attachmentsOf = (id) => (Array.isArray(attachments[id]) ? attachments[id] : []);

  const addItem = (target, role, item) => {
    const email = String(target?.email || '').trim();
    if (!email || !email.includes('@')) return;
    const key = email.toLowerCase();
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { email, name: String(target?.name || ''), roles: [], items: [] };
      buckets.set(key, bucket);
    }
    if (!bucket.name && target?.name) bucket.name = String(target.name);
    if (!bucket.roles.includes(role)) bucket.roles.push(role);
    // 同一条稿件的同一类提醒只保留一条（对接人表可能同人在多行）。
    if (!bucket.items.some((existing) => existing.id === item.id && existing.type === item.type)) {
      bucket.items.push(item);
    }
  };

  for (const row of rows) {
    const shape = digestShapeOf(row);
    if (!shape.id) continue;
    // 同一张表也存「既有内容」的审核结论（来源=遗留内容/策划案…），它们不走 v3 审核链，
    // 没有可执行的待办，不能混进对接人的汇总里。
    const source = String(row['来源'] || '').trim();
    if (source && !sources.includes(source)) continue;
    const status = shape.status || REVIEW_STATUS.pending;
    // 已退回：球在作者脚下，对接人/审核人此刻没有动作要做。
    if (status === REVIEW_STATUS.returned) continue;

    const kind = submissionKindFor({ category: shape.category, publishForm: shape.publishForm });
    // 展示用栏目（文创设计为空，显示「不挂栏目」）与选人用作用域是两件事：
    // 鉴权层自 #69 起把文创设计退化为内容类型作用域，汇总必须用同一个 reviewScopeOf，
    // 否则会出现「抽屉显示王诺、邮件发给别人」的分裂。
    const category = liaisonCategoryOf(shape);
    const scope = reviewScopeOf(shape);
    const picked = assigneesForCategory(assignees, scope);
    const trail = parseReviewTrail(shape.reviewTrail);
    const files = attachmentsOf(shape.id);

    if (status === REVIEW_STATUS.approved) {
      if (!canSchedule({ kind, reviewLevel: shape.reviewLevel, reviewTrail: shape.reviewTrail, status })) continue;
      // 已有发布任务（含待发布）就不再催排期。
      if (publications && publications[shape.id]) continue;
      addItem(picked.liaison, 'liaison', {
        id: shape.id,
        type: 'schedule',
        title: shape.title || '未命名稿件',
        category: labelOf(shape, category),
        level: 0,
        levelName: '终审已通过，待排期',
        waitingSince: waitingSinceOf(shape, trail),
        waiting: waitingLabel(waitingSinceOf(shape, trail), now),
        attachments: files,
      });
      continue;
    }

    const state = chainStateFor(shape);
    if (!state.current) continue;
    const role = state.current.role === 'outreach_liaison' ? 'liaison' : 'reviewer';
    const since = waitingSinceOf(shape, trail);
    addItem(picked[role], role, {
      id: shape.id,
      type: 'review',
      title: shape.title || '未命名稿件',
      category: labelOf(shape, category),
      level: state.current.level,
      levelName: state.current.name,
      waitingSince: since,
      waiting: waitingLabel(since, now),
      attachments: files,
    });
  }

  const rank = (item) => (item.type === 'schedule' ? 1 : 0);
  return [...buckets.values()]
    .map((bucket) => ({
      ...bucket,
      items: bucket.items.sort((a, b) => rank(a) - rank(b)
        || (a.level || 0) - (b.level || 0)
        || String(a.waitingSince).localeCompare(String(b.waitingSince))),
    }))
    .sort((a, b) => b.items.length - a.items.length || a.email.localeCompare(b.email));
}

/**
 * 把多个来源的收件人清单合并成「一人一封」。
 *
 * 2026-11-14：宣传待办与活动待办共用 08:00 / 20:00 这一封。同一个人可能既是
 * 宣传对接人又是活动负责人，必须按邮箱合并，否则一次汇总会变成两封信。
 *
 * @param {...Array} lists 各来源的 `{email,name,roles,items}` 数组
 * @returns {Array} 合并后的收件人，条目按「同类型同 ID」去重
 */
export function mergeDigestRecipients(...lists) {
  const buckets = new Map();
  for (const list of lists) {
    for (const recipient of Array.isArray(list) ? list : []) {
      const email = String(recipient?.email || '').trim();
      if (!email || !email.includes('@')) continue;
      const key = email.toLowerCase();
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = { email, name: '', roles: [], items: [] };
        buckets.set(key, bucket);
      }
      if (!bucket.name && recipient?.name) bucket.name = String(recipient.name);
      for (const role of Array.isArray(recipient?.roles) ? recipient.roles : []) {
        if (!bucket.roles.includes(role)) bucket.roles.push(role);
      }
      for (const item of Array.isArray(recipient?.items) ? recipient.items : []) {
        if (!bucket.items.some((existing) => existing.id === item.id && existing.type === item.type)) {
          bucket.items.push(item);
        }
      }
    }
  }
  return [...buckets.values()]
    .sort((a, b) => b.items.length - a.items.length || a.email.localeCompare(b.email));
}

/** 人话体积：B / KB / MB，未知大小返回空串。 */
export function bytesLabel(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n < 1024) return `${Math.round(n)} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * 附件在邮件里的显示名。
 *
 * 投稿人上传的文件名完全不可信：可能带路径分隔符、控制字符、超长、或者几十条
 * 投稿全叫 `image.png`。这里统一清洗并加「邮件内序号」前缀（`3-配图.png`），
 * 让正文里的 `[3]` 与邮件客户端的附件名一一对得上。
 */
function mailSafeName(ordinal, value) {
  const raw = String(value || '').replace(/[\u0000-\u001f\u007f/\\:*?"<>|]/g, '_').trim();
  const base = raw || '附件';
  if (base.length <= 80) return `${ordinal}-${base}`;
  const dot = base.lastIndexOf('.');
  const ext = dot > 0 && base.length - dot <= 10 ? base.slice(dot) : '';
  return `${ordinal}-${base.slice(0, 80 - ext.length)}${ext}`;
}

/**
 * 按「单附件 / 单封总量 / 文件个数」三条上限装填附件。
 *
 * 装填顺序＝正文条目顺序（等得久的在前），保证越早该处理的那条越优先带附件；
 * 同一条待办内部**文档在前、素材在后**——审核人要先读 DOCX/PDF 正文，一张大图
 * 或一段视频不该把稿子挤出 20MB 预算。
 * 超限的进 `skipped` 并在正文里点名，不静默丢弃。
 *
 * @returns {{files:Array, skipped:Array, byItem:Map, bytes:number}}
 *   files   实际要附的文件，带 `ordinal` 与 `mailName`
 *   skipped 超限未附的，`reason` 为 'file'（超单附件上限）或 'mail'（超单封总量/个数）
 */
export function planDigestAttachments(recipient = {}, limits = DIGEST_ATTACHMENT_LIMITS) {
  const files = [];
  const skipped = [];
  const byItem = new Map();
  let used = 0;
  for (const item of Array.isArray(recipient.items) ? recipient.items : []) {
    const picked = [];
    const candidates = (Array.isArray(item.attachments) ? item.attachments : [])
      // 稳定排序：同为文档（或同为素材）时仍按上传先后，正文编号与当初顺序一致。
      .slice()
      .sort((a, b) => Number(!isDigestDocument(a)) - Number(!isDigestDocument(b)));
    for (const file of candidates) {
      const id = String(file?.id || '').trim();
      if (!id) continue;
      const size = Number(file.size) || 0;
      const cap = isDigestDocument(file) ? limits.documentBytes : limits.fileBytes;
      if (size > cap) {
        skipped.push({ ...file, itemId: item.id, reason: 'file' });
        continue;
      }
      if (files.length >= limits.maxFiles || used + size > limits.totalBytes) {
        skipped.push({ ...file, itemId: item.id, reason: 'mail' });
        continue;
      }
      const ordinal = files.length + 1;
      const record = { ...file, id, itemId: item.id, ordinal, mailName: mailSafeName(ordinal, file.filename) };
      files.push(record);
      picked.push(record);
      used += size;
    }
    byItem.set(item.id, picked);
  }
  return { files, skipped, byItem, bytes: used };
}

/**
 * 主题里的一级标签：只有宣传待办、只有活动待办，或两者混装。
 * 只作为主题的概要部分出现（「待办汇总-活动 1 条」），所以用短词，
 * 不再带「待办」——前缀里已经说过一次了。
 */
function digestDomainLabel(recipient) {
  const items = Array.isArray(recipient?.items) ? recipient.items : null;
  if (!items) return '宣传';
  const activity = items.some((item) => item.type === 'activity');
  const outreach = items.some((item) => item.type !== 'activity');
  if (activity && outreach) return '宣传与活动';
  return activity ? '活动' : '宣传';
}

/** 邮件主题：一眼看出几件事、是早报还是晚报（时间在括号里）。 */
export function digestSubject({ slot, count = 0, recipient = null } = {}) {
  const at = String(slot?.at || '').slice(5); // MM-DD HH:00
  return mailSubject('待办汇总', `${digestDomainLabel(recipient)} ${count} 条（${at}）`);
}

/** 纯文本正文：按「初审 / 复核 / 排期 / 活动」分段，每条一行。 */
export function digestMailText({
  recipient = {}, slot = null, baseUrl = '', plan = null, missing = null, now = new Date(),
} = {}) {
  const name = String(recipient.name || '').trim();
  const items = Array.isArray(recipient.items) ? recipient.items : [];
  const review = items.filter((item) => item.type === 'review');
  const schedule = items.filter((item) => item.type === 'schedule');
  const activity = items.filter((item) => item.type === 'activity');
  const lost = missing instanceof Set ? missing : new Set();
  const lines = [];
  lines.push(`${name ? `${name}，你好：` : '你好：'}`);
  lines.push('');
  const scope = activity.length
    ? (review.length || schedule.length ? '宣传审核与志愿活动' : '志愿活动')
    : '宣传审核';
  lines.push(`这是南大红会待办中心的${scope}${slot?.label || '待办汇总'}（${slot?.at || ''}），你有 ${items.length} 条待处理。`);
  if (plan?.files?.length) {
    lines.push(`随本邮件附上 ${plan.files.length} 个附件（合计 ${bytesLabel(plan.bytes)}），文件名前的编号与下方条目对应。`);
  }
  if (plan?.skipped?.length) {
    lines.push(`另有 ${plan.skipped.length} 个附件超过邮件体积上限未附，已在对应条目下列出，请登录控制台查看。`);
  }
  if (recipient.attachmentNotice) lines.push(recipient.attachmentNotice);

  const section = (title, list) => {
    if (!list.length) return;
    lines.push('', `【${title}】`);
    list.slice(0, DIGEST_MAX_ITEMS).forEach((item, index) => {
      const waiting = item.waiting || waitingLabel(item.waitingSince, now);
      if (item.type === 'activity') {
        // 活动一条＝一个活动，明细行由 lib/events/activity-digest.js 预先算好，
        // 这里只负责排版，不解析报名语义。
        const tail = [item.category, item.status, item.schedule, waiting].filter(Boolean).join('｜');
        lines.push(`${index + 1}. 《${item.title}》${tail ? `｜${tail}` : ''}`);
        for (const detail of Array.isArray(item.detailLines) ? item.detailLines : []) {
          lines.push(`   ${detail}`);
        }
        return;
      }
      const tail = [item.category ? `栏目：${item.category}` : '', waiting].filter(Boolean).join('｜');
      lines.push(`${index + 1}. 《${item.title}》${tail ? `｜${tail}` : ''}`);
      if (item.type === 'review' && item.levelName) lines.push(`   环节：第 ${item.level} 级 · ${item.levelName}`);
      for (const file of plan?.byItem?.get(item.id) || []) {
        const note = lost.has(file.id) ? ' · 读取失败，请登录控制台查看' : '';
        lines.push(`   附件 [${file.ordinal}] ${file.filename}（${bytesLabel(file.size)}）${note}`);
      }
      for (const file of plan?.skipped || []) {
        if (file.itemId !== item.id) continue;
        const why = file.reason === 'file' ? '超出单附件上限' : '超出邮件体积上限';
        lines.push(`   附件 ${file.filename}（${bytesLabel(file.size)}）· ${why}，请登录控制台查看`);
      }
    });
    if (list.length > DIGEST_MAX_ITEMS) lines.push(`……另有 ${list.length - DIGEST_MAX_ITEMS} 条，请登录控制台查看。`);
  };

  section('待你审核', review);
  section('待你排期', schedule);
  section('活动待办', activity);

  lines.push('');
  const root = baseUrl ? String(baseUrl).replace(/\/$/, '') : '';
  const entries = [];
  if (review.length || schedule.length) entries.push(['宣传审核', root ? `${root}/console/outreach?tab=public` : '控制台 → 宣传管理 → 公众投稿']);
  if (activity.length) entries.push(['活动报名、签到与时长', root ? `${root}/console/events` : '控制台 → 活动管理']);
  if (!entries.length) entries.push(['控制台', root ? `${root}/console/outreach` : '控制台 → 宣传 → 审核中']);
  if (entries.length === 1) {
    lines.push(`请登录控制台处理：${entries[0][1]}`);
  } else {
    lines.push('请登录控制台处理：');
    for (const [label, where] of entries) lines.push(`· ${label}：${where}`);
  }
  lines.push('');
  lines.push('说明：宣传审核与活动报名、签到、时长、请假的待办提醒均为每日 08:00 与 20:00 各汇总一次，不再随每次操作单独发信。');
  lines.push('——本邮件由南大红会志愿服务平台自动发送，请勿直接回复。');
  return lines.join('\n');
}

/** 收件人角色 → 邮件类型码（供重试白名单与发件记录统计区分）。 */
export function digestKindOf(recipient = {}) {
  const roles = Array.isArray(recipient.roles) ? recipient.roles : [];
  const outreach = roles.includes('liaison') || roles.includes('reviewer');
  // activity-supervisor＝活动没有可用负责人、由超管代处理的待办；
  // 对收件统计与重试白名单来说它和 activity-owner 是同一类邮件。
  const activity = roles.includes('activity-owner') || roles.includes('activity-supervisor');
  // 类型码前缀必须保持 outreach.digest.*：lib/mail/attachments.js 与
  // lib/mail/retry-policy.js 都按这个前缀放行多附件与重试。
  if (outreach && activity) return 'outreach.digest.both';
  if (activity) return 'outreach.digest.activity';
  if (roles.includes('liaison') && roles.includes('reviewer')) return 'outreach.digest.mixed';
  if (roles.includes('reviewer')) return 'outreach.digest.reviewer';
  return 'outreach.digest.liaison';
}

/**
 * 逐人投递。幂等键 = 时段 + 邮箱：同一时段重复跑（含进程重启）不会重复发信；
 * 下一时段键变化，会正常再发一封当次汇总。
 *
 * 附件由调用方注入的 `loadAttachment(file)` 取内容（生产里是 NJU Box 下载），
 * 本模块不碰存储。取失败的文件降级为正文点名，不让整封邮件失败——汇总邮件的
 * 首要价值是「提醒到位」，附件是加成。
 */
export async function sendDigest({
  mail, configured = true, recipients = [], slot = null, baseUrl = '', loadAttachment = null,
}) {
  const list = Array.isArray(recipients) ? recipients : [];
  if (!configured || typeof mail !== 'function') {
    const reason = configured ? 'mail_not_injected' : 'not_configured';
    return list.map((recipient) => ({ email: recipient.email, count: recipient.items?.length || 0, ok: false, skipped: true, reason }));
  }
  const results = [];
  // 同一附件可能同时出现在多人的待办里（例如同一条稿件的多角色提醒），只下载一次。
  const cache = new Map();
  // 先算好每人的附件计划，顺便统计每个附件被几个人引用：
  // 每处理完一个人就递减，归零立刻释放内容。
  // 不释放的话，一个时段里所有不同附件会同时驻留内存——单文件预算 20MB、
  // 一人最多 30 条待办，1 GiB 的生产机足够被一批汇总打崩。
  const plans = list.map((recipient) => planDigestAttachments(recipient));
  const references = new Map();
  for (const plan of plans) {
    for (const id of new Set(plan.files.map((file) => file.id))) {
      references.set(id, (references.get(id) || 0) + 1);
    }
  }
  const release = (plan) => {
    for (const id of new Set(plan.files.map((file) => file.id))) {
      const left = (references.get(id) || 1) - 1;
      if (left > 0) references.set(id, left);
      else { references.delete(id); cache.delete(id); }
    }
  };
  for (const [index, recipient] of list.entries()) {
    const plan = plans[index];
    const attachments = [];
    const loaded = [];
    const missing = new Set();
    for (const file of plan.files) {
      if (typeof loadAttachment !== 'function') { missing.add(file.id); continue; }
      try {
        let buffer = cache.get(file.id);
        if (!buffer) {
          buffer = await loadAttachment(file);
          if (buffer) cache.set(file.id, buffer);
        }
        if (!buffer || !buffer.length) { missing.add(file.id); continue; }
        attachments.push({
          filename: file.mailName,
          content: buffer,
          contentType: String(file.contentType || file.mimeType || 'application/octet-stream'),
          attachmentId: file.id,
        });
        loaded.push(file);
      } catch {
        missing.add(file.id);
      }
    }
    const subject = digestSubject({ slot, count: recipient.items?.length || 0, recipient });
    try {
      const result = await mail({
        to: recipient.email,
        subject,
        text: digestMailText({ recipient, slot, baseUrl, plan, missing }),
        kind: digestKindOf(recipient),
        idempotencyKey: `outreach-digest-${slot?.key || 'x'}-${String(recipient.email).toLowerCase()}`,
        ...(attachments.length ? { attachments } : {}),
        // 补发用的轻量引用（不含内容）：只对**真的附上了**的文件留引用，
        // 否则补发时重建的附件比首次多，指纹对不上会被判成幂等键冲突。
        ...(loaded.length ? {
          attachmentRefs: loaded.map((file) => ({
            attachmentId: file.id,
            filename: file.mailName,
            contentType: String(file.contentType || file.mimeType || 'application/octet-stream'),
            objectKey: String(file.objectKey || ''),
            provider: String(file.provider || ''),
            size: Number(file.size) || 0,
          })),
        } : {}),
      });
      results.push({
        email: recipient.email,
        count: recipient.items?.length || 0,
        attached: attachments.length,
        ...result,
      });
    } catch (error) {
      results.push({ email: recipient.email, count: recipient.items?.length || 0, ok: false, reason: error?.message || String(error) });
    } finally {
      // 无论这封发成没发成，这一份附件都不再需要——后面没人引用了就释放。
      release(plan);
    }
  }
  return results;
}
