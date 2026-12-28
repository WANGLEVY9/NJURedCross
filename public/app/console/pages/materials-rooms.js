import { h, clear } from '../../core/dom.js';
import { consoleApi, getSessionState, hasPermission, onSessionChange } from '../../core/api.js';
import { openDrawer, requestText, confirmAction } from '../../ui/overlay.js';
import { asyncRegion, recordTable, region, reloadAction } from '../lib.js';
import { pageHead, badge, button, field, notice, emptyState, runWithLoading, definitionList, segmented } from '../../ui/primitives.js';
import { notify, reportError } from '../../core/toast.js';
import { materialServices } from '../../shared/material-services.js';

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
  let appStatusFilter = '';
  let activeDrawer, roomsTable, applicationsTable;

  function placeholder() {
    return h('section', { class: 'panel material-venue-placeholder' },
      emptyState({ iconName: 'door', title: '活动室预约功能建设中', description: '场地清单、可借时段与预约登记正在整理中，稍后开放。' }));
  }

  const roomsRegion = asyncRegion({
    lazy: true,
    errorTitle: '场地清单加载失败',
    load: async () => {
      try {
        return await consoleApi.venues.workspace({ signal });
      } catch (error) {
        if (error.status === 404 || error.code === 'venue_not_ready') return null;
        throw error;
      }
    },
    render: data => {
      if (signal.aborted) return null;
      roomsTable?.dispose();
      applicationsTable?.dispose();
      if (!Array.isArray(data?.rooms)) return placeholder();
      if (!Array.isArray(data.applications)) throw new Error('场地申请数据不完整，请刷新重试。');
      roomsTable = renderRooms(data.rooms);
      return workspace(data);
    },
  });

  function reloadAll() {
    roomsRegion.reload();
  }

  function renderRooms(rooms) {
    return recordTable({
      searchPlaceholder: '搜索场地名称或地点',
      searchKeys: ['name', 'location'],
      columns: [
        { key: 'name', label: '场地名称', strong: true },
        { key: 'location', label: '地点' },
        { key: 'capacity', label: '容量', align: 'right', render: row => h('span', { text: `${row.capacity} 人` }) },
        { key: 'openTime', label: '可借时段', render: row => h('span', { text: row.openTime && row.closeTime ? `${row.openTime}–${row.closeTime}` : '全天' }) },
        { key: 'status', label: '状态', sortable: false, render: row => row.enabled ? badge('启用', { tone: 'success' }) : badge('停用', { tone: 'warning' }) },
        { key: 'activeBookings', label: '占用中', align: 'right', render: row => h('span', { text: `${row.activeBookings} 场` }) },
      ],
      rows: rooms,
      getKey: row => row.id,
      empty: emptyState({ iconName: 'door', title: '还没有场地', description: '点击「新增场地」录入第一个可借用的活动室。' }),
      onRowClick: row => openRoomDrawer(row),
    });
  }

  function renderApplications(applications) {
    return recordTable({
      searchPlaceholder: '搜索申请人、场地或用途',
      searchKeys: ['applicant', 'roomName', 'purpose'],
      columns: [
        { key: 'roomName', label: '场地', strong: true },
        { key: 'applicant', label: '申请人' },
        { key: 'start', label: '时段', render: row => h('span', { text: `${row.start} → ${row.end}` }) },
        { key: 'purpose', label: '用途' },
        { key: 'status', label: '状态', sortable: false, render: row => badge(row.status, { tone: applicationTone(row.status) }) },
        { key: 'submittedAt', label: '提交时间' },
      ],
      rows: applications,
      getKey: row => row.id,
      empty: emptyState({ iconName: 'calendar', title: '还没有借用申请', description: '公众端提交的场地借用申请会出现在这里。' }),
      onRowClick: row => openReviewDrawer(row),
    });
  }

  function renderCalendar(data) {
    const bookings = data.bookings.filter(booking => !booking.ended);
    const byRoom = new Map();
    for (const booking of bookings) {
      const key = booking.roomId || booking.roomName;
      if (!byRoom.has(key)) byRoom.set(key, []);
      byRoom.get(key).push(booking);
    }
    return h('div', { class: 'stack-4' },
      notice(data.integration?.note || '占用日历仅在本平台内维护。', { tone: 'info', title: '第三方对接待接入' }),
      ...(bookings.length
        ? [...byRoom.values()].map(items => h('div', { class: 'panel' },
            h('div', { class: 'panel__body stack-2' },
              h('div', { class: 'row-2 row-wrap' }, h('b', { class: 't-secondary t-strong', text: items[0].roomName }), badge(`${items.length} 场`, { tone: 'neutral' })),
              ...items.map(booking => h('div', { class: 'queue__row' },
                h('span', { class: 'queue__rail' }),
                h('div', { class: 'queue__body stack-1' },
                  h('p', { class: 't-caption', text: `${booking.start} → ${booking.end}` })),
                badge(booking.status, { tone: applicationTone(booking.status) }))),
            )))
        : [emptyState({ iconName: 'calendar', title: '暂无占用', description: '审批通过或待审批的申请会显示在这里。' })]),
    );
  }

  function roomFormFields(room) {
    const nameField = field({ label: '场地名称', name: 'name', required: true, maxlength: 120, value: room?.name || '', placeholder: '例如：校红会会议室' });
    const locationField = field({ label: '地点', name: 'location', maxlength: 200, value: room?.location || '', placeholder: '例如：大学生活动中心 305' });
    const openField = field({ label: '可借开始时间', name: 'openTime', type: 'time', value: room?.openTime || '', hint: '北京时间。两项均留空表示全天可借。' });
    const closeField = field({ label: '可借结束时间', name: 'closeTime', type: 'time', value: room?.closeTime || '', hint: '与开始时间同时填写或同时留空。' });
    const capacityField = field({ label: '容量', name: 'capacity', type: 'number', min: 0, step: 1, value: room ? String(room.capacity ?? 0) : '0' });
    const noteField = field({ label: '备注（选填）', name: 'note', multiline: true, maxlength: 500, rows: 3, value: room?.note || '' });
    const statusField = room ? field({ label: '状态', name: 'status', options: [{ value: '启用', label: '启用' }, { value: '停用', label: '停用' }], value: room.enabled ? '启用' : '停用' }) : null;
    return { nameField, locationField, openField, closeField, capacityField, noteField, statusField };
  }

  function openRoomDrawer(room) {
    if (signal.aborted || activeDrawer) return;
    let lastRequest;
    const errorSlot = h('div', { role: 'alert' });
    const submitButton = button({ label: room ? '保存场地' : '创建场地', variant: 'primary', iconName: 'check', onClick: () => submit() });
    const fields = roomFormFields(room);
    const body = [
      notice(room ? '容量、地点和备注会展示给申请人。' : '创建后即可被公众端申请借用。', { tone: 'info' }),
      h('div', { class: 'formgrid' }, fields.nameField, fields.locationField),
      h('div', { class: 'formgrid' }, fields.openField, fields.closeField),
      h('div', { class: 'formgrid' }, fields.capacityField, fields.statusField),
      fields.noteField,
      errorSlot,
    ].filter(Boolean);
    const drawer = openDrawer({
      onClose: () => { activeDrawer = null; },
      eyebrow: '场地管理', title: room ? room.name : '新增场地', width: 520,
      body,
      footer: [h('span', { class: 'spacer' }), button({ label: '取消', variant: 'ghost', onClick: () => drawer.close() }), submitButton],
    });

    activeDrawer = drawer;

    async function submit() {
      if (activeDrawer !== drawer || submitButton.disabled) return;
      clear(errorSlot);
      for (const f of Object.values(fields)) if (f) f.setError?.(null);
      const name = fields.nameField.control.value.trim();
      const openTime = fields.openField.control.value.trim();
      const closeTime = fields.closeField.control.value.trim();
      const capacity = Number(fields.capacityField.control.value);
      if (!name) { fields.nameField.setError('请填写场地名称'); fields.nameField.control.focus(); return; }
      if ((openTime || closeTime) && !(openTime && closeTime && openTime < closeTime)) {
        fields.openField.setError('可借时段需同时填写开始与结束，且开始早于结束'); fields.openField.control.focus(); return;
      }
      if (!Number.isSafeInteger(capacity) || capacity < 0) { fields.capacityField.setError('容量应为非负整数'); fields.capacityField.control.focus(); return; }
      const payload = {
        name, location: fields.locationField.control.value.trim(),
        openTime, closeTime, capacity,
        note: fields.noteField.control.value.trim(),
      };
      try {
        if (room) payload.status = fields.statusField.control.value;
        else {
          // An uncertain write must be retried with the same receipt.
          const snapshot = JSON.stringify(payload);
          if (lastRequest?.snapshot !== snapshot) {
            lastRequest = { snapshot, requestId: crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-') };
          }
          payload.requestId = lastRequest.requestId;
        }
        const result = room
          ? await runWithLoading(submitButton, () => consoleApi.venues.updateRoom(room.id, payload, { signal }))
          : await runWithLoading(submitButton, () => consoleApi.venues.createRoom(payload, { signal }));
        if (signal.aborted) return;
        notify.success(room ? '场地已更新' : '场地已创建', result.message);
        drawer.close();
        reloadAll();
      } catch (error) {
        if (activeDrawer !== drawer) return;
        errorSlot.replaceChildren(notice(error.message || '保存失败，请重试。', { tone: 'error' }));
        errorSlot.scrollIntoView({ block: 'nearest' });
      }
    }
  }

  function openReviewDrawer(app) {
    if (signal.aborted || activeDrawer) return;
    let saving = false;
    const body = h('div', { class: 'stack-4' },
      definitionList([
        ['申请人', app.applicant],
        ['场地', app.roomName],
        ['时段', `${app.start} → ${app.end}`],
        ['用途', app.purpose],
        ['状态', app.status],
        ['提交时间', app.submittedAt],
        app.reviewer ? ['审批人', app.reviewer] : null,
        app.reviewedAt ? ['审批时间', app.reviewedAt] : null,
        app.rejectReason ? ['不通过理由', app.rejectReason] : null,
        app.note ? ['备注', app.note] : null,
      ]),
      actions(app),
    );
    const drawer = openDrawer({
      onClose: () => { activeDrawer = null; },
      eyebrow: '借用申请审批', title: app.roomName, width: 500,
      body,
      footer: [h('span', { class: 'spacer' }), button({ label: '关闭', variant: 'ghost', onClick: () => drawer.close() })],
    });

    activeDrawer = drawer;

    function actions(current) {
      const buttons = [];
      if (current.status === '待审批') {
        if (!current.ended) buttons.push(button({ label: '通过', variant: 'primary', iconName: 'check', onClick: () => approve(current) }));
        buttons.push(button({ label: '不通过', variant: 'danger', iconName: 'close', onClick: () => reject(current) }));
      }
      if (current.status === '审批通过') {
        buttons.push(button({ label: '取消申请', variant: 'ghost', iconName: 'close', onClick: () => cancel(current) }));
      }
      if (!buttons.length) return notice('该申请已处理完成。', { tone: 'neutral' });
      if (current.ended) buttons.push(notice('借用时段已结束。', { tone: 'info' }));
      return h('div', { class: 'row-3 row-wrap' }, ...buttons);
    }

    async function approve(current) {
      const ok = await confirmAction({
        title: '通过借用申请', confirmLabel: '确认通过',
        description: `确认通过 ${current.roomName} 在 ${current.start} 至 ${current.end} 的申请？通过后该时段进入占用日历。`,
      });
      if (ok) await save(() => consoleApi.venues.review(current.id, { approve: true }, { signal }), '已通过');
    }

    async function reject(current) {
      const reason = await requestText({ title: '填写不通过理由', label: '不通过理由', required: true, maxLength: 200 });
      if (reason) await save(() => consoleApi.venues.review(current.id, { approve: false, reason }, { signal }), '已拒绝');
    }

    async function cancel(current) {
      const ok = await confirmAction({ title: '取消借用申请', tone: 'warning', confirmLabel: '确认取消', description: '取消后该时段释放，可重新申请。' });
      if (ok) await save(() => consoleApi.venues.cancel(current.id, { signal }), '已取消');
    }

    async function save(write, title) {
      if (activeDrawer !== drawer || saving) return;
      saving = true;
      try {
        const payload = await write();
        if (signal.aborted) return;
        notify.success(title, payload.message);
        drawer.close();
        reloadAll();
      } catch (error) {
        if (activeDrawer === drawer) reportError(error, '申请处理未完成');
      } finally {
        saving = false;
      }
    }
  }

  function workspace(data) {
    const appsRegion = h('div', { class: 'region' });
    const renderStatus = () => {
      const rows = data.applications.filter(row => !appStatusFilter || row.status === appStatusFilter);
      applicationsTable = renderApplications(rows);
      appsRegion.replaceChildren(applicationsTable);
    };
    renderStatus();
    const bookings = data.applications.filter(row => row.occupying).sort((a, b) => a.start.localeCompare(b.start));
    const statusFilter = segmented({
      items: [
        { value: '', label: '全部' }, { value: '待审批', label: '待审批' }, { value: '审批通过', label: '已通过' },
        { value: '审批不通过', label: '已拒绝' }, { value: '已取消', label: '已取消' },
      ],
      value: appStatusFilter, role: 'radiogroup', ariaLabel: '申请状态筛选',
      onChange: value => {
        appStatusFilter = value;
        statusFilter.setValue(value);
        applicationsTable?.dispose();
        renderStatus();
      },
    });
    return h('div', { class: 'stack-8' },
      materialServices('venue', { console: true }),
      region({
        label: '场地管理', title: '场地清单', description: '维护可借用的活动室、可借时段与容量。',
        actions: [reloadAction(roomsRegion), button({ label: '新增场地', variant: 'primary', size: 'sm', iconName: 'plus', onClick: () => openRoomDrawer(null) })],
        body: roomsTable,
      }),
      region({
        label: '借用申请', title: '申请审批', description: '审批公众端提交的场地借用申请，冲突会在审批时再次校验。',
        actions: [statusFilter, reloadAction(roomsRegion)],
        body: appsRegion,
      }),
      region({ label: '占用日历', title: '占用安排', description: '有效申请（待审批 / 已通过）按场地与时段展示。', actions: [reloadAction(roomsRegion)], body: renderCalendar({ ...data, bookings }) }),
    );
  }

  const node = h('div', { class: 'view wspad wspad--wide' },
    pageHead({ label: '物资服务', title: '场地借用', description: '管理校内活动室借用与预约安排。' }),
    roomsRegion,
  );
  const unsubscribe = onSessionChange(({ user }) => {
    if (user?.username !== owner?.username || user?.localPreview !== owner?.localPreview || !hasPermission('materials')) {
      dispose();
      node.replaceChildren(notice('登录状态已变更，请重新打开场地借用页面。', { tone: 'info' }));
    }
  });
  function dispose() {
    unsubscribe();
    controller.abort();
    activeDrawer?.close();
    applicationsTable?.dispose();
    roomsTable?.dispose();
  }

  if (owner?.localPreview || !hasPermission('materials')) roomsRegion.append(placeholder());
  else roomsRegion.ensureLoaded();
  return { title: '场地借用', crumb: '场地借用', node, dispose };
}
