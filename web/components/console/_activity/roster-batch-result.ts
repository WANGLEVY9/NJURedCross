/**
 * 批量写入回执的逐条判定 —— `public/app/console/batch-result.js`（原生零依赖纯模块）。
 *
 * 不引 React / DOM / 端点层：任何切片都能直接 import。响应刻意收成 `unknown`，
 * 因为原生两个调用方传的是不同投影（`registrations/batch` 的 `{results:[{id,ok,message}]}`
 * 与 `batch-decide` 的 `{ok,result:{completed}}`），鸭子校验而不是绑定某一方的接口。
 *
 * 语义要点：回执缺条、重复、id 不在选择集里、`ok` 非布尔，整批降级为 unknown——
 * 「没收到明确结果」不能被渲染成失败，否则运营会重复提交。
 */

export type BatchItemStatus = 'succeeded' | 'failed' | 'unknown';

/** 调用方提交的选择项：`name` 缺失时回落成 id（原生 `item.name || item.id`）。 */
export interface BatchSelectionItem {
  id: string;
  name?: string;
}

export interface BatchSummaryItem {
  id: string;
  name: string;
  status: BatchItemStatus;
  message: string;
}

export interface BatchSummary {
  items: BatchSummaryItem[];
  succeeded: number;
  failed: number;
  unknown: number;
}

const UNKNOWN_MESSAGE = '未收到明确结果，请刷新并核对记录，避免重复提交。';
const SUCCEEDED_MESSAGE = '服务端已确认处理成功。';
const FAILED_MESSAGE = '本条未完成，请核对当前状态和处理条件。';
const DRAFT_SUCCEEDED_MESSAGE = '暂定结果已保存，尚未最终公布或发送通知。';

interface ResultEntry {
  ok: boolean;
  message?: unknown;
}

function nameOf(item: { id: string; name?: unknown }): string {
  return typeof item.name === 'string' && item.name ? item.name : item.id;
}

export function summarizeBatchResult(selected: unknown, response: unknown): BatchSummary {
  if (!Array.isArray(selected)) {
    throw new TypeError('批量选择必须是数组');
  }

  const ids = new Set<string>();
  const chosen: { id: string; name?: unknown }[] = [];
  for (const entry of selected) {
    const item = entry as { id?: unknown; name?: unknown } | null;
    if (!item || typeof item.id !== 'string' || !item.id.trim() || ids.has(item.id)) {
      throw new TypeError('批量选择包含无效或重复编号');
    }
    ids.add(item.id);
    chosen.push({ id: item.id, name: item.name });
  }

  const results = (response as { results?: unknown } | null | undefined)?.results;
  const rows = Array.isArray(results) ? results : null;
  const byId = new Map<string, ResultEntry>();
  let malformed = rows === null;

  if (rows) {
    for (const entry of rows) {
      const result = entry as { id?: unknown; ok?: unknown; message?: unknown } | null;
      if (
        !result ||
        typeof result.id !== 'string' ||
        !ids.has(result.id) ||
        byId.has(result.id) ||
        typeof result.ok !== 'boolean'
      ) {
        malformed = true;
        break;
      }
      byId.set(result.id, { ok: result.ok, message: result.message });
    }
  }

  const items: BatchSummaryItem[] = chosen.map((item) => {
    const result = malformed ? undefined : byId.get(item.id);

    if (!result) {
      return { id: item.id, name: nameOf(item), status: 'unknown', message: UNKNOWN_MESSAGE };
    }

    return {
      id: item.id,
      name: nameOf(item),
      status: result.ok ? 'succeeded' : 'failed',
      message: result.ok
        ? SUCCEEDED_MESSAGE
        : typeof result.message === 'string' && result.message.trim()
          ? result.message
          : FAILED_MESSAGE,
    };
  });

  return {
    items,
    succeeded: items.filter((item) => item.status === 'succeeded').length,
    failed: items.filter((item) => item.status === 'failed').length,
    unknown: items.filter((item) => item.status === 'unknown').length,
  };
}

/**
 * 暂定（草稿）回执只回 `completed` id 列表：整批校验通过才逐条算成功，
 * 否则全部 unknown。成功文案与最终公布不同——暂定尚未发送通知。
 */
export function summarizeRosterDraftResult(selected: readonly BatchSelectionItem[], response: unknown): BatchSummary {
  const payload = response as { ok?: unknown; result?: { completed?: unknown } | null } | null | undefined;
  const completed = payload?.result?.completed;
  const selectedIds = new Set(selected.map((item) => item.id));

  const valid =
    payload?.ok === true &&
    Array.isArray(completed) &&
    new Set(completed).size === completed.length &&
    completed.every((id) => typeof id === 'string' && selectedIds.has(id));

  const summary = summarizeBatchResult(
    selected,
    valid ? { results: (completed as string[]).map((id) => ({ id, ok: true })) } : null,
  );

  for (const item of summary.items) {
    if (item.status === 'succeeded') {
      item.message = DRAFT_SUCCEEDED_MESSAGE;
    }
  }

  return summary;
}