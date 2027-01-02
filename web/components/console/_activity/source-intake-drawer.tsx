'use client';

/**
 * 来源活动纳入 —— 原生 activity-source-intake.js（切片 B 独占）。
 *
 * §5.4：原生列表已经是 `openDrawer`（合规），但**纳入表单**用的是
 * `openModal({title:'纳入来源活动',width:900})` 承载可编辑表单 —— 违规。
 * 这里改成第二个 Drawer（窄屏由壳层自动变 Sheet），并装 `useDrawerDraft`
 * （**在 effect 中安装**，NOTES §11.13），保存成功只 `markSaved()`。
 *
 * §5.2：原生 `catch(error){reportError(...);return;}` 让用户面对一个空面板。
 * 这里读取失败在抽屉内渲染 `ErrorState` + 重试。
 *
 * OverlayHost 在 FlashProvider 之外：body 组件不能调 `useFlash()`，
 * notify 由页面树里的 hook 捕获后作为 prop 传入。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { ACTIVITY_CENTERS } from '@njuredcross/shared/activity-management';
import { useFlash, type ConsoleFlash } from '@/components/console/flash';
import { useAsyncRegion } from '@/components/ui/async-region';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { SkeletonRows } from '@/components/ui/skeleton';
import { openDrawer, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { DefinitionList } from './activity-bits';
import { activityConfig, adoptSource, readSources, type AdoptConfig, type SourceRow, type SourcesPayload } from './draft-api';
import type { CatalogEvent } from './workspace-model';

type Notify = (flash: ConsoleFlash) => void;

/** 原生用的是旧地区词表（'南京活动'/'苏州活动'），不是 workspace 的 nanjing/suzhou。 */
const REGION_OPTIONS = [
  { value: '南京活动', label: '南京地区' },
  { value: '苏州活动', label: '苏州地区' },
];

const MAX_ROWS = 50;

interface AdoptField {
  key: keyof Omit<AdoptConfig, 'bookingMode' | 'submit' | 'center'>;
  label: string;
  type?: string;
  multiline?: boolean;
  required?: boolean;
  min?: number;
  step?: number | 'any';
  maxLength?: number;
  options?: { value: string; label: string }[];
}

const ADOPT_FIELDS: AdoptField[] = [
  { key: 'name', label: '活动名称', required: true },
  { key: 'region', label: '活动地区', options: REGION_OPTIONS },
  { key: 'category', label: '活动类别', required: true, options: [{ value: '', label: '请选择活动类别' }, ...ACTIVITY_CENTERS.map((value) => ({ value, label: value }))] },
  { key: 'date', label: '活动日期', type: 'date', required: true },
  { key: 'slot', label: '活动时段', required: true },
  { key: 'position', label: '岗位' },
  { key: 'capacity', label: '报名人数', type: 'number', min: 1, step: 1, required: true },
  { key: 'serviceHours', label: '服务时长（小时）', type: 'number', min: 0.01, step: 'any', required: true },
  { key: 'trainingHours', label: '培训时长（小时）', type: 'number', min: 0, step: 'any' },
  { key: 'travelHours', label: '交通时长（小时）', type: 'number', min: 0, step: 'any' },
  { key: 'location', label: '活动地点', required: true },
  { key: 'work', label: '工作内容', multiline: true, maxLength: 500, required: true },
];

function adoptDefaults(source: SourceRow): Record<string, string> {
  const category = ACTIVITY_CENTERS.includes(String(source.category ?? '')) ? String(source.category) : '';
  return {
    name: String(source.name ?? ''),
    region: '南京活动',
    category,
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(source.date ?? '')) ? String(source.date) : '',
    slot: String(source.slot ?? ''),
    position: String(source.position || '默认服务岗'),
    capacity: String(source.capacity || 1),
    serviceHours: String(source.serviceHours || 1),
    trainingHours: String(source.trainingHours ?? 0),
    travelHours: String(source.travelHours ?? 0),
    location: String(source.location ?? ''),
    work: String(source.work || source.name || ''),
  };
}

interface AdoptFormProps {
  source: SourceRow;
  notify: Notify;
  holder: { current: OverlayController | null };
  onDone: (result: CatalogEvent) => void | Promise<void>;
}

