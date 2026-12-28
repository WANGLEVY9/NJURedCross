'use client';

/**
 * 管理员中心 — port of `public/app/console/pages/admin.js`.
 *
 * Views: 我的账号 / 工作区偏好, plus 系统状态 / 操作记录 for accounts with the
 * settings scope. The active view lives in `?view=` (native `patchQuery`), so a
 * tab change is a query patch on the same document, never a remount.
 *
 * Deliberate first-wave deviation: the privileged configuration dialogs native
 * opens from here (mail settings, workspace roles, activity approvers, duplicate
 * people, hours sync, registry enable, duty roster, blood schedule) are separate
 * native modules outside this wave. Their rows stay visible and labelled 待迁移
 * instead of disappearing, and each group explains why the row is inert.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { CONSOLE_SECTIONS } from '@njuredcross/shared/console-sections';
import { DUTY_CAPACITY } from '@njuredcross/shared/special-activity';
import { Badge } from '@/components/ui/badge';
import { Notice } from '@/components/ui/notice';
import { PageHead } from '@/components/ui/panel';
import { Segmented } from '@/components/ui/segmented';
import { SkeletonRows } from '@/components/ui/skeleton';
import { useAsyncRegion } from '@/components/ui/async-region';
import { getSessionState, onSessionChange, type SessionState, type SessionUser } from '@/lib/api';
import { hasPermission } from '@/lib/console-access';
import { cn } from '@/lib/cn';
import { timeBrowserPhase } from '@/lib/telemetry';
import { ConsoleLink } from '../console-link';
import { CONSOLE_ICONS, FALLBACK_ICON } from '../icons';
import { AdminAuditView, AdminStatusView, AdminWorkspaceView } from './admin-settings';
import { readManagementTools, type ManagementToolsPayload } from './ops-api';
import { OpsFacts, OpsLinkButton, useOpsPaint } from './ops-bits';

const UserIcon = CONSOLE_ICONS.user ?? FALLBACK_ICON;
const LockIcon = CONSOLE_ICONS.lock ?? FALLBACK_ICON;
const ArrowRightIcon = CONSOLE_ICONS.arrowRight ?? FALLBACK_ICON;

type NamedUser = SessionUser & { label?: string; role?: string; roleLabel?: string; avatarUrl?: string };

interface AdminAction {
  iconName: string;
  title: string;
  description?: string;
  href?: string;
  /** The native dialog behind this row has not been ported in this wave. */
  deferred?: boolean;
}

const DEFERRED_NOTE = '这些配置工具仍在原生管理端维护，迁移完成前此处只读，不会发起任何写入。';

/** admin.js:16-29 — the accessible name is the title only, never the description. */
function ActionRow({ action, onClick }: { action: AdminAction; onClick?: () => void }) {
  const Icon = CONSOLE_ICONS[action.iconName] ?? FALLBACK_ICON;
  const body = (
    <>
      <span className="ops-action__icon" aria-hidden>
        <Icon className="size-4" />
      </span>
      <span className="ops-action__body">
        <span className="ops-action__title t-secondary t-strong">{action.title}</span>
        {action.description ? <span className="ops-action__desc t-caption t-muted">{action.description}</span> : null}
      </span>
      {action.deferred ? (
        <Badge tone="warning">待迁移</Badge>
      ) : (
        <ArrowRightIcon aria-hidden className="ops-action__go size-4" />
      )}
    </>
  );
  if (action.deferred) {
    return (
      <button type="button" className="ops-action" data-deferred="true" aria-label={action.title} disabled>
        {body}
      </button>
    );
  }
  if (action.href) {
    return (
      <ConsoleLink href={action.href} className="ops-action" aria-label={action.title}>
        {body}
      </ConsoleLink>
    );
  }
  return (
    <button type="button" className="ops-action" aria-label={action.title} onClick={onClick}>
      {body}
    </button>
  );
}

/** admin.js:32-39 — one card per family, two columns inside, never a full-width block. */
function ActionGroup({
  title,
  description,
  items,
  special = false,
  deferred = false,
}: {
  title: string;
  description?: string;
  items: AdminAction[];
  special?: boolean;
  deferred?: boolean;
}) {
  if (!items.length) return null;
  return (
    <section className={cn('ops-card', special && 'ops-card--special')}>
      <div className="ops-card__head">
        <div>
          <h2 className="ops-card__title t-h3 text-ink">{title}</h2>
          {description ? <p className="ops-card__desc t-secondary t-muted">{description}</p> : null}
        </div>
      </div>
      {deferred ? (
        <Notice tone="info" className="ops-card__notice">
          {DEFERRED_NOTE}
        </Notice>
      ) : null}
      <div className={cn('ops-actions', items.length === 1 && 'ops-actions--single')}>
        {items.map((action) => (
          <ActionRow action={action} key={action.title} />
        ))}
      </div>
    </section>
  );
}

