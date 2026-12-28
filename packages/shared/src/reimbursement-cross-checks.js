/**
 * reimbursement-cross-checks — compares recognised evidence against the claimed
 * amount and expense label within each expense association. Every verdict is
 * advisory: `unknown` means a human still has to look, not that the claim fails.
 */
export {
  evidenceAmountCents,
  reimbursementCrossChecks,
} from '../../../public/app/shared/reimbursement-cross-checks.js';