import { h, qsa } from '../../core/dom.js';
import { publicApi, peekPublicResponse } from '../../core/api.js';
import { captureRects, playFlip, prefersReducedMotion } from '../../core/motion.js';
import { patchQuery } from '../../core/router.js';
import { button, emptyState, errorState, field, segmented, skeletonBlock } from '../../ui/primitives.js';
import { searchField } from '../../ui/search-field.js';
import { activityKind, activityRegion, canonicalActivityCategory } from '../../shared/activity-taxonomy.js';
import { bloodRegistrationWeek } from '../activity-presentation.js';
import { eventRow } from '../activity-row.js';
import { bloodEntry } from '../blood-entry.js';
import { EVENT_CATEGORIES, eventCategory } from '../event-category.js';
import { prepareEventsFonts } from '../events-fonts.js';
import { eventsCategories, eventsGuide, eventsHero } from '../events-showcase.js';

const statuses = ['', '报名中', '进行中', '已结束'].map(value => ({ value, label: value || '全部' }));
const regions = EVENT_CATEGORIES.filter(item => item.value !== 'blood').map(item => ({
  ...item, compactLabel: { nanjing: '南京', suzhou: '苏州' }[item.value],
}));
const filterLabels = { q: '搜索', status: '状态', category: '专项', region: '地区', kind: '类别', campus: '校区' };

let hasVisited = false;

