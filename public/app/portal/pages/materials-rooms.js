import { materialServices } from '../../shared/material-services.js';
import { h, icon, clear } from '../../core/dom.js';
import { publicApi, getSessionState, onSessionChange } from '../../core/api.js';
import { openDrawer, confirmAction } from '../../ui/overlay.js';
import { button, field, badge, notice, emptyState, runWithLoading, definitionList, errorState, skeletonRows } from '../../ui/primitives.js';
import { notify, reportError } from '../../core/toast.js';
import { isSignedIn, loginRequiredPanel, redirectIfAuthError } from '../auth-gate.js';
import { shake } from '../../core/motion.js';

const localToStamp = value => String(value ?? '').replace('T', ' ');
// datetime-local has no time zone. Match the venue service's Beijing wall clock.
const beijingMinute = () => new Date(Date.now() + 8 * 60 * 60_000).toISOString().slice(0, 16);

function applicationTone(status) {
  if (status === '审批通过') return 'success';
  if (status === '审批不通过' || status === '已取消') return 'error';
  if (status === '待审批') return 'warning';
  return 'neutral';
}

export default async function materialsRoomsPage() {
  const owner = getSessionState().user;
  const controller = new AbortController();
  const { signal } = controller;
  let activeDrawer;
  const content = h('div', { class: 'stack-5' }, skeletonRows(3));
  const mineSlot = h('div', { class: 'stack-4' });

  function roomCard(room) {
    const hours = room.openTime && room.closeTime ? `${room.openTime} – ${room.closeTime}` : '全天可约';
    const header = h('div', { class: 'row-between row-wrap' },
      h('div', { class: 'stack-1' },
        h('h3', { class: 't-h3', text: room.name }),
        h('p', { class: 't-caption t-muted row-2' }, icon('pin', 'ico ico--sm'), h('span', { text: room.location }))),
      room.enabled ? badge('可借用', { tone: 'success', iconName: 'check' }) : badge('停用', { tone: 'warning', iconName: 'close' }));
    const facts = definitionList([
      ['容量', `${room.capacity} 人`],
      ['可借时段', hours],
      ['占用中', `${room.activeBookings} 场`],
      room.note ? ['备注', room.note] : null,
    ]);
    const action = isSignedIn() ? h('div', { class: 'row-3 row-wrap' },
      button({ label: '申请借用', variant: 'primary', iconName: 'plus', disabled: !room.enabled, onClick: () => openBooking(room) })) : null;
    return h('article', { class: 'panel panel--raised' },
      h('div', { class: 'panel__body stack-3' }, header, facts, action));
  }

  function applicationRow(app) {
    const cancellable = app.status === '待审批' || app.status === '审批通过';
    return h('div', { class: 'panel' },
      h('div', { class: 'panel__body row-between row-wrap stack-3' },
        h('div', { class: 'stack-1' },
          h('div', { class: 'row-2 row-wrap' }, h('b', { class: 't-secondary t-strong', text: app.roomName }), badge(app.status, { tone: applicationTone(app.status) })),
          h('p', { class: 't-caption', text: `${app.start} → ${app.end}` }),
          h('p', { class: 't-caption t-muted', text: app.purpose }),
          app.rejectReason ? h('p', { class: 't-caption', text: `不通过理由：${app.rejectReason}` }) : null),
        cancellable ? button({ label: '取消申请', variant: 'ghost', size: 'sm', onClick: () => cancelApplication(app) }) : null));
  }

  function openBooking(room) {
    if (signal.aborted || activeDrawer || !room.enabled) return;
    let lastRequest;
    if (!isSignedIn()) { notify.warning('需要登录', '借用申请需要先登录活动平台。'); return; }
    const min = beijingMinute();
    const startField = field({ label: '开始时间', name: 'start', type: 'datetime-local', required: true, min, hint: '请按北京时间填写，精确到分钟。' });
    const endField = field({ label: '结束时间', name: 'end', type: 'datetime-local', required: true, min });
    const purposeField = field({ label: '用途', name: 'purpose', required: true, maxlength: 200, placeholder: '例如：新生急救培训' });
    const noteField = field({ label: '备注（选填）', name: 'note', multiline: true, maxlength: 500, rows: 3, hint: '可补充活动规模、需要协调的设备等。' });
    const errorSlot = h('div', { role: 'alert' });
    const submitButton = button({ label: '提交申请', variant: 'primary', iconName: 'check', onClick: () => submit() });

    const drawer = openDrawer({
      onClose: () => { activeDrawer = null; },
      eyebrow: '场地借用申请', title: room.name, description: `${room.location} · 容量 ${room.capacity} 人`,
      body: [
        notice('提交后由管理员审批。同一场地同一时段只能有一场有效申请。', { tone: 'info' }),
        h('div', { class: 'formgrid' }, startField, endField),
        purposeField,
        noteField,
        errorSlot,
      ],
      footer: [h('span', { class: 'spacer' }), button({ label: '取消', variant: 'ghost', onClick: () => drawer.close() }), submitButton],
    });

    activeDrawer = drawer;

    async function submit() {
      if (activeDrawer !== drawer || submitButton.disabled) return;
      clear(errorSlot);
      for (const f of [startField, endField, purposeField]) f.setError(null);
      const start = localToStamp(startField.control.value);
      const end = localToStamp(endField.control.value);
      const body = { start, end, purpose: purposeField.control.value.trim(), note: noteField.control.value.trim() };
      const snapshot = JSON.stringify(body);
      let invalid = null;
      if (!startField.control.value) { startField.setError('请选择开始时间'); invalid = invalid || startField; }
      else if (lastRequest?.snapshot !== snapshot && startField.control.value < beijingMinute()) {
        startField.setError('不能申请已经开始的时段'); invalid = startField;
      }
      if (!endField.control.value) { endField.setError('请选择结束时间'); invalid = invalid || endField; }
      else if (start && end && end <= start) { endField.setError('结束时间必须晚于开始时间'); invalid = invalid || endField; }
      else if (start && room.openTime && room.closeTime &&
        (start.slice(0, 10) !== end.slice(0, 10) || start.slice(11) < room.openTime || end.slice(11) > room.closeTime)) {
        endField.setError('请在同一天的可借时段（' + room.openTime + '–' + room.closeTime + '）内申请'); invalid = invalid || endField;
      }
      if (!body.purpose) { purposeField.setError('请填写用途'); invalid = invalid || purposeField; }
      if (invalid) { shake(invalid); invalid.control.focus(); return; }
      try {
        // An uncertain write must be retried with the same receipt, even if the clock has moved on.
        if (lastRequest?.snapshot !== snapshot) {
          lastRequest = { snapshot, requestId: crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-') };
        }
        const payload = await runWithLoading(submitButton, () => publicApi.venueApply(room.id, { ...body, requestId: lastRequest.requestId }, { signal }));
        if (signal.aborted) return;
        notify.success('申请已提交', payload.message);
        drawer.close();
        await loadRooms();
      } catch (error) {
        if (activeDrawer !== drawer || redirectIfAuthError(error)) return;
        errorSlot.replaceChildren(notice(error.message || '申请未提交，请重试。', { tone: 'error' }));
        errorSlot.scrollIntoView({ block: 'nearest' });
      }
    }
  }

  async function cancelApplication(app) {
    const ok = await confirmAction({
      title: '取消借用申请', tone: 'warning', confirmLabel: '确认取消',
      description: `确定取消 ${app.roomName} 在 ${app.start} 至 ${app.end} 的借用申请吗？`,
    });
    if (!ok || signal.aborted) return;
    try {
      const payload = await publicApi.venueCancel(app.id, { signal });
      if (signal.aborted) return;
      notify.success('已取消', payload.message);
      await loadRooms();
    } catch (error) {
      if (signal.aborted || redirectIfAuthError(error)) return;
      reportError(error, '取消失败');
    }
  }

  function showPlaceholder() {
    content.replaceChildren(h('div', { class: 'panel panel--raised' },
      h('div', { class: 'panel__body stack-4' },
        emptyState({ iconName: 'door', title: '活动室预约功能建设中', description: '场地清单、可借时段与预约登记正在整理中，稍后开放。' }),
        notice('如需使用活动室，可先联系红十字会管理员线下登记。', { tone: 'info', title: '临时安排' }))));
  }

  let revision = 0;
  async function loadRooms() {
    const current = ++revision;
    content.replaceChildren(skeletonRows(3));
    try {
      const data = await publicApi.venueRooms({ signal });
      if (signal.aborted || current !== revision) return;
      if (!Array.isArray(data?.rooms)) { showPlaceholder(); return; }
      const rooms = data.rooms.filter(room => room.enabled);
      mineSlot.replaceChildren(skeletonRows(2));
      content.replaceChildren(
        h('section', { class: 'stack-3' }, h('h2', { class: 't-h2', text: '可选场地' }),
          rooms.length ? rooms.map(roomCard) : emptyState({ iconName: 'door', title: '暂无可借用场地', description: '场地清单尚未录入，请联系物资管理员。' })),
        h('section', { class: 'stack-3' }, h('h2', { class: 't-h2', text: '我的借用申请' }), mineSlot),
      );
      loadMine(current);
    } catch (error) {
      if (signal.aborted || current !== revision) return;
      if (error.status === 404 || error.code === 'venue_not_ready') { showPlaceholder(); return; }
      content.replaceChildren(errorState({ title: '场地清单加载失败', error, onRetry: loadRooms }));
    }
  }

  async function loadMine(current) {
    if (!isSignedIn()) {
      mineSlot.replaceChildren(loginRequiredPanel({ what: '场地借用申请', hint: '登录后可查看自己的借用申请与审批进度。' }));
      return;
    }
    try {
      const { applications } = await publicApi.venueMyApplications({ signal });
      if (signal.aborted || current !== revision) return;
      mineSlot.replaceChildren(...applications.map(applicationRow));
      if (!applications.length) mineSlot.append(emptyState({ iconName: 'clock', title: '还没有借用申请', description: '选择上方场地并提交申请后，会显示在这里。' }));
    } catch (error) {
      if (signal.aborted || current !== revision) return;
      mineSlot.replaceChildren(errorState({ title: '申请记录加载失败', error, onRetry: () => loadMine(current) }));
    }
  }

  const node = h('div', { class: 'view' },
    h('div', { class: 'formpage' }, materialServices('venue'),
      h('header', { class: 'stack-3' },
        h('a', { class: 't-caption t-muted row-2', href: '/materials' }, icon('chevronLeft', 'ico ico--sm'), h('span', { text: '返回物资广场' })),
        h('p', { class: 't-label', text: '物资广场 · 场地' }),
        h('h1', { class: 't-h1', text: '场地借用' }),
        h('p', { class: 't-prose', text: '借用校内活动室，用于培训、会议与小型活动。' }),
      ),
      content,
    ),
  );

  const unsubscribe = onSessionChange(({ user }) => {
    if (user?.username !== owner?.username || user?.localPreview !== owner?.localPreview) {
      dispose();
      content.replaceChildren(notice('登录状态已变更，请重新打开场地借用页面。', { tone: 'info' }));
    }
  });
  function dispose() {
    unsubscribe();
    controller.abort();
    activeDrawer?.close();
  }

  if (owner?.localPreview) showPlaceholder();
  else loadRooms();
  return { title: '场地借用', node, dispose };
}
