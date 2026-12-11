// Closed vocabulary: never retain query strings, filenames, record IDs or user text.
const words = new Set(('api auth login logout session register verify-email portal public console volunteer workflow catalog detail events registrations hours sources directory metadata health overview accounts profile me materials outreach community notifications skills tasks claims submissions messages interests matching-preview rows tables schema-preview approve publish workspace workspace-removal workspace-restoration workspace-content workspace-preview workspace-resubmit workspace-drafts reviews chain assignees checklist publications schedule confirm checkin-review checkin review post stop submit archive restore close reject revoke-confirmation leave-approve leave-reject positions mail-status notify-results batch roster attendance photo wishlist warmth birthday morning capabilities telemetry client timings games uno rooms state media direct-upload attachments').split(' '));
for (const word of ['photos', 'thumb', 'preview', 'link', 'picks']) words.add(word);
words.add('attendance-reminder');
// Reimbursement domain: without these every endpoint collapses to /api/:id/:id/…
// and the route dimension cannot separate a slow export from a slow review.
for (const word of ['reimbursements', 'config', 'finance', 'move', 'summaries', 'funding', 'payments', 'mine', 'bundles', 'analyze', 'requests', 'resubmit', 'edit', 'payment', 'ledger', 'material-packets', 'activities', 'original', 'export']) words.add(word);
export function telemetryRoute(path) {
  if(path==='/:asset'||path==='/:other')return path;
  const clean=String(path||'').split(/[?#]/,1)[0];
  if(!clean.startsWith('/')||clean.length>1024)return '/:other';
  if(/\.(?:js|css|woff2?|png|svg|ico|jpg|webp)$/.test(clean))return '/:asset';
  return '/'+clean.split('/').filter(Boolean).slice(0,8).map(part=>words.has(part)?part:':id').join('/');
}
