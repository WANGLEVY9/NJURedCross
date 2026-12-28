import { storedSizeOf } from './material-codec.js';

/**
 * 材料包回收。
 *
 * 每一次「整理材料」都会新建一个 bundle，但只有真正提交成功的那一个会被申请引用。
 * 提交失败、上传后直接关页面、补充材料重试，都会留下没人引用的包 —— 它们仍然占着
 * `state.storedBytes`（容量计数）和状态体积，而状态是每次请求都要整体重放的，
 * 越积越慢。这里把「谁都不引用」的包删掉，并按实际体积把容量计数扣回来。
 *
 * 宽限期是刻意的：包里可能是用户此刻正在整理的材料，删早了等于让他重传一遍。
 * 补充材料包（`retainedFrom` 指向一张仍在待补充状态的原申请）说明用户就在这一步
 * 来回重试，给 30 分钟；其余上传后没提交的草稿给 24 小时。
 */
export const BUNDLE_REVISION_GRACE_MS = 30 * 60 * 1000;
export const BUNDLE_DRAFT_GRACE_MS = 24 * 60 * 60 * 1000;

function bundleBytes(bundle) {
  const files = Array.isArray(bundle?.files) ? bundle.files : [];
  let bytes = files.reduce((sum, file) => sum + storedSizeOf(file), 0);
  bytes += storedSizeOf(bundle, 'merged') + storedSizeOf(bundle, 'supportingDocx');
  return bytes;
}

/** 被申请、历史版本、补充来源或材料包集合引用过的 bundle 一律不动。 */
function referencedBundles(state) {
  const referenced = new Set();
  for (const item of state.requests.values()) {
    if (item.bundleId) referenced.add(item.bundleId);
    for (const event of item.history || []) if (event?.bundleId) referenced.add(event.bundleId);
  }
  for (const bundle of state.bundles.values()) if (bundle.retainedFrom?.bundleId) referenced.add(bundle.retainedFrom.bundleId);
  for (const set of state.packetSets?.values?.() || []) if (set?.bundleId) referenced.add(set.bundleId);
  // 通知任务会按 bundleId 取合并页做附件，包被删掉会让投递直接抛错。
  for (const job of state.notificationJobs?.values?.() || []) if (job?.bundleId) referenced.add(job.bundleId);
  return referenced;
}

export function pruneStaleBundles(state, { now = Date.now() } = {}) {
  const referenced = referencedBundles(state), removed = [];
  for (const [id, bundle] of [...state.bundles]) {
    if (referenced.has(id)) continue;
    const created = Date.parse(String(bundle?.createdAt || ''));
    const revisionDraft = Boolean(bundle?.retainedFrom?.requestId && state.requests.has(bundle.retainedFrom.requestId));
    const grace = revisionDraft ? BUNDLE_REVISION_GRACE_MS : BUNDLE_DRAFT_GRACE_MS;
    if (!Number.isFinite(created) || now - created < grace) continue;
    // 计数只在这里回落：删除前先把这份包实际占的体积扣掉，否则容量会一路涨到上限。
    state.storedBytes = Math.max(0, state.storedBytes - bundleBytes(bundle));
    state.bundles.delete(id);
    removed.push(id);
  }
  return removed;
}
