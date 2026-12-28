/**
 * 时长表提交 / 退回的通知邮件。
 *
 * 背景：时长表的三个时点原本只有「审核通过、导出最终表」会发信
 * （`final-hours.js` 的 `workflow-hours`，附最终 xlsx）。提交之后审核人
 * 不知道有表要审，退回之后负责人不知道要重交——退回尤其致命：退回后
 * 只有当天 08:00/20:00 的汇总会提一句，而且汇总还要求「名单已全部处理完」
 * （`activity-digest.js` 的 `hoursSheetOf`），有人在等处理时连那句都没有。
 *
 * 口径与活动审批提醒（`approval-mail.js`）保持一致：
 *   · 身份锚点看校园邮箱：必须是学号邮箱且本地部分等于学号；
 *   · 投递地址走 `mailRecipient()`，尊重账号配置的「收信邮箱」；
 *   · 配置里写了名字但已失去资格的人不发——资格以 `approvalRouting`
 *     的断言为准，而不是照抄 `reviewerIds`；
 *   · 幂等键含提交/退回的时间与收件人，重复触发不会重复投递。
 *
 * 没有可用审核人时转平台超管（与活动待办汇总的同名兜底一致）：
 * 时长表不能因为没人配审批链就静默躺在「已提交」里。
 *
 * 这里只生成消息对象，不碰 SMTP，便于单测。
 */
import {createHash} from 'node:crypto';
import {workflowConfig} from './blood-roster.js';
import {isAccountActive} from '../permissions.js';
import {mailRecipient} from '../identity/mail-recipient.js';
import {mailSubject} from '../mail/subject.js';
import {activityProjectKey} from '../../public/app/shared/activity-projects.js';

/** 身份锚点：学号校园邮箱。与 approval-mail.js 同口径。 */
const CAMPUS_MAIL = /^\d+@(smail\.nju\.edu\.cn|nju\.edu\.cn)$/;
const BEIJING_OFFSET = 8 * 3600000;

const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const text = (value) => (typeof value === 'string' ? value.trim() : '');

/** ISO 时间 → 北京时间「YYYY-MM-DD HH:mm」；非法值返回空串，正文里就不写这一行。 */
function beijingClock(value) {
  const ms = Date.parse(String(value || ''));
  if (!Number.isFinite(ms)) return '';
  return new Date(ms + BEIJING_OFFSET).toISOString().slice(0, 16).replace('T', ' ');
}

/** 一封通知能不能真的投出去：启用 + 已验证 + 校园邮箱锚点 + 有可用投递地址。 */
function deliverable(account) {
  if (!account || !isAccountActive(account) || account.emailVerified !== true) return false;
  const email = text(account.email);
  if (!CAMPUS_MAIL.test(email)) return false;
  if (email.split('@')[0] !== text(String(account.studentId ?? ''))) return false;
  return Boolean(text(mailRecipient(account)));
}

/**
 * 这次申请的审核人名单。
 *
 * 单级终审：`levels.final.ids` 与 `reviewerIds` 是同一次申请的名单，
 * 历史数据只写了后者，所以两个都读。
 */
export function hoursSheetReviewerIds(event) {
  const approval = workflowConfig(event)?.approval;
  const ids = approval?.levels?.final?.ids || approval?.reviewerIds;
  if (!Array.isArray(ids)) return [];
  return [...new Set(ids.filter((id) => typeof id === 'string' && id.trim()))];
}

function accountOf(accounts, id) {
  const list = Array.isArray(accounts) ? accounts : [];
  return list.find((account) => (account?.accountId || account?.username) === id) || null;
}

/** 逐人验资格：名单里有名字不等于现在还能审。断言失败的直接跳过。 */
async function reviewerTargets(event, routing, accounts) {
  const picked = [];
  const ids = hoursSheetReviewerIds(event);
  if (routing?.assertHoursReviewer) {
    for (const id of ids) {
      try {
        await routing.assertHoursReviewer(event, id);
      } catch {
        continue;
      }
      const account = accountOf(accounts, id);
      if (account && deliverable(account)) picked.push(account);
    }
  }
  if (picked.length) return {targets: picked, fallback: false};
  // 兜底：活动没配审批链、或配置的人都已调岗时，不能让表停在「已提交」没人知道。
  const supervisors = (Array.isArray(accounts) ? accounts : [])
    .filter((account) => account?.role === 'super_admin' && deliverable(account));
  return {targets: supervisors, fallback: supervisors.length > 0};
}

/**
 * 生成通知消息。
 *
 * @param {'submitted'|'returned'} kind
 * @param {object} input
 * @param {object} input.state    `hoursSubmissionStatus()` 的返回：含 event / events /
 *                                required / pending / absent / current
 * @param {Array}  input.accounts 账号目录（含 accountId / email / notificationEmail /
 *                                role / emailVerified / studentId / realName）
 * @param {object} input.routing  审批路由，需提供 `assertHoursReviewer`（提交时）
 *                                与 `hoursRecipient`（退回时）
 * @param {string} input.origin   站点根地址，用于正文里的处理链接
 * @param {string} input.actorName 提交人 / 退回人姓名
 * @param {string} input.reason   退回原因原文
 */