function AdoptFormBody({ source, notify, holder, onDone }: AdoptFormProps): ReactElement {
  const [controller, setController] = useState<OverlayController | null>(null);
  const [values, setValues] = useState<Record<string, string>>(() => adoptDefaults(source));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);
  const valuesRef = useRef(values);
  const handles = useRef(new Map<string, FieldHandle>());

  useEffect(() => {
    valuesRef.current = values;
  }, [values]);

  useEffect(() => {
    setController(holder.current);
  }, [holder]);

  const guard = useDrawerDraft(controller, {
    readExtraState: () => valuesRef.current,
    isBusy: () => busyRef.current,
  });

  const close = useCallback(() => {
    void controller?.close();
  }, [controller]);

  const save = useCallback(async () => {
    if (busyRef.current) return;
    for (const field of ADOPT_FIELDS) {
      const control = handles.current.get(field.key)?.control;
      if (control && !control.reportValidity()) return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    const current = valuesRef.current;
    const config: AdoptConfig = {
      name: current.name,
      region: current.region,
      category: current.category,
      center: current.category,
      date: current.date,
      slot: current.slot,
      position: current.position,
      capacity: current.capacity,
      serviceHours: current.serviceHours,
      trainingHours: current.trainingHours,
      travelHours: current.travelHours,
      location: current.location,
      work: current.work,
      bookingMode: 'unified',
      submit: false,
    };
    try {
      const result = await adoptSource({ key: source.key, config });
      busyRef.current = false;
      setBusy(false);
      // 成功只 markSaved()，不 release()：关闭仍走同一条守卫管线（NOTES §11.13）。
      guard?.markSaved();
      await onDone(result);
    } catch (failure) {
      busyRef.current = false;
      setBusy(false);
      const message = failure instanceof Error ? failure.message : '来源活动纳入未完成';
      setError(message);
      notify({ tone: 'error', title: message });
    }
  }, [source.key, guard, onDone, notify]);

  return (
    <div className="stack-4">
      <Notice tone="neutral">{`来源：${source.table || '未提供'} · ${source.name || source.key}`}</Notice>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className="activity-draft-grid">
        {ADOPT_FIELDS.map((field) => (
          <Field
            key={field.key}
            ref={(handle) => {
              if (handle) handles.current.set(field.key, handle);
              else handles.current.delete(field.key);
            }}
            name={field.key}
            label={field.label}
            type={field.type ?? 'text'}
            multiline={field.multiline === true}
            rows={3}
            required={field.required === true}
            min={field.min}
            step={field.step}
            maxLength={field.maxLength}
            options={field.options ?? null}
            value={values[field.key] ?? ''}
            disabled={busy}
            onInput={(event) => setValues((previous) => ({ ...previous, [field.key]: event.target.value }))}
          />
        ))}
      </div>
      <div className="row-2 row-wrap">
        <Button variant="ghost" disabled={busy} onClick={close}>
          取消
        </Button>
        <span className="flex-1" />
        <Button variant="primary" loading={busy} disabled={busy} onClick={() => void save()}>
          生成活动草稿
        </Button>
      </div>
    </div>
  );
}

interface IntakeBodyProps {
  events: CatalogEvent[];
  onAdopted: (result: CatalogEvent) => void | Promise<void>;
  notify: Notify;
  holder?: { current: OverlayController | null };
  sourceKey?: string;
}

