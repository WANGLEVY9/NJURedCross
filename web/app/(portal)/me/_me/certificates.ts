/**
 * 急救证字典 —— port of public/app/shared/certificates.js.
 *
 * `@njuredcross/shared` has no `certificates` forward yet (packages/shared/src
 * lists 60 modules, certificates is not one of them), and this slice may not
 * touch packages/shared. The logic is copied verbatim so the canonicalisation
 * the server applies (`lib/identity` stores the canonical label) stays in sync;
 * the handoff asks for a shared forward so this file can become a re-export.
 */

export const CERTIFICATE_OPTIONS = Object.freeze([
  '是，AHA证书',
  '是，红十字CPR+AED/初级救护员/救护员',
  '否',
  '否，但参加过“一加·急救培训”',
]);

export function canonicalCertificate(value: unknown): string {
  const text = String(value ?? '').trim();
  if ((CERTIFICATE_OPTIONS as readonly string[]).includes(text)) return text;
  if (/^是[，,、\s]*.*AHA/i.test(text)) return CERTIFICATE_OPTIONS[0];
  if (/^是[，,、\s]*.*(CPR|AED|红十字|救护)/i.test(text)) return CERTIFICATE_OPTIONS[1];
  if (/^否.*参加过/.test(text)) return CERTIFICATE_OPTIONS[3];
  return '';
}

export interface CertificateChoice {
  value: string;
  label: string;
}

export function certificateSelectOptions(
  values: readonly string[] = CERTIFICATE_OPTIONS,
  current = '',
): CertificateChoice[] {
  const order = [CERTIFICATE_OPTIONS[0], CERTIFICATE_OPTIONS[1], CERTIFICATE_OPTIONS[3], CERTIFICATE_OPTIONS[2]];
  return [...new Set([current, ...values].filter(canonicalCertificate))]
    .sort((a, b) => order.indexOf(canonicalCertificate(a)) - order.indexOf(canonicalCertificate(b)))
    .map((value) => ({
      value,
      label: canonicalCertificate(value) === CERTIFICATE_OPTIONS[3] ? '否，但参加过“一加急救”' : value,
    }));
}