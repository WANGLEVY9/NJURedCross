/**
 * 当前页 CSV 导出（S3 独占）—— materials-preview.js:1120-1129
 *
 * D10：保留本地 Blob 下载（requestBlob 不适用），但回收 objectURL 不再用
 * `setTimeout(…, 1000)` 竞态 hack；click 之后排一个宏任务即可。
 * 文件名格式与「仅当前页」语义逐字保留。列与转义一律走 shared 的 flowsCsv。
 */
import { flowsCsv } from '@njuredcross/shared/materials-model';
import type { MaterialFlow } from '../model';

export function downloadFlowsCsv(rows: readonly MaterialFlow[], page: number): void {
  const blob = new Blob([flowsCsv(rows)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `物资流水-当前页${page}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}