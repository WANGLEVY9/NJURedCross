const ROUTES = new Map([
  ['materials', '/console/materials'],
  ['activities', '/console/events'],
  ['events', '/console/events'],
  ['services', '/console/volunteers'],
  ['volunteers', '/console/volunteers'],
  ['outreach', '/console/outreach'],
  ['community', '/console/community'],
]);

/** Only one exact target is valid. Never guess between duplicate links. */
export function taskTarget(query, kinds) {
  const entries = kinds.flatMap(kind => query.getAll(kind).map(value => ({ kind, id: value.trim() })));
  if (!entries.length) return null;
  return entries.length === 1 && entries[0].id ? entries[0] : { kind: 'invalid', id: '' };
}

const isManagedSourceKey = key => typeof key === 'string' && key.startsWith('managed:') && Boolean(key.slice('managed:'.length).trim());

/** null means no source selection; an empty string is an invalid explicit selection. */
export function activitySourceKey(query) {
  const target = taskTarget(query, ['source']);
  return target === null ? null : isManagedSourceKey(target.id) ? target.id : '';
}

export function taskRoute(item) {
  const route = ROUTES.get(item?.view);
  if (!route) return null;

  if (item.view === 'outreach') {
    const target = item.target;

    if (
      !['submission', 'campaign'].includes(target?.kind) ||
      typeof target.id !== 'string' ||
      !target.id.trim()
    ) {
      return route;
    }

    const query = new URLSearchParams({
      tab: target.kind === 'submission' ? 'public' : 'board',
      [target.kind]: target.id,
    });

    return `${route}?${query.toString()}`;
  }

  if (item.view === 'community') {
    const target = item.target;

    if (
      !target ||
      !['interest', 'submission'].includes(target.kind) ||
      typeof target.id !== 'string' ||
      !target.id.trim() ||
      !['birthday', 'morning'].includes(target.program)
    ) {
      return route;
    }

    const query = new URLSearchParams({
      program: target.program,
      tab: target.kind === 'interest' ? 'interests' : 'submissions',
      [target.kind]: target.id,
    });

    return `${route}?${query.toString()}`;
  }

  if (['services', 'volunteers'].includes(item.view)) {
    const target = item.target;

    if (
      target?.kind !== 'hours' ||
      typeof target.id !== 'string' ||
      !target.id.trim()
    ) {
      return route;
    }

    const query = new URLSearchParams({ hours: target.id });
    return `${route}?${query.toString()}`;
  }

  if (['activities', 'events'].includes(item.view)) {
    const target = item.target;
    if(target?.kind==='draft'&&typeof target.id==='string'&&target.id.trim())return `${route}?${new URLSearchParams({draft:target.id})}`;

    if (
      target?.kind === 'event' &&
      typeof target.id === 'string' &&
      target.id.trim()
    ) {
      const query = new URLSearchParams({
        event: target.id,
        scope: 'session',
        mode: target.mode === 'trash' ? 'trash' : 'all',
        tab: 'overview',
      });
      return `${route}?${query.toString()}`;
    }

    if (
      target?.kind !== 'source' ||
      !isManagedSourceKey(target.id)
    ) {
      return route;
    }

    const query = new URLSearchParams({
      source: target.id,
      mode: 'sources',
      tab: 'overview',
    });
    return `${route}?${query.toString()}`;
  }

  if (item.view !== 'materials') return route;

  const target = item.target;
  if (
    !target ||
    typeof target.id !== 'string' ||
    !target.id.trim() ||
    !['application', 'inventory'].includes(target.kind)
  ) {
    return route;
  }

  const query = new URLSearchParams({
    tab: target.kind === 'inventory' ? 'inventory' : 'applications',
    [target.kind]: target.id,
  });

  return `${route}?${query.toString()}`;
}
