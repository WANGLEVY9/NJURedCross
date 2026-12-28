/**
 * 宣传展示：导入/上传的客户端上限与纯解析helper。
 *
 * 上限与服务端同源（`lib/attachment/showcase.js:251,390,391`），毫秒数一律由
 * `@njuredcross/shared/upload-limits` 的 `uploadTimeoutFor` 推导（SPEC §4.2 D22、
 * §7.1），本域不硬编码超时。`showcaseUploadDeadline` 只在 `_outreach/api.ts:274`
 * 定义一次，这里 re-export，避免出现第二份真相。
 *
 * 纯模块：无 DOM、无网络、无可变状态。
 */
import { MB, fileRuleFor } from '@njuredcross/shared/upload-limits';

/** `lib/attachment/showcase.js:251` EXTRACT_MAX_LINKS。 */
export const SHOWCASE_MAX_LINKS = 30;

/** `lib/attachment/showcase.js:390` BATCH_MAX_FILES。 */
export const SHOWCASE_MAX_FILES = 30;

/**
 * `lib/attachment/showcase.js:391` BATCH_IMAGE_MAX_BYTES = 20 * 1024 * 1024。
 * 这是**展示墙封面**的服务端上限，比 `FILE_RULES` 的 image 100MB 更严，
 * 所以两者都要过：先判类型（fileRuleFor），再判本域字节上限。
 */
export const SHOWCASE_IMAGE_MAX_BYTES = 20 * MB;

/** `showcase.js:196,202` —— 批量面板逐条结果各只显示前 12 条（导入面板不截断）。 */
export const SHOWCASE_BATCH_RESULT_LIMIT = 12;

/** 上传超时预算：与 api 层同一个函数，不在这里另算一份。 */
export { showcaseUploadDeadline } from '../api';

/** `showcase.js:65-68` —— 每行一条，trim 后丢空行。 */
export function parseLinks(raw: string): string[] {
  return String(raw || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

/** `showcase.js:181-183` —— 已选提示：前 3 个文件名，超出加省略号。 */
export function pickedSummary(files: readonly File[]): string {
  if (!files.length) return '';
  const names = files.slice(0, 3).map((file) => file.name).join('、');
  return `已选 ${files.length} 张：${names}${files.length > 3 ? ' …' : ''}`;
}

/**
 * 提交前的本地闸门，文案对齐服务端 413/逐条 failed，让用户不用等一次跨境往返
 * 才知道选错了。返回 null 表示可以提交；**不静默丢弃任何文件**。
 */
export function batchSelectionError(files: readonly File[]): string | null {
  if (files.length > SHOWCASE_MAX_FILES) {
    return `单次最多 ${SHOWCASE_MAX_FILES} 张（当前 ${files.length} 张）。`;
  }
  for (const file of files) {
    if (fileRuleFor(file.type, file.name)?.kind !== 'image') {
      return `${file.name}：不是图片文件（支持 JPG/PNG/GIF/WebP）。`;
    }
    if (file.size > SHOWCASE_IMAGE_MAX_BYTES) {
      return `${file.name}：单张上限 ${SHOWCASE_IMAGE_MAX_BYTES / MB}MB。`;
    }
  }
  return null;
}