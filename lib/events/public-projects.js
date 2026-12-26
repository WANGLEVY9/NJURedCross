import { activityFeedbackTemplate } from '../../public/app/shared/activity-taxonomy.js';
import { assertCompleteRows } from './safety.js';

function toFiniteNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

export function isPubliclyListed(project) {
  const status = String(project['状态'] || '');
  const visibility = String(project['公开范围'] || '');
  if (!['报名中', '进行中', '已结束'].includes(status)) return false;
  return !/不公开|仅管理员|内部限定/.test(visibility);
}

function publicEventProjection(project, sessions, counts) {
  const eventId = String(project['活动ID'] || '');
  const feedbackTemplate = activityFeedbackTemplate(project['活动标签'],project['活动反馈模板']);
  const capacity = Math.max(0, Math.floor(toFiniteNumber(project['容量'])));
  const { confirmed = 0, waitlisted = 0 } = counts || {};
  return {
    eventId,
    ...(feedbackTemplate ? { feedbackTemplate } : {}),
    name: String(project['活动名称'] || '未命名活动'),
    type: String(project['活动类型'] || '公益活动'),
    description: String(project['活动简介'] || ''),
    activityCategory: String(project['组织类别'] || project['活动类别'] || ''),
    campus: String(project['校区'] || ''),
    location: String(project['地点'] || ''),
    registrationStart: project['报名开始'] || null,
    registrationEnd: project['报名截止'] || null,
    startAt: project['活动开始'] || null,
    endAt: project['活动结束'] || null,
    status: String(project['状态'] || ''),
    capacity,
    confirmed,
    waitlisted,
    remaining: Math.max(0, capacity - confirmed),
    full: capacity > 0 && confirmed >= capacity,
    sessions: sessions
      .map((row) => {
        const sessionKey = String(row['场次ID'] || row._id);
        const sessionCapacity = Math.max(0, Math.floor(toFiniteNumber(row['容量'] || project['容量'])));
        const sessionConfirmed = counts?.sessions.get(sessionKey) ?? 0;
        return {
          sessionId: sessionKey,
          startAt: row['开始时间'] || null,
          endAt: row['结束时间'] || null,
          location: String(row['地点'] || project['地点'] || ''),
          capacity: sessionCapacity,
          confirmed: sessionConfirmed,
          remaining: Math.max(0, sessionCapacity - sessionConfirmed),
          full: sessionCapacity > 0 && sessionConfirmed >= sessionCapacity,
          checkinMethod: String(row['签到方式'] || ''),
        };
      })
      .sort((a, b) => String(a.startAt || '').localeCompare(String(b.startAt || ''))),
  };
}

/** Only load the two dependent tables if at least one project can be published.
 * Counts are intentionally distinct from workflow registrations (different statuses).
 * A session key is local to an activity and must never join across activities.
 */
export async function readPublicProjects(loadProjects, loadSessions, loadRegistrations) {
  const projects = await loadProjects();
  assertCompleteRows(projects);
  const listed = projects.filter(isPubliclyListed);
  if (!listed.length) return [];

  const [sessions, registrations] = await Promise.all([loadSessions(), loadRegistrations()]);
  assertCompleteRows(sessions, registrations);
  const byEvent = new Map(listed.map(project => [
    String(project['活动ID'] || ''),
    { rows: [], confirmed: 0, waitlisted: 0, sessions: new Map() },
  ]));
  for (const row of sessions) byEvent.get(String(row['活动ID'] || ''))?.rows.push(row);
  for (const row of registrations) {
    const group = byEvent.get(String(row['活动ID'] || ''));
    if (!group) continue;
    if (row['报名状态'] === '候补') group.waitlisted++;
    if (row['报名状态'] !== '已确认') continue;
    group.confirmed++;
    const key = String(row['场次ID'] || '');
    group.sessions.set(key, (group.sessions.get(key) || 0) + 1);
  }
  return listed.map(project => {
    const group = byEvent.get(String(project['活动ID'] || ''));
    return publicEventProjection(project, group.rows, group);
  });
}
