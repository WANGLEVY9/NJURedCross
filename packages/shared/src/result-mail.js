/**
 * result-mail — the plain-text success notice, shared by preview and delivery.
 *
 * Preview and the actual send must expand tokens identically, and a stored
 * template that still carries the old 「南大红会｜」 subject renders under the new
 * naming rule while an administrator's own subject is left alone. Re-implementing
 * either rule in the React port would make the preview lie about what gets sent.
 */
export {
  successMailDefaults,
  validateSuccessMail,
  renderSuccessMail,
} from '../../../public/app/shared/result-mail.js';