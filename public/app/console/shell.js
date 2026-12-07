import { CONSOLE_SECTIONS, consoleSection } from './navigation.js';
import { themeButton } from '../ui/theme-picker.js';
import { brandLockup } from '../ui/brand-lockup.js';
/* ==========================================================================
   console/shell.js — the internal operations workspace.
   Layout: navigation rail · centre workspace · right context inspector.
   The shell owns chrome, shortcuts, notifications and the inspector so pages
   only describe their own content.
   ========================================================================== */

import { h, icon, clear, trapFocus } from '../core/dom.js';
import { swapView } from '../core/motion.js';
import { navigate, refreshCurrent, prefetchRoute } from '../core/router.js';
import { createScrollState } from './scroll-state.js';
import {
  registerCommands,
  registerSearchProvider,
  openPalette,
  closePalette,
} from '../ui/palette.js';
import { button, iconButton, tooltip, avatar, statusIndicator, badge, queueRow, emptyState, skeletonRows, errorState, field, runWithLoading } from '../ui/primitives.js';
import { openDrawer, menuFromTrigger, confirmAction } from '../ui/overlay.js';
import { consoleApi, getSessionState, hasPermission, logout, onSessionChange, patchSessionUser, prefetchRead } from '../core/api.js';
import { prefs } from '../core/store.js';
import { bindKeys, MOD_LABEL } from '../core/keys.js';
import { notify, reportError } from '../core/toast.js';
import * as fmt from '../core/format.js';
import { taskRoute } from './task-route.js';

const NAV_GROUPS = [{ group: null, items: CONSOLE_SECTIONS }];
/**
 * 悬停或键盘聚焦时预先取回该模块的第一屏数据。
 * 只覆盖回源最贵的几个模块，且只在会话有效、当前没有更快路径时触发。
 */
const NAV_PREFETCH = {
  '/console/events': '/api/volunteer/workflow/catalog',
  '/console/overview': ['/api/notifications/overview', '/api/events/overview', '/api/materials/overview'],
  '/console/materials': '/api/materials/overview',
  '/console/outreach': '/api/outreach/overview',
  '/console/community': ['/api/community/overview', '/api/community/submissions'],
  '/console/feedback': '/api/console/feedback',
  '/console/audit': '/api/audit/logs?limit=50',
  '/console/volunteers': '/api/volunteer/overview',
};

/** 页面模块预加载：与路由表使用同一 specifier，点击时无需等 chunk 下载。 */
const NAV_MODULES = {
  '/console/overview': () => import('./pages/overview.js'),
  '/console/events': () => import('./pages/activity-management-entry.js'),
  '/console/volunteers': () => import('./pages/volunteers.js'),
  '/console/materials': () => import('./pages/materials.js'),
  '/console/outreach': () => import('./pages/outreach.js'),
  '/console/community': () => import('./pages/community.js'),
  '/console/feedback': () => import('./pages/feedback.js'),
  '/console/audit': () => import('./pages/audit.js'),
  '/console/agent': () => import('./pages/agent.js'),
  '/console/admin': () => import('./pages/admin.js'),
};

const VIEW_ROUTES = {
  materials: '/console/materials',
  activities: '/console/events',
  events: '/console/events',
  services: '/console/volunteers',
  volunteers: '/console/volunteers',
  outreach: '/console/outreach',
  community: '/console/community',
};

