import {scheduledSession} from '../../shared/schedule-board-layout.js';
import {prepareAttendancePhoto} from '../../portal/attendance-photo.js';
import {generatedBlood as nativeGeneratedBlood,bloodWeekArchived} from '../../shared/blood-lifecycle.js';
import {bloodPhaseBoard} from './blood-phase-board.js';
import { h, clear } from '../../core/dom.js';
import { request } from '../../core/api.js';
import { notify, reportError } from '../../core/toast.js';
import { openDrawer, confirmAction } from '../../ui/overlay.js';
import { button, badge, field, checkbox as checkControl, notice, emptyState, definitionList } from '../../ui/primitives.js';
import { serviceStatus, matchesServiceFilter, attendanceBlockReason, serviceSession, matchesServiceContext } from './activity-service-state.js';
import { hoursWorkspace } from './hours-workspace.js';
import { hoursFields, entryValues } from './hours-fields.js';
import { bulkHoursFields } from './bulk-hours-fields.js';
import { attendanceEvidenceState } from './attendance-evidence-state.js';
import { createPositionLabels } from '../../shared/position-labels.js';
import { serviceRecords } from './service-records.js';
import { searchField } from '../../ui/search-field.js';
import {hoursLocked,hoursReadiness,supportsHoursSubmission} from '../../shared/hours-submission.js';

const generatedBlood=event=>nativeGeneratedBlood(event)||scheduledSession(event)||(()=>{try{return JSON.parse(event?.['报名页配置']||'{}').special?.type==='province-service';}catch{return false;}})();
const root = '/api/volunteer/workflow';
const tone = row => ['已批准', '已入账'].includes(row?.['状态']) ? 'success' : 'warning';

