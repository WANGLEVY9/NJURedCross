/**
 * Synthetic rows for the public showcase wall, shaped like the SeaTable
 * 「宣传展示表」and「宣传投稿表」so the *real* projection in
 * lib/attachment/store.js (showcaseFromRow / groupBySection) and the real link
 * sanitizer derive the payload. The fixture supplies rows, never grouped output.
 *
 * Cover bytes cannot come from NJU Box here, so the preview answers the cover
 * routes itself with a 302 to an in-repo authorised activity photo. The payload
 * still carries the production coverUrl shape, so the page under test exercises
 * the same <img src> → redirect → bytes path. Link-only entries are a supported
 * native case (showcase.js:91-93) and are kept alongside covered ones.
 * In-memory only: no .env, no SeaTable, no Box, no writes to real business tables.
 */
import { ARTICLE_CATEGORIES, DESIGN_CATEGORIES, groupBySection, showcaseFromRow } from '../../lib/attachment/store.js';
import { safeExternalUrl } from '../../lib/http/url-safety.js';

const DAY = 86_400_000;

/**
 * Box-style cover paths on the rows, resolved by the preview to the six activity
 * photos the Owner authorised for the repository (AGENTS.md exemption).
 */
export const SHOWCASE_PREVIEW_COVERS = Object.freeze({
  'sc-01': '/assets/events-carousel/activity-01.webp',
  'sc-02': '/assets/events-carousel/activity-02.webp',
  'sc-03': '/assets/events-carousel/activity-03.webp',
  'sc-04': '/assets/events-carousel/activity-04.webp',
  'sc-05': '/assets/events-carousel/activity-05.webp',
  'sc-06': '/assets/events-carousel/activity-06.webp',
  'sc-13': '/assets/events-carousel/activity-02.webp',
  'ds-01': '/assets/events-carousel/activity-03.webp',
  'ds-02': '/assets/events-carousel/activity-04.webp',
  'ds-03': '/assets/events-carousel/activity-05.webp',
  'ds-05': '/assets/events-carousel/activity-06.webp',
});

function createdAt(now, offsetDays) {
  return new Date(now - offsetDays * DAY).toISOString();
}

