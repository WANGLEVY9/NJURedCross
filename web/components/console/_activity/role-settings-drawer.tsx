'use client';

/**
 * 活动权限与负责人配置 —— 原生 activity-role-settings.js（切片 B 独占）。
 *
 * §5.4：原生用 `openModal({width:1360})` 承载**可编辑表单**，且
 * `setCloseGuard(()=>committed||!busy)` 只挡「正在保存」。这里改 Drawer
 * （窄屏由壳层自动变 Sheet），并装 `useDrawerDraft`（**在 effect 中安装**）。
 * 保存成功只 `markSaved()`；搜索/中心筛选是视图状态，不计入草稿基线，
 * 否则输入一个搜索词就会被判为「未保存的修改」。
 *
 * §5.2：原生 `catch(error){reportError(...);}` 直接放弃整个面板；这里读取失败
 * 在抽屉内渲染 `ErrorState` + 重试。
 *
 * 保存失败且网络不确定时原生**锁死表单并禁用保存**（`:140-141`），要求关闭后
 * 重新打开核对 —— 这不是 §5.3 的 requestId 重发流程（PUT 无 requestId），
 * 语义原样保留。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { Plus, Shield, Trash2 } from 'lucide-react';
import { ACTIVITY_CATEGORY_OPTIONS } from '@njuredcross/shared/activity-taxonomy';
import { useFlash, type ConsoleFlash } from '@/components/console/flash';
import { useAsyncRegion } from '@/components/ui/async-region';
import { Badge } from '@/components/ui/badge';
import { Button, IconButton } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { ErrorState } from '@/components/ui/error-state';
import { Field } from '@/components/ui/field';
import { Notice, type NoticeTone } from '@/components/ui/notice';
import { SkeletonRows } from '@/components/ui/skeleton';
import { confirmAction, openDrawer, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { readRoleSettings, saveRoleSettings, type RoleAccount, type RoleAssignment, type RoleSettings } from './draft-api';

type Notify = (flash: ConsoleFlash) => void;

const LABELS: Readonly<Record<string, string>> = {
  R01: '南京综事活动发起与负责',
  R02: '南京博爱活动发起与负责',
  R03: '南京生命活动发起与负责',
  R04: '苏州活动发起与负责',
  R05: '南京终审',
  R06: '苏州终审',
  R11: '平台总权限',
};
const SHORT_LABELS: Readonly<Record<string, string>> = {
  R01: '综事发起',
  R02: '博爱发起',
  R03: '生命发起',
  R04: '苏州发起',
  R05: '南京终审',
  R06: '苏州终审',
  R11: '平台总权限',
};
const ROLE_DESCRIPTIONS: Readonly<Record<string, string>> = {
  R01: '南京综事中心；本人被指定为负责人时可管理报名，不含终审与发布。',
  R02: '南京博爱中心；本人被指定为负责人时可管理报名，不含终审与发布。',
  R03: '南京生命中心；本人被指定为负责人时可管理报名，不含终审与发布。',
  R04: '苏州活动；本人被指定为负责人时可管理报名，不含终审与发布。',
  R05: '南京终审：按下方勾选类别审批、发布并承担时长终审。',
  R06: '苏州终审：审批、发布并承担时长终审。',
};
const CENTRE_CODES: Readonly<Record<string, readonly string[]>> = {
  R01: ['综事中心'],
  R02: ['博爱中心'],
  R03: ['生命中心'],
  R05: ['综事中心', '博爱中心', '生命中心'],
  R11: ['主席团专项', '博爱中心', '生命中心', '综事中心', '排班专项', '一加助残专项', '献血车专项'],
};
const CENTRE_ORDER: readonly string[] = ['主席团专项', '博爱中心', '生命中心', '综事中心', '排班专项', '一加助残专项', '献血车专项'];
const EXTERNAL_CATEGORIES: readonly string[] = ['主席团专项', '排班专项', '一加助残专项', '献血车专项'];
const REGIONS = [
  { value: 'nanjing', label: '南京主任团／主席团' },
  { value: 'suzhou', label: '苏州主任团／主席团' },
] as const;

const NANJING_ROLES: readonly string[] = ['R01', 'R02', 'R03', 'R05'];
const SUZHOU_ROLES: readonly string[] = ['R04', 'R06'];

type CategoryKey = 'roles' | 'finalCategories' | 'initialCategories';

function displayName(row: RoleAccount | undefined): string {
  return row?.name || '未命名负责人';
}

function isGlobal(item: RoleAssignment, accounts: RoleAccount[]): boolean {
  return accounts.find((row) => row.id === item.accountId)?.globalAdmin === true || Boolean(item.roles?.includes('R11'));
}

function centresFor(item: RoleAssignment): string[] {
  const centres = new Set<string>();
  for (const role of item.roles ?? []) for (const centre of CENTRE_CODES[role] ?? []) centres.add(centre);
  for (const centre of [...(item.initialCategories ?? []), ...(item.finalCategories ?? [])]) if (CENTRE_ORDER.includes(centre)) centres.add(centre);
  if (!centres.size) centres.add(item.roles?.some((role) => role === 'R04' || role === 'R06') ? '苏州地区' : '待分组');
  return [...centres].sort((a, b) => CENTRE_ORDER.indexOf(a) - CENTRE_ORDER.indexOf(b));
}

function scopeSummary(item: RoleAssignment): string {
  const roles = (item.roles ?? []).map((role) => SHORT_LABELS[role] || role);
  const categories = [...(item.finalCategories ?? []).map((value) => `终审：${value}`), ...(item.initialCategories ?? []).map((value) => `专项：${value}`)];
  return [...roles, ...categories].join(' · ') || '尚未配置权限';
}

function availableAccounts(item: RoleAssignment, assignments: RoleAssignment[], accounts: RoleAccount[]): RoleAccount[] {
  const used = new Set(assignments.filter((row) => row !== item).map((row) => row.accountId).filter(Boolean));
  const global = isGlobal(item, accounts);
  return accounts.filter((row) => (global ? row.globalAdmin === true : row.globalAdmin !== true) && (!used.has(row.id) || row.id === item.accountId));
}

/** `:133-138` — globalAdmin 身份优先于勾选，保存前统一归一。 */
function savePayload(assignments: RoleAssignment[], accounts: RoleAccount[]): RoleAssignment[] {
  const hasGlobalFlags = accounts.some((row) => row.globalAdmin !== undefined);
  if (!hasGlobalFlags) return assignments;
  return assignments.map((row) => {
    const person = accounts.find((account) => account.id === row.accountId);
    if (person?.globalAdmin === true) return { ...row, roles: ['R11'], finalCategories: [], initialCategories: [] };
    return { ...row, roles: (row.roles ?? []).filter((role) => role !== 'R11') };
  });
}