export function createShell() {
  const scrollState = createScrollState();
  let displayedContext = null;
  const displayName = user => user?.displayName || user?.realName || user?.username || '未登录';
  function renderAvatar(user) {
    if (user?.avatarUrl) {
      const image = h('img', { class: 'who__image', src: user.avatarUrl, alt: '', width: 32, height: 32, decoding: 'async' });
      image.addEventListener('error', () => image.replaceWith(avatar(displayName(user))));
      return image;
    }
    return avatar(displayName(user));
  }
  /* ---- Navigation ---------------------------------------------------- */
  const dock = h('nav', { class: 'mobile-dock mobile-dock--console', aria: { label: '常用管理模块' } });
  const navItems = new Map();
  const navScroll = h('div', { class: 'nav__scroll' });

  let activePath = location.pathname;
  function renderNavigation() {
    clear(navScroll);
    navItems.clear();
    for (const section of NAV_GROUPS) {
      const visibleItems = section.items.filter((item) => item.sharedEntry || !item.scope || hasPermission(item.scope));
      if (!visibleItems.length) continue;
      let currentGroup = null;
      for (const item of visibleItems) {
        const group = section.group || item.group || '';
        if (group && group !== currentGroup) {
          navScroll.append(h('p', { class: 'nav__group t-label', text: group }));
          currentGroup = group;
        }
        const count = h('span', { class: 'nav__item-count', attrs: { 'aria-hidden': 'true' } });
        const link = h(
          'a',
        { class: 'nav__item', href: item.path, aria: { label: item.label } },
          icon(item.iconName, 'ico ico--sm'),
          h('span', { class: 'nav__item-label', text: item.label }),
          count,
        );
        tooltip(link, { text: item.description });
        const prefetch = NAV_PREFETCH[item.path];
        const module = NAV_MODULES[item.path];
        if (prefetch || module) {
          const warm = () => {
            if (module) prefetchRoute(item.path, module);
            if (prefetch) (Array.isArray(prefetch) ? prefetch : [prefetch]).forEach((path) => prefetchRead(path));
          };
          let timer;
          let warmed = false;
          const start = () => {
            if (warmed || timer) return;
            timer = setTimeout(() => {
              timer = undefined;
              if (!link.isConnected) return;
              warmed = true;
              warm();
            }, 180);
          };
          const stop = () => {
            clearTimeout(timer);
            timer = undefined;
          };
          link.addEventListener('pointerenter', start);
          link.addEventListener('pointerdown', start);
          link.addEventListener('focus', start);
          link.addEventListener('pointerleave', stop);
          link.addEventListener('blur', stop);
        }
        navItems.set(item.path, { link, count });
        navScroll.append(link);
      }
    }

    dock.replaceChildren(...NAV_GROUPS.flatMap((section) => section.items)
      .filter((item) => ['/console/overview', '/console/admin', '/console/events'].includes(item.path) && (item.sharedEntry || !item.scope || hasPermission(item.scope)))
      .map((item) => h('a', { class: 'mobile-dock__item', href: item.path }, icon(item.iconName, 'ico'), h('span', { text: item.label })) ),
      h('button', { class: 'mobile-dock__item', type: 'button', aria: { label: '全部模块', controls: 'console-navigation', expanded: 'false' }, on: { click: () => setMobileNav(true) } },
        icon('menu', 'ico'), h('span', { text: '全部模块' })));
    markActive(activePath);
  }
  renderNavigation();

  // Warm the most likely next destinations during idle time so their page
  // chunks are local by the time a button or nav item is clicked. Data reads
  // stay on hover/focus to avoid background pressure on every console visit.
  const warmNavigationModules = () => {
    for (const path of ['/console/events', '/console/overview', '/console/admin']) {
      const module = NAV_MODULES[path];
      if (module) prefetchRoute(path, module);
    }
  };
  if ('requestIdleCallback' in window) requestIdleCallback(warmNavigationModules, { timeout: 4000 });
  else setTimeout(warmNavigationModules, 2500);

  const healthStatus = h('div', { class: 'nav__health' }, statusIndicator('连接中', { tone: 'warning', live: true }));

  const collapseButton = h(
    'button',
    {
      class: 'nav__collapse',
      type: 'button',
      aria: { label: '折叠导航' },
      on: {
        click: () => {
          const collapsed = layout.dataset.nav === 'collapsed';
          layout.dataset.nav = collapsed ? 'expanded' : 'collapsed';
          prefs.set('navCollapsed', !collapsed);
        },
      },
    },
    icon('chevronLeft', 'ico ico--sm'),
  );

  const nav = h(
    'aside',
    { class: 'nav', id: 'console-navigation', attrs: { 'aria-label': '管理端导航' } },
    h(
      'div',
      { class: 'nav__brand' },
      brandLockup({className:'nav__brand-text',href:'/console/overview'}),
      iconButton({ iconName: 'close', label: '关闭导航', variant: 'icon-btn--mobile nav__close', onClick: () => setMobileNav(false) }),
    ),
    h(
      'button',
      { class: 'nav__workspace', type: 'button', on: { click: (event) => openWorkspaceMenu(event.currentTarget) } },
      h('span', { class: 'status__dot' }),
      h('span', { class: 'nav__workspace-text' }, h('small', { text: '当前工作区' }), h('b', { text: '南京大学红十字会 · 26–27 学年', attrs: { title: '南京大学红十字会 · 26–27 学年' } })),
      icon('chevronDown', 'ico ico--sm'),
    ),
    navScroll,
    h(
      'div',
      { class: 'nav__foot' },
      healthStatus,
      h(
        'a',
        { class: 'nav__item', href: '/' },
        icon('door', 'ico ico--sm'),
        h('span', { class: 'nav__item-label', text: '打开公众端' }),
        icon('external', 'ico ico--sm'),
      ),
    ),
    collapseButton,
  );

  /* ---- Topbar --------------------------------------------------------- */
  const crumbs = h('nav', { class: 'crumbs', attrs: { 'aria-label': '面包屑' } });

  const omni = h(
    'button',
    { class: 'omni', type: 'button', aria: { label: '搜索页面、对象与操作' }, on: { click: () => openPalette() } },
    icon('search', 'ico ico--sm'),
    h('span', { text: '搜索页面、对象与操作' }),
    h('span', { class: 'omni__hint' }, h('span', { class: 'kbd', text: MOD_LABEL }), h('span', { class: 'kbd', text: 'K' })),
  );

  const notificationsButton = iconButton({ iconName: 'bell', label: '通知中心', keys: 'mod+i', onClick: () => openNotifications() });
  const refreshButton = iconButton({ iconName: 'refresh', label: '重新加载当前页面数据', onClick: () => refreshCurrent() });
  const densityButton = iconButton({
    iconName: 'sidebar',
    label: '切换信息密度',
    keys: 'mod+shift+d',
    onClick: () => {
      const next = prefs.get('density', 'compact') === 'compact' ? 'comfortable' : 'compact';
      prefs.set('density', next);
      document.documentElement.dataset.density = next;
      notify.info('已切换信息密度', next === 'compact' ? '紧凑模式：适合大批量数据核对。' : '标准模式：适合日常操作。');
    },
  });

  const whoButton = h(
    'button',
    { class: 'who', type: 'button', aria: { label: '账号菜单' }, on: { click: (event) => openAccountMenu(event.currentTarget) } },
    h('span', { class: 'who__avatar' }, renderAvatar(getSessionState().user)),
    h('span', { class: 'who__text' }, h('b', { text: displayName(getSessionState().user) }), h('small', { text: getSessionState().user?.roleLabel || '运营端' })),
    icon('chevronDown', 'ico ico--sm'),
  );

  const mobileNavButton = iconButton({
    iconName: 'menu',
    label: '展开导航',
    variant: 'icon-btn--mobile',
    onClick: () => setMobileNav(layout.dataset.drawer !== 'open'),
  });
  mobileNavButton.setAttribute('aria-controls', 'console-navigation');
  mobileNavButton.setAttribute('aria-expanded', 'false');
  refreshButton.classList.add('topbar__refresh');
  densityButton.classList.add('topbar__density');

  const topbar = h(
    'header',
    { class: 'topbar' },
    mobileNavButton,
    crumbs,
    h('span', { class: 'spacer' }),
    omni,
    refreshButton,
    densityButton,
    notificationsButton,
    themeButton('console'),
    h('span', { class: 'divider-v' }),
    whoButton,
  );

  /* ---- Workspace + inspector ------------------------------------------ */
  const outlet = h('div', { class: 'wsmain', id: 'main', attrs: { role: 'main' } });
  const inspectorSlot = h('div', { hidden: true });
  const wsbody = h('div', { class: 'wsbody', data: { inspector: 'closed' } }, outlet, inspectorSlot);
  const workspace = h('div', { class: 'workspace' }, topbar, wsbody);

  const navBackdrop = h('button', { class: 'nav-backdrop', type: 'button', hidden: true, attrs: { tabindex: '-1', 'aria-label': '关闭导航' }, on: { click: () => setMobileNav(false) } });
  const layout = h('div', { class: 'console', data: { nav: prefs.get('navCollapsed', false) ? 'collapsed' : 'expanded', drawer: 'closed' } }, navBackdrop, nav, workspace, dock);
  const gateSlot = h('div', { class: 'console-gate', hidden: true });
  const node = h('div', { class: 'console-root' }, layout, gateSlot);

  const mobileMedia = window.matchMedia('(max-width: 960px)');
  let releaseNavFocus = null;
  function setMobileNav(open, restoreFocus = true) {
    open = open && mobileMedia.matches;
    layout.dataset.drawer = open ? 'open' : 'closed';
    mobileNavButton.setAttribute('aria-expanded', String(open));
    mobileNavButton.setAttribute('aria-label', open ? '关闭导航' : '展开导航');
    navBackdrop.hidden = !open;
    workspace.inert = open;
    dock.inert = open;
    dock.querySelector('button').setAttribute('aria-expanded', String(open));
    nav.inert = mobileMedia.matches && !open;
    if (open) {
      nav.setAttribute('role', 'dialog');
      nav.setAttribute('aria-modal', 'true');
      releaseNavFocus = trapFocus(nav);
      nav.querySelector('.nav__close').focus();
    } else {
      nav.removeAttribute('role');
      nav.removeAttribute('aria-modal');
      if (releaseNavFocus) {
        releaseNavFocus();
        releaseNavFocus = null;
        if (restoreFocus && mobileMedia.matches) mobileNavButton.focus();
      }
    }
  }
  nav.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && layout.dataset.drawer === 'open') {
      event.preventDefault();
      event.stopPropagation();
      setMobileNav(false);
    }
  });
  mobileMedia.addEventListener('change', () => setMobileNav(false, false));
  setMobileNav(false, false);

  /* ---- Inspector API -------------------------------------------------- */
  let inspectorState = null;

  function closeInspector() {
    const drawer = inspectorState?.drawer;
    inspectorState = null;
    drawer?.close();
    wsbody.dataset.inspector = 'closed';
    inspectorSlot.hidden = true;
    clear(inspectorSlot);
  }

  function openInspector({ eyebrow = '', title, subtitle = '', body = [], footer = [], onClose = null }) {
    closeInspector();
    if (window.matchMedia('(max-width: 1240px)').matches) {
      const drawer = openDrawer({ eyebrow, title, description: subtitle, body, footer, onClose: () => { inspectorState = null; onClose?.(); } });
      inspectorState = { drawer, onClose };
      return drawer;
    }
    inspectorState = { onClose };
    clear(inspectorSlot);
    inspectorSlot.hidden = false;
    wsbody.dataset.inspector = 'open';
    const bodyNode = h('div', { class: 'inspector__body' }, ...(Array.isArray(body) ? body : [body]).filter(Boolean));
    const footNode = footer.length ? h('div', { class: 'inspector__foot' }, ...footer) : null;
    inspectorSlot.append(
      h(
        'aside',
        { class: 'inspector', attrs: { 'aria-label': title } },
        h(
          'header',
          { class: 'inspector__head row-3 row-top' },
          h(
            'div',
            { class: 'stack-1 spacer' },
            eyebrow ? h('p', { class: 't-label', text: eyebrow }) : null,
            h('h2', { class: 't-h3', text: title }),
            subtitle ? h('p', { class: 't-caption', text: subtitle }) : null,
          ),
          iconButton({
            iconName: 'close',
            label: '关闭详情',
            keys: 'escape',
            onClick: () => {
              onClose?.();
              closeInspector();
            },
          }),
        ),
        bodyNode,
        footNode,
      ),
    );
    return {
      close: closeInspector,
      setBody: (...children) => {
        clear(bodyNode);
        for (const child of children.flat()) if (child) bodyNode.append(child);
      },
      setFooter: (...children) => {
        if (!footNode) return;
        clear(footNode);
        for (const child of children.flat()) if (child) footNode.append(child);
      },
    };
  }

  /* ---- Notifications --------------------------------------------------- */
  let todoCache = null;

  async function loadTodos({ force = false } = {}) {
    if (todoCache && !force) return todoCache;
    const key=chromeKey;
    const payload=await consoleApi.notifications({fresh:force});
    if(key!==chromeKey)return {items:[],stats:{high:0,medium:0,low:0}};
    todoCache=payload;applyTodoCounts(todoCache);
    return todoCache;
  }

  function applyTodoCounts(payload) {
    const byRoute = new Map();
    for (const item of payload?.items || []) {
      const route = VIEW_ROUTES[item.view];
      if (!route) continue;
      byRoute.set(route, (byRoute.get(route) || 0) + 1);
    }
    for (const [path, entry] of navItems) {
      const count = byRoute.get(path) || 0;
      entry.count.textContent = count ? String(count) : '';
      if (count) entry.link.dataset.alert = payload?.items?.some((item) => VIEW_ROUTES[item.view] === path && item.priority === 'high') ? 'true' : 'false';
      else delete entry.link.dataset.alert;
    }
    const high = payload?.stats?.high || 0;
    const dot = notificationsButton.querySelector('.icon-btn__dot');
    if (high && !dot) notificationsButton.append(h('span', { class: 'icon-btn__dot' }));
    if (!high && dot) dot.remove();
  }

  function openNotifications() {
    const listSlot = h('div', { class: 'stack-3' }, skeletonRows(5));
    const drawer = openDrawer({
      eyebrow: '通知中心',
      title: '待办与风险',
      description: '按优先级汇总全部模块的待处理事项',
      width: 520,
      body: [listSlot],
      footer: [
        button({ label: '重新统计', variant: 'ghost', iconName: 'refresh', iconMotion: 'spin', onClick: () => load(true) }),
        h('span', { class: 'spacer' }),
        button({ label: '前往总览', variant: 'primary', iconAfter: 'arrowRight', iconMotion: 'nudge', onClick: () => { drawer.close(); navigate('/console/overview'); } }),
      ],
    });

    const load = async (force) => {
      clear(listSlot);
      listSlot.append(skeletonRows(5));
      try {
        const payload = await loadTodos({ force });
        clear(listSlot);
        if (!payload.items.length) {
          listSlot.append(
            emptyState({
              iconName: 'check',
              title: '当前没有待办事项',
              description: '物资、活动、志愿时长与内容审核都没有需要立即处理的任务。新的待办出现时会在这里提示。',
            }),
          );
          return;
        }
        listSlot.append(
          h(
            'div',
            { class: 'row-2 row-wrap' },
            badge(`高优先级 ${payload.stats.high}`, { tone: 'error' }),
            badge(`需处理 ${payload.stats.medium}`, { tone: 'warning' }),
            badge(`可稍后 ${payload.stats.low}`, { tone: 'info' }),
          ),
          h(
            'div',
            { class: 'queue' },
            ...payload.items.map((item) =>
              queueRow({
                type: item.type,
                title: item.title,
                detail: item.detail,
                priority: item.priority,
                meta: [badge(fmt.priorityLabel(item.priority), { tone: item.priority === 'high' ? 'error' : item.priority === 'medium' ? 'warning' : 'info' })],
                action: button({ label: '处理', variant: 'secondary', size: 'sm', iconAfter: 'arrowRight', iconMotion: 'nudge' }),
                onClick: () => {
                  const route = taskRoute(item);
                  drawer.close();
                  if (route) navigate(route);
                },
              }),
            ),
          ),
        );
      } catch (error) {
        clear(listSlot);
        listSlot.append(errorState({ title: '待办统计无法加载', error, onRetry: () => load(true) }));
      }
    };
    load(false);
  }

  /* ---- Menus ----------------------------------------------------------- */
  function openWorkspaceMenu(trigger) {
    menuFromTrigger(trigger, [
      { label: '工作区', heading: true },
      { label: '南京大学红十字会 · 26–27 学年', iconName: 'check', onSelect: () => {} },
      { separator: true },
      { label: '查看数据源与连接状态', iconName: 'activity', onSelect: () => navigate('/console/settings') },
      // 跨 surface 必须整页跳转：门户与控制台是两套样式包与两套 shell，
      // SPA 内切换会残留控制台外壳，导致门户首页失去布局。
      { label: '打开公众端页面', iconName: 'door', onSelect: () => location.assign('/') },
    ]);
  }

  function openAccountMenu(trigger) {
    const session = getSessionState();
    menuFromTrigger(trigger, [
      { label: displayName(session.user), heading: true },
      { label: '更新头像', iconName: 'image', onSelect: () => openAvatarDialog() },
      { label: `会话到期 ${fmt.relative(session.expiresAt)}`, iconName: 'clock', disabled: true, onSelect: () => {} },
      { separator: true },
      { label: '管理员中心', iconName: 'user', onSelect: () => navigate('/console/admin') },
      { label: '快捷键一览', iconName: 'help', keys: `${MOD_LABEL}K`, onSelect: () => openPalette({ initialQuery: '' }) },
      { separator: true },
      {
        label: '退出登录',
        iconName: 'logout',
        variant: 'danger',
        onSelect: async () => {
          const confirmed = await confirmAction({
            title: '退出当前登录？',
            description: '退出后需要重新输入账号密码才能访问物资、活动与审核数据。未提交的表单内容会丢失。',
            confirmLabel: '退出登录',
            tone: 'danger',
          });
          if (!confirmed) return;
          try {
            await logout();
            notify.success('已退出登录');
            navigate('/console/login');
          } catch (error) {
            reportError(error, '退出失败');
          }
        },
      },
    ]);
  }

  function openAvatarDialog() {
    let committed = false;
    const picker = field({ label: '选择头像', name: 'avatar', type: 'file' });
    picker.control.required = true;
    picker.control.accept = 'image/jpeg,image/png,image/webp';
    const hint = h('p', { class: 't-caption', text: '仅支持 JPG、PNG、WebP，不超过 2 MB。上传后会自动裁成正方形并压缩。' });
    const errorSlot = h('p', { class: 'field__error', attrs: { role: 'alert', 'aria-live': 'polite' }, hidden: true });
    const save = button({ label: '保存头像', variant: 'primary', iconName: 'upload', onClick: () => runWithLoading(save, async () => {
      const file = picker.control.files?.[0];
      errorSlot.hidden = true;
      if (!file) {
        errorSlot.hidden = false;
        errorSlot.textContent = '请先选择一张图片。';
        picker.control.focus();
        return;
      }
      const form = new FormData();
      form.append('avatar', file);
      try {
        const result = await consoleApi.updateAvatar(form);
        patchSessionUser(result.user);
        committed = true;
        await drawer.close();
        notify.success('头像已更新');
      } catch (error) {
        errorSlot.hidden = false;
        errorSlot.textContent = error.message || '头像更新失败，请稍后重试。';
        reportError(error, '头像更新失败');
      }
    }) });
    const drawer = openDrawer({
      eyebrow: '账号设置',
      title: '更新头像',
      description: '头像只用于当前管理端账号识别，不会出现在公众端。',
      width: 420,
      body: [picker.control, hint, errorSlot],
      footer: [button({ label: '取消', variant: 'ghost', onClick: () => drawer.close() }), h('span', { class: 'spacer' }), save],
      onClose: () => { if (!committed) picker.control.value = ''; },
    });
  }

  /* ---- Commands + shortcuts -------------------------------------------- */
    registerSearchProvider(async (query) => {
    const sessionBefore = JSON.stringify(getSessionState().user);
    const payload = await consoleApi.search(query);

    if (sessionBefore !== JSON.stringify(getSessionState().user)) {
      return {
        items: [],
        message: '账号或权限已变化，请重新搜索。',
      };
    }

    const scopeByView = {
      materials: 'materials',
      activities: 'events',
      events: 'events',
      services: 'events',
      volunteers: 'events',
      outreach: 'outreach',
      community: 'community',
    };

    const items = (payload.items || []).flatMap((record) => {
      const scope = scopeByView[record.view];
      if (!scope || !hasPermission(scope)) return [];
      const href = taskRoute(record);
      if (!href) return [];

      return [{
        id: `business:${record.view}:${record.id}`,
        title: record.title,
        subtitle: record.detail,
        group: '业务记录',
        iconName: record.view === 'materials' ? 'box' : 'arrowRight',
        run: () => navigate(href),
      }];
    });

    const messages = [];
    if (payload.unavailable?.length) {
      messages.push('部分模块暂时无法读取，可修改关键词重试。');
    }
    if (payload.truncated) {
      messages.push('结果来自当前可检索范围，可前往对应模块继续查找。');
    }

    return {
      items,
      message: messages.join(' '),
    };
  });

  registerCommands(() => [
    ...NAV_GROUPS.flatMap((section) =>
      section.items.filter((item) => item.sharedEntry || !item.scope || hasPermission(item.scope)).map((item) => ({
        id: `console:${item.path}`,
        title: item.label,
        subtitle: item.description,
        group: '前往',
        iconName: item.iconName,
        run: () => navigate(item.path),
      })),
    ),
    { id: 'console:notifications', title: '打开通知中心', subtitle: '查看全部待办与高优先级风险', group: '操作', iconName: 'bell', run: () => openNotifications() },
    { id: 'console:refresh', title: '重新加载当前页面数据', group: '操作', iconName: 'refresh', run: () => refreshCurrent() },
    {
      id: 'console:density',
      title: '切换信息密度',
      subtitle: '在标准与紧凑模式之间切换',
      group: '工作区',
      iconName: 'sidebar',
      keys: 'mod+shift+d',
      run: () => densityButton.click(),
    },
    { id: 'console:portal', title: '打开公众端门户', group: '工作区', iconName: 'door', run: () => location.assign('/') },
  ]);

  bindKeys([
    { combo: 'mod+i', run: () => openNotifications(), label: '打开通知中心', group: '工作区' },
    { combo: 'mod+b', run: () => collapseButton.click(), label: '折叠/展开导航', group: '工作区' },
    { combo: 'escape', run: () => { inspectorState?.onClose?.(); closeInspector(); }, label: '关闭右侧详情', group: '工作区', when: () => !inspectorState?.drawer && wsbody.dataset.inspector === 'open' },
  ]);

  let chromeLoaded = false, chromeVersion = 0;
  const sessionKey = session => JSON.stringify([session.user?.username,session.user?.role,session.user?.consoleAccess,[...(session.user?.permissions||[])].sort(),[...(session.user?.financePermissions||[])].sort()]);
  let chromeKey = sessionKey(getSessionState());
  onSessionChange((session) => {
    const key = sessionKey(session);
    if(key!==chromeKey){
      chromeKey=key;chromeVersion++;chromeLoaded=false;todoCache=null;
      closePalette();
      scrollState.clear();
      displayedContext = null;
      clear(outlet);closeInspector();
      renderNavigation();applyTodoCounts(null);
      healthStatus.replaceChildren(statusIndicator(session.authenticated?'连接中':'未登录',{tone:'neutral'}));
    }
    const label = whoButton.querySelector('.who__text b');
    if (label) label.textContent = displayName(session.user);
    const role = whoButton.querySelector('.who__text small');
    if(role)role.textContent=session.user?.roleLabel||'运营端';
    const avatarSlot = whoButton.querySelector('.who__avatar');
    if (avatarSlot) {
      clear(avatarSlot);
      avatarSlot.append(renderAvatar(session.user));
    }
    if (session.authenticated) loadChromeData();
  });

  function loadChromeData() {
    if (chromeLoaded || !getSessionState().user?.consoleAccess) return;
    chromeLoaded = true;
    healthStatus.replaceChildren(statusIndicator('检查数据连接', { tone: 'warning' }));
    const version=chromeVersion;
    consoleApi.health({ summary: true }).then((payload) => {
      if(version!==chromeVersion)return;
      healthStatus.replaceChildren(statusIndicator('已连接', { tone: 'success' }));
    }).catch(() => {
      if(version!==chromeVersion)return;
      chromeLoaded=false;
      healthStatus.replaceChildren(statusIndicator('数据连接检查失败', { tone: 'error' }),button({label:'重试数据连接',variant:'ghost',size:'sm',onClick:loadChromeData}));
    });
    loadTodos().catch(() => {});
  }
  loadChromeData();

  /* ---- Shell contract --------------------------------------------------- */
  function setCrumbs(context, result) {
    const item = consoleSection(context.path);
    clear(crumbs);
    crumbs.append(
      h('a', { class: 'crumbs__item', href: '/console/overview', text: '管理端' }),
      h('span', { class: 'crumbs__sep', text: '/' }),
      h('span', { class: 'crumbs__current', text: result?.crumb || item?.label || '总览' }),
    );
  }

  function markActive(pathname) {
    const activeSection = consoleSection(pathname)?.path;
    let quickActive = false;
    for (const link of dock.querySelectorAll('a')) {
      const active = activeSection === link.getAttribute('href');
      if (active) { link.setAttribute('aria-current', 'page'); quickActive = true; }
      else link.removeAttribute('aria-current');
    }
    const more = dock.querySelector('button');
    if (more) more.dataset.active = String(!quickActive);
    for (const [path, entry] of navItems) {
      if (activeSection === path) entry.link.setAttribute('aria-current', 'page');
      else entry.link.removeAttribute('aria-current');
    }
  }

  return {
    node,
    scroller: () => outlet,
    openInspector,
    closeInspector,
    refreshTodos: () => loadTodos({ force: true }),
    openNotifications,
    beginNavigation(context) {
      scrollState.remember(displayedContext, outlet);
      setMobileNav(false);
      closeInspector();
      activePath=context.path;markActive(activePath);
    },
    async showPage(result) {
      if (result?.chrome === false) {
        layout.hidden = true;
        gateSlot.hidden = false;
        await swapView(gateSlot, result.node);
        return;
      }
      layout.hidden = false;
      gateSlot.hidden = true;
      clear(gateSlot);
      await swapView(outlet, result.node);
    },
    endNavigation(context, result) {
      if (result?.chrome === false) {
        displayedContext = null;
        return;
      }
      displayedContext = context;
      setCrumbs(context, result);
      scrollState.restore(context, outlet);
      loadChromeData();
    },
  };
}
