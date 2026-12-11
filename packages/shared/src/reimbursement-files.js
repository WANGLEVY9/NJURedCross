/**
 * reimbursement-files — material kinds, accepted formats and download naming.
 *
 * Names are derived at download time only: stored originals keep their bytes and
 * source names. Classified materials follow「报销人-条目-金额-文件类型」, and rail
 * invoices additionally carry both stations so a reviewer can match the journey.
 */
export {
  INVOICE_FIELD_LABELS,
  MATERIAL_KINDS,
  MATERIAL_UPLOADS,
  SUPPORTING_MATERIAL_TYPES,
  analysisPages,
  currentMaterialName,
  invoicePages,
  materialContentType,
  materialExtension,
  materialFilename,
  mergedFilename,
  requestMaterialFilename,
  supportingPacketFilename,
} from '../../../public/app/shared/reimbursement-files.js';