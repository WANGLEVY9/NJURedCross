/**
 * reimbursement-groups — associates uploaded originals with expense lines by
 * stable expense ID, never by generated filename. Common attachments stay in
 * one group instead of being copied into every expense.
 */
export {
  isOrderPayment,
  reimbursementMaterialGroups,
} from '../../../public/app/shared/reimbursement-groups.js';