export function seedShowcaseRows(now = Date.now()) {
  const showcase = [
    { 条目ID: 'sc-01', 展示分类: '活动预热', 标题: '本周献血车进驻仙林校区', 链接: 'https://mp.weixin.qq.com/s/njuredcross-preview-01', 封面路径: '/宣传展示/sc-01.webp', 排序: 1, 来源: '公众号抓取', 创建时间: createdAt(now, 2) },
    { 条目ID: 'sc-02', 展示分类: '活动总结', 标题: '鼓楼社区急救宣讲回顾', 链接: 'https://mp.weixin.qq.com/s/njuredcross-preview-02', 封面路径: '/宣传展示/sc-02.webp', 排序: 2, 来源: '公众号抓取', 创建时间: createdAt(now, 5) },
    { 条目ID: 'sc-03', 展示分类: '健康小蓝鲸', 标题: '冬季呼吸道防护小贴士', 链接: 'https://mp.weixin.qq.com/s/njuredcross-preview-03', 封面路径: '/宣传展示/sc-03.webp', 排序: 3, 来源: '手动导入', 创建时间: createdAt(now, 8) },
    { 条目ID: 'sc-04', 展示分类: '红会新闻', 标题: '校红十字会完成年度换届', 链接: 'https://mp.weixin.qq.com/s/njuredcross-preview-04', 封面路径: '/宣传展示/sc-04.webp', 排序: 4, 来源: '手动导入', 创建时间: createdAt(now, 11) },
    { 条目ID: 'sc-05', 展示分类: '心灵慢车', 标题: '考试季情绪照顾指南', 链接: 'https://mp.weixin.qq.com/s/njuredcross-preview-05', 封面路径: '/宣传展示/sc-05.webp', 排序: 5, 来源: '公众号抓取', 创建时间: createdAt(now, 14) },
    { 条目ID: 'sc-06', 展示分类: '人道法言', 标题: '国际人道法入门问答', 链接: 'https://mp.weixin.qq.com/s/njuredcross-preview-06', 封面路径: '/宣传展示/sc-06.webp', 排序: 6, 来源: '手动导入', 创建时间: createdAt(now, 17) },
    // 同排序 → 由 createdAt 倒序决定先后。
    { 条目ID: 'sc-07', 展示分类: '活动总结', 标题: '敬老院陪伴计划第二期', 链接: 'https://mp.weixin.qq.com/s/njuredcross-preview-07', 排序: 2, 来源: '公众号抓取', 创建时间: createdAt(now, 20) },
    // 字典外的展示分类 → 归「精选推荐」。
    { 条目ID: 'sc-08', 展示分类: '临时栏目', 标题: '志愿服务开放日预告', 链接: 'https://mp.weixin.qq.com/s/njuredcross-preview-08', 排序: 7, 来源: '手动导入', 创建时间: createdAt(now, 23) },
    // 空展示分类 → 同样归「精选推荐」。
    { 条目ID: 'sc-09', 展示分类: '', 标题: '同伴教育工作坊招募', 链接: 'https://mp.weixin.qq.com/s/njuredcross-preview-09', 排序: 8, 来源: '手动导入', 创建时间: createdAt(now, 26) },
    // 无链接无封面 → 被 showcase.js:93 的过滤丢弃。
    { 条目ID: 'sc-10', 展示分类: '红会招新', 标题: '（草稿）招新推文', 链接: '', 排序: 9, 来源: '手动导入', 创建时间: createdAt(now, 28) },
    // 危险协议 → safeExternalUrl 拒绝，且无封面，同样被丢弃。
    { 条目ID: 'sc-11', 展示分类: '红会招新', 标题: '（草稿）不安全链接', 链接: 'javascript:alert(1)', 排序: 10, 来源: '手动导入', 创建时间: createdAt(now, 29) },
    // 无标题 → 被丢弃。
    { 条目ID: 'sc-12', 展示分类: '小红帮推', 标题: '', 链接: 'https://mp.weixin.qq.com/s/njuredcross-preview-12', 排序: 11, 来源: '手动导入', 创建时间: createdAt(now, 30) },
    // 有封面、无链接：showcase.js:91-93 明确支持的运营分支，link 投影为空串。
    { 条目ID: 'sc-13', 展示分类: '今日节日', 标题: '世界志愿者日致谢', 链接: '', 封面路径: '/宣传展示/sc-13.webp', 排序: 12, 来源: '手动导入', 创建时间: createdAt(now, 1) },
  ];

  const submissions = [
    { 投稿ID: 'ds-01', 类别: '文创设计', 审核状态: '已通过', 文创类别: '徽章', 作品标题: '小蓝鲸徽章', 笔名: '青禾', 附件引用: 'box://design/ds-01.png' },
    { 投稿ID: 'ds-02', 类别: '文创设计', 审核状态: '已通过', 文创类别: '贴纸', 作品标题: '急救贴纸组', 笔名: '砚川', 附件引用: 'box://design/ds-02.png' },
    { 投稿ID: 'ds-03', 类别: '文创设计', 审核状态: '已通过', 文创类别: '海报', 作品标题: '献血车海报', 笔名: '', 附件引用: 'box://design/ds-03.png' },
    // 无附件 → coverUrl 为 null，前端用首字母占位。
    { 投稿ID: 'ds-04', 类别: '文创设计', 审核状态: '已通过', 文创类别: '表情包', 作品标题: '红会表情包', 笔名: '听澜', 附件引用: '' },
    // 字典外文创类别 → 归「其他」。
    { 投稿ID: 'ds-05', 类别: '文创设计', 审核状态: '已通过', 文创类别: '未分类', 作品标题: '实验性周边', 笔名: '望舒', 附件引用: 'box://design/ds-05.png' },
    // 未通过 → 不上墙。
    { 投稿ID: 'ds-06', 类别: '文创设计', 审核状态: '待审核', 文创类别: '卡牌', 作品标题: '（待审）急救卡牌', 笔名: '南舟', 附件引用: 'box://design/ds-06.png' },
    // 非文创投稿 → 不属于本板。
    { 投稿ID: 'ds-07', 类别: '文字稿件', 审核状态: '已通过', 文创类别: '', 作品标题: '一篇散文', 笔名: '云舒', 附件引用: '' },
  ];

  return { showcase, submissions };
}

/** Assembly transcribed from showcaseRoutes (lib/attachment/showcase.js:86-127). */
export function showcasePayload({ showcase, submissions }) {
  const items = showcase
    .map((row) => showcaseFromRow(row))
    .filter((item) => item.title && (safeExternalUrl(item.link) || item.coverPath))
    .sort((a, b) => (a.order - b.order) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

  const postItems = items.map((item) => ({
    id: item.id,
    title: item.title,
    link: safeExternalUrl(item.link) || '',
    group: item.showGroup || item.group || '',
    coverUrl: item.coverPath ? `/api/public/showcase/covers/${encodeURIComponent(item.id)}` : null,
    source: item.source,
  }));
  const postGroups = groupBySection(postItems, { key: 'group', preferred: ARTICLE_CATEGORIES, fallback: '精选推荐' });

  const designs = submissions
    .map((row) => ({
      id: String(row['投稿ID'] || ''),
      category: String(row['类别'] || ''),
      status: String(row['审核状态'] || ''),
      group: String(row['文创类别'] || ''),
      title: String(row['作品标题'] || row['标题'] || ''),
      penName: String(row['笔名'] || row['对外署名'] || ''),
      hasCover: Boolean(String(row['附件引用'] || '').trim()),
    }))
    .filter((item) => item.category === '文创设计' && item.status === '已通过' && item.title);
  const designItems = designs.map((item) => ({
    id: item.id,
    title: item.title,
    penName: item.penName || '匿名创作者',
    group: item.group || '',
    coverUrl: item.hasCover ? `/api/public/showcase/design-cover/${encodeURIComponent(item.id)}` : null,
  }));
  const designGroups = groupBySection(designItems, { key: 'group', preferred: DESIGN_CATEGORIES, fallback: '其他' });

  return {
    ok: true,
    groups: postGroups,
    boards: {
      posts: { title: '公众号推文', groups: postGroups, total: postItems.length },
      designs: { title: '文创展示', groups: designGroups, total: designItems.length },
    },
    total: postItems.length + designItems.length,
  };
}