function SourceIntakeBody({ events, onAdopted, notify, holder, sourceKey }: IntakeBodyProps): ReactElement {
  const [controller, setController] = useState<OverlayController | null>(null);
  const [query, setQuery] = useState('');
  const { data, error, loading, loaded, reload } = useAsyncRegion<SourcesPayload>({ load: readSources });

  useEffect(() => {
    setController(holder?.current ?? null);
  }, [holder]);

  const adopted = useMemo(() => {
    const keys = new Set<string>();
    for (const event of events) {
      const key = (activityConfig(event).source as { key?: string } | undefined)?.key;
      if (key) keys.add(key);
    }
    return keys;
  }, [events]);

  const available = useMemo(() => (data?.sources ?? []).filter((source) => !adopted.has(source.key)), [data, adopted]);
  const warnings = useMemo(() => data?.warnings ?? [], [data]);

  const rows = useMemo(() => {
    if (sourceKey) {
      const matches = available.filter((source) => source.key === sourceKey);
      return matches.length === 1 ? matches : [];
    }
    const text = query.trim().toLowerCase();
    const matched = available.filter((source) => !text || `${source.name || ''} ${source.position || ''} ${source.date || ''}`.toLowerCase().includes(text));
    return matched.slice(0, MAX_ROWS);
  }, [available, query, sourceKey]);

  const openForm = useCallback(
    (source: SourceRow) => {
      const formHolder: { current: OverlayController | null } = { current: null };
      const formController = openDrawer({
        title: '纳入来源活动',
        width: 900,
        body: (
          <AdoptFormBody
            source={source}
            notify={notify}
            holder={formHolder}
            onDone={async (result) => {
              await formController.close();
              await controller?.close();
              notify({ tone: 'success', title: '来源活动已纳入为草稿' });
              await onAdopted(result);
            }}
          />
        ),
      });
      formHolder.current = formController;
    },
    [notify, controller, onAdopted],
  );

  if (loading && !loaded) return <SkeletonRows count={5} />;
  if (error) return <ErrorState title="来源活动暂时无法加载" error={error} onRetry={() => void reload()} />;

  return (
    <div className="stack-4">
      {warnings.map((text) => (
        <Notice key={text} tone="warning">
          {text}
        </Notice>
      ))}
      {sourceKey ? null : <div className="activity-registration-filters">
        <Field
          name="source-search"
          label="搜索来源活动"
          type="search"
          placeholder="名称、岗位或日期"
          value={query}
          onInput={(event) => setQuery(event.target.value)}
        />
        <span className="t-caption t-muted">{`待纳入 ${available.length} 条 · 当前显示 ${rows.length} 条`}</span>
      </div>}
      <div className="activity-source-list">
        {rows.length ? (
          rows.map((source) => (
            <article className="activity-source-row stack-3" key={source.key}>
              <div className="row-between row-wrap">
                <strong>{source.name || '未命名来源活动'}</strong>
                <Button variant="primary" size="sm" onClick={() => openForm(source)}>
                  纳入活动
                </Button>
              </div>
              <DefinitionList
                items={[
                  ['来源表', source.table || '未提供'],
                  ['日期', source.date || '待填写'],
                  ['时段 / 岗位', [source.slot, source.position].filter(Boolean).join(' · ') || '待填写'],
                  ['地点', source.location || '待填写'],
                ]}
              />
            </article>
          ))
        ) : (
          <EmptyState
            title={sourceKey ? '无法定位对应来源活动' : available.length ? '没有匹配的来源活动' : '来源活动均已纳入'}
            description={sourceKey ? '请核对来源是否仍存在、已纳入或在当前权限范围内。' : available.length ? '尝试调整搜索词。' : '来源表发生变化后可重新打开此面板核对。'}
          />
        )}
      </div>
      {controller ? <div className="row-2 row-wrap">
        <Button variant="ghost" onClick={() => void controller?.close()}>
          关闭
        </Button>
      </div> : null}
    </div>
  );
}

export function LinkedActivitySource({ events, onAdopted, sourceKey }: Pick<IntakeBodyProps, 'events' | 'onAdopted'> & { sourceKey: string }) {
  const { notify } = useFlash();
  return (
    <section className="activity-v2-message stack-2" aria-label="待办来源活动">
      <SourceIntakeBody events={events} onAdopted={onAdopted} notify={notify} sourceKey={sourceKey} />
    </section>
  );
}

/** A 的「新建活动」对话框里的「来源活动纳入」入口（activity-workspace-page.js:635-641）。 */
export function useSourceIntakeDrawer(): {
  open: (events: CatalogEvent[], onAdopted: (result: CatalogEvent) => void | Promise<void>) => void;
} {
  const { notify } = useFlash();

  const open = useCallback(
    (events: CatalogEvent[], onAdopted: (result: CatalogEvent) => void | Promise<void>) => {
      const holder: { current: OverlayController | null } = { current: null };
      const controller = openDrawer({
        title: '来源活动纳入',
        description: '来源记录会生成活动草稿；原有报名和签到记录不会被迁移或改写。',
        width: 960,
        body: <SourceIntakeBody events={events} onAdopted={onAdopted} notify={notify} holder={holder} />,
      });
      holder.current = controller;
    },
    [notify],
  );

  return { open };
}
