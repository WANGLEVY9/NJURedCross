import { createMutationQueue } from '../events/safety.js';
import { createLocalReimbursementService } from './local-service.js';
import { createReimbursementState, TABLE_LIMITS } from './state.js';
import { createMaterialCodec } from './material-codec.js';
import { normalizeActivity } from './summary-contract.js';
import { itemActivityId } from './finance-items.js';
import { retireSupersededActivities, activityTimeSlot } from './activity-catalogue.js';
import { pruneStaleBundles } from './bundle-gc.js';

/**
 * 把一次写入要用的材料一次性拉齐。
 *
 * 材料的字节是懒加载的：状态里只留引用，第一次读 `bytes` 会抛
 * `reimbursement_material_needed`，由外层补一份再整轮重跑。补充提交的材料多，
 * 一份材料一轮 —— 五份材料就是六轮，每轮都要重做合并页、Word 包和全部校验。
 * 跨境链路上这几轮加起来已经超过请求预算，最后一轮常在写表前被打断，用户只看到
 * 「服务暂时不可用」，而材料其实已经上传成功（每次重试还会多留一个 bundle）。
 *
 * 这里先把整包材料按引用逐个补回缓存，业务逻辑只跑一轮。补不到时抛出的仍然是
 * 原始错误码，交给统一的错误映射给出可执行提示。
 */
export async function prefetchMaterials(codec, state, bundleId) {
  if (typeof bundleId !== 'string' || !bundleId) return;
  const bundle = state.bundles.get(bundleId);
  if (!bundle) return;
  const touch = () => {
    for (const file of Array.isArray(bundle.files) ? bundle.files : []) if (file) void file.bytes;
    void bundle.merged;
    if (Object.hasOwn(bundle, 'supportingDocx')) void bundle.supportingDocx;
  };
  // 一次只会抛出最先遇到的那份材料：补回后重试，直到整包都在缓存里。
  for (let attempt = 0; attempt < 256; attempt += 1) {
    try { touch(); return; } catch (error) {
      if (error?.code !== 'reimbursement_material_needed' || !error.material) throw error;
      await codec.fetchMaterial(error.material);
    }
  }
  throw Object.assign(new Error('材料数量超出预期，请减少本单材料后重试。'), { statusCode: 413, code: 'reimbursement_material_capacity' });
}

/** 写入时真正会被读到的 bundle：提交看请求体，审核与编辑看已存申请。 */
function bundleIdFor(state, name, args) {
  if (name === 'submit') return args[1]?.bundleId;
  if (name === 'review' || name === 'editRequest') return state.requests.get(args[1])?.bundleId;
  return '';
}

