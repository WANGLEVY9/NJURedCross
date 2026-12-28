/**
 * 概览里的「报名通知」条目只是装饰性数据：它既不是审核依据，也不参与统计口径。
 *
 * 表名随绑定的志愿库而变（生产「活动报名通知」/ 测试「报名通知」），历史数据源
 * 也可能整体缺失。因此这里把「读不到」当作「没有通知」：一条可选数据不该把
 * 整个宣传看板拖成 503。
 */
import { volunteerNoticeTable } from './workflow-mode.js';

export async function readVolunteerNotices({ base, read, env = process.env } = {}) {
  if (!base || typeof read !== 'function') return [];
  try {
    return await read(base, volunteerNoticeTable(env));
  } catch {
    return [];
  }
}
