/**
 * 物资域 + agent 域的合成 fixture 与路由（本地验收覆盖补全）。
 *
 * 由 preview-workflow.mjs 实例化并派发；本模块只新增内存表与行，不改动既有 fixture。
 * 全部数据是合成身份（合成同学 / 9999950xx / @example.test），重启即恢复：
 * 不连 SeaTable、不读 .env、不发邮件、不访问网络，照片走内存 Box 替身。
 *
 * 响应一律由真实 handler 产出，没有手写 payload：
 *  - lib/materials/public-api.js      publicMaterialRoutes（catalog / loans / returns / photo / eligibility / requests）
 *  - lib/materials/management-api.js  materialManagementRoutes（GET returns、POST returns/:id/review）
 *  - lib/agent/api.js                 agentRoutes（只挂只读 status / history）
 * 装配方式对齐 tests/helpers/material-production-fixture.js 与 material-production-server.js：
 *  createMaterialsFixtures 风格的内存表 + openMaterialWorkflowStore(':memory:') +
 *  createProductionMaterialWorkflow + createPublicMaterialsPortal + createAgentTaskService(mock model)。
 * 归还核对的出库/归还记账复用 server.js 里真实的 performMaterialApplication / transactionPayload
 *  （按 tests/helpers 的既有做法用 vm 取出函数本体，注入合成 box；不 import tests/）。
 *
 * 刻意保留的生产语义：
 *  - loans 只返回本人（学号 + 姓名 + 邮箱一致）已核验、未结清、状态含「借出」的单子；
 *  - 没有 ctx.returns 时 loans/returns 会 503，所以这里始终注入真实 workflow；
 *  - 管理端点要求 console 角色 + materials 权限 + actor.canReview；
 *  - agent 历史按 actor 与模式权限过滤，member 访问控制台端点 403。
 */
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { createHash, randomBytes } from 'node:crypto';
import { Buffer } from 'node:buffer';
import {
  MATERIAL_TABLES, createMaterialsService, inventorySummaries, applicationProgress, operationDelta,
} from '../lib/materials/service.js';
import { createProductionMaterialWorkflow } from '../lib/materials/production-workflow.js';
import {
  openMaterialWorkflowStore, MATERIAL_WORKFLOW_TABLE, MATERIAL_WORKFLOW_COLUMNS,
} from '../lib/materials/workflow-store.js';
import { openMaterialReceiptStore } from '../lib/materials/receipt-store.js';
import { materialOperationIdentity } from '../lib/materials/operation.js';
import { materialApplicationPlan } from '../lib/materials/application-plan.js';
import { executeMaterialRecovery } from '../lib/materials/execute-recovery.js';
import { assertMaterialRequestAsset, createPublicMaterialsPortal } from '../lib/materials/public-portal.js';
import { openPublicMaterialRequestStore } from '../lib/materials/public-request-store.js';
import { MEMBERSHIP_SOURCE_TABLE } from '../lib/materials/membership-source.js';
import { publicMaterialRoutes } from '../lib/materials/public-api.js';
import { materialManagementRoutes } from '../lib/materials/management-api.js';
import { agentRoutes } from '../lib/agent/api.js';
import { createAgentTaskService } from '../lib/agent/task-service.js';
import { createMockAgentModel } from '../lib/agent/mock-model.js';
import { AGENT_FLOWS } from '../public/app/shared/agent-workflow.js';
import { assertCompleteRows, createMutationQueue } from '../lib/events/safety.js';
import { assertRequestActive } from '../lib/http/request-budget.js';
import { collectRequestBody } from '../lib/http/request-body.js';

const { File, structuredClone } = globalThis;
const DAY = 86_400_000;
const shanghaiDay = value => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(value);
const today = () => shanghaiDay(new Date());
const day = offset => shanghaiDay(new Date(Date.now() + offset * DAY));

export const MATERIALS_PREVIEW_TABLES = Object.freeze({
  ...MATERIAL_TABLES,
  registration: MATERIAL_WORKFLOW_TABLE,
});

