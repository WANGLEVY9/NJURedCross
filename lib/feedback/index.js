import { createHash, randomUUID } from 'node:crypto';
import {readPagedRows} from '../http/paged-rows.js';
import { isValidDeliveryEmail } from '../identity/mail-recipient.js';
import { mailSubject } from '../mail/subject.js';
import { activityKind, ACTIVITY_FEEDBACK_FORMS, ACTIVITY_FEEDBACK_ANSWER_LIMIT } from '../../public/app/shared/activity-taxonomy.js';
import { BLOOD_POINTS } from '../../public/app/shared/blood-points.js';

export const FEEDBACK_TABLE = '问题反馈表';
export const FEEDBACK_CATEGORIES = Object.freeze(['活动', '物资', '内建', '宣传', '其他']);
export const FEEDBACK_STATES = Object.freeze(['待解决', '已解决']);
export const FEEDBACK_MAX_LENGTH = 200;
export const FEEDBACK_SOLUTION_MAX_LENGTH = 500;
export const FEEDBACK_COLUMNS = Object.freeze([
  '反馈ID',
  '分类',
  '反馈内容',
  '提交人',
  '提交人标识',
  '来源',
  '提交时间',
  '状态',
  '解决人',
  '解决时间',
  '关联活动ID',
  '关联活动名称',
  '负责人邮件状态',
  '负责人邮件时间',
  '反馈人邮箱',
  '解决方案',
  '解决通知状态',
  '解决通知时间',
]);

export const FEEDBACK_SCHEMA = Object.freeze({
  name: FEEDBACK_TABLE,
  purpose: '活动平台用户按分类提交的问题反馈；活动类反馈关联具体活动并按权限通知/展示，管理端填写解决方案并通知反馈人',
  columns: FEEDBACK_COLUMNS,
});

export const FEEDBACK_BLOOD_ACTIVITY_PREFIX = 'blood-point:';
export const feedbackBloodActivityId = (index) => `${FEEDBACK_BLOOD_ACTIVITY_PREFIX}${index}`;
export function feedbackBloodPointIndex(activityId) {
  const value = String(activityId || '');
  if (!value.startsWith(FEEDBACK_BLOOD_ACTIVITY_PREFIX)) return -1;
  const index = Number(value.slice(FEEDBACK_BLOOD_ACTIVITY_PREFIX.length));
  return Number.isInteger(index) && index >= 0 && index < BLOOD_POINTS.length ? index : -1;
}

export function isFeedbackBloodActivity(event) {
  if (!event || typeof event !== 'object') return false;
  return Boolean(
    event.blood
    || activityKind(event) === '献血车专项'
    || /献血车/.test(String(event.activityCategory || event.center || event.type || event.name || '')),
  );
}

/** Public feedback choices: one activity per fixed blood site, otherwise one row per activity. */
export function feedbackActivityChoices(events = []) {
  const bloodEvents = events.filter(isFeedbackBloodActivity);
  const choices = BLOOD_POINTS.map((location, index) => {
    const pointEvents = bloodEvents.filter((event) => String(event.location || '').trim() === location);
    const statuses = pointEvents.map((event) => String(event.status || ''));
    const status = statuses.includes('报名中')
      ? '报名中'
      : statuses.includes('进行中')
        ? '进行中'
        : statuses.find(Boolean) || '暂无开放班次';
    return {
      id: feedbackBloodActivityId(index),
      name: `市献血车活动 · ${location}`,
      center: '献血车专项',
      status,
      startAt: '',
      location,
      locations: [location],
    };
  });
  for (const event of events) {
    if (isFeedbackBloodActivity(event)) continue;
    choices.push({
      id: event.eventId,
      name: event.name,
      center: activityKind(event),
      status: event.status,
      startAt: event.startAt || '',
      location: event.location || '',
      ...(event.feedbackTemplate ? { feedbackTemplate: event.feedbackTemplate } : {}),
    });
  }
  return choices;
}

const PAGE_SIZE = 500;
const MAX_ROWS = 20_000;
const STRUCTURED_FEEDBACK_PREFIX = '[NJU-ACTIVITY-FEEDBACK:1]\n';
const FEEDBACK_BODY_MAX_BYTES = 8 * 1024;

