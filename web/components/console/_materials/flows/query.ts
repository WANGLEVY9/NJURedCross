/**
 * 流水查询的 URL 可寻址状态（S3 独占）—— spec §0.3 / §2.2
 *
 * S3 独占九个键：page / pageSize / q / assetCode / operation / operator /
 * from / to / errorOnly。写入一律用 URLSearchParams 合并，保留 S1 的
 * tab / filter / health / availability（spec §1.5）。
 *
 * 服务端过滤，不是 DataTable 前端过滤；空值不发送（core/api.js:507-511）。
 * pageSize 必须显式发 25，不依赖服务端缺省 20（service.js:216）。
 */
import { FLOW_OPERATIONS, OPERATIONS } from '../model';

export interface FlowQuery {
  page: number;
  pageSize: number;
  q: string;
  assetCode: string;
  operation: string;
  operator: string;
  from: string;
  to: string;
  errorOnly: string;
}

/** MP:1134 —— 清空条件后的缺省值。 */
export const DEFAULT_FLOW_QUERY: FlowQuery = {
  page: 1,
  pageSize: 25,
  q: '',
  assetCode: '',
  operation: '',
  operator: '',
  from: '',
  to: '',
  errorOnly: '',
};

export const FLOW_PAGE_SIZES = ['25', '50', '100'] as const;

/** MP:1110 —— 五项库存操作再加「归还」，顺序照抄原生。 */
export const FLOW_OPERATION_VALUES: readonly string[] = [...OPERATIONS.map((entry) => entry.value), '归还'];

export const FLOW_OPERATION_OPTIONS = [
  { value: '', label: '全部操作' },
  ...FLOW_OPERATION_VALUES.map((value) => ({ value, label: value })),
];

/** MP:1114 —— 后者 value 是 'true'，不是 '1'。 */
export const FLOW_SCOPE_OPTIONS = [
  { value: '', label: '全部流水' },
  { value: 'true', label: '仅损耗 / 报损 / 待同步' },
];

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TEXT_KEYS = ['q', 'assetCode', 'operator', 'from', 'to'] as const;

function positiveInt(value: string | null, fallback: number): number {
  const text = String(value ?? '').trim();
  if (!/^\d+$/.test(text)) return fallback;
  const parsed = Number(text);
  return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : fallback;
}

export function readFlowQuery(params: { get(name: string): string | null }): FlowQuery {
  const pageSize = positiveInt(params.get('pageSize'), DEFAULT_FLOW_QUERY.pageSize);
  const operation = params.get('operation') ?? '';
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  return {
    page: positiveInt(params.get('page'), 1),
    pageSize: FLOW_PAGE_SIZES.includes(String(pageSize) as (typeof FLOW_PAGE_SIZES)[number]) ? pageSize : 25,
    q: (params.get('q') ?? '').trim(),
    assetCode: (params.get('assetCode') ?? '').trim(),
    operation: FLOW_OPERATIONS.includes(operation as (typeof FLOW_OPERATIONS)[number]) ? operation : '',
    operator: (params.get('operator') ?? '').trim(),
    from: DAY.test(from) ? from : '',
    to: DAY.test(to) ? to : '',
    errorOnly: params.get('errorOnly') === 'true' ? 'true' : '',
  };
}

/** 合并写入：只动 S3 的九个键，其余原样保留。 */
export function writeFlowQuery(params: URLSearchParams, query: FlowQuery): void {
  params.set('page', String(query.page));
  params.set('pageSize', String(query.pageSize));
  for (const key of TEXT_KEYS) {
    const value = query[key].trim();
    if (value) params.set(key, value);
    else params.delete(key);
  }
  if (query.operation) params.set('operation', query.operation);
  else params.delete('operation');
  if (query.errorOnly) params.set('errorOnly', query.errorOnly);
  else params.delete('errorOnly');
}

export function flowQueryKey(query: FlowQuery): string {
  return JSON.stringify(query);
}