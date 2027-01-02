'use client';

/**
 * 任务队列 + 借用申请（S2 独占）—— materials-preview.js:908-937、:991-1036
 *
 * 签名冻结于 spec §1.5：两个区域都接收 MaterialsRegionProps，壳层常驻挂载并用
 * hidden 切换（D5），所以这里绝不条件卸载、也不自建 tab 栏。
 * 行集合与服务端排序照抄原生：申请表格先 reverse() 再按筛选过滤，不重排。
 * 写操作一律离开表格进 Drawer（NOTES §3）；rowMenu 的「审批通过」只打开 inspector。
 */
import { useCallback, useMemo, useState, type ReactElement } from 'react';
import { applicationActions } from '@njuredcross/shared/materials-model';
import * as fmt from '@njuredcross/shared/format';
import { useConsoleRecordLink } from '@/components/console/use-console-record-link';
import { useFlash } from '@/components/console/flash';
import { useConsoleChrome } from '@/components/console/chrome';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { Field } from '@/components/ui/field';
import type { MenuItem } from '@/components/ui/overlay/store';
import { Panel } from '@/components/ui/panel';
import { Queue, QueueRow, type QueuePriority } from '@/components/ui/queue';
import { ApplicationStatus, useMaterialsQuery } from '../bits';
import {
  APPLICATION_FILTERS,
  isApplicationFilter,
  type ApplicationFilter,
  type MaterialApplication,
  type MaterialsRegionProps,
} from '../model';
import { approvalBadge, showApplicationInspector } from './application-inspector';
import { useApplicationDrawers } from './drawers';

const EyeIcon = CONSOLE_ICONS.eye ?? FALLBACK_ICON;
const CheckIcon = CONSOLE_ICONS.check ?? FALLBACK_ICON;
const UploadIcon = CONSOLE_ICONS.upload ?? FALLBACK_ICON;
const DownloadIcon = CONSOLE_ICONS.download ?? FALLBACK_ICON;
const ArrowRightIcon = CONSOLE_ICONS.arrowRight ?? FALLBACK_ICON;
const ChevronRightIcon = CONSOLE_ICONS.chevronRight ?? FALLBACK_ICON;

/** MP:909-913 —— 四组的 label / 数据源 / 空态文案逐字照抄。 */
const TASK_GROUPS: { key: ApplicationFilter; label: string; empty: string }[] = [
  { key: 'pending', label: '待审批借用', empty: '暂无待审批申请。' },
  { key: 'checkout', label: '待出库借用', empty: '暂无等待出库的申请。' },
  { key: 'overdue', label: '逾期未还', empty: '暂无逾期记录。' },
  { key: 'abnormal', label: '归还异常', empty: '暂无归还异常。' },
];

