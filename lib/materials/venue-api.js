/** Both surfaces use the same business Base and room queue. Only the management
 * projection includes other applicants. Never use a submitted name as an owner. */
import { venueFailure } from './venue-schema.js';

function rowId(encoded) {
  let id;
  try { id = decodeURIComponent(encoded); } catch { throw venueFailure(400, '记录编号格式错误。'); }
  if (!id.trim() || id.includes('/')) throw venueFailure(400, '记录编号格式错误。');
  return id;
}

function actorFor(ctx, res, session, manager = false) {
  const actor = ctx.actorFor(session);
  if (typeof actor?.id !== 'string' || !actor.id.trim() || (manager && !actor.canReview)) {
    ctx.json(res, 403, { ok: false, message: manager ? '当前账号无场地管理权限。' : '无法确认申请人身份。' });
    return null;
  }
  return actor;
}

export async function venueManagementRoutes(req, res, url, ctx) {
  const root = '/api/venues';
  if (url.pathname !== root && !url.pathname.startsWith(root + '/')) return false;
  const path = url.pathname.slice(root.length);
  const session = ctx.requireConsoleAccess(req, res, 'materials');
  if (!session) return true;
  const actor = actorFor(ctx, res, session, true);
  if (!actor) return true;
  if (req.method !== 'GET' && !ctx.requireCsrf(req, res, session)) return true;
  const service = ctx.venue(actor);
  const room = path.match(/^\/rooms\/([^/]+)$/);
  const decision = path.match(/^\/applications\/([^/]+)\/(review|cancel)$/);
  let result, action;
  if (req.method === 'GET' && path === '') {
    result = url.searchParams.get('view') === 'workspace' ? await service.workspace() : await service.rooms(false);
  } else if (req.method === 'GET' && path === '/calendar') result = await service.calendar(url.searchParams);
  else if (req.method === 'GET' && path === '/applications') result = await service.listApplications(url.searchParams);
  else if (req.method === 'POST' && path === '/rooms') {
    action = 'venue.room.create';
    result = await service.createRoom(await ctx.readJson(req));
  } else if (req.method === 'PATCH' && room) {
    action = 'venue.room.update';
    result = await service.updateRoom(rowId(room[1]), await ctx.readJson(req));
  } else if (req.method === 'POST' && decision) {
    action = 'venue.application.' + decision[2];
    const id = rowId(decision[1]);
    result = decision[2] === 'review'
      ? await service.reviewApplication(id, await ctx.readJson(req))
      : await service.cancelApplication(id, null, { admin: true });
  } else {
    ctx.json(res, 405, { ok: false, message: '不支持该操作。' });
    return true;
  }
  if (action && !result.replayed) await ctx.audit(req, session, action, 'success', result.room?.id ?? result.application?.id);
  ctx.json(res, 200, result);
  return true;
}

export async function venuePublicRoutes(req, res, url, ctx) {
  const root = '/api/public/venues';
  if (url.pathname !== root && !url.pathname.startsWith(root + '/')) return false;
  const { json, venue } = ctx;
  const path = url.pathname.slice(root.length);
  if (req.method === 'GET' && path === '') return json(res, 200, await venue.rooms(true));
  if (req.method === 'GET' && path === '/my-applications') {
    const session = ctx.requirePortalSession(req, res);
    if (!session) return;
    const actor = actorFor(ctx, res, session);
    if (!actor) return;
    return json(res, 200, await venue.listApplications(url.searchParams, actor.id));
  }
  const submit = path.match(/^\/([^/]+)\/applications$/);
  const cancel = path.match(/^\/applications\/([^/]+)\/cancel$/);
  if (req.method !== 'POST' || (!submit && !cancel)) return false;
  const session = ctx.requirePortalWrite(req, res);
  if (!session) return;
  const actor = actorFor(ctx, res, session);
  if (!actor) return;
  if (submit) {
    ctx.enforceLimit(req, 'venue-application', 10, actor.id);
    const body = await ctx.readJson(req);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw venueFailure(400, '请核对场地借用申请。');
    const roomId = rowId(submit[1]);
    const result = await venue.submitApplication({ ...body, roomId }, actor);
    if (!result.replayed) await ctx.recordAudit(req, session, 'public.venue.application', result.application.id, 'success', { roomId });
    return json(res, result.replayed ? 200 : 201, result);
  }
  const result = await venue.cancelApplication(rowId(cancel[1]), actor.id);
  await ctx.recordAudit(req, session, 'public.venue.application.cancel', result.application.id, 'success', {});
  return json(res, 200, result);
}
