import { activityPresentation } from '../../public/app/portal/activity-presentation.js';
import { displayRead } from '../http/display-reads.js';
import { assertRequestActive } from '../http/request-budget.js';
import { assertCompleteRows } from './safety.js';

export const PUBLIC_INVENTORY_TABLE = '工位物资表';

/** Homepage seats exclude recurring programmes and open-ended registration limits. */
export function countPublicOpenSeats(events) {
  return events.reduce((sum,event)=>{
    if(event.status!=='报名中'||event.registrationOpen===false||event.longTerm||event.recurringDuty||event.registryType||event.blood)return sum;
    const remaining=Number(event.remaining);
    return sum+(Number.isFinite(remaining)&&remaining>0?remaining:0);
  },0);
}

// This is a fixed, aggregate-only read. No row contents or column values are
// needed to match the full overview's inventory.length. Never scan on failure.
async function inventoryCount(client, ttlMs) {
  return displayRead(client, 'public:inventory-count', async () => {
    assertRequestActive();
    const rows = await client.query('SELECT COUNT(*) AS `count` FROM `' + PUBLIC_INVENTORY_TABLE + '`');
    assertRequestActive();
    assertCompleteRows(rows);
    const raw = rows[0]?.count;
    const count = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : raw;
    if (rows.length !== 1 || !Number.isSafeInteger(count) || count < 0) {
      throw new Error('物资统计暂时不可用');
    }
    return count;
  }, ttlMs, [PUBLIC_INVENTORY_TABLE]);
}

export function eventFigures(events) {
  assertCompleteRows(events);
  const open = events.filter(event => event.status === '报名中');
  const { ordinary, blood } = activityPresentation(open);
  return {
    openPrograms: ordinary.length + Number(blood.length > 0),
    openSeats: countPublicOpenSeats(open),
    totalRegistrations: events.reduce((sum, event) => sum + event.confirmed + event.waitlisted, 0),
  };
}

/** The lightweight view keeps independent sources independent. Partial responses
 * have explicit missing fields, never synthetic zeros, and must not be memoized.
 */
export async function readParticipationStats(client, loadEvents, ttlMs = 30_000) {
  const [events, inventory] = await Promise.allSettled([
    Promise.resolve().then(loadEvents).then(eventFigures),
    inventoryCount(client, ttlMs),
  ]);
  assertRequestActive();
  if (events.status === 'rejected' && inventory.status === 'rejected') {
    throw Object.assign(new Error('参与概览暂时不可用'), { statusCode: 503, code: 'overview_unavailable' });
  }
  return {
    ok: true,
    partial: events.status === 'rejected' || inventory.status === 'rejected',
    stats: {
      ...(events.status === 'fulfilled' ? events.value : {}),
      ...(inventory.status === 'fulfilled' ? { inventoryCategories: inventory.value } : {}),
    },
  };
}