const fail = (statusCode, message, code = '') => Object.assign(
  new Error(message),
  { statusCode, ...(code ? { code } : {}) },
);

function cleanContent(value) {
  if (typeof value !== 'string') throw fail(400, '请填写反馈意见。');
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, '')
    .trim();
}

function cleanSolution(value) {
  return String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, '')
    .trim();
}

function normalizeActivityAnswers(template, answers) {
  if (typeof template!=='string' || !Object.hasOwn(ACTIVITY_FEEDBACK_FORMS,template) || !answers || typeof answers!=='object' || Array.isArray(answers)) {
    throw fail(400,'活动反馈模板或答案无效。','feedback_answers_invalid');
  }
  const {fields}=ACTIVITY_FEEDBACK_FORMS[template];
  if(Object.keys(answers).length!==fields.length || fields.some(([key])=>!Object.hasOwn(answers,key))){
    throw fail(400,'请按当前活动模板填写反馈。','feedback_answers_invalid');
  }
  return Object.fromEntries(fields.map(([key,label])=>{
    if(key==='rating'){
      if(!Number.isInteger(answers.rating)||answers.rating<1||answers.rating>5){
        throw fail(400,'请选择 1–5 星评分。','feedback_answers_invalid');
      }
      return [key,answers.rating];
    }
    const value=cleanContent(answers[key]);
    if(!value&&!(template==='simple-rating'&&key==='suggestions'))throw fail(400,'请填写：'+label,'feedback_answers_invalid');
    if(Array.from(value).length>ACTIVITY_FEEDBACK_ANSWER_LIMIT)throw fail(400,'每项回答不能超过 '+ACTIVITY_FEEDBACK_ANSWER_LIMIT+' 字。','feedback_too_long');
    return [key,value];
  }));
}

function plainFeedback(value) {
  const content=cleanContent(value);
  if(!content)throw fail(400,'请填写反馈意见。');
  if(content.startsWith(STRUCTURED_FEEDBACK_PREFIX))throw fail(400,'请填写有效的反馈意见。');
  if(Array.from(content).length>FEEDBACK_MAX_LENGTH){
    throw fail(400, `反馈意见不能超过 ${FEEDBACK_MAX_LENGTH} 字。`,'feedback_too_long');
  }
  return content;
}

// Keep old rows and the existing SeaTable schema readable. Only the storage
// boundary uses the versioned envelope; staff, mail and members see answers.
function encodeActivityFeedback(template,answers) {
  return STRUCTURED_FEEDBACK_PREFIX+JSON.stringify({template,answers});
}

function feedbackContent(value) {
  const content=String(value||'');
  if(!content.startsWith(STRUCTURED_FEEDBACK_PREFIX))return {content};
  try{
    const {template,answers}=JSON.parse(content.slice(STRUCTURED_FEEDBACK_PREFIX.length));
    const normalized=normalizeActivityAnswers(template,answers);
    const {fields}=ACTIVITY_FEEDBACK_FORMS[template];
    return {template,answers:normalized,content:fields.map(([key,label])=>
      label+'：'+(key==='rating'?normalized[key]+' / 5':normalized[key]||'未填写')).join('\n')};
  }catch{return {content};}
}

/** Validate the public payload before any SeaTable write. */
export function normalizeFeedback(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw fail(400, '反馈内容格式不正确。');
  }
  const category = String(body.category ?? '').trim();
  if (!FEEDBACK_CATEGORIES.includes(category)) {
    throw fail(400, '请选择有效的问题分类。', 'feedback_category_invalid');
  }
  const structured = Object.hasOwn(body,'template') || Object.hasOwn(body,'answers');
  const content = structured ? null : plainFeedback(body.content);
  const activityId = category === '活动' ? String(body.activityId ?? '').trim() : '';
  if (category === '活动' && !/^[A-Za-z0-9_:-]{1,160}$/.test(activityId)) {
    throw fail(400, '请选择反馈对应的活动。', 'feedback_activity_required');
  }
  if(structured){
    if(category!=='活动'||Object.hasOwn(body,'content'))throw fail(400,'活动模板只能用于活动反馈。','feedback_answers_invalid');
    return {category,activityId,template:body.template,answers:normalizeActivityAnswers(body.template,body.answers)};
  }
  return { category, content, activityId };
}