export function TasksRegion({ snapshot, reload, navigate }: MaterialsRegionProps): ReactElement {
  const { openInspector, closeInspector, refreshTodos } = useConsoleChrome();
  const { openReject, openFulfilment, host } = useApplicationDrawers(snapshot.inventory);
  const [selected, setSelected] = useState<string | null>(null);

  const afterWrite = useCallback(() => {
    closeInspector();
    void reload();
    void refreshTodos();
  }, [closeInspector, refreshTodos, reload]);

  const inspect = useCallback(
    (application: MaterialApplication) => {
      setSelected(application.id);
      showApplicationInspector(application, {
        inventory: snapshot.inventory,
        reload,
        refreshTodos,
        openInspector,
        closeInspector,
        openReject,
        openFulfilment,
        goToCheckout: (row) => {
          if (applicationActions(row).canCheckout) openFulfilment(row, 'checkout', afterWrite);
        },
        onClose: () => setSelected(null),
      });
    },
    [afterWrite, closeInspector, openFulfilment, openInspector, openReject, refreshTodos, reload, snapshot.inventory],
  );

  const groups = useMemo(
    () =>
      TASK_GROUPS.map((group) => {
        const source =
          group.key === 'pending'
            ? snapshot.pending
            : group.key === 'checkout'
              ? snapshot.applications.filter((application) => applicationActions(application).canCheckout)
              : group.key === 'overdue'
                ? snapshot.overdue
                : snapshot.abnormalReturns;
        // MP:916-917 —— overdue 按天数降序，其余按拟归还日期字符串降序（空串排最后）。
        const items = [...source].sort((a, b) =>
          group.key === 'overdue'
            ? b.overdueDays - a.overdueDays
            : String(b.plannedReturnDate || '').localeCompare(String(a.plannedReturnDate || '')),
        );
        return { ...group, items };
      }),
    [snapshot],
  );

  return (
    <div className="stack-4 mt-app-tasks" data-selected={selected ?? undefined}>
      <div className="grid gap-4 xl:grid-cols-2">
        {groups.map((group) => (
          <Panel
            key={group.key}
            title={group.label}
            className="mt-app-task-group"
            actions={
              <>
                <Badge tone={group.key === 'checkout' ? 'neutral' : 'error'}>{`${group.items.length} 单`}</Badge>
                {group.items.length ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    iconAfter={ArrowRightIcon}
                    aria-label={`查看全部${group.label}`}
                    onClick={() => navigate('applications', group.key)}
                  >
                    查看全部
                  </Button>
                ) : null}
              </>
            }
          >
            <div className="stack-3">
              <Queue className="mt-app-task-list">
                {group.items.slice(0, 3).map((application) => {
                  const priority: QueuePriority = group.key === 'overdue' ? 'high' : group.key === 'pending' ? 'medium' : 'low';
                  return (
                    <QueueRow
                      key={application.id}
                      type={`拟归还 ${fmt.date(application.plannedReturnDate)}`}
                      title={application.purpose}
                      detail={`${application.applicant} · ${application.items}`}
                      priority={priority}
                      meta={
                        application.overdueDays ? (
                          <Badge tone="error">{`逾期 ${application.overdueDays} 天`}</Badge>
                        ) : (
                          <ApplicationStatus status={application.status} />
                        )
                      }
                      action={<ChevronRightIcon aria-hidden className="size-4 t-faint" />}
                      onClick={() => inspect(application)}
                    />
                  );
                })}
              </Queue>
              {group.items.length ? null : <p className="t-caption t-muted">{group.empty}</p>}
              {group.items.length > 3 ? (
                <p className="t-caption t-muted">
                  {`显示前 3 单，另有 ${group.items.length - 3} 单，点击“查看全部”处理。`}
                </p>
              ) : null}
            </div>
          </Panel>
        ))}
      </div>
      {host}
    </div>
  );
}

