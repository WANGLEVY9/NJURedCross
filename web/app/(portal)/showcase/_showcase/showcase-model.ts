/**
 * 宣传展示 model — port of public/app/portal/pages/showcase-board.js:18-22, 87-99.
 *
 * The server already sections the feed (`groupBySection` with a preferred
 * category order and a fallback bucket: posts → 精选推荐, designs → 其他), so this
 * module never re-groups. It only projects labels and applies the column filter.
 *
 * Note the two different "group" fields: `group.name` is the *section* the server
 * chose, `item.group` is the raw column on the row. They differ for the fallback
 * buckets (sc-08 临时栏目 → 精选推荐, ds-05 未分类 → 其他). designCard prints the
 * raw `item.group`, exactly as native does.
 */

export interface ShowcaseItem {
  id: string;
  title: string;
  /** Empty for the link-only entries: a cover was uploaded without an article URL. */
  link?: string;
  group?: string;
  coverUrl?: string | null;
  source?: string;
  penName?: string;
}

export interface ShowcaseGroup {
  name: string;
  items: ShowcaseItem[];
}

export interface ShowcaseBoard {
  title: string;
  groups: ShowcaseGroup[];
  total: number;
}

export interface ShowcasePayload {
  ok?: boolean;
  groups?: ShowcaseGroup[];
  boards?: { posts?: ShowcaseBoard | null; designs?: ShowcaseBoard | null };
  total?: number;
}

export interface ShowcaseModel {
  posts: ShowcaseBoard | null;
  designs: ShowcaseBoard | null;
  total: number;
}

export const EMPTY_SHOWCASE: ShowcaseModel = { posts: null, designs: null, total: 0 };

/** sourceLabel (showcase-board.js:18-22) — verbatim, including the passthrough. */
export function sourceLabel(source?: string): string {
  if (source === '公众号抓取') return '公众号文章';
  if (source === '手动导入') return '精选推荐';
  return source || '';
}

export function hasBoard(board: ShowcaseBoard | null | undefined): board is ShowcaseBoard {
  return Boolean(board?.groups?.length);
}

/** The column chips only exist when the posts board has more than one column. */
export function postCategories(posts: ShowcaseBoard | null): string[] {
  return posts?.groups?.map((group) => group.name) ?? [];
}

/** renderBoards (showcase-board.js:133-141): the filter narrows posts only. */
export function filterPosts(posts: ShowcaseBoard | null, category: string): ShowcaseBoard | null {
  if (!posts) return null;
  if (!category) return posts;
  return { ...posts, groups: posts.groups.filter((group) => group.name === category) };
}

export function groupCount(board: ShowcaseBoard | null, name: string): number {
  return board?.groups.find((group) => group.name === name)?.items.length ?? 0;
}

/** The cover routes answer 302 → a managed photo; unknown ids answer 404. */
export function coverOf(item: ShowcaseItem): string {
  return item.coverUrl || '';
}

export function penNameOf(item: ShowcaseItem): string {
  return item.penName || '匿名创作者';
}