/**
 * Browser-only, in-memory, public projections. No prefix matching: some
 * /api/public/* routes contain the signed-in member's correspondence.
 * Only the network owner invokes timedRead, so each attempt has one trace.
 */
export const PUBLIC_STATS = '/api/public/overview?view=stats';
export const PUBLIC_EVENTS = '/api/public/events';
export const PUBLIC_CAPABILITIES = '/api/public/warmth/capabilities';

const lifetimes = new Map([
  [PUBLIC_STATS, 10_000],
  [PUBLIC_EVENTS, 10_000],
  [PUBLIC_CAPABILITIES, 15_000],
]);

interface Entry {
  expires: number;
  value: unknown;
}

function complete(path: string, value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const body = value as Record<string, unknown>;
  if (body.ok !== true || body.partial) return false;
  if (path === PUBLIC_EVENTS) return Array.isArray(body.events);
  if (path === PUBLIC_CAPABILITIES) {
    const birthday = body.birthday as { enabled?: unknown; ready?: unknown } | undefined;
    return typeof birthday?.enabled === 'boolean' && typeof birthday.ready === 'boolean';
  }
  const stats = body.stats as Record<string, unknown> | undefined;
  return ['openPrograms', 'openSeats', 'totalRegistrations', 'inventoryCategories'].every(
    key => typeof stats?.[key] === 'number' && Number.isFinite(stats[key]),
  );
}

export function createPublicReads(now = () => performance.now()) {
  const entries = new Map<string, Entry>();
  const pending = new Map<string, Promise<unknown>>();

  function peek<T>(path: string): T | null {
    const hit = entries.get(path);
    return hit && now() < hit.expires ? structuredClone(hit.value) as T : null;
  }

  async function get<T>(path: string, load: () => Promise<T>, fresh = false): Promise<T> {
    const ttl = lifetimes.get(path);
    if (!ttl || typeof window === 'undefined') return load();
    if (!fresh) {
      const hit = peek<T>(path);
      if (hit !== null) return hit;
      const shared = pending.get(path);
      if (shared) return structuredClone(await shared) as T;
    }

    entries.delete(path);
    // A manual refresh supersedes an earlier prefetch. Clearing on a write
    // detaches old promises without cancelling consumers that still own them.
    const task = Promise.resolve().then(load);
    pending.set(path, task);
    try {
      const result = await task;
      if (pending.get(path) === task && complete(path, result)) {
        entries.set(path, { value: structuredClone(result), expires: now() + ttl });
      }
      return result;
    } finally {
      if (pending.get(path) === task) pending.delete(path);
    }
  }

  function clear(): void {
    pending.clear();
    entries.clear();
  }
  return { get, peek, clear };
}

export const publicReads = createPublicReads();
