import { request } from '../core/api.js';

export const roomCode = text => String(text || '').trim().toUpperCase().replace(/[\s-]/g, '');
export const validRoom = code => /^[A-HJ-NP-Z2-9]{6}$/.test(code);
export function roomInvitation(game, code) {
  return new URL('/games/' + game + '?room=' + encodeURIComponent(code), location.origin).href;
}

function nonce() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
}

// Only a per-tab credential is retained. Refreshing always returns to a manual
// rejoin prompt, never directly to private cards, ballots or the coordinator.
export function createTableClient(game, { changed, status, ended }) {
  const path = '/api/games/' + game + '/room';
  const key = 'njurc.table.' + game + '.v1';
  let credential = null, table = null, read = null, write = null;
  let timer, generation = 0, failures = 0, warning = '', lastStatus = '', pendingMove = '';
  const note = text => {
    const msg = text || warning;
    if (msg !== lastStatus) { lastStatus = msg; status(msg); }
  };
  try {
    const saved = JSON.parse(sessionStorage.getItem(key));
    if (validRoom(saved?.code) && /^[a-f0-9]{40}$/.test(saved?.token)) credential = saved;
  } catch { /* optional on restricted devices */ }
  function save(next) {
    credential = next;
    try {
      if (next) sessionStorage.setItem(key, JSON.stringify(next));
      else sessionStorage.removeItem(key);
      warning = '';
    } catch {
      warning = next ? '无法保存座位，请保持当前页面打开。' : '';
    }
  }
  function update(next) {
    if (!next || next.code !== credential?.code || (table && next.version <= table.version)) return;
    const previous = table;
    table = next;
    changed(next, previous);
  }
  function cancelRead() {
    clearTimeout(timer);
    read?.abort();
    read = null;
  }
  function stop() {
    generation++;
    cancelRead();
    write?.abort();
    write = null;
    pendingMove = '';
    table = null;
    failures = 0;
    lastStatus = '';
  }
  function finish(reason) {
    stop();
    save(null);
    ended(reason);
  }
  async function call(options, controller, ms) {
    const timeout = setTimeout(() => controller.abort(new DOMException('房间连接超时', 'TimeoutError')), ms);
    try {
      return await request(path, { ...options, signal: controller.signal, retryCsrf: false });
    } catch (error) {
      if (controller.signal.aborted) throw new Error('连接超时，请重试。');
      throw error;
    } finally { clearTimeout(timeout); }
  }
  function state(controller, full, timeout = 10500) {
    const headers = { 'X-Table-Code': credential.code, 'X-Table-Seat': credential.token };
    if (table && !full) headers['X-Table-Version'] = String(table.version);
    return call({ method: 'GET', headers }, controller, timeout);
  }
  function schedule(ms, full = false) {
    clearTimeout(timer);
    if (table) timer = setTimeout(() => poll(full), ms);
  }
  const invalidSeat = error => [403, 410].includes(error?.status);
  async function poll(full) {
    if (read || !table) return;
    const current = read = new AbortController();
    let data;
    try {
      data = await state(current, full);
    } catch (error) {
      if (current !== read) return;
      read = null;
      if (invalidSeat(error)) return finish(error.message);
      failures++;
      note('连接中断，正在重连…');
      schedule(Math.min(5000, 400 * 2 ** Math.min(failures, 4)), true);
      return;
    }
    if (current !== read) return;
    read = null;
    failures = 0;
    note('');
    update(data.table);
    // A live read can confirm our move before the POST returns. Release
    // the outstanding request so the next visible control works immediately.
    if (pendingMove && table?.receipt === pendingMove) write?.abort();
    schedule(data.unchanged ? 300 : 60);
  }
  function refresh() {
    if (!table) return;
    cancelRead();
    schedule(0, true);
  }
  async function enter(input) {
    if (table || write) return;
    if (!input && !credential) throw new Error('本页没有可恢复的座位。');
    if (input?.op === 'join' && !validRoom(roomCode(input.code))) throw new Error('请输入六位房间码。');
    if (input && credential) throw new Error('请先恢复原座位或确认放弃它。');
    const current = write = new AbortController();
    const epoch = generation;
    try {
      let response;
      if (!input) {
        try { response = await state(current, true); }
        catch (error) {
          if (invalidSeat(error) && epoch === generation) finish(error.message);
          throw error;
        }
      } else {
        const body = { ...input, code: roomCode(input.code), nonce: nonce() };
        try { response = await call({ method: 'POST', body }, current, 7000); }
        catch (error) {
          if (epoch !== generation || (error.status && ![502, 504].includes(error.status))) throw error;
          // Only admission is retried. A timed-out game action is read back, never replayed.
          write = new AbortController();
          response = await call({ method: 'POST', body }, write, 7000);
        }
        if (epoch !== generation) return;
        save({ code: response.table.code, token: response.token });
      }
      if (epoch !== generation) return;
      update(response.table);
      note('');
      schedule(0);
    } finally {
      if (epoch === generation) write = null;
    }
  }
  async function post(op, fields = {}) {
    if (!table) throw new Error('请先重新连接房间。');
    if (write) throw new Error('上一步仍在提交，请稍候。');
    const current = write = new AbortController();
    const epoch = generation;
    const body = { revision: table.revision, round: table.round, ...fields, ...credential, op, moveId: nonce() };
    pendingMove = body.moveId;
    try {
      const data = await call({ method: 'POST', body }, current, 8500);
      if (epoch !== generation) return;
      if (data.closed) return finish('');
      update(data.table);
    } catch (error) {
      if (epoch !== generation) return;
      // The server may have applied the move before the reply was lost.
      // Check the seat's private receipt, never resubmit a ballot or message.
      if ((current.signal.aborted || error.status === 0 || error.status >= 500) && op !== 'close' && op !== 'leave') {
        if (table?.receipt === body.moveId) return;
        if (!current.signal.aborted) {
          cancelRead();
          const data = await state(current, true, 2400).catch(() => null);
          if (epoch !== generation) return;
          if (data) { update(data.table); note(''); }
          if (table?.receipt === body.moveId) { schedule(0); return; }
        }
        refresh();
        throw new Error((current.signal.aborted ? '连接超时。' : '') + '提交结果尚未确认，请等同步后核对牌桌。');
      }
      refresh();
      throw error;
    } finally {
      if (epoch === generation) { write = null; pendingMove = ''; }
    }
  }
  const visible = () => { if (!document.hidden) refresh(); };
  const offline = () => { if (table) note('网络已断开，恢复后将自动重连。'); };
  const hooks = [[window, 'online', refresh], [window, 'offline', offline], [window, 'pageshow', visible],
    [document, 'visibilitychange', visible]];
  for (const [target, event, handler] of hooks) target.addEventListener(event, handler);
  return {
    get saved() { return credential?.code || ''; }, get current() { return table; },
    get busy() { return Boolean(write); }, get status() { return lastStatus; },
    enter, post, refresh, stop,
    forget() { stop(); save(null); },
    dispose() {
      stop();
      for (const [target, event, handler] of hooks) target.removeEventListener(event, handler);
    },
  };
}