interface BodyProps {
  onSaved: () => void | Promise<void>;
  notify: Notify;
  holder: { current: OverlayController | null };
}

function RoleSettingsBody({ onSaved, notify, holder }: BodyProps): ReactElement {
  const [controller, setController] = useState<OverlayController | null>(null);
  const [assignments, setAssignments] = useState<RoleAssignment[]>([]);
  const [selected, setSelected] = useState(0);
  const [localRegion, setLocalRegion] = useState<'nanjing' | 'suzhou'>('nanjing');
  const [filterText, setFilterText] = useState('');
  const [filterCentre, setFilterCentre] = useState('全部');
  const [feedback, setFeedback] = useState<{ text: string; tone: NoticeTone } | null>(null);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const busyRef = useRef(false);
  const assignmentsRef = useRef(assignments);
  const seedRef = useRef<number | null>(null);

  const { data, error, loading, loaded, reload } = useAsyncRegion<RoleSettings>({ load: readRoleSettings });
  const accounts = useMemo(() => data?.accounts ?? [], [data]);
  const version = data?.version ?? 0;
  const legacyRows = data?.legacyRows ?? 0;

  useEffect(() => {
    assignmentsRef.current = assignments;
  }, [assignments]);

  useEffect(() => {
    setController(holder.current);
  }, [holder]);

  // 只在首次拿到该版本的投影时铺名单；重试不得覆盖用户已改的配置（§5.2）。
  useEffect(() => {
    if (!data || seedRef.current === data.version) return;
    seedRef.current = data.version;
    setAssignments(structuredClone(data.assignments));
    setSelected(0);
    setUncertain(false);
    setFeedback(null);
  }, [data]);

  const guard = useDrawerDraft(controller, {
    // 搜索框与筛选 chip 是视图状态，不是草稿；只有 assignments 计入基线。
    readFields: () => [],
    readExtraState: () => assignmentsRef.current,
    isBusy: () => busyRef.current,
  });

  useEffect(() => {
    if (!guard || seedRef.current === null) return;
    guard.markSaved();
  }, [guard, version]);

  const flash = useCallback((text: string, tone: NoticeTone = 'success') => setFeedback({ text, tone }), []);

  const close = useCallback(() => {
    void controller?.close();
  }, [controller]);

  const item = assignments[selected] ?? null;
  const global = item ? isGlobal(item, accounts) : false;
  const locked = busy || uncertain;

  const patch = useCallback(
    (key: CategoryKey, value: string, checked: boolean) => {
      setAssignments((previous) =>
        previous.map((row, index) => {
          if (index !== selected) return row;
          const next = new Set(row[key] ?? []);
          if (checked) next.add(value);
          else next.delete(value);
          return { ...row, [key]: [...next] };
        }),
      );
    },
    [selected],
  );

  const groups = useMemo(() => {
    const visible = assignments.filter((row) => row.accountId || !row.roles?.length);
    const base: [string, RoleAssignment[]][] =
      filterCentre === '全部' && !filterText
        ? [
            ['区域负责人', visible.filter((row) => !isGlobal(row, accounts))],
            ['平台总权限', visible.filter((row) => isGlobal(row, accounts))],
          ]
        : [...new Set(visible.flatMap(centresFor))]
            .sort((a, b) => CENTRE_ORDER.indexOf(a) - CENTRE_ORDER.indexOf(b))
            .map((centre) => [centre, visible.filter((row) => centresFor(row).includes(centre))]);
    const text = filterText.toLocaleLowerCase();
    return base
      .map(([name, items]) => [name, items.filter((row) => `${displayName(accounts.find((account) => account.id === row.accountId))} ${scopeSummary(row)}`.toLocaleLowerCase().includes(text))] as [string, RoleAssignment[]])
      .filter(([, items]) => items.length);
  }, [assignments, accounts, filterCentre, filterText]);

  const scopeWarning = useMemo(() => {
    const affected = assignments.filter((row) => row.accountId && accounts.some((account) => account.id === row.accountId && account.hasEventsScope === false));
    return affected.length ? `有 ${affected.length} 位负责人缺少「活动管理」模块权限，保存会被拒绝。请先在账号管理中补上该权限。` : '';
  }, [assignments, accounts]);

  const canAdd = useMemo(() => accounts.some((account) => !assignments.some((row) => row.accountId === account.id)), [accounts, assignments]);

  const add = useCallback(() => {
    if (busyRef.current) return;
    if (!canAdd) {
      notify({ tone: 'warning', title: '没有可添加的账号', message: '所有已验证管理账号都已配置活动权限。' });
      return;
    }
    const emptyIndex = assignments.findIndex((row) => !row.accountId);
    if (emptyIndex >= 0) {
      setSelected(emptyIndex);
      flash('请先为新建条目选择人员。', 'info');
      return;
    }
    setAssignments((previous) => [...previous, { accountId: '', roles: [], finalCategories: [], initialCategories: [] }]);
    setSelected(assignments.length);
    flash('已新建待配置条目，请选择人员。', 'info');
  }, [canAdd, assignments, notify, flash]);

  const remove = useCallback(async () => {
    if (busyRef.current || !item) return;
    const name = displayName(accounts.find((account) => account.id === item.accountId));
    const confirmed = await confirmAction({
      title: '移除该负责人的活动权限？',
      description: `${name} 的全部活动权限将从本次保存中移除。`,
      confirmLabel: '移除权限',
      tone: 'danger',
    });
    if (!confirmed) return;
    setAssignments((previous) => previous.filter((_, index) => index !== selected));
    setSelected(0);
    flash(`已从待保存配置中移除 ${name}，保存后生效。`, 'warning');
  }, [item, accounts, selected, flash]);

  const onAccountChange = useCallback(
    (id: string) => {
      if (id && assignments.some((row, index) => index !== selected && row.accountId === id)) {
        notify({ tone: 'warning', title: '该账号已配置活动权限', message: '请从名单中选择对应人员修改。' });
        return;
      }
      const nextGlobal = accounts.find((row) => row.id === id)?.globalAdmin === true;
      setAssignments((previous) =>
        previous.map((row, index) => {
          if (index !== selected) return row;
          if (nextGlobal) return { ...row, accountId: id, roles: ['R11'], finalCategories: [], initialCategories: [] };
          return { ...row, accountId: id, roles: (row.roles ?? []).filter((role) => role !== 'R11') };
        }),
      );
      flash(id ? '账号已关联，请继续配置权限。' : '已清空账号，请重新选择。', id ? 'success' : 'warning');
    },
    [assignments, selected, accounts, notify, flash],
  );

  const save = useCallback(async () => {
    if (busyRef.current || uncertain) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await saveRoleSettings({ version, assignments: savePayload(assignmentsRef.current, accounts) });
      busyRef.current = false;
      setBusy(false);
      guard?.markSaved();
      await controller?.close();
      notify({ tone: 'success', title: '活动权限已更新' });
      await onSaved();
    } catch (failure) {
      busyRef.current = false;
      setBusy(false);
      const status = (failure as { status?: number }).status;
      const nextUncertain = !status || status >= 500;
      setUncertain(nextUncertain);
      notify({ tone: 'error', title: failure instanceof Error ? failure.message : '权限配置未保存' });
      flash(nextUncertain ? '保存结果待核对，请关闭后重新打开配置核对，勿重复保存。' : '请核对配置后重试。', 'warning');
    }
  }, [uncertain, version, accounts, guard, controller, notify, onSaved, flash]);

  if (loading && !loaded) return <SkeletonRows count={6} />;
  if (error) return <ErrorState title="活动权限配置暂不可用" error={error} onRetry={() => void reload()} />;

  const accountOptions = item
    ? [{ value: '', label: '请选择人员' }, ...availableAccounts(item, assignments, accounts).map((row) => ({ value: row.id, label: displayName(row) }))]
    : [{ value: '', label: '请选择人员' }];

  return (
    <div className="role-workspace">
      <div className="role-workspace__summary">
        <div className="role-filter-chips" role="group" aria-label="按中心筛选">
          {['全部', ...CENTRE_ORDER, '苏州地区', '待分组'].map((value) => (
            <Button
              key={value}
              size="sm"
              variant={filterCentre === value ? 'accent' : 'ghost'}
              aria-pressed={filterCentre === value}
              className="role-filter-chip"
              onClick={() => setFilterCentre(value)}
            >
              {value}
            </Button>
          ))}
        </div>
        <div className="role-workspace__add">
          <Button icon={Plus} disabled={locked || !canAdd} className="role-add-button" onClick={add}>
            添加负责人
          </Button>
        </div>
      </div>
      {scopeWarning ? <Notice tone="warning">{scopeWarning}</Notice> : null}
      {legacyRows ? <Notice tone="warning">{`已保留 ${legacyRows} 条旧地区配置；同账号的新角色将替代旧范围。`}</Notice> : null}
      <div className="role-workspace__body">
        <section className="role-sidebar">
          <div className="role-sidebar__head">
            <Field
              name="role-search"
              label="搜索姓名"
              labelHidden
              type="search"
              placeholder="搜索姓名"
              value={filterText}
              disabled={locked}
              onInput={(event) => setFilterText(event.target.value)}
            />
          </div>
          <div className="role-roster" role="listbox" aria-label="人员名单">
            {groups.length ? (
              groups.map(([name, items]) => (
                <section className="role-group" key={name}>
                  <header className="role-group__head">
                    <h4 className="t-h4">{name}</h4>
                    <Badge tone="neutral">{String(items.length)}</Badge>
                  </header>
                  <div className="role-group__people">
                    {items.map((row) => {
                      const index = assignments.indexOf(row);
                      const active = index === selected;
                      const person = accounts.find((account) => account.id === row.accountId);
                      const label = displayName(person);
                      return (
                        <div
                          key={`${row.accountId || 'new'}-${index}`}
                          className={active ? 'role-person is-active' : 'role-person'}
                          role="option"
                          aria-selected={active}
                          tabIndex={0}
                          data-assignment={index}
                          onClick={() => setSelected(index)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              setSelected(index);
                            }
                          }}
                        >
                          <span className="role-person__avatar" aria-hidden="true">
                            {label.slice(0, 1)}
                          </span>
                          <span className="role-person__body">
                            <b>{label}</b>
                            <span className="role-person__scope">{scopeSummary(row)}</span>
                          </span>
                          {person?.hasEventsScope === false ? <span className="role-person__alert">缺少模块权限</span> : null}
                          <span className="role-person__edit">{active ? '编辑中' : '配置'}</span>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))
            ) : (
              <div className="role-empty">
                {assignments.some((row) => row.accountId || !row.roles?.length) ? '没有匹配的人员，试试其他关键词。' : '还没有配置负责人。点击「添加负责人」开始。'}
              </div>
            )}
          </div>
        </section>
        <div className="role-editor">
          {item ? (
            <>
              <div className="role-editor__header">
                <div className="stack-1">
                  <h3 className="t-h3">{displayName(accounts.find((account) => account.id === item.accountId))}</h3>
                  {global ? <Badge tone="accent">平台总权限</Badge> : null}
                </div>
                {global ? null : <IconButton icon={Trash2} label="移除该负责人" variant="ghost" className="role-remove" disabled={locked} onClick={() => void remove()} />}
              </div>
              <div className="role-editor__sections">
                <Field
                  name="role-account"
                  label="人员"
                  options={accountOptions}
                  value={item.accountId}
                  disabled={locked}
                  onInput={(event) => onAccountChange(event.target.value)}
                />
                {global ? (
                  <RoleSection title="平台总权限">
                    <div className="role-global-card">
                      <span className="role-global-card__icon">
                        <Shield aria-hidden className="size-4" />
                      </span>
                      <span className="role-global-card__text">
                        <b>已开通</b>
                        <span className="t-caption t-muted">来自账号身份</span>
                      </span>
                      <Badge tone="neutral">只读</Badge>
                    </div>
                  </RoleSection>
                ) : (
                  <>
                    <RoleSection title="配置地区">
                      <div className="role-region-tabs" role="tablist" aria-label="配置地区">
                        {REGIONS.map((row) => (
                          <Button
                            key={row.value}
                            size="sm"
                            role="tab"
                            aria-selected={localRegion === row.value}
                            variant={localRegion === row.value ? 'accent' : 'ghost'}
                            className="role-region-tab"
                            disabled={locked}
                            onClick={() => setLocalRegion(row.value)}
                          >
                            {row.label}
                          </Button>
                        ))}
                      </div>
                    </RoleSection>
                    {localRegion === 'nanjing' ? (
                      <div className="role-editor__sections role-editor__sections--nested">
                        <RoleSection title="活动发起与负责">
                          <ChoiceGrid item={item} field="roles" entries={NANJING_ROLES.map((role) => [role, LABELS[role]] as [string, string])} disabled={locked} onToggle={patch} />
                        </RoleSection>
                        <RoleSection title="审批与发布范围">
                          <ChoiceGrid item={item} field="finalCategories" entries={ACTIVITY_CATEGORY_OPTIONS.map((value) => [value, value] as [string, string])} disabled={locked} onToggle={patch} />
                        </RoleSection>
                        <RoleSection title="专项活动范围">
                          <ChoiceGrid item={item} field="initialCategories" entries={EXTERNAL_CATEGORIES.map((value) => [value, value] as [string, string])} disabled={locked} onToggle={patch} />
                        </RoleSection>
                      </div>
                    ) : (
                      <RoleSection title="苏州权限">
                        <ChoiceGrid item={item} field="roles" entries={SUZHOU_ROLES.map((role) => [role, LABELS[role]] as [string, string])} disabled={locked} onToggle={patch} />
                      </RoleSection>
                    )}
                  </>
                )}
              </div>
            </>
          ) : (
            <div className="role-editor__empty">
              <h3 className="t-h3">选择一位负责人</h3>
              <p className="t-caption t-muted">从左侧名单选择人员编辑权限，或点击「添加负责人」配置新账号。</p>
            </div>
          )}
        </div>
      </div>
      {feedback ? (
        <div className="role-inline-feedback" aria-live="polite">
          <Notice tone={feedback.tone}>{feedback.text}</Notice>
        </div>
      ) : null}
      <div className="row-2 row-wrap">
        <Button variant="ghost" disabled={busy} onClick={close}>
          取消
        </Button>
        <span className="flex-1" />
        <Button variant="primary" loading={busy} disabled={locked} onClick={() => void save()}>
          保存活动权限
        </Button>
      </div>
    </div>
  );
}

function RoleSection({ title, children }: { title: string; children: React.ReactNode }): ReactElement {
  return (
    <div className="role-editor__section">
      <div className="role-editor__head">
        <h4 className="t-h4">{title}</h4>
      </div>
      {children}
    </div>
  );
}

function ChoiceGrid({
  item,
  field,
  entries,
  disabled,
  onToggle,
}: {
  item: RoleAssignment;
  field: CategoryKey;
  entries: [string, string][];
  disabled: boolean;
  onToggle: (field: CategoryKey, value: string, checked: boolean) => void;
}): ReactElement {
  const selected = item[field] ?? [];
  return (
    <div className="role-choice-grid">
      {entries.map(([value, label]) => (
        <Checkbox
          key={value}
          className={selected.includes(value) ? 'role-choice is-selected' : 'role-choice'}
          label={label}
          description={ROLE_DESCRIPTIONS[value]}
          checked={selected.includes(value)}
          disabled={disabled}
          onCheckedChange={(checked) => onToggle(field, value, checked === true)}
        />
      ))}
    </div>
  );
}

/** pageHead 的「权限配置」入口，仅 `role==='super_admin'`（activity-workspace-page.js:670-672）。 */
export function useRoleSettingsDrawer(): { open: (onSaved: () => void | Promise<void>) => void } {
  const { notify } = useFlash();

  const open = useCallback(
    (onSaved: () => void | Promise<void>) => {
      const holder: { current: OverlayController | null } = { current: null };
      const controller = openDrawer({
        title: '活动权限与负责人配置',
        width: 1360,
        body: <RoleSettingsBody onSaved={onSaved} notify={notify} holder={holder} />,
      });
      holder.current = controller;
    },
    [notify],
  );

  return { open };
}