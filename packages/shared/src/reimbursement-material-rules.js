/**
 * reimbursement-material-rules — the evidence a claim must carry, per expense
 * category. Versioned: only claims stamped materialRulesVersion 1 are checked,
 * so historical categories are never retrospectively rejected.
 *
 * The server runs the same projection before accepting a submission; the form
 * uses it to tell the applicant what is still missing before they upload.
 */
export {
  REIMBURSEMENT_CATEGORIES,
  SCHOOL_TAX_ID,
  reimbursementMaterialHint,
  reimbursementMaterialIssues,
  requiredReimbursementMaterials,
} from '../../../public/app/shared/reimbursement-material-rules.js';