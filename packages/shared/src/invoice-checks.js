/**
 * invoice-checks — one serial queue of page analyses per bundle, shared by the
 * review queue and the finance workspace so a page is never analysed twice.
 * `invoiceCheckSummary` is the single wording of the progress line.
 */
export {
  createInvoiceChecks,
  invoiceCheckSummary,
} from '../../../public/app/shared/invoice-checks.js';