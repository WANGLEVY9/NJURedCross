import {registryHours} from '../../shared/special-activity.js';
import {normalizeTimeRange,registrationTimeLabel} from '../../shared/activity-running.js';
import { h } from '../../core/dom.js';
import { field } from '../../ui/primitives.js';
import { serviceDateFields } from './service-date-fields.js';

export function hoursFields(values) {
  const definitions = [
    ['location', '具体工作地点', 'text', 1000], ['dates', '正式工作日期', 'text', 4000],
    ['trainingHours', '培训时长', 'number'], ['travelHours', '交通时长', 'number'], ['serviceHours', '服务时长', 'number'],
    ['work', '志愿者具体工作内容', 'text', 500], ['remark', '备注', 'text', 1000],
  ];
  const fields = definitions.map(([key, label, type, max]) => [key, key === 'dates' ? serviceDateFields(values[key]) : field({ label, value: values[key] ?? '', type,
    required: key !== 'remark', multiline: type === 'text', rows: key === 'location' ? 2 : key === 'work' || key === 'remark' ? 4 : 2, maxlength: max,
    min: type === 'number' ? 0 : null, step: type === 'number' ? 'any' : null,
    hint: key === 'dates' ? '每个日期和时段单独一行。' : key === 'serviceHours' ? '0 小时记录不计入汇总和导出。' : key === 'work' ? '填写本次实际完成的服务内容。' : '' })]);
  for (const [key, f] of fields) {
    if (key.endsWith('Hours')) f.dataset.hourField = key;
    else f.dataset.serviceField = key;
  }
  const byKey = new Map(fields);
  const hours = h('div', { class: 'hours-fields__hours' }, ...['trainingHours', 'travelHours', 'serviceHours'].map(key => byKey.get(key)));
  return { node: h('div', { class: 'hours-fields' },
    h('section', { class: 'hours-fields__section' }, h('h3', { class: 'hours-fields__heading', text: '服务安排' }), byKey.get('location'), byKey.get('dates')),
    h('section', { class: 'hours-fields__section' }, h('h3', { class: 'hours-fields__heading', text: '时长记录' }), hours),
    h('section', { class: 'hours-fields__section' }, h('h3', { class: 'hours-fields__heading', text: '工作内容与备注' }), byKey.get('work'), byKey.get('remark'))),
    valid: () => fields.every(([, f]) => f.control.reportValidity()),
    values: () => Object.fromEntries(fields.map(([key, f]) => [key, f.control.value])) };
}

export function entryValues(entry, registration, event) {
  const defaults=registryHours(event);
  return { serviceHours: entry?.['服务时长'] ?? (defaults?.serviceHours??event['服务时长']), trainingHours: entry?.['培训时长'] ?? defaults?.trainingHours ?? event['培训时长'],
    travelHours: entry?.['交通时长'] ?? defaults?.travelHours ?? event['交通时长'], work: entry?.['工作内容'] ?? event['工作内容'],
    location: entry?.['具体工作地点'] ?? registration['地点'] ?? event['地点'], dates: entry?.['正式工作日期'] ?? normalizeTimeRange(registrationTimeLabel(registration['报名日期'], registration['报名时段'])), remark: entry?.['备注'] ?? '' };
}