/** 预览 member 账号；归还登记的 owner 就是这个 username。 */
export const MATERIALS_PREVIEW_MEMBER = Object.freeze({
  username: 'preview-member',
  realName: '合成同学',
  studentId: '999995001',
  email: 'synthetic-materials-member@example.test',
  department: '综事中心主任团',
});
export const MATERIALS_PREVIEW_MANAGER = Object.freeze({
  username: 'preview-admin',
  realName: '合成物资管理员',
  studentId: '999995002',
  email: 'synthetic-materials-admin@example.test',
});
/** 这些控制台账号都能看到合成 agent 历史（历史按 actor 过滤，与生产一致）。 */
export const AGENT_PREVIEW_ACTORS = Object.freeze(['preview-admin', 'preview-super', 'synthetic-reviewer', 'synthetic-super']);

const OTHER_BORROWER = Object.freeze({
  realName: '合成同学乙', studentId: '999995003', email: 'synthetic-materials-other@example.test', department: '志愿者',
});
const CONSOLE_ROLES = new Set(['platform_admin', 'super_admin']);
const APPLICATIONS_TABLE_ID = 'synthetic-material-applications';
const INVENTORY_TABLE_ID = 'synthetic-material-inventory';
const LINK_COLUMN = '可借用物资';
const LINK_ID = 'synthetic-material-link';
const column = (name, type = 'text', options = []) => ({
  name, key: name, type,
  ...(options.length ? { data: { options: options.map(value => ({ name: value, id: value })) } } : {}),
});
const maskedApplicant = value => {
  const name = String(value || '').trim();
  return name ? `${name.slice(0, 1)}${'＊'.repeat(Math.min(Math.max(name.length - 1, 0), 3))}` : '未填写';
};
const toFiniteNumber = value => { const number = Number(value); return Number.isFinite(number) ? number : 0; };
const httpError = (statusCode, message) => Object.assign(new Error(message), { statusCode });

/** 库存目录：名称、单位、中心、柜号、层数与初始/现有数量都是合成值。 */
const INVENTORY_SEED = [
  ['synthetic-kit', '急救箱（合成）', '个', '合成南京中心', '合成A柜', '1', 12],
  // 「马甲」是生产里唯一自动通过审批的品类名，保留原名才能验到 automatic 分支。
  ['synthetic-vest', '马甲', '件', '合成南京中心', '合成A柜', '2', 20],
  ['synthetic-pressure', '血压计（合成）', '台', '合成苏州中心', '合成B柜', '1', 6],
  ['synthetic-speaker', '扩音器（合成）', '台', '合成南京中心', '合成B柜', '2', 5],
  ['synthetic-stickers', '宣传贴纸（合成）', '张', '合成苏州中心', '合成C柜', '1', 100],
  ['synthetic-tent', '帐篷（合成）', '顶', '合成南京中心', '合成C柜', '2', 2],
];
const inventoryName = id => INVENTORY_SEED.find(item => item[0] === id)?.[1] || '合成物资';