export function serviceWorkspace({ event, events = [event], registrations, ledger, kind, actor, superAdmin, state, onSaved, onNavigate, bloodBoard }) {
  if (kind === 'hours') return hoursWorkspace({ event, actor, superAdmin, state, onSaved, onNavigate, bloodBoard });
  state.drafts ||= new Map();
  state.selected ||= new Set();
  state.search ||= '';
  let members = new Map();
  state.filter ||= bloodBoard?'all':'todo';
  state.registrationStatus ??= 'ready';
  const positionLabels = createPositionLabels({ event, events, registrations });
  if(bloodBoard){state.sort='time';state.sortDirection='asc';state.position='';state.session='';}
  state.sort ||= 'time';
  state.sortDirection ||= 'asc';
  const node = h('section', { class: 'service-workspace field-attendance stack-4', 'aria-label': '签到核验与时长录入' });
  if (bloodBoard) node.classList.add('blood-attendance-workspace');
  const content = h('div', { class: 'service-content' });
  const feedback = h('div', { 'aria-live': 'polite' });
  const memberFeedback = h('div', { 'aria-live': 'polite' });
  const submitted = new Set();
  let busy = false, selectedText, primary, selectAll, selectVisible, clearSelection, bulkEdit, visible = [];
  const attendanceDetails = new Map();
  function loadAttendanceDetail(registration) {
    const id = registration._id;
    if (!attendanceDetails.has(id)) attendanceDetails.set(id,
      request(`${root}/registrations/${encodeURIComponent(id)}/attendance-detail`).catch(error => { attendanceDetails.delete(id); throw error; }));
    return attendanceDetails.get(id);
  }
  function renderEvidence(registration) {
    const evidence = attendanceEvidenceState(registration, undefined, sessionFor(registration).blood);
    const signedIn = registration['签到照片ID'] || registration['签到行ID'] || registration['报名状态'] === '已签到';
    // Without detail data, legacy/offline evidence cannot be ruled out from the row projection.
    const label = signedIn ? evidence.label : bloodBoard ? '未签到（可核对原表）' : '待核对签到记录';
    return h('div', { class: 'service-evidence-summary stack-1' }, h('span', {
      class: label.startsWith('未签到') ? 'service-evidence-missing' : '', text: label,
    }), h('div', { class: 'service-evidence-actions' }, bloodBoard ? reminderButton(registration) : null, button({ label: '查看签到记录', variant: 'secondary', size: 'sm', onClick: () => showAttendance(registration) })));
  }
  const reminding = new Set();
  function reminderButton(registration) {
    const control = button({ label: '提醒签到', variant: 'secondary', size: 'sm', iconName: 'bell', title: '向该同学发送签到提醒邮件', onClick: async () => {
      if (reminding.has(registration._id)) return;
      reminding.add(registration._id); control.disabled = true; control.querySelector('span').textContent = '正在提醒…';
      try {
        const actual = events.find(item => item['活动ID'] === registration['活动ID']) || event;
        const result = await request(`${root}/events/${encodeURIComponent(actual._id)}/attendance-reminder`, { method: 'POST', body: { registrationId: registration._id } });
        notify[result.status === 'checked_in' ? 'warning' : 'success'](result.message);
        await onSaved();
      } catch (error) { reportError(error, '签到提醒未完成，请核对发送结果后再试'); }
      finally { reminding.delete(registration._id); control.disabled = false; control.querySelector('span').textContent = '提醒签到'; }
    } });
    control.classList.add('service-reminder-button');
    control.disabled = reminding.has(registration._id);
    return control;
  }
  node.hasUnsaved = () => [...state.drafts.values()].some(value => value.dirty);
  node.isSaving = () => busy;
  node.discard = () => state.drafts.clear();
  node.focusWorkspace = () => node.scrollIntoView({ block: 'start' });
  const ledgerByRegistration = new Map(ledger.map(row => [row['报名行ID'], row]));
  const ownLedger = registration => ledgerByRegistration.get(registration._id);
  const locked=hoursLocked(event)||event['状态']==='已结束'&&supportsHoursSubmission(event);
  const blockReason=(registration,entry)=>event.bloodAbsences?.[registration._id]?'已登记未到场，核对后可取消标记。':locked?'整份时长表已提交或活动已结束，当前只读。':event.hoursSubmission?.absences?.[registration._id]?'已标记缺席，请先取消缺席。':attendanceBlockReason(registration,entry,sessionFor(registration).blood,{draft:!!event.hoursSubmission&&!locked});
  const sessionFor = registration => serviceSession(registration, events, event);
  const positionOf = registration => positionLabels.labelFor(registration);
  function eligible(registration,manual=true) {
    const actual=events.find(e=>e['活动ID']===registration['活动ID'])||event;
    if(scheduledSession(actual)){const c=JSON.parse(actual['报名页配置']||'{}');if(c.bloodWeekArchive||Date.now()<Date.parse(c.ordinary?.start))return false;}
    const reason=blockReason(registration,ownLedger(registration));
    return !submitted.has(registration._id) && (!reason || manual&&(generatedBlood(events.find(e=>e['活动ID']===registration['活动ID'])||event)||scheduledSession(events.find(e=>e['活动ID']===registration['活动ID'])||event))&&reason==='等待参与者提交签到照片。');
  }
  function memberLabel(member) {
    if (member?.center === '主席团 / 指导组') return '主席团成员';
    if (member?.center === '苏州') return '苏州分部';
    if (['生命中心', '博爱中心', '综事中心'].includes(member?.center)) return member.center;
    return !member || member.membership === 'unknown' ? '待确认' : '志愿者';
  }
  function draft(registration) {
    const entry = ownLedger(registration), key = registration._id;
    const version = entry?.['核对摘要'] || entry?.['状态'] || '';
    if (!state.drafts.has(key) || state.drafts.get(key).version !== version) {
      const session = events.find(row => row['活动ID'] === registration['活动ID']) || event;
      state.drafts.set(key, { version, ...entryValues(entry, registration, session), expectedDigest: entry?.['核对摘要'] });
    }
    return state.drafts.get(key);
  }
  function failurePanel(result) {
    clear(feedback);
    if (result?.succeeded && !result.failed) feedback.append(notice(`${result.succeeded} 人已核验并保存时长；${supportsHoursSubmission(event)?'全部处理后提交整份时长表。':'本批可直接进入时长审核，其他人员仍可继续报名审核和录入。'}`, { tone: 'success' }));
    if (result?.failed) feedback.append(notice(`已完成 ${result.succeeded} 人，${result.failed} 人需要处理；未完成记录可能已核验签到，请按原因核对时长状态。`, { tone: 'warning' }),
      h('ul', { class: 'service-failures' }, ...result.results.filter(row => !row.ok).map(row => {
        const registration = registrations.find(r => r._id === row.id);
        const entry = ledger.find(l => l._id === row.id);
        return h('li', { text: `${registration?.['姓名'] || entry?.['姓名'] || '所选记录'}：${row.message}` });
      })));
  }
  function updateSelection() {
    content.querySelector('.service-mobile-records')?.syncSelection(busy);
    for (const input of content.querySelectorAll('input[data-service-selection]')) input.checked = state.selected.has(input.dataset.serviceSelection);
    const selectable = visible.filter(item => item.enabled);
    if (selectAll) {
      selectAll.checked = selectable.length > 0 && selectable.every(item => state.selected.has(item.id));
      selectAll.indeterminate = selectable.some(item => state.selected.has(item.id)) && !selectAll.checked;
      selectAll.disabled = busy || !selectable.length;
    }
    if (selectedText) selectedText.textContent = `筛选结果 ${visible.length} 条 · 可核验 ${selectable.length} 条 · 已选 ${state.selected.size} 条`;
    if (selectVisible) {selectVisible.disabled = busy || !selectable.length;selectVisible.hidden=bloodBoard?.view==='board'&&!state.boardSelecting;}
    if (clearSelection) { clearSelection.disabled = busy || !state.selected.size; clearSelection.hidden = !state.selected.size; }
    if (bulkEdit) { bulkEdit.disabled = busy || !state.selected.size; bulkEdit.hidden = !state.selected.size; }
    if (primary) { primary.hidden = bloodBoard?.view==='board'?!state.boardSelecting:!state.selected.size; primary.disabled = busy || !state.selected.size; primary.textContent = busy ? '正在处理…' : bloodBoard?`初审通过所选（${state.selected.size}人）`:'确认签到并录入'; }
  }
  function checkbox(id, enabled, name) {
    if (!enabled) return h('span', { class: 't-caption', text: '—' });
    const input = h('input', { type: 'checkbox', data: { serviceSelection: id }, disabled: !enabled || busy, 'aria-label': `选择${name}的签到记录`, on: { change: () => {
      if (input.checked) state.selected.add(id); else state.selected.delete(id);
      input.closest('tr')?.classList.toggle('is-selected', input.checked); updateSelection();
    } } });
    input.checked = state.selected.has(id);
    return input;
  }
  function numberInput(registration, key, label, enabled) {
    const value = draft(registration);
    if (!enabled) return h('span', { text: value[key] });
    return h('input', { class: 'input service-hour-input', type: 'number', min: '0', step: 'any',
      value: value[key], disabled: !enabled || busy, 'aria-label': `${registration['姓名']} ${label}`, on: { input: e => { value[key] = e.target.value; value.dirty = true; } } });
  }
  function cell(label, value, className = '') { return h('td', { 'data-label': label, class: className }, value); }
  function sorted(rows) {
    const direction = state.sortDirection === 'desc' ? -1 : 1;
    return [...rows].sort((a, b) => direction * (state.sort === 'name' ? a['姓名'].localeCompare(b['姓名'], 'zh-CN')
      : state.sort === 'id' ? a['学号'].localeCompare(b['学号']) : String(a['创建时间'] || '').localeCompare(String(b['创建时间'] || ''))));
  }
  function matches(registration, entry) {
    const query = state.search.trim().toLowerCase();
    const member = members.get(registration._id);
    const text = `${registration['姓名']} ${registration['学号']} ${registration['岗位'] || ''} ${positionOf(registration)} ${member?.department || ''}`.toLowerCase();
    const matchesWork = matchesServiceFilter(state.filter, entry, false, { returnedSheet: event.hoursSubmission?.phase === 'returned' });
    const processed = registration['请假状态'] === '已批准' || event.hoursSubmission?.absences?.[registration._id]||event.bloodAbsences?.[registration._id];
    return (!query || text.includes(query)) && matchesWork && (state.filter !== 'todo' || !processed) && matchesServiceContext(state, sessionFor(registration), registration);
  }
  function tableHead(columns) {
    if (!visible.some(row => row.enabled)) { selectAll = null; return h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: '—' }), ...columns.map(text => h('th', { scope: 'col', text })))); }
    selectAll = h('input', { type: 'checkbox', 'aria-label': '选择当前筛选结果', on: { change: () => {
      for (const item of visible.filter(row => row.enabled)) { if (selectAll.checked) state.selected.add(item.id); else state.selected.delete(item.id); }
      renderTable();
    } } });
    return h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, selectAll), ...columns.map(text => h('th', { scope: 'col', text }))));
  }
  function renderTable() {
    const previousScroll = content.querySelector('.service-table-scroll');
    const scrollLeft = previousScroll?.scrollLeft || 0, scrollTop = previousScroll?.scrollTop || 0;
    clear(content); visible = [];
    const rows = sorted(registrations).filter(r => matches(r, ownLedger(r)));
    const currentIds = new Set(rows.filter(row=>eligible(row)).map(r => r._id));
    for (const id of state.selected) if (!currentIds.has(id)) state.selected.delete(id);
    if (!rows.length && bloodBoard?.view!=='board') { content.append(emptyState({ title: '当前没有符合条件的记录', description: '已提交记录请到「时长录入与导出」复核，也可调整筛选查看。' })); updateSelection(); return; }
    if(bloodBoard?.view==='board'){
      visible=rows.map(r=>({id:r._id,enabled:eligible(r)}));
      content.append(bloodPhaseBoard({scrollState:state,events:bloodBoard.events,phase:'签到审核',toolsHost:boardTools,batchMode:!!state.boardSelecting,onBatchMode:value=>{state.boardSelecting=value;state.selected.clear();renderTable();},rows:rows.map(r=>({id:r._id,name:r['姓名'],studentId:r['学号'],activityId:r['活动ID'],registration:r})),selected:state.selected,enabled:r=>eligible(r.registration),label:r=>event.bloodAbsences?.[r.id]?'未到场':ownLedger(r.registration)?.['状态']==='待批准'?'审核中':['已批准','已入账'].includes(ownLedger(r.registration)?.['状态'])?'终审通过，待导出':serviceStatus(ownLedger(r.registration),false,r.registration,sessionFor(r.registration).blood),onOpen:r=>showAttendance(r.registration),onSelect:(id,checked)=>{if(checked)state.selected.add(id);else state.selected.delete(id);renderTable();}}));updateSelection();return;
    }
    const columns = ['姓名', '场次 / 岗位', '学号', '签到依据', '服务时长', '培训时长', '交通时长', '志愿者工作内容', '状态', '操作'];
    const tbody = h('tbody');
    for (const registration of rows) {
      const entry = ownLedger(registration), enabled = eligible(registration), id = registration._id;
      visible.push({ id, enabled });
      const row = h('tr', { data: { registrationId: id }, class: state.selected.has(id) ? 'is-selected' : '' }, cell('选择', checkbox(id, enabled, registration['姓名']), 'service-select-cell'));
        const value = draft(registration);
        const evidence = renderEvidence(registration);
        const edit = enabled ? button({ label: generatedBlood(events.find(e=>e['活动ID']===registration['活动ID'])||event)&&registration['报名状态']==='已确认'&&!registration['签到照片ID']?'核实到场与初审':'核验并录入', variant: 'secondary', size: 'sm', onClick: () => showAttendance(registration) }) : null;
        edit?.classList.add('service-edit-button');
        const session = sessionFor(registration);
        row.append(cell('姓名', h('strong', { text: registration['姓名'] }), 'service-name-cell'),
          cell('场次 / 岗位', h('div', { class: 'stack-1' }, h('span', { text: `${session.date} ${session.slot}` }), h('small', { text: session.location }), h('small', { title: session.position, text: positionLabels.labelFor(registration) })), 'service-session-cell'),
          cell('学号', h('span', { class: 'service-student-id', text: registration['学号'] })),
          cell('签到依据', evidence),
          cell('服务时长', numberInput(registration, 'serviceHours', '服务时长', enabled), 'service-hours-cell'),
          cell('培训时长', numberInput(registration, 'trainingHours', '培训时长', enabled), 'service-hours-cell'),
          cell('交通时长', numberInput(registration, 'travelHours', '交通时长', enabled), 'service-hours-cell'),
          cell('志愿者工作内容', enabled && !bloodBoard ? h('textarea', { class: 'input service-work-input', rows: 2, maxlength: 500, disabled: busy,
            'aria-label': `${registration['姓名']} 工作内容`, text: value.work, on: { input: e => { value.work = e.target.value; value.dirty = true; } } }) : h('span', { text: value.work })),
          cell('状态', h('div', { class: 'stack-2' }, badge(event.bloodAbsences?.[id]?'未到场':event.hoursSubmission?.absences?.[id]?'缺席':entry?.['状态']==='待批准'&&!locked?'已录入，待整表提交':serviceStatus(entry, false, registration, session.blood), { tone: tone(entry) }))),
          cell('操作', h('div', { class: 'service-attendance-actions stack-2' }, edit || h('div', { class: 'stack-2' }, h('small', { text: submitted.has(id) ? '已录入，请刷新查看最新记录' : blockReason(registration, entry) }), button({ label: eligible(registration,true)?'核实到场与初审':'查看签到详情', size: 'sm', onClick: () => showAttendance(registration) })))));
      tbody.append(row);
    }
    content.append(serviceRecords({ rows: rows.map(registration => ({ id: registration._id, registration,
      name: registration['姓名'], studentId: registration['学号'],
      context: `${sessionFor(registration).date} ${sessionFor(registration).slot} · ${positionOf(registration)}`,
      hours: draft(registration), status: event.bloodAbsences?.[registration._id]?'未到场':event.hoursSubmission?.absences?.[registration._id] ? '缺席' : ownLedger(registration)?.['状态'] === '待批准' && !locked ? '已录入，待整表提交' : serviceStatus(ownLedger(registration), false, registration, sessionFor(registration).blood), tone: tone(ownLedger(registration)),
      enabled: eligible(registration), action: eligible(registration)?(generatedBlood(events.find(e=>e['活动ID']===registration['活动ID'])||event)&&registration['报名状态']==='已确认'&&!registration['签到照片ID']?'核实到场与初审':'核验并录入'):'查看签到详情' })),
      selected: state.selected, busy, open: row => showAttendance(row.registration),
      onSelect: (id, checked) => { if (checked) state.selected.add(id); else state.selected.delete(id); updateSelection(); } }));
    content.append(h('div', { class: 'service-table-scroll service-desktop-records', tabindex: 0, 'aria-label': '签到核验表' },
      h('table', { class: 'service-table service-table--fit' }, h('caption', { class: 'sr-only', text: '签到及实际时长录入表' }), h('colgroup', {}, ...[3, 10, 17, 9, 11, 6, 6, 6, 13, 9, 10].map(width => h('col', { vars: { 'column-width': `${width}%` } }))), tableHead(columns), tbody)));
    const scroller = content.querySelector('.service-table-scroll'); if (scroller) { scroller.scrollLeft = scrollLeft; scroller.scrollTop = scrollTop; }
    updateSelection();
  }
  async function save() {
    if (busy) return;
    renderTable();
    if (!state.selected.size) { notify.warning('请先勾选名单'); return; }
    const items = [...state.selected].map(id => ({ id, hours: Object.fromEntries(Object.entries(draft(registrations.find(r => r._id === id))).filter(([key]) => !['version','dirty'].includes(key))) }));
    if (items.length > 200) { notify.warning('每次最多处理200条记录'); return; }
    const manualIds=new Set(items.filter(item=>{const r=registrations.find(r=>r._id===item.id);return generatedBlood(events.find(e=>e['活动ID']===r['活动ID'])||event)&&r['报名状态']==='已确认'&&!r['签到照片ID'];}).map(item=>item.id));
    if(manualIds.size){
      const pendingRequests=await request(`${root}/events/${event._id}/attendance-requests`).then(data=>data.requests||[]).catch(()=>[]);
      const requestByCode=new Map(pendingRequests.map(item=>[item.registration_code,item]));
      const reason=field({label:'到场核实说明',required:true,multiline:true,maxlength:400,placeholder:'说明如何确认所选同学实际到场并完成服务。'});
      const confirmed=checkControl({label:'本人已逐一核实所选同学实际到场，确认初审信息真实'});
      let dialog;
      const commit=button({label:`确认初审通过 ${items.length} 人`,variant:'primary',onClick:async()=>{
        if(!confirmed.control.checked||!reason.control.reportValidity())return;
        for(const item of items)if(manualIds.has(item.id))item.attendanceConfirmation={confirmed:true,reason:reason.control.value};
        await dialog.close();await submitBatch(items);
      }});commit.disabled=true;confirmed.control.addEventListener('change',()=>{commit.disabled=!confirmed.control.checked;});
      dialog=openDrawer({title:'确认批量初审',width:640,body:h('div',{class:'stack-4'},notice(`本次初审 ${items.length} 人，其中 ${manualIds.size} 人没有线上签到凭证。请逐一核实到场；提交后仍需终审。`,{tone:'warning'}),h('ul',{},...items.map(item=>{const person=registrations.find(r=>r._id===item.id),application=requestByCode.get(person?.['报名ID']);return h('li',{},h('span',{text:person['姓名']}),application?h('p',{class:'t-caption',text:'补签说明：'+application.reason}):null);})),reason,confirmed),footer:[commit]});return;
    }
    if (!await confirmAction({ title: `确认 ${items.length} 人的到场与实际时长？`, description: '请先逐人核对签到依据。提交后仅进入时长复核，不代表时长已批准。', confirmLabel: '确认签到并录入' })) return;
    await submitBatch(items);
  }
  async function submitBatch(items) {
    if(busy)return;
    busy = true; renderTable();
    try {
      const result = await request(`${root}/events/${event._id}/attendance-batch`, { method: 'POST', body: { items } });
      state.result = result;
      for (const row of result.results) if (row.ok) { submitted.add(row.id); state.selected.delete(row.id); state.drafts.delete(row.id); }
      failurePanel(result); await onSaved();
    } catch (error) { reportError(error, '确认签到并录入未完成'); }
    finally { busy = false; renderTable(); }
  }
  async function showAttendance(registration) {
    const evidenceBody = h('div', { class: 'attendance-inspector-section stack-3' }, notice('正在读取签到记录…', { tone: 'neutral' }));
    const value = draft(registration), form = hoursFields(value), enabled = eligible(registration,true);
    const initial = JSON.stringify(form.values());
    let saving = false, done = false;
    const feedback = h('div', { 'aria-live': 'polite' });
    const manual=generatedBlood(events.find(e=>e['活动ID']===registration['活动ID'])||event)&&registration['报名状态']==='已确认'&&!registration['签到照片ID'];
    const confirmationReason=field({label:'到场核实说明',required:true,multiline:true,maxlength:400,placeholder:'说明如何确认本人实际到场与服务，例如现场核实、值班医生确认。'});
    const checked = checkControl({ label: manual?'本人已核实该同学实际到场，确认初审信息真实':'已核对签到依据与实际到场情况' });
    const submit = button({ label: '确认签到并录入时长', variant: 'primary', onClick: async () => {
      if (saving || !eligible(registration,true) || !checked.control.checked || !form.valid() || manual&&!confirmationReason.control.reportValidity()) return;
      saving = true; submit.disabled = true;
      form.node.querySelectorAll('input,textarea,button').forEach(control => { control.disabled = true; });
      const hours = { ...form.values(), expectedDigest: value.expectedDigest };
      try {
        const out = await request(`${root}/events/${event._id}/attendance-batch`, { method: 'POST', body: { items: [{ id: registration._id, hours, ...(manual?{attendanceConfirmation:{confirmed:true,reason:confirmationReason.control.value}}:{}) }] } });
        const result = out.results.find(row => row.id === registration._id);
        if (!result?.ok) { clear(feedback); feedback.append(notice(result?.message || '未完成，请核对记录后重试', { tone: 'warning' })); return; }
        submitted.add(registration._id); state.selected.delete(registration._id); state.drafts.delete(registration._id);
        done = true; saving = false; drawer.close();
        notify.success(supportsHoursSubmission(event) ? '签到及实际时长已保存，请完整处理名单后提交整份时长表' : '签到及实际时长已提交，等待复核'); await onSaved(); renderTable();
      } catch (error) { clear(feedback); feedback.append(notice(error.message || '提交未完成，输入已保留；请核对最新状态后重试', { tone: 'warning' })); }
      finally { saving = false; submit.disabled = !checked.control.checked; form.node.querySelectorAll('input,textarea,button').forEach(control => { control.disabled = false; }); }
    } });
    submit.disabled = true;
    checked.control.addEventListener('change', () => { submit.disabled = saving || !checked.control.checked; });
    const supplement=h('section',{class:'attendance-inspector-section stack-3'});supplement.hidden=true;
    if(generatedBlood(events.find(e=>e['活动ID']===registration['活动ID'])||event)&&!bloodWeekArchived(event)&&!locked&&registration['报名状态']==='已确认'&&!['待审批','已批准'].includes(registration['请假状态'])&&!registration['签到照片ID']&&!ownLedger(registration)&&!event.bloodAbsences?.[registration._id]){
      supplement.hidden=false;
      const photo=h('input',{type:'file',accept:'image/jpeg,image/png,image/webp','aria-label':'签到凭证照片'});
      const upload=button({label:'上传签到凭证',variant:'secondary',onClick:async()=>{
        if(saving)return;if(!photo.files?.[0]){notify.warning('请选择现场签到或纸质签到凭证照片');return;}saving=true;upload.disabled=true;
        try{const file=await prepareAttendancePhoto(photo.files[0]);await request(`${root}/registrations/${registration._id}/attendance-supplement`,{method:'POST',form:file,headers:{'Content-Type':file.type}});done=true;saving=false;await drawer.close();notify.success('签到凭证已保存，请重新打开核验并录入实际时长');await onSaved();}
        catch(error){reportError(error,'签到凭证未确认保存，请刷新核对');}finally{saving=false;upload.disabled=false;}
      }});
      supplement.append(h('h3',{text:'上传签到凭证'}),h('p',{class:'t-caption',text:'核对同学实际到场后，上传现场照片或纸质签到凭证。保存凭证不会自动批准时长。'}),photo,upload);
    }
    if(generatedBlood(event)&&!bloodWeekArchived(event)&&registration['报名状态']==='已确认'&&!registration['签到照片ID']&&!ownLedger(registration)&&Date.now()>=Date.parse((()=>{const c=JSON.parse((events.find(e=>e['活动ID']===registration['活动ID'])||event)['报名页配置']);return c.blood?.end||c.ordinary?.end;})())){
      supplement.hidden=false;
      const absent=event.bloodAbsences?.[registration._id];
      supplement.append(button({label:absent?'取消未到场标记':'登记未到场',variant:'ghost',onClick:async()=>{
        if(absent){await request(`${root}/registrations/${registration._id}/blood-absence`,{method:'POST',body:{reason:null}});done=true;await drawer.close();await onSaved();return;}
        const reason=field({label:'未到场说明',required:true,multiline:true,maxlength:500});let dialog;
        dialog=openDrawer({title:'登记未到场',body:reason,footer:[button({label:'确认未到场',onClick:async()=>{if(!reason.control.reportValidity())return;try{await request(`${root}/registrations/${registration._id}/blood-absence`,{method:'POST',body:{reason:reason.control.value}});await dialog.close();done=true;await drawer.close();await onSaved();}catch(error){reportError(error,'未到场标记未确认保存');}}})]});
      }}));
    }
    const body = h('div', { class: 'field-inspector blood-attendance-inspector stack-4' }, evidenceBody, supplement, enabled ? h('section', { class: 'attendance-inspector-section stack-3' }, h('h3', { text: manual?'核实到场与负责人初审':'实际服务信息' }), manual?notice('没有线上签到记录时，可由负责人核实实际到场并填写说明后初审。时长仍需终审。',{tone:'neutral'}):null, form.node, manual?confirmationReason:null, checked, notice(supportsHoursSubmission(event) ? '先保存本人的实际时长，完整处理名单后再提交整份时长表。' : '提交进入待复核，不会自动批准时长。', { tone: 'neutral' }), feedback) : definitionList([['服务时长', value.serviceHours], ['培训时长', value.trainingHours], ['交通时长', value.travelHours], ['具体工作地点', value.location], ['正式工作日期', value.dates], ['工作内容', value.work], ['备注', value.remark || '无']]));
    const drawer = openDrawer({ title: `${registration['姓名']} · 签到详情`, width: 880, workspace: true, body,
      beforeClose: async () => !saving && (done || JSON.stringify(form.values()) === initial&&!confirmationReason.control.value.trim() || await confirmAction({ title: '放弃未提交的服务信息？', description: '已提交记录不受影响。', confirmLabel: '放弃修改' })), footer: enabled ? [submit] : [] });
    drawer.surface.classList.add('field-edit-dialog','blood-attendance-dialog');
    drawer.surface.hasUnsaved = () => saving || !done && (JSON.stringify(form.values()) !== initial||!!confirmationReason.control.value.trim());
    drawer.surface.isSaving = () => saving;
    drawer.surface.discard = () => { done = true; };
    try {
      const detail = await loadAttendanceDetail(registration);

      const member = members.get(registration._id);
      const time = value => value ? new Date(value).toString() === 'Invalid Date' ? value : new Date(value).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false }) : '未记录';
      const items = [h('h3',{text:'签到记录'}),definitionList([['学号', detail.studentId], ['院系', registration['院系'] || '未填写'], ['部门', member?.department || '待确认'], ['红会身份', memberLabel(member)], ['急救证', member?.certificate || '未记录'], ['岗位', `${positionOf(registration)} · ${registration['岗位'] || sessionFor(registration).position || '未填写'}`], ['凭证提交时间', time(detail.submittedAt)],
        ['管理员核验', detail.verified ? `${detail.verified.by} · ${time(detail.verified.at)}` : '尚未核验'], ['核验说明', detail.verified?.note || '暂无']])];
      if (detail.hasPhoto) items.push(h('h3', { text: '本次提交的签到照片' }), h('img', { class: 'service-evidence', src: `${root}/registrations/${registration._id}/photo`, alt: '本次活动签到凭证', on: { error: e => { const image=e.target; const retry=h('div', { class: 'stack-2' }, notice('照片暂时无法加载，不能据此判断是否到场。', { tone: 'warning' }), button({ label: '重新加载照片', onClick: () => { retry.replaceWith(image); image.src = `${root}/registrations/${registration._id}/photo?retry=${Date.now()}`; } })); image.replaceWith(retry); } } }));
      items.push(h('h3', { text: '旧签到表关联记录' }));
      if (!detail.legacy.length) items.push(h('p', { class: 't-caption', text: '未找到可唯一关联的旧表签到记录；这不代表同学一定未到场。请按姓名、学号、活动、日期、时段和岗位在原表核对。' }));
      for (const record of detail.legacy) items.push(definitionList([['活动时间', time(record.time)], ['提交时间', time(record.submittedAt)], ['备注', record.note || '无'], ['原表核对状态', record.status || '未记录']]),
        ...record.photos.map((url, index) => h('a', { class: 'btn btn--secondary', text: `打开原表照片 ${index + 1}`, href: url, target: '_blank', rel: 'noopener noreferrer', data: { native: true } })));
      for (const warning of detail.warnings) items.push(notice(warning, { tone: 'warning' }));
      items.push(h('p', { class: 't-caption', text: '查看记录不会确认签到。原表照片可能需要登录 NJUTable。' }));
      evidenceBody.replaceChildren(...items);
    } catch (error) { evidenceBody.replaceChildren(notice(error.message || '签到记录加载失败，请重新打开核对。', { tone: 'warning' })); }
  }
  function editSelected() {
    const registrationsToEdit = registrations.filter(registration => state.selected.has(registration._id) && eligible(registration) && matches(registration, ownLedger(registration)));
    if (!registrationsToEdit.length) { notify.warning('请先勾选需要批量修改的名单'); return; }
    const form = bulkHoursFields(draft(registrationsToEdit[0]));
    const drawer = openDrawer({ title: `批量修改 ${registrationsToEdit.length} 人`, description: '修改先保留在当前页面，确认签到并录入后才会提交。', width: 680, body: form.node,
      footer: [button({ label: '应用到所选名单', variant: 'primary', onClick: () => {
        if (!form.valid()) return;
        const patch = form.patch();
        for (const registration of registrationsToEdit) Object.assign(draft(registration), patch, { dirty: true });
        drawer.close(); renderTable(); notify.success(`已批量更新 ${registrationsToEdit.length} 人，请确认后提交`);
      } })] });
  }
  async function loadMembers() {
    try {
      const result = await request(`${root}/events/${event._id}/members`);
      members = new Map(result.people.map(person => [person.id, person]));
      clear(memberFeedback);
      if (result.warning) memberFeedback.append(notice(result.warning, { tone: 'warning' }));
    } catch {
      clear(memberFeedback); memberFeedback.append(notice('成员资料暂时无法读取，身份显示待确认。', { tone: 'warning' }), button({ label: '重试成员资料', onClick: loadMembers }));
    }
  }
  const search = searchField({ label: '记录搜索', value: state.search, placeholder: '姓名、学号或岗位', onSearch: value => { state.search = value; renderTable(); } });
  const filter = field({ label: '状态筛选', value: state.filter, options: [{ value: 'todo', label: '待核验 / 录入' }, { value: 'submitted', label: '已录入' }, { value: 'all', label: '全部名单' }], onInput: e => { state.filter = e.target.value; renderTable(); } });
  const contextFilter = (key, label, values) => field({ label, value: state[key] || '', options: [{ value: '', label: `全部${label}` }, ...values], onInput: e => { state[key] = e.target.value; renderTable(); } });
  const contexts = registrations.map(sessionFor);
  const options = key => [...new Set(contexts.map(row => row[key]).filter(Boolean))].sort((a,b) => a.localeCompare(b, 'zh-CN')).map(value => ({ value, label: value }));
  const dateFilter = bloodBoard?field({label:'日期',type:'date',value:state.date||'',onInput:e=>{state.date=e.target.value;renderTable();}}):contextFilter('date', '日期', options('date'));
  const boardTools=h('div',{class:'blood-inline-selection'});
  const positionFilter = contextFilter('position', '岗位', options('position'));
  const sessions = [...new Map(contexts.map(row => [row.id, { value: row.id, label: `${row.date} ${row.slot} ${row.location}` }])).values()];
  const sessionFilter = contextFilter('session', '场次', sessions);
  const registrationFilter = field({ label: '报名状态', value: state.registrationStatus, options: [
    { value: 'ready', label: '已确认 / 已签到' }, { value: 'all', label: '全部报名状态' },
    ...[...new Set(['已确认', '已签到', '待筛选', ...registrations.map(row => row['报名状态']).filter(Boolean)])].map(value => ({ value, label: value === '待筛选' ? '待审批（不能签到）' : value })),
  ], onInput: e => { state.registrationStatus = e.target.value; renderTable(); } });
  const resetFilters = button({ label: '清除筛选', variant: 'ghost', onClick: () => {
    state.search = ''; state.filter = 'todo'; state.registrationStatus = 'ready';
    for (const key of ['date', 'position', 'session']) state[key] = '';
    search.setValue(''); filter.control.value = 'todo'; registrationFilter.control.value = 'ready';
    for (const control of [dateFilter, positionFilter, sessionFilter]) control.control.value = '';
    renderTable(); search.input.focus();
  } });
  if(bloodBoard)resetFilters.classList.add('blood-clear-filters');
  resetFilters.classList.add('service-reset-filters');
  const sort = field({ label: '排列方式', value: state.sort, options: [{ value: 'time', label: '报名时间' }, { value: 'name', label: '姓名' }, { value: 'id', label: '学号' }], onInput: e => { state.sort = e.target.value; renderTable(); } });
  if(!bloodBoard)sort.classList.add('service-sort-field');
  const sortDirection = button({ label: state.sortDirection === 'asc' ? '升序 ↑' : '降序 ↓', variant: 'secondary', iconName: 'sortArrow', onClick: () => {
    state.sortDirection = state.sortDirection === 'asc' ? 'desc' : 'asc';
    sortDirection.querySelector('span').textContent = state.sortDirection === 'asc' ? '升序 ↑' : '降序 ↓'; renderTable();
  } });
  sortDirection.classList.add('service-sort-toggle');
  primary = button({ label: '确认签到并录入', variant: 'primary', onClick: save });
  selectedText = h('span', { text: '已选 0 人', 'aria-live': 'polite' });
  const pending = ledger.filter(row => row['状态'] === '待批准').length;
  const approved = ledger.filter(row => ['已批准', '已入账'].includes(row['状态']));
  node.append(h('header', { class: 'service-heading' }, h('div', { class: 'stack-2' }, h('h3', { class: 't-h3', text: '签到与时长录入' }),
    null),
    h('div', { class: 'service-primary-actions' }, bloodBoard?.switcher, onNavigate&&!bloodBoard ? button({ label: '去审核时长 →', onClick: () => onNavigate('hours') }) : null)));
  const pendingCount = hoursReadiness(registrations, ledger, event.hoursSubmission||{absences:event.bloodAbsences}).pending.length;
  node.append(h('div', { class: 'service-workflow-summary', 'aria-label': '签到处理概览' },
    h('div', { class: 'service-workflow-summary__item' }, h('span', { class: 'service-workflow-summary__label', text: '待处理' }), h('strong', { class: 'service-workflow-summary__value', text: `${pendingCount} 人` })),
    h('div', { class: 'service-workflow-summary__item' }, h('span', { class: 'service-workflow-summary__label', text: '已录入' }), h('strong', { class: 'service-workflow-summary__value', text: `${pending + approved.length} 人` })),
    h('div', { class: 'service-workflow-summary__item' }, h('span', { class: 'service-workflow-summary__label', text: '当前环节' }), h('strong', { class: 'service-workflow-summary__value', text: '签到与初审' }))));
  selectVisible = button({ label: '全选当前名单', variant: 'secondary', onClick: () => { if (busy) return; for (const item of visible.filter(row => row.enabled)) state.selected.add(item.id); renderTable(); } });
  clearSelection = button({ label: '取消选择', variant: 'ghost', onClick: () => { state.selected.clear(); renderTable(); } });
  bulkEdit = button({ label: '批量修改', variant: 'secondary', onClick: editSelected });
  bulkEdit.classList.add('service-edit-button');
  const filterFields = h('div', { class: 'service-filter-fields' }, search, dateFilter, bloodBoard?null:positionFilter, bloodBoard?null:sessionFilter, registrationFilter, filter);
  const filterActions = h('div', { class: 'service-filter-actions' }, resetFilters, bloodBoard?boardTools:h('details', { class: 'service-sort-options' }, h('summary', { text: '调整排列' }), sort, sortDirection));
  node.append(h('section', { class: 'service-table-operations service-filter-panel', 'aria-label': '签到记录筛选' },
    h('div', { class: 'service-filter-panel__head' }, h('h4', { text: '筛选记录' }), h('p', { text: '按人员、日期、场次和状态缩小核对范围' })),
    h('div', { class: 'service-tools service-tools--attendance service-context-filters' }, filterFields, filterActions),
    ), memberFeedback, feedback, h('div', { class: 'service-selection-tools service-attendance-actions', 'aria-label':'初审批量操作' }, selectedText, selectVisible, clearSelection, bulkEdit, primary), content);
  failurePanel(state.result);
  renderTable();
  void loadMembers();
  return node;
}