function AccountCard({ user }: { user: NamedUser }) {
  return (
    <section className="ops-card ops-card--profile">
      <div className="ops-card__head">
        <div>
          <h2 className="ops-card__title t-h3 text-ink">当前账号</h2>
          <p className="ops-card__desc t-secondary t-muted">账号资料与本次会话的管理权限。</p>
        </div>
      </div>
      <div className="ops-profile">
        <div className="ops-profile__identity">
          <span className="ops-profile__avatar" aria-hidden>
            {user.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- avatar bytes come from the API, not the asset pipeline
              <img src={user.avatarUrl} alt="" width={52} height={52} decoding="async" />
            ) : (
              <UserIcon className="size-6" />
            )}
          </span>
          <div className="ops-profile__meta">
            <h3 className="ops-profile__name t-h3 text-ink">{user.label || user.username || '管理员'}</h3>
            <div className="ops-profile__subs">
              <Badge tone="accent">{user.roleLabel || '运营管理员'}</Badge>
              <span className="t-caption t-muted">{user.username || '—'}</span>
            </div>
          </div>
        </div>
        <div className="ops-profile__actions">
          <OpsLinkButton href="/me" variant="secondary" size="md" icon={UserIcon}>
            维护个人资料
          </OpsLinkButton>
          <OpsLinkButton href="/change-password" variant="secondary" size="md" icon={LockIcon}>
            修改登录密码
          </OpsLinkButton>
        </div>
      </div>
    </section>
  );
}

