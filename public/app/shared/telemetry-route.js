// Closed vocabulary: never retain query strings, filenames, record IDs or user text.
const words = new Set(('api auth login logout session register verify-email portal public console volunteer workflow catalog detail events registrations hours sources directory metadata health overview accounts profile me materials outreach community notifications skills tasks claims submissions messages interests matching-preview rows tables schema-preview approve publish workspace workspace-removal workspace-restoration workspace-content workspace-preview workspace-resubmit workspace-drafts reviews chain assignees checklist publications schedule confirm checkin-review checkin review post stop submit archive restore close reject revoke-confirmation leave-approve leave-reject positions mail-status notify-results batch roster attendance photo wishlist warmth birthday morning capabilities telemetry client timings games uno rooms state media direct-upload attachments').split(' '));
for (const word of ['photos', 'thumb', 'preview', 'link', 'picks']) words.add(word);
words.add('attendance-reminder');
words.add('room');
words.add('mahjong');
words.add('avalon');
words.add('boai');
// Reimbursement domain: without these every endpoint collapses to /api/:id/:id/…
// and the route dimension cannot separate a slow export from a slow review.
for (const word of ['reimbursements', 'config', 'finance', 'move', 'summaries', 'funding', 'payments', 'mine', 'bundles', 'analyze', 'requests', 'resubmit', 'edit', 'payment', 'ledger', 'material-packets', 'activities', 'original', 'export']) words.add(word);
// Page routes: a page's render and paint phases are attributed by path, so without
// these /materials/borrow, /materials/return and /materials/inbound all report as
// /materials/:id and a slow borrow form is indistinguishable from a slow return form.
for (const word of ['about', 'admin', 'agent', 'audit', 'borrow', 'calendar', 'change-password', 'climate', 'data', 'feedback', 'gallery', 'inbound', 'intake', 'invite-feedback', 'plaza', 'reimburse', 'reset-password', 'return', 'returns', 'settings', 'showcase', 'status', 'summary', 'volunteers']) words.add(word);
for (const word of ['account', 'avatar', 'code', 'duplicate-people', 'email-codes', 'registration-config']) words.add(word);
// Lending separates eligibility checks from loan writes and return writes.
for (const word of ['applications', 'borrow-eligibility', 'loans', 'schema', 'transactions']) words.add(word);
for (const word of ['blessing-library', 'blessings', 'blacklist', 'card', 'cards', 'consent', 'cranes', 'delivered', 'favorites', 'invitations', 'interest', 'members', 'pen-name', 'reports', 'revisions', 'sent', 'tags', 'warmth-blacklist', 'warmth-reports', 'withdraw', 'writing-types']) words.add(word);
for (const word of ['batch-rename', 'deletes', 'download-zip', 'event-attachments', 'event-notices', 'extract', 'generate', 'history', 'items', 'lookup', 'mail-settings', 'manual', 'njubox-status', 'release', 'upload-ticket']) words.add(word);
for (const word of ['acknowledge', 'activity-statistics', 'adopt', 'approval-routing', 'blood-roster', 'blood-schedule-source', 'blood-week', 'hours-preview', 'hours-supplement-directory', 'hours-sync', 'management-tools', 'overview-activity', 'recurring-duty', 'relationship-integrity', 'revision', 'role-settings', 'special-registries', 'year-base']) words.add(word);
for (const word of ['article', 'design', 'participation-guide', 'public-submissions']) words.add(word);
// Deliberately absent: 'v1' and 'v2' are the SeaTable gateway's own path prefix
// (lib/events/registration-migration.js:28), not a route of this application.
words.add('uno-campus');
words.add('home-images');
export function telemetryRoute(path) {
  if(path==='/:asset'||path==='/:other')return path;
  const clean=String(path||'').split(/[?#]/,1)[0];
  if(!clean.startsWith('/')||clean.length>1024)return '/:other';
  if(/\.(?:js|css|woff2?|png|svg|ico|jpg|webp)$/.test(clean))return '/:asset';
  return '/'+clean.split('/').filter(Boolean).slice(0,8).map(part=>words.has(part)?part:':id').join('/');
}
