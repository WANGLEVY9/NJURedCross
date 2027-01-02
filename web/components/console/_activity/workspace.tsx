'use client';

/**
 * The activity workspace shell — port of activity-workspace-page.js:657-682.
 *
 * Owns the page head, the notice strip, the directory/detail split, the width
 * resizer, the pane heading and the `?statistics=1` dispatch. The eight detail
 * branches belong to slice B (`detail.tsx`); this file only mounts them with the
 * frozen §6.5 props and never rebuilds them on a directory refresh.
 *
 * Layout notes (§2.7):
 *  - the 960px list/detail switch is pure CSS; `data-mobile-view` is an enhancement,
 *    so the server-rendered first paint is already correct;
 *  - `useMediaQuery` returns false during SSR, so auto-selection waits for hydration
 *    instead of guessing the viewport;
 *  - the directory width lives in sessionStorage (§4.1), not in a module Map (§5.5).
 */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ChevronLeft, RefreshCw } from 'lucide-react';
import { WORKSPACE_STAGES, agentWorkspaceHandoff, workspaceCategories, type AgentWorkspaceSeed } from '@njuredcross/shared/activity-workspace';
import { activitySourceRow } from '@njuredcross/shared/activity-projects';
import { SCHEDULE_ACTIVITY_NAMES } from '@njuredcross/shared/special-activity';
import type { WorkspaceDraft } from '@njuredcross/shared/activity-workspace';
import { cn } from '@/lib/cn';
import { setCssVars } from '@/lib/use-css-vars';
import { ConsoleMeta } from '@/components/console/chrome';
import { useFlash } from '@/components/console/flash';
import { Button, ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { PageHead } from '@/components/ui/panel';
import { Modal } from '@/components/ui/overlay/declarative';
import type { OverlayController } from '@/components/ui/overlay/store';
import { agentApi } from '../_ops/agent-api';
import { ActivityDetail } from './detail';
import { ActivityDirectory } from './directory';
import { ActivityRegionTitle } from './activity-bits';
import { ActivityStatisticsView } from './statistics-view';
import { useRoleSettingsDrawer } from './role-settings-drawer';
import { LinkedActivitySource, useSourceIntakeDrawer } from './source-intake-drawer';
import { createDraft } from './draft-api';
import { useUncertainAction } from './uncertain-action';
import type { CreationScope } from './activity-api';
import type { ActivityRow, CatalogEvent } from './workspace-model';
import {
  ActivityWorkspaceProvider,
  bloodWeekOptions,
  isManagedDutyContent,
  parseWorkspaceQuery,
  patchWorkspaceQuery,
  useActivityWorkspace,
  useWorkspaceSearchParams,
  workspaceHref,
} from './use-activity-workspace';

/* --------------------------------------------------------------------------
   Directory width — port of activity-directory-width.js
   -------------------------------------------------------------------------- */

const WIDTH_KEY = 'activityDirectoryWidth';
export const ACTIVITY_DIRECTORY_MIN_WIDTH = 300;
export const ACTIVITY_DIRECTORY_MAX_WIDTH = 460;
const WIDTH_STEP = 20;

export function clampActivityDirectoryWidth(value: number): number {
  if (!Number.isFinite(value)) return ACTIVITY_DIRECTORY_MIN_WIDTH;
  return Math.min(ACTIVITY_DIRECTORY_MAX_WIDTH, Math.max(ACTIVITY_DIRECTORY_MIN_WIDTH, Math.round(value)));
}

function readStoredWidth(): number {
  try {
    return clampActivityDirectoryWidth(Number(window.sessionStorage.getItem(WIDTH_KEY)));
  } catch {
    return ACTIVITY_DIRECTORY_MIN_WIDTH;
  }
}

function persistWidth(value: number): void {
  try {
    window.sessionStorage.setItem(WIDTH_KEY, String(value));
  } catch {
    /* storage unavailable — the width degrades to this session's default */
  }
}

function useDirectoryWidth(desktop: boolean, collapsed: boolean) {
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<HTMLButtonElement | null>(null);
  // Start at MIN so SSR and the first client paint agree; storage is read after mount.
  const [width, setWidth] = useState(ACTIVITY_DIRECTORY_MIN_WIDTH);
  const [limit, setLimit] = useState(ACTIVITY_DIRECTORY_MAX_WIDTH);
  const [dragging, setDragging] = useState(false);
  const widthRef = useRef(ACTIVITY_DIRECTORY_MIN_WIDTH);
  const visible = desktop && !collapsed;

  useEffect(() => {
    const stored = readStoredWidth();
    widthRef.current = stored;
    setWidth(stored);
  }, []);

  // maxWidth() (:31-35): never let the directory eat more than 48% of the split.
  useEffect(() => {
    const node = workspaceRef.current;
    if (!node) return;
    const measure = () => {
      const available = node.getBoundingClientRect().width;
      setLimit(
        available
          ? Math.min(ACTIVITY_DIRECTORY_MAX_WIDTH, Math.max(ACTIVITY_DIRECTORY_MIN_WIDTH, Math.round(available * 0.48)))
          : ACTIVITY_DIRECTORY_MAX_WIDTH,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const applied = Math.min(width, limit);

  useLayoutEffect(() => {
    setCssVars(workspaceRef.current, {
      '--activity-directory-width': desktop ? `${applied}px` : null,
    });
  }, [desktop, applied]);

  useEffect(() => {
    if (!dragging) return;
    document.body.classList.add('is-resizing-activity-directory');
    return () => document.body.classList.remove('is-resizing-activity-directory');
  }, [dragging]);

  const commit = useCallback((next: number, save = false) => {
    const clamped = clampActivityDirectoryWidth(next);
    widthRef.current = clamped;
    setWidth(clamped);
    if (save) persistWidth(clamped);
  }, []);

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (!visible || event.button !== 0) return;
    setDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    if (!dragging || !workspaceRef.current) return;
    const bounds = workspaceRef.current.getBoundingClientRect();
    commit(Math.min(event.clientX - bounds.left, limit));
  };

  const stop = (event: PointerEvent<HTMLButtonElement>) => {
    if (!dragging) return;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    persistWidth(widthRef.current);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const delta =
      event.key === 'ArrowLeft'
        ? -WIDTH_STEP
        : event.key === 'ArrowRight'
          ? WIDTH_STEP
          : event.key === 'Home'
            ? -Infinity
            : event.key === 'End'
              ? Infinity
              : undefined;
    if (delta === undefined || !visible) return;
    event.preventDefault();
    const next =
      delta === -Infinity
        ? ACTIVITY_DIRECTORY_MIN_WIDTH
        : delta === Infinity
          ? limit
          : Math.min(limit, widthRef.current + delta);
    commit(next, true);
  };

  return {
    workspaceRef,
    handleRef,
    visible,
    dragging,
    applied,
    limit,
    onPointerDown,
    onPointerMove,
    stop,
    onKeyDown,
    onDoubleClick: () => commit(ACTIVITY_DIRECTORY_MIN_WIDTH, true),
  };
}

/* --------------------------------------------------------------------------
   Pane heading (native :241-242). Branch-specific actions (恢复活动 / 移入回收站)
   are rendered by slice B inside its own content, because ActivityDetailProps is
   frozen and carries no heading slot.
   -------------------------------------------------------------------------- */

function PaneHeading({
  row,
  collapsed,
  onToggle,
  onBack,
}: {
  row: ActivityRow;
  collapsed: boolean;
  onToggle: () => void;
  onBack: () => void;
}) {
  return (
    <header className="activity-v2-heading">
      <Button
        variant="ghost"
        size="icon"
        className="activity-v2-collapse"
        aria-label={collapsed ? '展开活动列表' : '收起活动列表'}
        aria-expanded={!collapsed}
        onClick={onToggle}
      >
        {collapsed ? '›' : '‹'}
      </Button>
      <div className="activity-v2-heading__mobile-bar">
        <Button variant="ghost" icon={ChevronLeft} className="activity-v2-back" onClick={onBack}>
          返回活动列表
        </Button>
        {row.stage ? (
          <span className="activity-v2-badge activity-v2-heading__stage" data-stage={row.stage}>
            {row.statusLabel || row.stage}
          </span>
        ) : null}
      </div>
      <h2 className="t-h3 text-ink">
        <ActivityRegionTitle name={row.name} record={row} />
      </h2>
      <ol className="activity-v2-stages" aria-label="活动阶段">
        {WORKSPACE_STAGES.map((text) => (
          <li
            key={text}
            data-stage={text}
            className={text === row.stage ? 'is-current' : undefined}
            aria-current={text === row.stage ? 'step' : undefined}
          >
            {text}
          </li>
        ))}
      </ol>
    </header>
  );
}

/* --------------------------------------------------------------------------
   Navigation that respects the detail branch's leave guard (§5.5)
   -------------------------------------------------------------------------- */

function GuardedLink({
  href,
  canLeave,
  variant = 'secondary',
  children,
}: {
  href: string;
  canLeave: () => Promise<boolean>;
  variant?: 'secondary' | 'ghost';
  children: ReactNode;
}) {
  const router = useRouter();
  return (
    <ButtonLink
      variant={variant}
      href={href}
      onClick={(event) => {
        // preventDefault must be synchronous; the guard decides afterwards.
        event.preventDefault();
        void canLeave().then((allowed) => {
          if (allowed) router.push(href);
        });
      }}
    >
      {children}
    </ButtonLink>
  );
}

/* --------------------------------------------------------------------------
   新建活动 (native create(), :623-645)
   -------------------------------------------------------------------------- */

interface CreatePayload {
  requestId: string;
  content: WorkspaceDraft;
}

function CreateActivityDialog({
  open,
  onOpenChange,
  creationReady,
  canCreate,
  creationScopes,
  events,
  canLeave,
  onCreated,
  onAdopted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  creationReady: boolean;
  canCreate: boolean;
  creationScopes: CreationScope[] | null;
  events: CatalogEvent[];
  canLeave: () => Promise<boolean>;
  onCreated: (id: string) => void | Promise<void>;
  onAdopted: (event: CatalogEvent) => void | Promise<void>;
}) {
  const { notify } = useFlash();
  const sourceIntake = useSourceIntakeDrawer();
  const [name, setName] = useState('');
  const [area, setArea] = useState('');
  const [kind, setKind] = useState('');
  const nameRef = useRef<FieldHandle | null>(null);
  const createdRef = useRef<string | null>(null);
  const controllerRef = useRef<OverlayController | null>(null);
  const listId = useId();

  const agentId = useWorkspaceSearchParams().get('agentTask');
  const [seed, setSeed] = useState<AgentWorkspaceSeed | null>(null);
  const slot = seed?.content.positions[0] ?? seed?.content;

  useEffect(() => {
    if (agentId === null || !creationReady) return;
    const controller = new AbortController();
    const address = window.location.pathname;
    const current = () => !controller.signal.aborted && window.location.pathname === address &&
      new URLSearchParams(window.location.search).get('agentTask') === agentId;
    const receive = async () => {
      try {
        if (open) throw new Error('请先完成当前新建活动表单。');
        if (!canCreate) throw new Error('当前无法新建活动，请核对创建权限和草稿服务。');
        if (!agentId.trim()) throw new Error('任务编号为空。');
        const { task } = await agentApi.get(agentId, controller.signal);
        if (!current()) return;
        if (task.id !== agentId) throw new Error('返回的任务编号不一致，请重新打开任务。');
        const saved = agentWorkspaceHandoff(task);
        const { region, category } = saved.content;
        const allowed = creationScopes?.filter((scope) => scope.region === region);
        if (allowed && !allowed.length) throw new Error('当前账号不能在该地区新建活动。');
        setSeed(saved);
        setName(saved.content.name);
        setArea(region);
        setKind(!allowed || allowed.some((scope) => scope.category === category) ? category : '');
        onOpenChange(true);
      } catch (error) {
        if (current()) notify({
          tone: 'warning', title: '无法带入活动配置',
          message: error instanceof Error ? error.message : '请回到工作助手检查任务权限和已保存的配置。',
        });
      } finally {
        if (current()) patchWorkspaceQuery({ agentTask: null });
      }
    };
    void receive();
    return () => controller.abort();
  }, [agentId, canCreate, creationReady, creationScopes, notify, onOpenChange, open]);

  const action = useUncertainAction<CreatePayload>({
    confirmLabel: '开始填写',
    uncertainTitle: '创建结果待核对',
    uncertainMessage: '再次操作会使用原请求标识核对，不会另建草稿。',
  });
  const { busy, pending, uncertain, run, reset } = action;

  // A refused close keeps the dialog open; the guard must track busy/pending live.
  useLayoutEffect(() => {
    controllerRef.current?.setCloseGuard(() => !busy && !pending);
  }, [busy, pending]);

  // The URL update can render before the open state commits. Reset on an
  // actual close, never on every render of the still-closed dialog.
  useEffect(() => {
    if (!open) {
      setSeed(null);
      setName('');
      setArea('');
      setKind('');
      createdRef.current = null;
      reset();
    }
  }, [open, reset]);

  // 排班专项 offers the two standing names (native :642). Field has no `list`
  // prop, so the attribute is attached to the real input after mount.
  useEffect(() => {
    const control = nameRef.current?.control;
    if (!(control instanceof HTMLInputElement)) return;
    if (kind === '排班专项') control.setAttribute('list', listId);
    else control.removeAttribute('list');
  }, [kind, listId, open]);

  const categories = workspaceCategories(area).filter(
    (value) => !creationScopes || creationScopes.some((scope) => scope.region === area && scope.category === value),
  );
  const ready = canCreate && Boolean(name.trim()) && Boolean(area) && categories.includes(kind);

  const submit = async () => {
    if (busy || !ready) return;
    if (!(await canLeave())) return;
    if (isManagedDutyContent({ name, category: kind })) {
      notify({ tone: 'warning', title: '请在管理员中心开启省红会组宣部值班，无需新建草稿' });
      return;
    }
    const ok = await run(
      () => ({
        requestId: crypto.randomUUID(),
        // Manual creation sends just identity. The assistant contributes only
        // validated form fields and only after this explicit confirmation.
        content: {
          ...(seed && kind !== '排班专项' ? seed.content : {}),
          ...(seed && kind === '排班专项' ? { description: seed.content.description, work: slot?.work } : {}),
          name,
          region: area,
          category: kind,
          ...(kind === '排班专项'
            ? { bookingMode: 'grouped', special: { v: 1, type: 'schedule', dates: [], places: [], cutoffMinutes: 1440 } }
            : {}),
        } as unknown as WorkspaceDraft,
      }),
      async (payload) => {
        const result = await createDraft(payload);
        createdRef.current = result.id;
      },
    );
    if (!ok) return;
    onOpenChange(false);
    if (createdRef.current) await onCreated(createdRef.current);
  };

  const adopt = async () => {
    if (busy || uncertain) return;
    if (!(await canLeave())) return;
    onOpenChange(false);
    sourceIntake.open(events, onAdopted);
  };

  return (
    <Modal
      open={open}
      title="新建活动"
      dismissible={false}
      onOpenChange={onOpenChange}
      onController={(controller) => {
        controllerRef.current = controller;
      }}
      footer={
        <>
          <Button variant="secondary" disabled={busy || uncertain} onClick={() => void adopt()}>
            来源活动纳入
          </Button>
          <Button variant="ghost" disabled={busy || Boolean(pending)} onClick={() => void controllerRef.current?.close()}>
            取消
          </Button>
          <Button variant="primary" disabled={busy || !ready} onClick={() => void submit()}>
            {action.confirmLabel}
          </Button>
        </>
      }
    >
      <div className="stack-3">
        {seed && slot ? (
          <Notice
            tone={seed.checkLimit || kind === '排班专项' ? 'warning' : 'info'}
            title="已带入工作助手的配置"
            className="min-w-0 [overflow-wrap:anywhere]"
          >
            <p>{seed.label} · {slot.date} {slot.start}–{slot.end} · {slot.location}</p>
            <p>{seed.content.positions[0]?.name || '单岗位'} · 计划录取 {slot.capacity} 人，报名上限 {seed.limit} 人。</p>
            {kind === '排班专项'
              ? <p>排班专项仅带入基本信息和工作内容。请在草稿中另行填写排班日期、地点与各班次安排。</p>
              : seed.checkLimit ? <p>名额超过草稿支持的范围，未设置额外名额。请在草稿中核对人数与弹性名额。</p> : null}
            <p>请核对地区与类别。点击“开始填写”只会创建草稿。</p>
          </Notice>
        ) : null}
        <Field
          ref={nameRef}
          name="name"
          label="活动名称"
          required
          maxLength={500}
          value={name}
          disabled={busy || uncertain}
          onInput={(event) => setName(event.target.value)}
        />
        <datalist id={listId}>
          {SCHEDULE_ACTIVITY_NAMES.map((value) => <option key={value} value={value} />)}
        </datalist>
        <Field
          name="region"
          label="活动地区"
          required
          value={area}
          disabled={busy || uncertain}
          options={[
            { value: '', label: '请选择' },
            ...['nanjing', 'suzhou'].map((value) => ({
              value,
              label: value === 'nanjing' ? '南京地区' : '苏州地区',
              disabled: Boolean(creationScopes) && !creationScopes?.some((scope) => scope.region === value),
            })),
          ]}
          onInput={(event) => {
            setArea(event.target.value);
            setKind('');
          }}
        />
        <Field
          name="category"
          label="活动类别"
          required
          value={kind}
          disabled={busy || uncertain || !area}
          options={[{ value: '', label: area ? '请选择' : '请先选择地区' }, ...categories.map((value) => ({ value, label: value }))]}
          onInput={(event) => setKind(event.target.value)}
        />
      </div>
    </Modal>
  );
}

/* --------------------------------------------------------------------------
   The shell
   -------------------------------------------------------------------------- */

/**
 * `?statistics=1` is a separate page shape with its own title/crumb (native
 * activity-statistics.js), so the meta lives here rather than in the route file.
 */
export function ActivityWorkspaceMeta() {
  // Reads the URL directly: mounting a second useActivityWorkspace() here would
  // start a second catalog round outside the shell's provider.
  const searchParams = useSearchParams();
  const statistics = parseWorkspaceQuery(searchParams.toString()).statistics;
  return <ConsoleMeta title={statistics ? '分类统计' : '活动管理'} crumb={statistics ? '分类统计' : '活动管理'} />;
}

export function ActivityWorkspace() {
  const value = useActivityWorkspace();
  const {
    rows,
    selected,
    query,
    pathname,
    recycling,
    desktop,
    notices,
    sequence,
    capabilities,
    creationScopes,
    canCreate,
    createTitle,
    superAdmin,
    roleSettingsEnabled,
    statisticsEnabled,
    events,
    refresh,
    reload,
    openCreated,
    refreshDirectory,
    returnToDirectory,
    canLeave,
  } = value;
  const [collapsed, setCollapsed] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  // Destructured into locals: the compiler taints an object that carries refs, so
  // the resizer's plain values must not travel inside one during render.
  const {
    workspaceRef,
    handleRef,
    visible: resizerVisible,
    dragging,
    applied,
    limit,
    onPointerDown,
    onPointerMove,
    stop,
    onKeyDown,
    onDoubleClick,
  } = useDirectoryWidth(desktop, collapsed);
  const roleSettings = useRoleSettingsDrawer();

  const row = query.source === null ? rows.find((item) => item.id === selected) ?? null : null;
  const showLinkedSource = value.loaded && query.source !== null && !activitySourceRow(rows, query.source);

  const onCreated = useCallback(
    async (id: string) => {
      await openCreated('draft', id);
      setCollapsed(false);
    },
    [openCreated],
  );

  const onAdopted = useCallback(
    (event: CatalogEvent) => openCreated('event', event._id),
    [openCreated],
  );

  // Every hook above runs unconditionally; the statistics dispatch is a render
  // branch, exactly like native :60 returning before any directory logic.
  if (query.statistics) return <ActivityStatisticsView />;

  return (
    <ActivityWorkspaceProvider value={value}>
      <div className="wspad activity-v2" data-mobile-view={selected ? 'detail' : 'list'}>
        <PageHead
          title="活动管理"
          actions={
            <>
              <GuardedLink href={workspaceHref(pathname, { history: recycling ? '1' : 'trash' })} canLeave={canLeave}>
                {recycling ? '返回历史活动' : '回收站'}
              </GuardedLink>
              {!recycling && superAdmin ? (
                <Button
                  variant="secondary"
                  disabled={!roleSettingsEnabled}
                  onClick={() => {
                    void canLeave().then((allowed) => {
                      if (allowed) roleSettings.open(() => refresh());
                    });
                  }}
                >
                  权限配置
                </Button>
              ) : null}
              {!recycling && statisticsEnabled ? (
                <GuardedLink href={workspaceHref(pathname, { statistics: '1' })} canLeave={canLeave}>
                  分类统计
                </GuardedLink>
              ) : null}
              {!recycling ? (
                <Button
                  variant="primary"
                  disabled={!canCreate}
                  title={createTitle || undefined}
                  onClick={() => {
                    patchWorkspaceQuery({ agentTask: null });
                    setCreateOpen(true);
                  }}
                >
                  新建活动
                </Button>
              ) : null}
              <Button variant="secondary" icon={RefreshCw} onClick={refresh}>
                刷新
              </Button>
            </>
          }
        />
        {notices.length ? (
          <div className="activity-v2-message stack-2">
            {notices.map((notice) => (
              <Notice key={notice.text} tone={notice.tone}>
                {notice.text}
              </Notice>
            ))}
          </div>
        ) : null}
        {showLinkedSource && (query.source ? (
          <LinkedActivitySource key={query.source} sourceKey={query.source} events={events} onAdopted={onAdopted} />
        ) : <Notice tone="warning">无法定位对应来源活动，链接中的来源编号不正确。</Notice>)}
        <div
          ref={workspaceRef}
          className={cn('activity-v2-workspace', resizerVisible && 'has-directory-resizer', collapsed && 'is-directory-collapsed')}
        >
          <ActivityDirectory value={value} />
          <button
            ref={handleRef}
            type="button"
            role="separator"
            className="activity-v2-directory-resizer"
            hidden={!resizerVisible}
            data-dragging={dragging || undefined}
            aria-label="调整活动列表宽度"
            aria-orientation="vertical"
            aria-valuemin={ACTIVITY_DIRECTORY_MIN_WIDTH}
            aria-valuemax={limit}
            aria-valuenow={applied}
            aria-controls="activity-directory"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={stop}
            onPointerCancel={stop}
            onLostPointerCapture={stop}
            onKeyDown={onKeyDown}
            onDoubleClick={onDoubleClick}
          />
          <section className="activity-v2-detail" aria-label="活动操作工作区">
            {row ? (
              <>
                <PaneHeading row={row} collapsed={collapsed} onToggle={() => setCollapsed((previous) => !previous)} onBack={returnToDirectory} />
                <ActivityDetail
                  key={row.id}
                  row={row}
                  sequence={sequence}
                  onDirectorySync={() => void (row.draft ? reload() : refreshDirectory())}
                  capabilities={capabilities}
                  weekOptions={bloodWeekOptions(rows, row, query.history === '1')}
                  onWeekChange={value.select}
                />
              </>
            ) : (
              <EmptyState title="选择活动开始管理" />
            )}
          </section>
        </div>
        <CreateActivityDialog
          open={createOpen}
          onOpenChange={setCreateOpen}
          creationReady={value.loaded && value.draftsLoaded}
          canCreate={canCreate && !recycling}
          creationScopes={creationScopes}
          events={events}
          canLeave={canLeave}
          onCreated={onCreated}
          onAdopted={onAdopted}
        />
      </div>
    </ActivityWorkspaceProvider>
  );
}