export function ApplicationsRegion({ snapshot, reload, navigate }: MaterialsRegionProps): ReactElement {
  const { openInspector, closeInspector, refreshTodos } = useConsoleChrome();
  const { searchParams } = useMaterialsQuery();
  const { openReject, openFulfilment, host } = useApplicationDrawers(snapshot.inventory);
  const [selected, setSelected] = useState<string | null>(null);

  const filterParam = searchParams.get('filter');
  const filter: ApplicationFilter = isApplicationFilter(filterParam) ? filterParam : 'all';

  const afterWrite = useCallback(() => {
    closeInspector();
    void reload();
    void refreshTodos();
  }, [closeInspector, refreshTodos, reload]);

  /**
   * MP:861-863 goToCheckout：再查一次 canCheckout 才动手。
   * 原生导航到 /console/materials/intake?applicationId=…（S3 的独立 document），
   * 该路由本轮尚未迁移，就地打开同一份借还抽屉的 checkout 分支，避免死链。
   */
  const goToCheckout = useCallback(
    (application: MaterialApplication) => {
      if (!applicationActions(application).canCheckout) return;
      openFulfilment(application, 'checkout', afterWrite);
    },
    [afterWrite, openFulfilment],
  );

  const openReturn = useCallback(
    (application: MaterialApplication) => {
      openFulfilment(application, 'return', afterWrite);
    },
    [afterWrite, openFulfilment],
  );

  const inspect = useCallback(
    (application: MaterialApplication) => {
      setSelected(application.id);
      showApplicationInspector(application, {
        inventory: snapshot.inventory,
        reload,
        refreshTodos,
        openInspector,
        closeInspector,
        openReject,
        openFulfilment,
        goToCheckout,
        onClose: () => setSelected(null),
      });
    },
    [closeInspector, goToCheckout, openFulfilment, openInspector, openReject, refreshTodos, reload, snapshot.inventory],
  );

  const { notify } = useFlash();
  useConsoleRecordLink('application', 'inventory', true, (id) => {
    const target = snapshot.applications.find((row) => row.id === id);
    if (target) inspect(target);
    else {
      closeInspector();
      notify({ tone: 'warning', title: '当前列表未找到对应记录', message: '记录可能已变更或当前不可见，请刷新列表核对。' });
    }
  }, 'applications');

  // MP:998-1002 —— 服务端已按 overdueDays 降序，reverse() 后升序；筛选只过滤不重排。
  const rows = useMemo(() => {
    const selectedIds = new Set(
      (filter === 'pending'
        ? snapshot.pending
        : filter === 'overdue'
          ? snapshot.overdue
          : filter === 'abnormal'
            ? snapshot.abnormalReturns
            : []
      ).map((application) => application.id),
    );
    return [...snapshot.applications].reverse().filter(
      (application) =>
        filter === 'all'
        || (filter === 'borrowed'
          ? !application.returned && application.status.includes('借出')
          : filter === 'checkout'
            ? applicationActions(application).canCheckout
            : selectedIds.has(application.id)),
    );
  }, [filter, snapshot]);

  const columns: DataTableColumn<MaterialApplication>[] = [
    {
      key: 'purpose',
      label: '借用用途',
      strong: true,
      render: (row) => (
        <div className="stack-1">
          <span className="t-secondary t-strong t-clamp-1">{row.purpose}</span>
          <span className="t-caption t-clamp-1">{row.items}</span>
        </div>
      ),
    },
    { key: 'applicant', label: '申请人' },
    { key: 'quantity', label: '件数', align: 'right' },
    {
      key: 'plannedReturnDate',
      label: '拟归还',
      render: (row) => <span>{fmt.date(row.plannedReturnDate)}</span>,
    },
    {
      key: 'status',
      label: '状态',
      sortable: false,
      render: (row) => (
        <div className="row-2 row-wrap">
          <ApplicationStatus status={row.status} />
          {row.overdueDays ? <Badge tone="error">{`逾期 ${row.overdueDays}`}</Badge> : null}
        </div>
      ),
    },
    {
      key: 'approval',
      label: '审批',
      render: (row) => {
        const approval = approvalBadge(row);
        return <Badge tone={approval.tone}>{approval.label}</Badge>;
      },
    },
    {
      key: 'checkoutAction',
      label: '出库登记',
      sortable: false,
      render: (row) =>
        applicationActions(row).canCheckout ? (
          // MP:1013 —— 必须阻止冒泡，否则点按钮会同时触发行点击打开 inspector。
          <div
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
          >
            <Button variant="secondary" size="sm" onClick={() => goToCheckout(row)}>登记出库</Button>
          </div>
        ) : (
          <span className="t-caption">—</span>
        ),
    },
  ];

  const buildRowMenu = useCallback(
    (row: MaterialApplication): MenuItem[] => {
      const actions = applicationActions(row);
      return [
        { label: '查看申请详情', icon: EyeIcon, onSelect: () => inspect(row) },
        { separator: true },
        // MP:1028 —— 菜单里的「审批通过」只打开 inspector，不直接写。
        { label: '审批通过', icon: CheckIcon, disabled: !actions.canApprove, onSelect: () => inspect(row) },
        { label: '登记出库', icon: UploadIcon, disabled: !actions.canCheckout, onSelect: () => goToCheckout(row) },
        { label: '登记归还', icon: DownloadIcon, disabled: !actions.canReturn, onSelect: () => openReturn(row) },
      ];
    },
    [goToCheckout, inspect, openReturn],
  );

  return (
    <div className="stack-3 mt-app-list" data-selected={selected ?? undefined}>
      <div className="stack-1">
        <h2 className="t-h3">{APPLICATION_FILTERS.find((entry) => entry.value === filter)?.label ?? '全部申请'}</h2>
        <p className="t-caption t-muted">点击申请查看详情，办理审批、出库与归还。</p>
      </div>
      <DataTable<MaterialApplication>
        columns={columns}
        rows={rows}
        getKey={(row) => row.id}
        initialSort={{ key: 'plannedReturnDate', direction: 'desc' }}
        searchPlaceholder="搜索用途、物资或申请人"
        searchKeys={['purpose', 'items', 'applicant', 'code']}
        countLabel={(count) => `${count} / ${rows.length} 单 · 全部 ${snapshot.applications.length} 单`}
        onRowClick={inspect}
        buildRowMenu={buildRowMenu}
        mobileCards
        filters={
          <Field
            label="借用状态"
            name="applicationFilter"
            value={filter}
            options={APPLICATION_FILTERS}
            onInput={(event) => navigate('applications', event.target.value)}
          />
        }
      />
      {host}
    </div>
  );
}