function inventoryRows() {
  return INVENTORY_SEED.map(([id, name, unit, center, cabinet, level, quantity]) => ({
    _id: id, 物资名称: name, 单位: unit, 中心: center, 柜号: cabinet, 层数: level,
    初始数量: quantity, 现有数量: quantity, 借出数量: 0, 归还数量: 0, 物资管理: [],
  }));
}
function configRows() {
  return INVENTORY_SEED.map(([id]) => ({
    _id: `config-${id}`, 资产编码: `NJU-RC-${id}`, 预警阈值: id === 'synthetic-pressure' ? 2 : 1, 阈值启用: true,
  }));
}
function flowRow({ id, assetId, operation, quantity, before, applicationId = '', offset = 0, loss = 0, destination = '合成物资储存柜' }) {
  return {
    _id: `synthetic-flow-${id}`, 流水编号: `SYNTH-${id}`, 申请单ID: applicationId, 资产编码: `NJU-RC-${assetId}`,
    物资名称: inventoryName(assetId), 操作类型: operation, 数量: quantity, 操作前数量: before,
    操作后数量: before + operationDelta(operation, quantity), 损耗数量: loss, 操作时间: day(offset),
    操作人: MATERIALS_PREVIEW_MANAGER.realName, 异常说明: '', 流转去向: destination, 幂等键: `fixture:${id}`,
  };
}
function applicationRow({ id, identity, assetId, quantity, status, approval, borrowOffset, returnOffset, actualBorrowOffset, returned = 0, returnStatus = '', actualReturnOffset = null, purpose }) {
  const item = INVENTORY_SEED.find(entry => entry[0] === assetId);
  return {
    _id: id, 姓名: identity.realName, 学号: identity.studentId, 邮箱: identity.email,
    借用用途: purpose, 借用物资名及数量: `${item[1]} × ${quantity} ${item[2]}`, 借用件数: quantity,
    状态: status, 借出审批: approval, 拟借用日期: day(borrowOffset), 拟归还日期: day(returnOffset),
    ...(actualBorrowOffset === null ? {} : { 实际借用日期: day(actualBorrowOffset) }),
    ...(actualReturnOffset === null ? {} : { 实际归还日期: day(actualReturnOffset) }),
    归还件数: returned, 归还状态: returnStatus, 物资出库照片: [], 物资归还照片: [],
    可借用物资: [{ row_id: assetId, display_value: item[1] }],
  };
}
/** 本人两单在借（一单已有待核对归还、一单可继续登记）、一单已结清、一单待审批；另有一单属于别人。 */
function applicationRows() {
  const member = MATERIALS_PREVIEW_MEMBER;
  return [
    applicationRow({ id: 'synthetic-loan-pending', identity: member, assetId: 'synthetic-kit', quantity: 3, status: '借出（物资）', approval: '审批通过', borrowOffset: -6, returnOffset: 2, actualBorrowOffset: -5, purpose: '合成校园急救宣传' }),
    applicationRow({ id: 'synthetic-loan-open', identity: member, assetId: 'synthetic-pressure', quantity: 2, status: '借出（物资）', approval: '审批通过', borrowOffset: -3, returnOffset: 5, actualBorrowOffset: -2, purpose: '合成班级急救演练' }),
    applicationRow({ id: 'synthetic-loan-reviewed', identity: member, assetId: 'synthetic-vest', quantity: 2, status: '借出（物资）', approval: '审批通过', borrowOffset: -5, returnOffset: 3, actualBorrowOffset: -4, purpose: '合成志愿服务值班' }),
    applicationRow({ id: 'synthetic-loan-settled', identity: member, assetId: 'synthetic-stickers', quantity: 2, status: '已归还', approval: '审批通过', borrowOffset: -13, returnOffset: -8, actualBorrowOffset: -12, actualReturnOffset: -9, returned: 2, returnStatus: '已全部归还', purpose: '合成宣传物料发放' }),
    applicationRow({ id: 'synthetic-request-pending', identity: member, assetId: 'synthetic-vest', quantity: 2, status: '待审批', approval: '待审核', borrowOffset: 1, returnOffset: 3, actualBorrowOffset: null, purpose: '合成社团活动借用' }),
    applicationRow({ id: 'synthetic-loan-other', identity: OTHER_BORROWER, assetId: 'synthetic-speaker', quantity: 1, status: '借出（物资）', approval: '审批通过', borrowOffset: -4, returnOffset: 4, actualBorrowOffset: -3, purpose: '合成宣讲活动' }),
  ];
}
function flowRows() {
  return [
    flowRow({ id: 'out-kit', assetId: 'synthetic-kit', operation: '出库', quantity: 3, before: 12, applicationId: 'synthetic-loan-pending', offset: -5, destination: '合＊＊ · 合成校园急救宣传' }),
    flowRow({ id: 'out-pressure', assetId: 'synthetic-pressure', operation: '出库', quantity: 2, before: 6, applicationId: 'synthetic-loan-open', offset: -2, destination: '合＊＊ · 合成班级急救演练' }),
    flowRow({ id: 'out-vest', assetId: 'synthetic-vest', operation: '出库', quantity: 2, before: 20, applicationId: 'synthetic-loan-reviewed', offset: -4, destination: '合＊＊ · 合成志愿服务值班' }),
    flowRow({ id: 'out-stickers', assetId: 'synthetic-stickers', operation: '出库', quantity: 2, before: 100, applicationId: 'synthetic-loan-settled', offset: -12, destination: '合＊＊ · 合成宣传物料发放' }),
    flowRow({ id: 'return-stickers', assetId: 'synthetic-stickers', operation: '归还', quantity: 2, before: 98, applicationId: 'synthetic-loan-settled', offset: -9, destination: '合成物资储存柜' }),
    flowRow({ id: 'out-speaker', assetId: 'synthetic-speaker', operation: '出库', quantity: 1, before: 5, applicationId: 'synthetic-loan-other', offset: -3, destination: '合＊＊ · 合成宣讲活动' }),
  ];
}
/** 借用资格走真实的个人主页部门核验，这里只提供合成资料行。 */
function membershipRows() {
  return [MATERIALS_PREVIEW_MEMBER, OTHER_BORROWER].map((identity, index) => ({
    _id: `synthetic-materials-profile-${index + 1}`, 姓名: identity.realName, 学号: identity.studentId, 部门: identity.department,
  }));
}

