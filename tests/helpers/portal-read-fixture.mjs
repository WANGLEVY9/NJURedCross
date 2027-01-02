/** Exercise the server's real read wiring without starting the server or opening a business Base. */
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { materialInventoryItem } from '../../lib/materials/service.js';
import { createPublicMaterialsPortal } from '../../lib/materials/public-portal.js';
import { publicMaterialRoutes } from '../../lib/materials/public-api.js';
import { createProductionMaterialWorkflow } from '../../lib/materials/production-workflow.js';
import { MATERIAL_WORKFLOW_TABLE, MATERIAL_WORKFLOW_COLUMNS, materialDigest, openMaterialWorkflowStore } from '../../lib/materials/workflow-store.js';
import { CRANE_TABLE, CRANE_COLUMNS, craneRoutes } from '../../lib/community/cranes.js';
import { assertCompleteRows } from '../../lib/events/safety.js';
import { readPagedRows } from '../../lib/http/paged-rows.js';
import { displayRead, invalidateDisplayReads, isDisplayRequest, withDisplayReads, withoutReadContext } from '../../lib/http/display-reads.js';
import { trackClient } from '../../lib/cache/write-tracker.js';
import { json } from '../../lib/http/response.js';

const server = readFileSync(new URL('../../server.js', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
function definition(name) {
  const match = server.match(new RegExp('^(?:async )?function ' + name + '\\(.*$', 'm'));
  if (!match) throw new Error('Missing server function ' + name);
  if (match[0].endsWith('}')) return match[0];
  return server.slice(match.index, server.indexOf('\n}', match.index) + 2);
}
const wiring = [
  'listAllRows', 'loadAllRows', 'materialBundle', 'inventorySummary', 'toFiniteNumber',
  'materialCode', 'operationDelta',
  ...['rowsReadMs', 'loadCatalogInventory', 'inventorySummaries'].filter(name => server.includes('function ' + name + '(')),
].map(definition).join('\n') + '\n' + server.match(/const publicMaterialsPortal = createPublicMaterialsPortal\(\{[\s\S]*?\n\}\);/)[0]
  + '\n;({ listAllRows, materialBundle, portal: publicMaterialsPortal })';

export const CATALOG = '/api/public/materials/catalog';
export const CRANES = '/api/public/cranes';
export const STOCK = '工位物资表';
export const LEDGER = '物资流水表';
export const CONFIG = '物资配置表';
export function availabilityRow(id, availability = 'disabled') {
  const record = { id: 'asset:' + id, kind: 'asset', inventoryId: id, availability };
  const raw = JSON.stringify(record);
  return { _id: 'state-' + id, 登记ID: record.id, 登记类型: record.kind, 版本: 1, 内容: raw, 摘要: materialDigest(raw) };
}

export function portalReadFixture({ ttlMs = 30_000, wait = async () => {}, inventory = 3, messages = 5, flows = 1 } = {}) {
  const calls = [];
  const tables = {
    [STOCK]: Array.from({ length: inventory }, (_, i) => ({
      _id: 'item-' + i, 物资名称: i === 0 ? '马甲' : '合成活动用品' + i, 初始数量: 20,
      现有数量: 20, 中心: '合成中心', 柜号: 'A柜', 层数: '二层', 单位: '件', 物资管理: ['PRIVATE'],
    })),
    [CONFIG]: [{ _id: 'cfg', 资产编码: 'NJU-RC-item-0', 预警阈值: 12 }],
    [LEDGER]: Array.from({ length: flows }, (_, i) => ({
      _id: 'flow-' + i, 资产编码: 'NJU-RC-item-' + (i % inventory), 数量: 1, 操作类型: i % 2 ? '入库' : '出库',
    })),
    [MATERIAL_WORKFLOW_TABLE]: [availabilityRow('item-1')],
    [CRANE_TABLE]: Array.from({ length: messages }, (_, i) => ({
      _id: 'crane-' + i, 状态: i % 5 === 1 ? '待审核' : i % 5 === 2 ? '已下架' : '已发布',
      创建人: 'PRIVATE', 署名: '', 内容: '第' + i + '条合成寄语', 创建时间: String(i).padStart(8, '0'),
    })),
  };
  const metadata = { tables: [
    { name: CRANE_TABLE, columns: CRANE_COLUMNS.map(name => ({ name, type: 'text' })) },
    { name: MATERIAL_WORKFLOW_TABLE, columns: Object.entries(MATERIAL_WORKFLOW_COLUMNS).map(([name, type]) => ({ name, type })) },
  ] };
  const base = trackClient({
    async getMetadata() { calls.push('metadata'); await wait('metadata'); return metadata; },
    async listRows(table, _view, _order, _convert, start, count) {
      calls.push(table);
      const page = structuredClone(tables[table].slice(start, start + count));
      await wait(table, page);
      return page;
    },
    async updateRow(table, id, changes) {
      const target = tables[table].find(row => row._id === id);
      if (!target) throw new Error('missing synthetic row');
      Object.assign(target, changes);
    },
  }, { onWrite: table => invalidateDisplayReads([table]) });
  const box = {
    createPublicMaterialsPortal, materialInventoryItem, displayRead, withoutReadContext, assertCompleteRows,
    inventoryTable: STOCK, MATERIAL_WORKFLOW_TABLE, readPagedRows, catalogSummaries: new WeakMap(),
    getProfileBase: () => { throw new Error('Unexpected private read'); },
    publicMaterialRequests: null, process: { env: { PLATFORM_ROWS_READ_MS: String(ttlMs) } },
  };
  const { listAllRows, materialBundle, portal } = runInNewContext(wiring, box);
  const getClient = async () => base;
  const store = openMaterialWorkflowStore({ file: ':memory:', getClient, listRows: listAllRows });
  box.materialWorkflow = createProductionMaterialWorkflow({ store, getClient, listRows: listAllRows });
  function request(path, encoding = 'identity') {
    const req = { method: 'GET', url: path, headers: { 'accept-encoding': encoding } };
    const res = { req, writeHead(status, headers) { this.status = status; this.headers = headers; }, end(raw) { this.bytes = Buffer.from(raw); } };
    return serve(req, res);
  }
  function serve(req, res) {
    const url = new URL(req.url, 'http://synthetic');
    const path = url.pathname;
    const run = async () => {
      if (path === CATALOG) await publicMaterialRoutes(req, res, url, { portal, client: base, json });
      else if (path === CRANES) await craneRoutes(req, res, url, { base, json, readTtlMs: ttlMs });
      else throw new Error('Unsupported test path');
      return res;
    };
    return isDisplayRequest(req.method, path) ? withDisplayReads(run) : run();
  }
  const read = async path => JSON.parse((await request(path)).bytes);
  return { calls, tables, metadata, base, portal, request, serve, read, materialBundle: () => materialBundle(base), close: () => store.close() };
}