export default async function eventsPage({ query }) {
  prepareEventsFonts();
  const state = {
    status: query.has('status') ? (query.get('status') === 'all' ? '' : query.get('status')) : '报名中',
    category: query.get('category') === 'blood' ? 'blood' : '',
    region: query.get('region') || (['nanjing', 'suzhou'].includes(query.get('category')) ? query.get('category') : ''),
    kind: canonicalActivityCategory(query.get('kind') || ''),
    campus: query.get('campus') || '',
    q: query.get('q') || '',
  };
  let all = null;
  let disposed = false;
  let keyboardInput = false;
  let campusField;

  const title = h('h2', { id: 'activity-list', tabindex: '-1', text: '活动列表' });
  const count = h('p', { class: 't-caption', role: 'status', aria: { atomic: 'true' }, text: '正在加载活动' });
  const activeFilters = h('div', { class: 'active-filters', role: 'group', aria: { label: '当前筛选' }, hidden: true });
  const list = h('div', { class: 'discovery-results', aria: { busy: 'true' } });
  const feedback = h('div', { class: 'events-results-feedback', aria: { live: 'polite' } });
  const campusSlot = h('div', { class: 'discovery-filters__campus' });

  const hero = eventsHero({ explore: () => {
    title.focus({ preventScroll: true });
    title.scrollIntoView({ behavior: prefersReducedMotion() ? 'instant' : 'smooth' });
  } });
  const selectedKind = () => state.kind || (state.category === 'blood' ? '献血车专项' : '');
  const categories = eventsCategories(value => {
    state.kind = selectedKind() === value ? '' : value;
    state.category = '';
    apply();
  });
  const searchBox = searchField({
    value: state.q, label: '搜索活动', placeholder: '搜索活动名称、类型或地点',
    onSearch: value => { state.q = value; apply(); },
  });
  const statusControl = segmented({
    role: 'radiogroup', layout: 'equal', items: statuses, value: state.status,
    ariaLabel: '按状态筛选', onChange: value => { state.status = value; apply(); },
  });
  const regionControl = segmented({
    role: 'radiogroup', layout: 'equal', items: regions, value: state.region,
    ariaLabel: '按地区筛选', onChange: value => { state.region = value; apply(); },
  });

  function renderCampuses(options) {
    if (campusField && [...campusField.control.options].slice(1).map(option => option.value).join('\n') === options.join('\n')) {
      campusField.control.value = state.campus;
      return;
    }
    campusField = field({
      label: '校区', name: 'activity-campus', value: state.campus,
      options: [{ value: '', label: '全部校区' }, ...options.map(value => ({ value, label: value }))],
      onInput: event => { state.campus = event.target.value; apply(); },
    });
    campusSlot.replaceChildren(campusField);
  }

  function clearFilters() {
    Object.assign(state, { q: '', status: '', category: '', region: '', kind: '', campus: '' });
    searchBox.setValue('');
    apply();
    searchBox.input.focus();
  }

  function removeFilter(key) {
    state[key] = '';
    if (key === 'q') searchBox.setValue('');
    apply();
    const focusTargets = {
      status: statusControl.querySelector('[aria-checked="true"]'),
      region: regionControl.querySelector('[aria-checked="true"]'),
      kind: categories.node.querySelector('[aria-pressed="true"]'),
      campus: campusField.querySelector('[role="combobox"]'),
    };
    (focusTargets[key] || searchBox.input).focus();
  }

  function renderActiveFilters() {
    const selected = Object.keys(filterLabels).filter(key => state[key]);
    activeFilters.hidden = !selected.length;
    activeFilters.replaceChildren(...selected.map(key => {
      const value = key === 'category' || key === 'region'
        ? EVENT_CATEGORIES.find(item => item.value === state[key])?.label || state[key] : state[key];
      return button({
        label: `${filterLabels[key]}：${value}`, ariaLabel: `清除${filterLabels[key]}：${value}`,
        iconAfter: 'close', size: 'sm', onClick: () => removeFilter(key),
      });
    }));
    if (selected.length) activeFilters.append(button({ label: '重置全部', variant: 'ghost', size: 'sm', onClick: clearFilters }));
  }

  function apply({ persist = true } = {}) {
    // Legacy category=blood links are narrower than the ordinary region facet.
    categories.setValue(selectedKind());
    statusControl.setValue(state.status);
    regionControl.setValue(state.region);
    campusField.control.value = state.campus;
    renderActiveFilters();
    if (persist) patchQuery({ ...state, status: state.status || 'all' });
    if (!all) return;

    const needle = state.q.trim().toLowerCase();
    const filtered = all.filter(event => {
      if (state.category && eventCategory(event) !== state.category) return false;
      if (state.region && activityRegion(event) !== state.region) return false;
      if (state.kind && activityKind(event) !== state.kind) return false;
      if (state.campus && event.campus !== state.campus) return false;
      if (state.status && event.status !== state.status) return false;
      return !needle || `${event.name} ${event.type} ${event.description} ${event.location}`.toLowerCase().includes(needle);
    }).sort((a, b) => new Date(a.startAt || a.registrationEnd) - new Date(b.startAt || b.registrationEnd));

    const blood = filtered.filter(event => eventCategory(event) === 'blood');
    const ordinary = filtered.filter(event => eventCategory(event) !== 'blood');
    const total = ordinary.length + Number(blood.length > 0);
    count.textContent = `共 ${total} 项活动`;
    list.dataset.count = String(total);
    list.dataset.layout = total ? 'list' : 'empty';

    if (!total) {
      const narrowed = Object.values(state).some(Boolean);
      list.replaceChildren(emptyState({
        iconName: 'calendar',
        title: narrowed ? '没有符合条件的活动' : '暂时没有公开活动',
        description: narrowed ? '试试调整筛选条件，或清除筛选查看全部活动。' : '新活动发布后会出现在这里。',
        actions: [narrowed
          ? button({ label: '清除筛选', iconName: 'close', onClick: clearFilters })
          : button({ label: '了解温暖连接', href: '/warmth' })],
      }));
      return;
    }

    const previous = !keyboardInput && captureRects(qsa('[data-flip-key]', list));
    const rows = ordinary.map(event => eventRow(event, { showDescription: false }));
    if (blood.length) rows.unshift(bloodEntry(blood, { list: true }));
    list.replaceChildren(h('div', { class: 'event-list event-list--compact' }, ...rows));
    if (previous) playFlip(qsa('[data-flip-key]', list), previous);
  }

  function show(payload) {
    all = payload.events.filter(event => eventCategory(event) !== 'blood' || event.status === '报名中');
    if (!all.some(event => eventCategory(event) === 'blood')) {
      const week = bloodRegistrationWeek();
      all.unshift({
        eventId: 'blood-programme', name: '献血车志愿服务', type: '献血车专项', status: '报名中',
        blood: true, programmePlaceholder: true, startAt: week.start, endAt: week.end, location: '', description: '',
      });
    }
    const campuses = [...new Set(all.map(event => event.campus).filter(Boolean))];
    if (state.campus && !campuses.includes(state.campus)) state.campus = '';
    renderCampuses(campuses);
    apply({ persist: false });
  }

  function showLoading() {
    list.replaceChildren(h('div', { class: 'event-list events-skeleton', aria: { hidden: 'true' } },
      ...Array.from({ length: 3 }, () => skeletonBlock('224px'))));
  }

  async function load({ fresh = false, retry = false } = {}) {
    feedback.replaceChildren();
    list.setAttribute('aria-busy', 'true');
    if (!all) {
      count.textContent = '正在加载活动';
      showLoading();
    }
    if (retry) title.focus({ preventScroll: true });
    try {
      const payload = await publicApi.events({}, { fresh });
      if (!disposed) show(payload);
    } catch (error) {
      if (disposed) return;
      if (!all) {
        count.textContent = '活动加载失败';
        list.replaceChildren();
      }
      feedback.replaceChildren(errorState({
        title: all ? '活动更新暂未完成，正在显示此前列表' : '活动列表无法加载',
        error, onRetry: () => load({ fresh: true, retry: true }),
      }));
    } finally {
      if (!disposed) list.removeAttribute('aria-busy');
    }
  }

  renderCampuses([]);
  apply({ persist: false });
  const previous = peekPublicResponse('/api/public/events');
  if (previous) show(previous);
  void load({ fresh: Boolean(previous) && hasVisited });
  hasVisited = true;

  const node = h('div', {
    class: 'view plaza-page events-page events-directory',
    on: {
      keydown: { handler: () => { keyboardInput = true; }, options: { capture: true } },
      pointerdown: () => { keyboardInput = false; },
    },
  }, h('div', { class: 'plaza-frame' },
    hero.node,
    h('section', { class: 'events-directory__catalogue', aria: { labelledby: title.id } },
      h('div', { class: 'events-results-heading' }, title, count),
      categories.node,
      statusControl,
      h('div', { class: 'discovery-filters' },
        h('div', { class: 'discovery-filters__search' }, h('span', { class: 'filter-label', text: '搜索活动' }), searchBox),
        h('div', { class: 'discovery-filters__region' }, h('span', { class: 'filter-label', text: '地区' }), regionControl),
        campusSlot),
      activeFilters, feedback, list),
    eventsGuide()));

  return { title: '活动广场', node, dispose: () => {
    disposed = true;
    hero.dispose();
    searchBox.dispose();
    delete document.documentElement.dataset.eventsTypography;
  } };
}