function materialsMetadata() {
  return {
    tables: [
      {
        name: MATERIAL_TABLES.inventory, _id: INVENTORY_TABLE_ID,
        columns: [
          column('物资名称'), column('单位'), column('中心', 'single-select', ['合成南京中心', '合成苏州中心']),
          column('柜号'), column('层数'),
          ...['初始数量', '现有数量', '借出数量', '归还数量'].map(name => column(name, 'number')),
        ],
      },
      {
        name: MATERIAL_TABLES.config, _id: 'synthetic-material-config',
        columns: [column('资产编码'), column('预警阈值', 'number'), column('阈值启用', 'checkbox')],
      },
      {
        name: MATERIAL_TABLES.applications, _id: APPLICATIONS_TABLE_ID,
        columns: [
          ...['姓名', '学号', '邮箱', '借用用途', '借用物资名及数量', '归还状态'].map(name => column(name)),
          ...['借用件数', '归还件数'].map(name => column(name, 'number')),
          ...['拟借用日期', '拟归还日期', '实际借用日期', '实际归还日期'].map(name => column(name, 'date')),
          column('状态', 'single-select', ['开始', '待审批', '借出（物资）', '已归还', '审批不通过']),
          column('借出审批', 'single-select', ['待审核', '审批通过', '审批不通过']),
          column('物资出库照片', 'image'), column('物资归还照片', 'image'),
          { name: LINK_COLUMN, key: LINK_COLUMN, type: 'link', data: { link_id: LINK_ID, table_id: APPLICATIONS_TABLE_ID, other_table_id: INVENTORY_TABLE_ID } },
        ],
      },
      {
        name: MATERIAL_TABLES.flows, _id: 'synthetic-material-flows',
        columns: [
          ...['流水编号', '申请单ID', '资产编码', '物资名称', '操作类型', '操作人', '异常说明', '流转去向', '幂等键'].map(name => column(name)),
          ...['数量', '操作前数量', '操作后数量', '损耗数量'].map(name => column(name, 'number')),
          column('操作时间', 'date'),
        ],
      },
      {
        name: MATERIAL_WORKFLOW_TABLE, _id: 'synthetic-material-registration',
        columns: Object.entries(MATERIAL_WORKFLOW_COLUMNS).map(([name, type]) => column(name, type)),
      },
    ],
  };
}

/**
 * 取 server.js 里真实的记账函数本体（与 tests/helpers/material-production-fixture.js 同一做法）。
 * 预览不启动 server.js，只能把函数放进注入了合成依赖的 vm 上下文里执行。
 */
function productionFunction(source, startMarker, endMarker, box) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start);
  if (start < 0 || end < start) throw new Error(`合成物资 fixture 缺少生产函数：${startMarker}`);
  return vm.runInNewContext(`(${source.slice(start, end).trim()})`, box);
}