export async function feedbackSchemaReady(base) {
  const table = (await base.getMetadata()).tables?.find((candidate) => candidate.name === FEEDBACK_TABLE);
  return Boolean(table && FEEDBACK_COLUMNS.every(
    (name) => table.columns?.some((column) => column.name === name && column.type === 'text'),
  ));
}

// Members and reviewers must detect a reply or an edit made in another tab.
function feedbackVersion(row) {
  const fields = [row['反馈ID'], row['反馈内容'], row['状态'], row['解决时间']];
  return createHash('sha256').update(JSON.stringify(fields)).digest('hex');
}

export async function feedbackRows(base, { canViewActivity = async () => true, contactNameFor = async () => '' } = {}) {
  const rows = [];
  for (let start = 0; start < MAX_ROWS; start += PAGE_SIZE) {
    const page = await base.listRows(FEEDBACK_TABLE, '', '', false, start, PAGE_SIZE);
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  const access = new Map();
  const items = [];
  for (const row of rows) {
    const activityId = String(row['关联活动ID'] || '');
    if (activityId && !access.has(activityId)) {
      access.set(activityId, await canViewActivity(activityId));
    }
    if (activityId && !access.get(activityId)) continue;
    items.push({
      id: String(row._id || ''),
      version: feedbackVersion(row),
      category: String(row['分类'] || '其他'),
      content: feedbackContent(row['反馈内容']).content,
      submittedAt: row['提交时间'] || '',
      status: row['状态'] === '已解决' ? '已解决' : '待解决',
      resolved: row['状态'] === '已解决',
      resolvedBy: String(row['解决人'] || ''),
      resolvedAt: row['解决时间'] || '',
      activityId,
      activityName: String(row['关联活动名称'] || ''),
      ownerMailStatus: String(row['负责人邮件状态'] || ''),
      solution: String(row['解决方案'] || ''),
      resolutionMailStatus: String(row['解决通知状态'] || ''),
      contactEmail: String(row['反馈人邮箱'] || ''),
      contactName: String(await contactNameFor(row) || ''),
    });
  }
  return {
    truncated: rows.length >= MAX_ROWS,
    items: items
      .sort((left, right) => String(right.submittedAt).localeCompare(String(left.submittedAt))),
  };
}

export function feedbackRow(body, {
  session = null,
  account = null,
  activity = null,
  feedbackEmail = '',
} = {}) {
  const payload = normalizeFeedback(body);
  const submittedAt = new Date().toISOString();
  return {
    反馈ID: `FDB-${randomUUID()}`,
    分类: payload.category,
    反馈内容: payload.template ? encodeActivityFeedback(payload.template,payload.answers) : payload.content,
    提交人: account?.realName || account?.displayName || session?.username || '访客',
    提交人标识: account?.accountId || session?.username || '',
    来源: session ? '活动平台成员' : '公众访客',
    提交时间: submittedAt,
    状态: '待解决',
    解决人: '',
    解决时间: '',
    关联活动ID: activity?.id || '',
    关联活动名称: activity?.name || '',
    负责人邮件状态: activity ? '待发送' : '',
    负责人邮件时间: '',
    反馈人邮箱: feedbackEmail,
    解决方案: '',
    解决通知状态: '',
    解决通知时间: '',
  };
}

export async function deliverActivityFeedback({
  row,
  activity,
  sendMail,
  managementUrl = '',
}) {
  if (!activity) return { status: '', ok: true, sent: 0, total: 0 };
  const results = [];
  for (const recipient of activity.recipients || []) {
    const recipientHash = createHash('sha256')
      .update(String(recipient.email || '').toLowerCase())
      .digest('hex')
      .slice(0, 16);
    try {
      const result = await sendMail({
        to: recipient.email,
        subject: mailSubject('活动反馈', `${activity.name}收到新反馈`),
        kind: 'feedback-activity-owner',
        idempotencyKey: `FEEDBACK:${row['反馈ID']}:${recipientHash}`,
        templateRendered: true,
        text: `${recipient.name || '活动负责人'}：\n\n有人提交了一条关于你负责活动的反馈。\n\n活动：${activity.name}\n反馈编号：${row['反馈ID']}\n提交人：${row['提交人']}\n提交时间：${row['提交时间']}\n\n反馈内容：\n${feedbackContent(row['反馈内容']).content}\n\n请登录管理端查看并处理：${managementUrl}\n\n南京大学红十字会`,
      });
      results.push(Boolean(result?.ok));
    } catch {
      results.push(false);
    }
  }
  const sent = results.filter(Boolean).length;
  const total = results.length;
  return {
    status: total && sent === total ? '已发送' : sent ? '部分发送' : '发送失败',
    ok: total > 0 && sent === total,
    sent,
    total,
  };
}

export async function deliverResolutionFeedback({
  row,
  solution,
  feedbackEmail,
  sendMail,
}) {
  const recipientHash = createHash('sha256')
    .update(feedbackEmail.toLowerCase())
    .digest('hex')
    .slice(0, 16);
  const solutionHash = createHash('sha256')
    .update(solution)
    .digest('hex')
    .slice(0, 16);
  try {
    const result = await sendMail({
      to: feedbackEmail,
      subject: mailSubject('问题反馈', `${row['分类']}处理结果`),
      kind: 'feedback-resolution',
      idempotencyKey: `FEEDBACK-RESOLUTION:${row['反馈ID']}:${recipientHash}:${solutionHash}`,
      templateRendered: true,
      text: `您好：\n\n你提交的问题反馈已有处理结果。\n\n反馈编号：${row['反馈ID']}${row['关联活动名称'] ? `\n关联活动：${row['关联活动名称']}` : ''}\n反馈内容：\n${feedbackContent(row['反馈内容']).content}\n\n解决方案：\n${solution}\n\n南京大学红十字会`,
    });
    return { ok: Boolean(result?.ok), status: result?.ok ? '已发送' : '发送失败' };
  } catch {
    return { ok: false, status: '发送失败' };
  }
}

function feedbackActor(account, session) {
  return account?.realName || account?.displayName || session?.username || '管理员';
}

async function feedbackTarget(base, rowId) {
  if (typeof base.getRow === 'function') {
    try {
      const row = await base.getRow(FEEDBACK_TABLE, rowId);
      if (row) return row;
    } catch (error) {
      if (error?.statusCode === 404 || error?.status === 404) return null;
      throw error;
    }
  }
  const rows = [];
  for (let start = 0; start < MAX_ROWS; start += PAGE_SIZE) {
    const page = await base.listRows(FEEDBACK_TABLE, '', '', false, start, PAGE_SIZE);
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  return rows.find((row) => String(row._id || '') === rowId) || null;
}

/**
 * Public submission and console read boundary. Authentication, rate limiting,
 * audit and SeaTable access are injected by server.js.
 */
export async function feedbackRoutes(req, res, url, {
  json,
  readJson,
  getBase,
  enforceLimit,
  recordAudit,
  getSession,
  getAccount,
  isAccountActive = () => true,
  requireConsoleAccess,
  requireCsrf,
  listActivities,
  resolveActivity,
  sendActivityMail,
  sendResolutionMail,
  resolveFeedbackEmail,
  resolveReplyEmail = async (row) => String(row?.['反馈人邮箱'] || '').trim(),
  canViewActivity = async () => true,
  contactNameFor = async () => '',
  managementUrl = '',
  withMutation=task=>task(),
}) {
  const isPublicSubmit = url.pathname === '/api/public/feedback';
  const isPublicActivities = url.pathname === '/api/public/feedback/activities';
  const isPublic = isPublicSubmit || isPublicActivities;
  const ownMatch=url.pathname.match(/^\/api\/public\/feedback\/mine(?:\/([^/]+))?$/);
  const consoleMatch = url.pathname.match(/^\/api\/console\/feedback(?:\/([^/]+))?$/);
  if (!isPublic && !consoleMatch&&!ownMatch) return false;
  if(ownMatch){
    const session=getSession?.(req),account=session?await getAccount?.(session):null;
    if(!session||!account?.accountId||!isAccountActive(account)||account.emailVerified!==true)throw fail(401,'请先登录已验证的账号');
    if(!['GET','PATCH'].includes(req.method)||req.method==='PATCH'&&!ownMatch[1])throw fail(405,'不支持此反馈操作');
    if(req.method==='PATCH'){
      if(!requireCsrf(req,res,session))return;
      if(req.headers?.origin){let origin;try{origin=new URL(req.headers.origin);}catch{throw fail(403,'请求来源不受信任');}if(!['http:','https:'].includes(origin.protocol)||origin.host!==req.headers.host)throw fail(403,'请求来源不受信任');}
      enforceLimit(req,'feedback-update',20,session.username);
    }
    const project=row=>({id:row['反馈ID'],category:row['分类'],...feedbackContent(row['反馈内容']),activityId:row['关联活动ID'],activityName:row['关联活动名称'],submittedAt:row['提交时间'],status:row['状态'],version:feedbackVersion(row)});
    const read=async()=>{
      const base=await getBase();if(!await feedbackSchemaReady(base))throw fail(503,'反馈记录暂不可用');
      const rows=await readPagedRows(base,FEEDBACK_TABLE,{pageSize:PAGE_SIZE,maxRows:MAX_ROWS,requireComplete:true});
      return {base,rows:rows.filter(row=>row['来源']==='活动平台成员'&&row['提交人标识']===account.accountId)};
    };
    if(req.method==='GET'){
      const {rows}=await read();return json(res,200,{ok:true,feedbacks:rows.map(project)},{'Cache-Control':'private, no-store'});
    }
    return withMutation(async()=>{
      const body=await readJson(req,FEEDBACK_BODY_MAX_BYTES);
      if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!['content','template','answers','expectedVersion'].includes(key))||typeof body.expectedVersion!=='string'){
        throw fail(400,'反馈修改内容或版本无效');
      }
      const {base,rows}=await read(),row=rows.find(row=>row['反馈ID']===decodeURIComponent(ownMatch[1]));
      if(!row)throw fail(404,'未找到本人的反馈');
      if(feedbackVersion(row)!==body.expectedVersion)throw fail(409,'反馈已更新，请重新读取后修改');
      const {template}=feedbackContent(row['反馈内容']);
      if(template!==body.template||template&&Object.hasOwn(body,'content')||!template&&Object.hasOwn(body,'answers')){
        throw fail(400,'请按原反馈模板修改。','feedback_answers_invalid');
      }
      const content=template?encodeActivityFeedback(template,normalizeActivityAnswers(template,body.answers)):plainFeedback(body.content);
      const patch={反馈内容:content};
      await base.updateRow(FEEDBACK_TABLE,row._id,patch);
      await recordAudit(req,session,'feedback.update-own',row._id,'success',{fields:['反馈内容']});
      return json(res,200,{ok:true,feedback:project({...row,...patch})},{'Cache-Control':'private, no-store'});
    });
  }

  if (isPublicActivities) {
    if (req.method !== 'GET') throw fail(405, '不支持此活动列表操作。');
    return json(res, 200, { ok: true, activities: await listActivities() });
  }

  if (isPublic) {
    if (req.method !== 'POST') throw fail(405, '不支持此反馈操作。');
    if (req.headers?.origin) {
      let origin;
      try {
        origin = new URL(req.headers.origin);
      } catch {
        throw fail(403, '请求来源不受信任。', 'origin_forbidden');
      }
      if (!['http:', 'https:'].includes(origin.protocol) || origin.host !== req.headers.host) {
        throw fail(403, '请求来源不受信任。', 'origin_forbidden');
      }
    }
    const session = getSession?.(req) || null;
    enforceLimit(req, 'feedback', 5, session?.username || '');
    const body = await readJson(req, FEEDBACK_BODY_MAX_BYTES);
    const payload = normalizeFeedback(body);
    const activity = payload.category === '活动'
      ? await resolveActivity(payload.activityId)
      : null;
    if (payload.category === '活动' && !activity?.recipients?.length) {
      throw fail(409, '该活动负责人尚未配置有效通知邮箱，暂时无法提交活动反馈。', 'feedback_owner_email_unavailable');
    }
    if(payload.template&&activity?.feedbackTemplate!==payload.template){
      throw fail(409,'活动反馈模板已变化，请重新打开反馈表单。','feedback_template_changed');
    }
    const account = session ? await getAccount?.(session) : null;
    const feedbackEmail = await resolveFeedbackEmail({ session, account, body });
    if (!isValidDeliveryEmail(feedbackEmail)) {
      throw fail(400, '请填写有效的处理结果接收邮箱。', 'feedback_email_invalid');
    }
    const row = feedbackRow(payload, {
      session,
      account,
      activity,
      feedbackEmail,
    });
    const base = await getBase();
    if (!await feedbackSchemaReady(base)) {
      throw fail(503, '问题反馈暂未开放，请联系平台维护人。', 'feedback_unavailable');
    }
    const result = await base.appendRow(FEEDBACK_TABLE, row);
    let delivery = { status: '', ok: true, sent: 0, total: 0 };
    if (activity) {
      delivery = await deliverActivityFeedback({
        row,
        activity,
        sendMail: sendActivityMail,
        managementUrl,
      });
      row['负责人邮件状态'] = delivery.status;
      row['负责人邮件时间'] = new Date().toISOString();
      await base.updateRow(FEEDBACK_TABLE, result._id, {
        负责人邮件状态: row['负责人邮件状态'],
        负责人邮件时间: row['负责人邮件时间'],
      }).catch(() => {});
    }
    await recordAudit(req, session, 'feedback.submit', result._id, 'success', {
      category: row['分类'],
      activityId: row['关联活动ID'],
      ownerMailStatus: row['负责人邮件状态'],
    });
    return json(res, 201, {
      ok: true,
      feedback: {
        id: row['反馈ID'],
        category: row['分类'],
        submittedAt: row['提交时间'],
        activityId: row['关联活动ID'],
        activityName: row['关联活动名称'],
      },
      notification: {
        required: Boolean(activity),
        ok: delivery.ok,
        status: delivery.status,
        sent: delivery.sent,
        total: delivery.total,
      },
      message: activity
        ? delivery.ok
          ? '反馈已提交，并已发送给活动负责人。'
          : '反馈已记录，但负责人邮件暂未送达，管理端仍可查看。'
        : '反馈已提交，感谢你的建议。',
    });
  }

  const session = requireConsoleAccess(req, res);
  if (!session) return;
  const account = getAccount?.(session);
  if (!isAccountActive(account)) {
    return json(res, 403, { ok: false, code: 'account_inactive', message: '账号未启用或已被移除。' });
  }
  const base = await getBase();
  const ready = await feedbackSchemaReady(base);
  if (!ready) {
    if (req.method === 'GET' && !consoleMatch[1]) {
      return json(res, 200, { ok: true, ready: false, categories: FEEDBACK_CATEGORIES, items: [], truncated: false });
    }
    throw fail(503, '问题反馈数据表尚未完成解决状态迁移，请联系平台维护人。', 'feedback_unavailable');
  }

  if (consoleMatch[1]) {
    if (req.method !== 'PATCH') throw fail(405, '问题反馈仅支持更新解决状态。');
    if (!requireCsrf(req, res, session)) return;
    let rowId;
    try {
      rowId = decodeURIComponent(consoleMatch[1]);
    } catch {
      throw fail(400, '反馈记录标识格式不正确。');
    }
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(rowId)) throw fail(400, '反馈记录标识格式不正确。');
    const body = await readJson(req, 4096);
    if (typeof body.resolved !== 'boolean') throw fail(400, '请明确设置反馈为待解决或已解决。');
    const existing = await feedbackTarget(base, rowId);
    if (!existing) throw fail(404, '反馈记录不存在。', 'feedback_not_found');
    const activityId = String(existing['关联活动ID'] || '');
    if (activityId && !await canViewActivity(activityId, session, account)) {
      throw fail(404, '反馈记录不存在。', 'feedback_not_found');
    }
    // api() serializes the read and write. Reject stale reviews before mail or audit.
    if ((body.expectedVersion !== undefined && body.expectedVersion !== feedbackVersion(existing))
        || (body.resolved && existing['状态'] === '已解决')) {
      throw fail(409, '反馈已更新，请刷新列表后核对最新内容。', 'feedback_changed');
    }
    const now = new Date().toISOString();
    let solution = '';
    let feedbackEmail = '';
    if (body.resolved) {
      solution = cleanSolution(body.solution);
      if (!solution) throw fail(400, '请填写解决方案。', 'feedback_solution_required');
      if (Array.from(solution).length > FEEDBACK_SOLUTION_MAX_LENGTH) {
        throw fail(400, `解决方案不能超过 ${FEEDBACK_SOLUTION_MAX_LENGTH} 字。`, 'feedback_solution_too_long');
      }
      feedbackEmail = await resolveReplyEmail(existing);
      if (!isValidDeliveryEmail(feedbackEmail)) {
        throw fail(409, '该反馈未保存有效联系邮箱，无法发送处理结果。', 'feedback_reply_email_unavailable');
      }
    }
    const patch = body.resolved
      ? {
        状态: '已解决',
        解决人: feedbackActor(account, session),
        解决时间: now,
        解决方案: solution,
        解决通知状态: '待发送',
        解决通知时间: '',
      }
      : {
        状态: '待解决',
        解决人: '',
        解决时间: '',
        解决方案: '',
        解决通知状态: '',
        解决通知时间: '',
      };
    await base.updateRow(FEEDBACK_TABLE, rowId, patch);
    let resolutionNotice = { ok: true, status: '' };
    if (body.resolved) {
      resolutionNotice = await deliverResolutionFeedback({
        row: existing,
        solution,
        feedbackEmail,
        sendMail: sendResolutionMail,
      });
      patch.解决通知状态 = resolutionNotice.status;
      patch.解决通知时间 = new Date().toISOString();
      await base.updateRow(FEEDBACK_TABLE, rowId, {
        解决通知状态: patch.解决通知状态,
        解决通知时间: patch.解决通知时间,
      }).catch(() => {});
    }
    await recordAudit(req, session, body.resolved ? 'feedback.resolve' : 'feedback.reopen', rowId, 'success', {
      feedbackId: existing['反馈ID'] || '',
      category: existing['分类'] || '',
      activityId,
      solutionLength: solution.length,
      resolutionMailStatus: patch.解决通知状态,
    });
    return json(res, 200, {
      ok: true,
      item: {
        id: rowId,
        version: feedbackVersion({ ...existing, ...patch }),
        状态: patch.状态,
        解决人: patch.解决人,
        解决时间: patch.解决时间,
        status: patch.状态,
        resolved: body.resolved,
        resolvedBy: patch.解决人,
        resolvedAt: patch.解决时间,
        solution: patch.解决方案,
        resolutionMailStatus: patch.解决通知状态,
      },
      notification: {
        required: body.resolved,
        ok: resolutionNotice.ok,
        status: resolutionNotice.status,
      },
      message: body.resolved
        ? resolutionNotice.ok
          ? '已标记为已解决，解决方案已发送给反馈人。'
          : '已标记为已解决，但处理结果邮件暂未送达。'
        : '已恢复为待解决。',
    });
  }

  if (req.method !== 'GET') throw fail(405, '问题反馈仅支持查看列表。');
  const result = ready
    ? await feedbackRows(base, {
      canViewActivity: (activityId) => canViewActivity(activityId, session, account),
      contactNameFor,
    })
    : { items: [], truncated: false };
  return json(res, 200, {
    ok: true,
    ready,
    categories: FEEDBACK_CATEGORIES,
    states: FEEDBACK_STATES,
    ...result,
  });
}