export async function hoursSheetNotification(kind, {
  state = {}, accounts = [], routing = null, origin = '', actorName = '', reason = '',
} = {}) {
  const event = state?.event;
  if (!event) return {messages: [], skipped: 'missing-event'};
  if (kind !== 'submitted' && kind !== 'returned') return {messages: [], skipped: 'unknown-kind'};

  const submission = state.current || {};
  const title = (text(event['活动名称']) || '未命名活动').replace(/[\r\n]+/g, ' ').slice(0, 200);
  const site = text(origin).replace(/\/+$/, '');
  const eventId = String(event._id || event['活动ID'] || '');
  const link = site && eventId ? `${site}/console/events?event=${encodeURIComponent(eventId)}` : '';
  const sessions = Array.isArray(state.events) ? state.events.length : 0;
  const people = Array.isArray(state.required) ? state.required.length : 0;
  const absent = Array.isArray(state.absent) ? state.absent.length : 0;
  const projectKey = activityProjectKey(event) || `event:${eventId}`;
  const who = text(actorName);
  const stamp = kind === 'submitted' ? submission.submittedAt : submission.returnedAt;
  const moment = beijingClock(stamp);
  const revision = Number.isSafeInteger(submission.revision) ? submission.revision : 0;

  if (kind === 'returned') {
    // 退回只发负责人：谁能重新提交，就发给谁。
    let targets = [];
    try {
      const owner = routing?.hoursRecipient ? await routing.hoursRecipient(event) : null;
      if (owner) {
        const rows = Array.isArray(owner.recipients) && owner.recipients.length
          ? owner.recipients
          : [{accountId: owner.accountId, email: owner.email}];
        targets = rows
          .filter((row) => typeof row?.email === 'string' && row.email.includes('@') && !/[\r\n,;]/.test(row.email))
          .map((row) => ({accountId: row.accountId || '', email: row.email.trim(), realName: ''}));
      }
    } catch {
      // 负责人邮箱没接入不能反过来阻断退回本身——退回已经落库了。
      targets = [];
    }
    if (!targets.length) return {messages: [], skipped: 'no-owner'};
    const reasonText = text(reason).slice(0, 500);
    const messages = targets.map((target) => ({
      to: target.email,
      subject: mailSubject('志愿时长', `${title}的时长表被退回`),
      kind: 'workflow-hours-sheet',
      idempotencyKey: `HOURS-RETURN:${digest([projectKey, revision, String(stamp || ''), target.accountId || target.email])}`,
      activityId: text(event['活动ID']),
      text: [
        `${text(target.realName) || '同学'}：`,
        '',
        `《${title}》的时长表已被退回，需要你重新处理名单后再提交。`,
        '',
        ...(who ? [`退回人：${who}`] : []),
        ...(moment ? [`退回时间：${moment}（北京时间）`] : []),
        '退回原因：',
        reasonText || '（未填写原因，请登录管理端查看）',
        '',
        ...(link ? [`前往修改：${link}`, ''] : []),
        '处理完名单后请重新提交整份时长表；提交后审核人会收到提醒。',
      ].join('\n'),
    }));
    return {messages, skipped: ''};
  }

  const {targets, fallback} = await reviewerTargets(event, routing, accounts);
  if (!targets.length) return {messages: [], skipped: 'no-reviewer'};
  const shape = [
    `已处理：${people} 人${absent ? `（含缺席 ${absent} 人）` : ''}`,
    sessions > 1 ? `班次：共 ${sessions} 个` : '',
  ].filter(Boolean);
  const messages = targets.map((account) => {
    const targetId = account.accountId || account.username || '';
    return {
      to: mailRecipient(account),
      subject: mailSubject('志愿时长', `${title}的时长表待审核`),
      kind: 'workflow-hours-sheet',
      idempotencyKey: `HOURS-SUBMIT:${digest([projectKey, revision, String(stamp || ''), targetId])}`,
      activityId: text(event['活动ID']),
      text: [
        `${text(account.realName) || '审核人'}：`,
        '',
        `《${title}》的时长表已由负责人提交，等待你核对。`,
        ...(fallback ? ['该活动未配置可用审核人，本提醒由平台超管代处理。'] : []),
        '',
        ...shape,
        ...(who ? [`提交人：${who}`] : []),
        ...(moment ? [`提交时间：${moment}（北京时间）`] : []),
        '',
        ...(link ? [`前往审核：${link}`, ''] : []),
        '审核通过并导出最终表后，系统会把最终时长表发回负责人。',
      ].join('\n'),
    };
  });
  return {messages, skipped: ''};
}