export async function createMaterialsAgentPreview(deps) {
  const { base, rows, getSession, getAccount, hasScope, json, readJson, requireCsrf, audit } = deps;

  /* ---------- 1. 内存表 ---------- */
  for (const table of Object.values(MATERIALS_PREVIEW_TABLES)) if (!rows[table]) rows[table] = [];
  rows[MATERIAL_TABLES.inventory] = inventoryRows();
  rows[MATERIAL_TABLES.config] = configRows();
  rows[MATERIAL_TABLES.applications] = applicationRows();
  rows[MATERIAL_TABLES.flows] = flowRows();
  rows[MATERIAL_WORKFLOW_TABLE] = [];

  // 预览 base 的 getMetadata 只给消息/纸鹤/反馈表列；物资域需要自己的完整合成元数据，
  // 否则 store.inspect() 判定登记表未就绪，loans/returns 会退化成 registrationReady:false。
  const client = {
    ...base,
    getMetadata: async () => materialsMetadata(),
    async getRow(table, id) {
      const row = (rows[table] || []).find(item => item._id === id);
      if (!row) throw httpError(404, '合成物资记录不存在。');
      return structuredClone(row);
    },
    async updateLink(link, table, otherTable, id, ids) {
      if (link !== LINK_ID || table !== MATERIAL_TABLES.applications || otherTable !== MATERIAL_TABLES.inventory) throw httpError(400, '合成物资关联不正确。');
      const row = (rows[table] || []).find(item => item._id === id);
      if (!row) throw httpError(404, '合成物资申请不存在。');
      row[LINK_COLUMN] = ids.map(rowId => ({ row_id: rowId, display_value: inventoryName(rowId) }));
    },
  };
  const listAllRows = (target, table) => target.listRows(table);
  const materialBundle = async (target = client) => {
    const [inventory, configs, flows] = await Promise.all(
      [MATERIAL_TABLES.inventory, MATERIAL_TABLES.config, MATERIAL_TABLES.flows].map(table => listAllRows(target, table)),
    );
    assertCompleteRows(inventory, configs, flows);
    const summaries = inventorySummaries(inventory, configs, flows);
    return { inventory, configs, flows, summaries, summaryByCode: new Map(summaries.map(item => [item.code, item])) };
  };

  /* ---------- 2. 真实物资 workflow / portal ---------- */
  const store = openMaterialWorkflowStore({ file: ':memory:', getClient: async () => client, listRows: listAllRows });
  const receipts = await openMaterialReceiptStore(':memory:');
  const requestStore = openPublicMaterialRequestStore(':memory:');
  const coreLocks = new Map();
  const core = actor => createMaterialsService({
    client, listRows: table => listAllRows(client, table), uploadPhoto: async () => null,
    actor: actor.realName || actor.id, locks: coreLocks, revealApplicantNames: true, today,
  });
  // Box 替身：字节只进内存 Map，绝不访问网络。
  const objects = new Map();
  const photos = {
    put: async ref => { objects.set(ref.sha256, Buffer.from(ref.bytes)); return { sha256: ref.sha256, size: ref.bytes.length, path: `/synthetic-materials/${ref.sha256}` }; },
    read: async ref => {
      const bytes = objects.get(ref.sha256);
      if (!bytes) throw httpError(404, '合成归还照片不存在。');
      return Buffer.from(bytes);
    },
  };
  const assetLocks = new Map();
  const withMaterialLock = (assetCode, task) => {
    if (!assetLocks.has(assetCode)) assetLocks.set(assetCode, createMutationQueue());
    return assetLocks.get(assetCode)(task);
  };
  const managerActor = { id: MATERIALS_PREVIEW_MANAGER.username, ...MATERIALS_PREVIEW_MANAGER, emailVerified: true, canReview: true };
  let performApplication;
  const workflow = createProductionMaterialWorkflow({
    store, getClient: async () => client, listRows: listAllRows, getCore: core,
    readOverview: () => core(managerActor).overview(),
    performApplication: (...args) => performApplication(...args),
    beforeStockWrite: async () => {},
    photos, now: () => new Date().toISOString(),
  });

  const serverSource = (await readFile(new URL('../server.js', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
  const transactionPayload = productionFunction(serverSource, 'function transactionPayload(', 'function materialRequestPayload(', {
    toFiniteNumber, randomBytes, today, operationDelta,
  });
  performApplication = productionFunction(serverSource, 'async function performMaterialApplication(', 'function materialPortalActor(', {
    materialOperationIdentity, createHash, Buffer, withMaterialLock, materialReceiptStore: receipts,
    materialWorkflow: workflow, materialsTable: MATERIAL_TABLES.applications, listAllRows, materialBundle,
    assertCompleteRows, materialApplicationProgress: applicationProgress, assertMaterialRequestAsset,
    materialApplicationPlan, executeMaterialRecovery, httpError, assertRequestActive, today, maskedApplicant,
    uploadSeaTableImage: async () => null, transactionPayload,
    recordAudit: async (req, session, action, ref, outcome) => audit(req, session, action, outcome),
  });

  const profileBase = {
    getMetadata: async () => ({
      tables: [{ name: MEMBERSHIP_SOURCE_TABLE, columns: [column('学号'), column('姓名'), column('部门', 'single-select', ['综事中心主任团', '生命中心', '志愿者'])] }],
    }),
    // 合成 SeaTable 查询替身：只按学号精确返回，readProfileCandidates 的校验仍由真实代码执行。
    query: async sql => {
      const studentId = String(sql).match(/`学号`\s*=\s*'(\d+)'/)?.[1] || '';
      return structuredClone(membershipRows().filter(row => row['学号'] === studentId));
    },
  };
  const portal = createPublicMaterialsPortal({
    getProfileBase: async () => profileBase,
    canBorrow: actor => actor?.canBorrow === true,
    getInventory: async target => {
      const bundle = await materialBundle(target);
      return { ...bundle, summaries: await workflow.filterAvailable(bundle.summaries) };
    },
    store: requestStore, today,
  });

  /* ---------- 3. 归还登记：用真实 submit / review 生成，不手写行 ---------- */
  const memberActor = {
    id: MATERIALS_PREVIEW_MEMBER.username, realName: MATERIALS_PREVIEW_MEMBER.realName,
    studentId: MATERIALS_PREVIEW_MEMBER.studentId, email: MATERIALS_PREVIEW_MEMBER.email,
    emailVerified: true, canBorrow: false, canReview: false,
  };
  const photoBytes = await readFile(new URL('./fixtures/demo-attendance.png', import.meta.url));
  const photo = new File([photoBytes], 'synthetic-material-return.png', { type: 'image/png' });
  const pendingReturn = await workflow.submit(memberActor, {
    applicationId: 'synthetic-loan-pending', quantity: 1,
    note: '合成归还：急救箱 1 个已清点，外观完好。', idempotencyKey: 'synthetic-preview-return-pending-0001',
  }, photo);
  if (pendingReturn.record.status !== 'pending') throw new Error('合成归还登记播种失败：缺少待核对记录。');
  const reviewedReturn = await workflow.submit(memberActor, {
    applicationId: 'synthetic-loan-reviewed', quantity: 1,
    note: '合成归还：马甲 1 件已归还。', idempotencyKey: 'synthetic-preview-return-reviewed-0001',
  }, null);
  await workflow.review(managerActor, reviewedReturn.record.id, {
    action: 'approve', revision: reviewedReturn.record.revision, physicalChecked: true, note: '合成核对：实物与数量一致。',
  }, { req: {}, session: { username: managerActor.id }, client }, 'return');

  /* ---------- 4. agent：mock model，只挂只读端点 ---------- */
  let agentSeq = 0;
  const agentService = createAgentTaskService({
    model: createMockAgentModel(), idFactory: () => `synthetic-agent-task-${++agentSeq}`,
  });
  const agentScopes = [...new Set(Object.values(AGENT_FLOWS).map(flow => flow.scope))];
  const seedBriefs = [
    ['activity', '合成活动筹备需求：校园急救知识宣传，需要策划、分工与物资清单。'],
    ['writing', '合成推文需求：回顾本次志愿服务，语气温暖，事实待人工核对。'],
    ['design', '合成美编需求：活动海报的配色与版式建议，仅生成文字方案。'],
  ];
  for (const actor of AGENT_PREVIEW_ACTORS) {
    for (const [mode, brief] of seedBriefs) {
      const task = agentService.create({ actor, permissions: agentScopes, mode, brief });
      // 只跑 mock model 的第一步生成，让历史里有不同状态；不触发任何外部调用。
      if (mode === 'activity') await agentService.generate({ actor, permissions: agentScopes, id: task.id, version: task.version, instruction: '' });
    }
  }

  /* ---------- 5. ctx：守卫与 actor 形状对齐生产 ---------- */
  const actorFor = session => {
    if (!session) return null;
    const reviewing = CONSOLE_ROLES.has(session.role);
    const identity = reviewing ? MATERIALS_PREVIEW_MANAGER : MATERIALS_PREVIEW_MEMBER;
    const account = getAccount?.() || {};
    return {
      id: session.username, realName: identity.realName, studentId: identity.studentId,
      email: identity.email, emailVerified: true, campus: account.campus || '仙林',
      // 借用资格交给真实的个人主页部门核验（canBorrow 是生产的账号白名单旁路）。
      canBorrow: false, canReview: reviewing && hasScope('materials'),
    };
  };
  const requirePortalSession = (req, res) => {
    const session = getSession();
    if (!session) { json(res, 401, { ok: false, code: 'login_required', message: '该操作需要先登录活动平台。' }); return null; }
    return session;
  };
  const requirePortalWrite = (req, res) => {
    const session = requirePortalSession(req, res);
    if (!session) return null;
    return requireCsrf(req, res, session) ? session : null;
  };
  const requireConsole = (req, res, requiredScope) => {
    const session = getSession();
    if (!session) { json(res, 401, { ok: false, code: 'login_required', message: '请先登录管理平台。' }); return null; }
    if (!CONSOLE_ROLES.has(session.role)) { json(res, 403, { ok: false, code: 'console_forbidden', requiredRole: 'console_admin', message: '此操作需要管理平台管理员或超级管理员身份。' }); return null; }
    if (requiredScope && !hasScope(requiredScope)) { json(res, 403, { ok: false, code: 'permission_denied', requiredScope, message: `当前账号缺少 ${requiredScope} 模块权限。` }); return null; }
    return session;
  };
  const readAction = async req => {
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    if (!contentType.startsWith('multipart/form-data')) return { body: await readJson(req), photo: null };
    const limit = 8 * 1024 ** 2;
    if (Number(req.headers['content-length'] || 0) > limit) throw httpError(413, '归还照片须小于 8 MB。');
    const buffer = await collectRequestBody(req, limit);
    let form;
    try { form = await new Response(buffer, { headers: { 'content-type': req.headers['content-type'] } }).formData(); }
    catch { throw Object.assign(new Error('上传表单格式不正确，请重新选择文件后提交。'), { statusCode: 400, code: 'invalid_multipart_body' }); }
    const body = {};
    const seen = new Set();
    for (const [key, value] of form.entries()) {
      if (seen.has(key)) throw Object.assign(new Error('上传表单包含重复字段，请重新提交。'), { statusCode: 400, code: 'duplicate_multipart_field' });
      seen.add(key);
      if (!(value instanceof File)) Object.defineProperty(body, key, { value: String(value), enumerable: true, configurable: true, writable: true });
    }
    const file = form.get('photo');
    return { body, photo: file instanceof File && file.size > 0 ? file : null };
  };
  const recordAudit = async (req, session, action, ref, outcome) => audit(req, session, action, outcome);
  const publicCtx = {
    portal, client, json, actorFor, requirePortalSession, requirePortalWrite,
    enforceLimit: () => {}, readJson, readAction, returns: workflow, recordAudit,
  };
  const managementCtx = {
    workflow, core, client, json, actorFor,
    requireConsoleAccess: (req, res) => requireConsole(req, res, 'materials'),
    requireCsrf, readAction, readJson,
    performApplication: (...args) => performApplication(...args),
    audit: async (req, session, action, outcome) => audit(req, session, action, outcome),
  };
  const agentCtx = {
    service: agentService,
    requireConsoleAccess: (req, res) => requireConsole(req, res, null),
    requireCsrf, readJson, json,
    getPermissions: () => agentScopes.filter(scope => hasScope(scope)),
  };

  /* ---------- 6. 派发 ---------- */
  const publicPaths = new Set([
    '/api/public/materials/catalog', '/api/public/materials/loans', '/api/public/materials/returns',
    '/api/public/materials/borrow-eligibility', '/api/public/materials/requests',
  ]);
  const owns = pathname => publicPaths.has(pathname)
    || /^\/api\/public\/materials\/returns\/[^/]+\/photo$/.test(pathname)
    || pathname === '/api/materials/returns'
    || /^\/api\/materials\/returns\/[^/]+\/review$/.test(pathname)
    || pathname === '/api/console/agent/status'
    || pathname === '/api/console/agent/history';

  async function handle(req, res, url) {
    const path = url.pathname;
    if (!owns(path)) return false;
    if (path.startsWith('/api/console/agent/')) {
      await agentRoutes(req, res, url, agentCtx);
      return true;
    }
    if (path.startsWith('/api/public/materials/')) {
      return await publicMaterialRoutes(req, res, url, publicCtx) !== false;
    }
    if (path.startsWith('/api/materials/')) {
      return await materialManagementRoutes(req, res, url, managementCtx) !== false;
    }
    return false;
  }

  return { owns, handle };
}