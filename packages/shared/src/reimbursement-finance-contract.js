/**
 * reimbursement-finance-contract — row identity and tab vocabulary for the
 * finance workspace, the activity summary and the ledger.
 *
 * Split out of console/reimbursement-finance-nav.js so the three screens share
 * one definition without importing anything that touches the DOM.
 */
export {
  FINANCE_TABS,
  financeAccessNotice,
  reimbursementWriteState,
  reimbursementReviewFailureTitle,
  financeSelection,
  financeRowKey,
} from '../../../public/app/shared/reimbursement-finance-contract.js';