export function createTableReimbursementService({ store, files, activityProvider, ...options }) {
  const state = createReimbursementState(), codec = createMaterialCodec(files), queue = createMutationQueue();
  let activitySnapshot = null;
  const service = createLocalReimbursementService({ ...options, state, limits: TABLE_LIMITS, local: false, apiRoot: '/api/reimbursements' });
  // 宽限期必须与写入 createdAt 的时钟一致，否则材料包会在刚建好的一瞬间被判为过期。
  const clockNow = () => {
    const value = typeof options.now === 'function' ? Date.parse(options.now()) : Date.now();
    return Number.isFinite(value) ? value : Date.now();
  };
  const wrap = (target, name, write = false) => (...args) => queue(async () => {
    if (write) { store.assertWritable(); files.assertConfigured(); }
    const previous = write ? await store.prepareWrite() : await store.load({ fresh: false });
    let catalogue;
    if (activityProvider && (target === service.finance || ['listActivities', 'saveActivity', 'submit', 'editRequest', 'preview', 'create', 'review'].includes(name))) {
      const reused = !write && activitySnapshot && Date.now() - activitySnapshot.at < 5000;
      /**
       * 目录读取是提交链路上唯一「读别处数据」的步骤，失败原因可能来自活动库、
       * 工作流投影或分页读。它抛出来以前是个没有 code 的 503，落到前端就是一句
       * 「服务暂时不可用」——用户无法判断该重试还是该改材料。这里统一给出可执行
       * 的 code，失败发生在写表之前，本次提交一定没有落库。
       */
      try {
        catalogue = reused ? activitySnapshot.rows : await activityProvider();
      } catch (error) {
        if (error?.code) throw error;
        throw Object.assign(new Error('活动目录读取失败；本次提交没有写入记录，请稍后重试。'),
          { statusCode: 503, code: 'reimbursement_catalogue_unavailable' });
      }
      if (!Array.isArray(catalogue) || catalogue.readMeta?.truncated)
        throw Object.assign(new Error('活动目录读取不完整；本次提交没有写入记录，请稍后重试。'),
          { statusCode: 503, code: 'reimbursement_catalogue_incomplete' });
      if (!reused) activitySnapshot = { at: Date.now(), rows: catalogue };
    }
    try {
      for (;;) {
        codec.restore(state, previous.document);
        const live = new Map();
        for (const event of catalogue || []) {
          const id = String(event.eventId || event.id || ''); if (!id || !event.name) continue;
          const existing = state.activities.get(id); if (existing && !existing.catalogSource) continue;
          const raw = event.startAt || event.date || '', parsed = Date.parse(raw);
          const normalized = normalizeActivity({ name: event.name, category: event.category || event.type || event.center || '', location: event.location || '',
            description: String(event.description || existing?.description || '').slice(0, 1000), participantCount: event.participantCount ?? existing?.participantCount ?? null,
            timeSlot: activityTimeSlot(raw),
            campus: event.campus || '', date: Number.isFinite(parsed) ? new Date(parsed).toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' }) : '' });
          live.set(id, { name: normalized.name, date: normalized.date });
          if (!existing || ['name', 'category', 'date', 'timeSlot', 'location', 'campus', 'description', 'participantCount'].some(key => normalized[key] !== existing[key])) {
            state.activities.set(id, { ...normalized, id, catalogSource: true, revision: (existing?.revision || 0) + 1,
              updatedAt: new Date().toISOString() });
          }
        }
        // The catalogue re-keys an activity when its project group or public listing changes, so the
        // retired id would linger and offer the same activity twice.
        if (Array.isArray(catalogue)) retireSupersededActivities(state.activities, live, referencedActivityIds(state));
        // 先把材料拉齐，避免业务逻辑按「每份材料一轮」重跑（见 prefetchMaterials）。
        await prefetchMaterials(codec, state, bundleIdFor(state, name, args));
        let result;
        try { result = await target[name](...args); }
        catch (error) {
          if (error.code !== 'reimbursement_material_needed' || !error.material) throw error;
          await codec.fetchMaterial(error.material); continue;
        }
        if (write) {
          if (name === 'submit' && !result.duplicate) {
            const item = state.requests.get(result.request.id);
            item.applicantStudentId = args[0].studentId || ''; item.applicantEmail = args[0].email || '';
          }
          // 顺带回收没人引用的材料包：失败重试与中途放弃的包会一直占着容量计数。
          pruneStaleBundles(state, { now: clockNow() });
          await store.commit(await codec.encodeState(state), previous);
        }
        return result && typeof result === 'object' && 'local' in result ? { ...result, local: false } : result;
      }
    } catch (error) {
      // 4xx 是业务结论，原样交给调用方；带 code 的 5xx 已经有可执行文案。
      if (error?.code || (Number(error?.statusCode) >= 400 && Number(error?.statusCode) < 500)) throw error;
      /**
       * 兜底：未分类异常（多数是上游 bug）落到前端只会是「服务暂时不可用」。
       * 这类失败可能发生在写表之后（提交已落库、随后投影失败），因此不能断言
       * 「没有写入记录」，只能请用户先核对再决定。原始错误留在服务端日志里。
       */
      console.error(`Remittance write failed: ${error?.name || 'Error'}: ${String(error?.message || '').slice(0, 200)}`);
      throw Object.assign(new Error('提交处理异常，结果待确认；请先核对「我的报销申请」再决定是否重试。'),
        { statusCode: 503, code: 'reimbursement_processing_failed' });
    } finally { codec.clear(); }
  });
  return {
    workflowInfo: actor => ({ ...service.workflowInfo(actor), persistent: true }),
    ...Object.fromEntries(['preprocess', 'submit', 'review', 'editRequest', 'analyze', 'registerPayment'].map(name => [name, wrap(service, name, true)])),
    ...Object.fromEntries(['list', 'get', 'attachment'].map(name => [name, wrap(service, name)])),
    summaries: Object.fromEntries(['listActivities', 'saveActivity', 'preview', 'create', 'review', 'list', 'download', 'get']
      .map(name => [name, wrap(service.summaries, name, ['saveActivity', 'create', 'review'].includes(name))])),
    notifications: Object.fromEntries(['pending', 'prepare', 'attachment', 'finish'].map(name =>
      [name, wrap(service.notifications, name, ['prepare', 'finish'].includes(name))])),
    materialPackets: Object.fromEntries(['list', 'create', 'download'].map(name => [name, wrap(service.materialPackets, name, name === 'create')])),
    ledger: Object.fromEntries(['list', 'exportFile', 'archive'].map(name => [name, wrap(service.ledger, name)])),
    finance: Object.fromEntries(['list', 'move', 'registerFunding', 'pay'].map(name => [name, wrap(service.finance, name, name !== 'list')])),
  };
}

/** Activities an existing request still points at, so retirement never breaks its history. */
function referencedActivityIds(state) {
  const ids = new Set();
  for (const request of state.requests.values())
    for (const id of [request.activityId, ...(request.expenseItems || []).map(item => itemActivityId(request, item))])
      if (id) ids.add(String(id));
  return ids;
}
