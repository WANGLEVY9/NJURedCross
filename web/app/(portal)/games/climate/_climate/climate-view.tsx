'use client';

/**
 * 气候哨兵 · 韧性社区 (`/games/climate`) — port of portal/pages/climate.js.
 *
 * main.js:159 registers this path with no guard, so there is no gate and no
 * session read: the coordinator grimoire is public. All rule logic lives in
 * ./engine (a line-by-line port of games/climate/engine.js, probe-verified) and
 * every closure variable of the native page lives in ./page-state's reducer.
 *
 * The native page keeps its game in a module-level variable that survives
 * in-app navigation; React unmounts drop it instead (no module-level mutable
 * globals). The native 值班提示 already tells the coordinator nothing is saved.
 */
import { useEffect, useReducer } from 'react';
import { usePathname } from 'next/navigation';
import { Notice } from '@/components/ui/notice';
import { PageHead } from '@/components/ui/panel';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { observePageResources, timeBrowserPhase } from '@/lib/telemetry';
import { Art } from './bits';
import { RolesView, RulesView, WeatherView } from './codex';
import { LOGO } from './data';
import { Grimoire } from './grimoire';
import { INITIAL_CLIMATE_STATE, climateReducer, type ClimateViewId } from './page-state';
import { SetupPanel } from './setup-panel';

const TABS: [ClimateViewId, string][] = [
  ['setup', '开局设置'],
  ['grimoire', '魔典主持'],
  ['roles', '角色图鉴'],
  ['weather', '天气图鉴'],
  ['rules', '玩法说明'],
];

export function ClimateView() {
  const pathname = usePathname();
  const route = pathname || '/games/climate';
  const [state, dispatch] = useReducer(climateReducer, INITIAL_CLIMATE_STATE);
  const { view, game, toast, toastSeq } = state;

  // 48+ 张角色/天气素材：慢同源资源统一走观测入口，不逐张上报。
  useEffect(() => observePageResources(), []);

  useEffect(() => {
    void timeBrowserPhase(
      route,
      'paint',
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
  }, [route]);

  // 原生 setToast 的 2600ms 自动消失；只在文案仍是自己那条时才清空。
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => dispatch({ type: 'toastClear', message: toast }), 2600);
    return () => window.clearTimeout(timer);
  }, [toast, toastSeq, dispatch]);

  return (
    <div className="view cl-page shell-container">
      <div className="cl-brand">
        <Art className="cl-header__logo" src={LOGO} alt="气候哨兵" />
        <PageHead title="气候哨兵 · 韧性社区" description="协调员魔典 · 气候变化与人道行动主题桌游" />
      </div>

      <Tabs value={view} onValueChange={(next) => dispatch({ type: 'view', view: next as ClimateViewId })} className="cl-tabs-root">
        <TabsList aria-label="功能分区" className="cl-tabs">
          {TABS.map(([key, label]) => (
            <TabsTrigger key={key} value={key} disabled={key === 'grimoire' && !game}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList>

        <div className="cl-toast-slot" role="status" aria-live="polite">
          {toast ? (
            <Notice tone="warning" className="cl-toast">
              {toast}
            </Notice>
          ) : null}
        </div>

        <TabsContent value="setup">
          <SetupPanel state={state} dispatch={dispatch} route={route} />
        </TabsContent>
        <TabsContent value="grimoire">
          <Grimoire state={state} dispatch={dispatch} />
        </TabsContent>
        <TabsContent value="roles">
          <RolesView />
        </TabsContent>
        <TabsContent value="weather">
          <WeatherView />
        </TabsContent>
        <TabsContent value="rules">
          <RulesView />
        </TabsContent>
      </Tabs>
    </div>
  );
}