function SessionCard({ user }: { user: NamedUser }) {
  const permissions = CONSOLE_SECTIONS.filter((section) => section.scope && hasPermission(section.scope));
  return (
    <section className="ops-card ops-card--aside">
      <div className="ops-card__head">
        <div>
          <h2 className="ops-card__title t-h3 text-ink">会话与权限</h2>
        </div>
      </div>
      <div className="ops-aside">
        <OpsFacts
          items={[
            { label: '登录账号', value: user.username || '—' },
            { label: '账号角色', value: user.roleLabel || user.role || '—' },
            { label: '可管理板块', value: `${permissions.length} 个` },
          ]}
        />
        <div className="ops-aside__perms">
          <p className="ops-aside__label t-label">权限范围</p>
          <div className="ops-profile__permissions">
            {permissions.length ? (
              permissions.map((section) => (
                <Badge tone="neutral" key={section.path}>
                  {section.label}
                </Badge>
              ))
            ) : (
              <span className="t-caption t-muted">当前仅有基础访问权限。</span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function ShortcutCard({ onStatus, canSettings }: { onStatus: () => void; canSettings: boolean }) {
  if (!canSettings) return null;
  return (
    <section className="ops-card">
      <div className="ops-card__head">
        <div>
          <h2 className="ops-card__title t-h3 text-ink">快捷入口</h2>
        </div>
      </div>
      <div className="ops-actions ops-actions--single">
        <ActionRow
          action={{ iconName: 'activity', title: '系统状态', description: '数据源、连接与运行状态。' }}
          onClick={onStatus}
        />
        <ActionRow
          action={{
            iconName: 'clipboard',
            title: '操作日志',
            description: '按角色、板块与类型检索全平台操作。',
            href: '/console/audit',
          }}
        />
      </div>
    </section>
  );
}

/** admin.js:132-140 — capability-gated tools; a failed read leaves them hidden. */
function ActivityTools({ payload }: { payload: ManagementToolsPayload }) {
  const capabilities = payload.capabilities ?? {};
  const items: AdminAction[] = [];
  if (capabilities.enableRegistry) {
    items.push({
      iconName: 'file',
      title: '启用长期登记项目',
      description: '省血液献血车、成分献血的登记与核验。',
      deferred: true,
    });
    items.push({
      iconName: 'calendar',
      title: '省红会组宣部值班',
      description: `工作日上下午两班，每班${DUTY_CAPACITY}人。`,
      deferred: true,
    });
  }
  if (capabilities.bloodSchedule) {
    items.push({ iconName: 'heart', title: '献血车排班', description: '查看排班，维护周次与发布。', deferred: true });
  }
  return <ActionGroup title="活动专项管理" description="长期登记与常态排班，统一维护。" items={items} special deferred />;
}

function ProfileView({ user, onStatus }: { user: NamedUser; onStatus: () => void }) {
  const tools = useAsyncRegion<ManagementToolsPayload>({ load: () => readManagementTools() });
  const groups: ReactNode[] = [];

  if (user.role === 'super_admin') {
    groups.push(
      <ActionGroup
        key="content"
        title="通知与内容"
        description="邮件模板、班次提醒与献血车参与说明。"
        deferred
        items={[
          { iconName: 'mail', title: '邮件模板与参与说明', description: '统一维护各类邮件正文、提醒与参与须知。', deferred: true },
          { iconName: 'clock', title: '明日活动提醒', description: '配置前一天自动提醒时间与活动参与邮件。', deferred: true },
        ]}
      />,
    );
    groups.push(
      <ActionGroup
        key="people"
        title="权限与人员"
        description="活动审核人、地区负责人与人员资料核对。"
        deferred
        items={[
          { iconName: 'shield', title: '活动权限与负责人配置', description: '按地区与类别配置审核人与负责人。', deferred: true },
          { iconName: 'user', title: '历史活动审核人配置', description: '为往期活动补配审核人。', deferred: true },
          { iconName: 'users', title: '人员资料核对', description: '按学号检查重复人员与姓名冲突。', deferred: true },
          { iconName: 'clock', title: '时长入账与同步', description: '查看两张汇总表入账结果并核对失败记录。', deferred: true },
        ]}
      />,
    );
  }

  const tail: AdminAction[] = [];
  if (hasPermission('events')) {
    tail.push({ iconName: 'calendar', title: '历史活动', description: '查看权限范围内已结束的活动。', href: '/console/events?history=1' });
  }
  if (hasPermission('data')) {
    tail.push({
      iconName: 'table',
      title: '数据维护',
      description: '查看业务表与字段；业务操作请优先在对应板块完成。',
      href: '/console/data',
    });
  }

  return (
    <div className="ops-admin">
      <div className="ops-admin__main">
        <AccountCard user={user} />
        {groups}
        {tools.data ? <ActivityTools payload={tools.data} /> : null}
        {tools.loading && !tools.loaded ? <SkeletonRows count={2} /> : null}
        <ActionGroup key="history" title="数据与历史" items={tail} />
      </div>
      <div className="ops-admin__side">
        <SessionCard user={user} />
        <ShortcutCard canSettings={hasPermission('settings')} onStatus={onStatus} />
      </div>
    </div>
  );
}

export function AdminCenterView() {
  useOpsPaint();
  const route = usePathname();
  const router = useRouter();
  const search = useSearchParams();
  const [session, setSession] = useState<SessionState>(getSessionState);
  useEffect(() => onSessionChange(setSession), []);

  const canSettings = hasPermission('settings');
  const views = [
    { value: 'profile', label: '我的账号' },
    { value: 'workspace', label: '工作区偏好' },
    ...(canSettings ? [{ value: 'status', label: '系统状态' }, { value: 'audit', label: '操作记录' }] : []),
  ];
  const requested = search.get('view');
  const active = views.find((view) => view.value === requested)?.value ?? 'profile';

  /** Native `patchQuery({ view }, { navigate: false })` — same document, no remount. */
  const setView = (value: string) => {
    void timeBrowserPhase(route, 'navigation', () => {
      router.replace(`${route}?view=${encodeURIComponent(value)}`, { scroll: false });
    });
  };

  const user = (session.user ?? {}) as NamedUser;

  return (
    <div className="ops-module ops-admin-center">
      <PageHead title="管理员中心" description="管理自己的账号与工作区，查看系统状态和操作记录。" />
      <div className="ops-tabs">
        <Segmented items={views} value={active} ariaLabel="管理员中心视图" onChange={setView} />
      </div>
      {active === 'profile' ? <ProfileView user={user} onStatus={() => setView('status')} /> : null}
      {active === 'workspace' ? <AdminWorkspaceView /> : null}
      {active === 'status' ? <AdminStatusView /> : null}
      {active === 'audit' ? <AdminAuditView /> : null}
    </div>
  );
}