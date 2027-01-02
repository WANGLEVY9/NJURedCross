'use client';

import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  newSchedulePeriod,
  newSchedulePlace,
  scheduleMonth,
  validServiceDate,
  type ScheduleDraft,
  type SchedulePeriod,
  type SchedulePlace,
} from '@njuredcross/shared/special-activity';
import { workspaceDraftSessionCount, type WorkspaceDraft } from '@njuredcross/shared/activity-workspace';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import { shanghaiToday } from './use-activity-workspace';

const PERIOD_INPUTS: readonly [keyof SchedulePeriod, string, string, number][] = [
  ['start', '开始时间', 'time', 60],
  ['end', '结束时间', 'time', 60],
  ['capacity', '每班名额', 'number', 1],
  ['serviceHours', '服务时长', 'number', 0.1],
  ['trainingHours', '培训时长', 'number', 0.1],
  ['travelHours', '交通时长', 'number', 0.1],
];

interface Props {
  content: WorkspaceDraft;
  schedule: ScheduleDraft;
  onChange: (value: WorkspaceDraft) => void;
}

/** Dates, shifts and notice text stay in the same draft as the general fields. */
export function ScheduleEditor({ content, schedule, onChange }: Props) {
  const [month, setMonth] = useState(() =>
    (schedule.dates[0] || (validServiceDate(content.date) ? content.date : shanghaiToday())).slice(0, 7),
  );
  const view = scheduleMonth(month);
  const previous = scheduleMonth(month, -1);
  const following = scheduleMonth(month, 1);
  const { dates, places } = schedule;
  const selected = new Set(dates);
  const hasRange = validServiceDate(content.date) && validServiceDate(content.endDate) && content.date <= content.endDate;
  const inRange = (date: string) => hasRange && date >= content.date && date <= content.endDate;
  const outside = hasRange ? dates.filter((date) => !inRange(date)).length : 0;
  const total = workspaceDraftSessionCount(content);
  const update = (patch: Partial<ScheduleDraft>) => onChange({ ...content, special: { ...schedule, ...patch } });
  const patchPlace = (index: number, patch: Partial<SchedulePlace>) =>
    update({ places: places.map((place, i) => (i === index ? { ...place, ...patch } : place)) });
  const toggle = (date: string) => {
    if (selected.has(date)) update({ dates: dates.filter((value) => value !== date) });
    else if (inRange(date) && dates.length < 120) update({ dates: [...dates, date].sort() });
  };

  return (
    <section className="activity-schedule-editor stack-4 min-w-0" aria-label="排班专项安排">
      <Panel title="服务日期">
        <div className="stack-4 min-w-0">
          <div className="activity-draft-grid">
            <Field
              name="date"
              label="开始日期"
              type="date"
              value={content.date}
              onInput={({ target }) => {
                if (validServiceDate(target.value)) setMonth(target.value.slice(0, 7));
                onChange({ ...content, date: target.value });
              }}
            />
            <Field
              name="endDate"
              label="结束日期"
              type="date"
              value={content.endDate}
              min={content.date || undefined}
              onInput={({ target }) => onChange({ ...content, endDate: target.value })}
            />
          </div>
          <div className="stack-2 w-full max-w-md min-w-0">
            <div className="flex items-end gap-2">
              <Button size="icon" icon={ChevronLeft} aria-label="上月" disabled={!previous} onClick={() => previous && setMonth(previous.month)} />
              <Field
                label="排班月份"
                className="min-w-0 flex-1"
                name="schedule-month"
                type="month"
                value={month}
                onInput={({ target }) => {
                  if (scheduleMonth(target.value)) setMonth(target.value);
                }}
              />
              <Button size="icon" icon={ChevronRight} aria-label="下月" disabled={!following} onClick={() => following && setMonth(following.month)} />
            </div>
            <div className="grid grid-cols-7 gap-1 text-center tabular-nums" role="group" aria-label="选择服务日期">
              {Array.from('一二三四五六日', (label) => (
                <span key={label} className="t-caption" aria-hidden="true">{label}</span>
              ))}
              {Array.from({ length: view?.offset ?? 0 }, (_, i) => <span key={i} aria-hidden="true" />)}
              {Array.from({ length: view?.days ?? 0 }, (_, i) => {
                const date = month + '-' + String(i + 1).padStart(2, '0');
                const active = selected.has(date);
                return (
                  <Button
                    key={date}
                    size="sm"
                    className="w-full min-w-0 px-0"
                    aria-label={date}
                    aria-pressed={active}
                    variant={active ? 'primary' : 'ghost'}
                    disabled={!active && (!inRange(date) || dates.length >= 120)}
                    onClick={() => toggle(date)}
                  >
                    {i + 1}
                  </Button>
                );
              })}
            </div>
          </div>
          <p className="t-caption" role="status">
            {hasRange ? `已选 ${dates.length} 天，共 ${total} 个班次。可切换月份继续选择，最多选 120 天。` : '请先填写有效的起止日期，再点击日历选择服务日期。'}
          </p>
          {outside > 0 ? <Notice tone="warning">{outside} 个已选日期超出范围，请调整起止日期或移除对应日期。</Notice> : null}
          {total > 200 ? <Notice tone="warning">单个项目最多 200 个班次，请拆分服务日期或减少时段。</Notice> : null}
          {dates.length ? (
            <div className="flex flex-wrap gap-2" role="group" aria-label="已选服务日期">
              {dates.map((date) => (
                <Button key={date} size="sm" aria-label={'移除 ' + date} onClick={() => toggle(date)}>{date} ×</Button>
              ))}
            </div>
          ) : null}
          <Field
            label="报名提前截止（分钟）"
            name="cutoffMinutes"
            type="number"
            min={1440}
            max={43200}
            step={1}
            value={String(typeof schedule.cutoffMinutes === 'number' ? Math.max(1440, schedule.cutoffMinutes) : schedule.cutoffMinutes)}
            hint="每班最少提前 24 小时截止报名，不影响上传签到凭证。"
            onInput={({ target }) => update({ cutoffMinutes: target.value })}
          />
        </div>
      </Panel>
      {places.map((place, index) => (
        <Panel
          key={index}
          title={`服务岗位 ${index + 1}`}
          actions={
            <Button size="sm" variant="ghost" onClick={() => update({ places: places.filter((_, i) => i !== index) })}>
              移除岗位
            </Button>
          }
        >
          <div className="stack-3">
            <Field name={`schedule-location-${index}`} label="岗位" value={place.location} maxLength={120}
              onInput={({ target }) => patchPlace(index, { location: target.value })} />
            {place.periods.map((period, i) => (
              <div className="stack-3 border-t border-line pt-3" role="group" aria-label={`时段 ${i + 1}`} key={i}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="t-label">时段 {i + 1}</span>
                  <Button size="sm" variant="ghost" onClick={() => patchPlace(index, { periods: place.periods.filter((_, j) => j !== i) })}>
                    移除此时段
                  </Button>
                </div>
                <div className="activity-draft-grid">
                  {PERIOD_INPUTS.map(([key, label, type, step]) => (
                    <Field
                      key={key}
                      name={`schedule-${index}-${i}-${key}`}
                      label={label}
                      type={type}
                      min={type === 'time' ? undefined : key === 'capacity' ? 1 : key === 'serviceHours' ? 0.1 : 0}
                      step={step}
                      value={period[key]}
                      onInput={({ target }) => patchPlace(index, {
                        periods: place.periods.map((entry, j) => (i === j ? { ...entry, [key]: target.value } : entry)),
                      })}
                    />
                  ))}
                </div>
              </div>
            ))}
            <Button size="sm" disabled={place.periods.length >= 10}
              onClick={() => patchPlace(index, { periods: [...place.periods, newSchedulePeriod(place.periods.length > 0)] })}>
              添加时段
            </Button>
          </div>
        </Panel>
      ))}
      <div>
        <Button disabled={places.length >= 20} onClick={() => update({ places: [...places, newSchedulePlace()] })}>添加服务岗位</Button>
      </div>
      <Panel title="工作内容">
        <Field label="工作内容" labelHidden name="work" value={content.work} multiline rows={3} maxLength={500}
          onInput={({ target }) => onChange({ ...content, work: target.value })} />
      </Panel>
    </section>
  );
}
