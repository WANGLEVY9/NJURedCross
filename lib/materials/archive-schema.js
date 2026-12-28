import { planTableShapes, ensureTableShapes } from '../schema/ensure.js';

/* ==========================================================================
   archive-schema.js — soft-archive column + backup table for material flows.
   Archiving never deletes rows: it flags 物资流水表 rows as 已归档 (hidden from
   the ledger, still counted by the stock ledger) after writing a full row
   snapshot into the backup table first. Schema is added idempotently.
   ========================================================================== */

export const MATERIAL_FLOW_ARCHIVE_COLUMN = '归档状态';
export const MATERIAL_FLOW_ARCHIVE_TABLE = '物资流水归档备份表';
export const MATERIAL_FLOWS_TABLE = '物资流水表';
export const MATERIAL_FLOW_ARCHIVE_STATUS = Object.freeze({ ACTIVE: '未归档', ARCHIVED: '已归档' });

export const MATERIAL_FLOW_ARCHIVE_COLUMNS = Object.freeze({
  '备份ID': 'text',
  '原流水ID': 'text',
  '归档时间': 'text',
  '操作人': 'text',
  '流水快照': 'long-text',
});

export function materialArchiveFailure(statusCode, message, code = 'materials_archive_invalid') {
  return Object.assign(new Error(message), { statusCode, code });
}

const tables = {
  [MATERIAL_FLOWS_TABLE]: { [MATERIAL_FLOW_ARCHIVE_COLUMN]: 'text' },
  [MATERIAL_FLOW_ARCHIVE_TABLE]: MATERIAL_FLOW_ARCHIVE_COLUMNS,
};
const mustExist = [MATERIAL_FLOWS_TABLE];

export const isArchivedFlow = row => row?.[MATERIAL_FLOW_ARCHIVE_COLUMN] === MATERIAL_FLOW_ARCHIVE_STATUS.ARCHIVED;

export function planMaterialArchiveSchema(metadata) {
  return planTableShapes(metadata, tables, materialArchiveFailure, mustExist);
}

export function ensureMaterialArchiveSchema(client, { expectedUuid, apply = false, confirmation = '' } = {}) {
  return ensureTableShapes(client, {
    expectedUuid, apply, confirmation, tables, mustExist,
    failure: materialArchiveFailure, confirmationPhrase: 'ADD-MATERIALS-ARCHIVE',
  });
}
