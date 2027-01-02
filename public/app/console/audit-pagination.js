/** Both consoles use the same filters and an ordered stack of page boundaries. */
export function auditLogQuery({ range, actor, board, result, history }, now = Date.now()) {
  const params = new URLSearchParams({ limit: '50' });
  const days = Number(range);
  if (Number.isSafeInteger(days) && days > 0) params.set('after', new Date(now - days * 86_400_000).toISOString());
  const cursor = history.at(-1);
  if (cursor?.before) {
    params.set('before', cursor.before);
    if (cursor.beforeId) params.set('beforeId', cursor.beforeId);
  }
  if (actor.trim()) params.set('actor', actor.trim());
  if (board) params.set('board', board);
  if (result) params.set('result', result);
  return params.toString();
}

/** Retain timestamp-only compatibility while the server and consoles update. */
export function auditNavigation({ entries = [], scanned, nextCursor, hasMore }, history) {
  const cursor = nextCursor ?? { before: entries.at(-1)?.at };
  const repeats = history.some(item => item.before === cursor.before && (item.beforeId || '') === (cursor.beforeId || ''));
  const next = hasMore && cursor.before && !repeats ? [...history, cursor] : null;
  return {
    page: history.length + 1,
    previous: history.length ? history.slice(0, -1) : null,
    next,
    summary: `本页 ${entries.length} 条 · 扫描 ${scanned ?? entries.length} 条${next ? ' · 还有更早的记录' : ''}`,
    emptyTitle: next ? '本批记录未匹配' : '没有匹配的操作记录',
    emptyHint: next ? '点“更早”继续检索之前的记录。' : '换一个时间范围、板块或操作人再试。',
  };
}
