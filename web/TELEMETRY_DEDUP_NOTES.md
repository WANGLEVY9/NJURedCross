# Telemetry dedup — `api` phase single-source handoff

Worktree `NJURedCross-modernization`, branch `feat/frontend-modernization`. Deletion-only.
Rule applied: `app/(portal)/morning/_lib/morning-api.ts:1-19` — `request()` reports exactly
one `api` record; no caller wraps it in `timeBrowserPhase(..., 'api')`.

## Files changed (13) — 8 wrapper expressions removed, 11 call sites de-threaded

- `components/console/todos.ts` — 1 wrapper (`fetchNotifications`); `route` param + type field dropped on both fns; telemetry import removed.
- `components/console/console-shell.tsx` — 0 wrappers; `route: pathname` dropped at 155/247 + 2 dead `useCallback` deps.
- `components/console/notifications-drawer.tsx` — 0 wrappers; `route` arg dropped, `[route]` → `[]`.
- `components/console/_ops/ops-api.ts` — 1 wrapper (private `read()`); `route` dropped from `read()` + all 7 readers; import removed; header rewritten.
- `components/console/_ops/overview-view.tsx` — 0 wrappers; `const route = usePathname()` deleted, `usePathname` dropped from import (`useSearchParams` kept), 4 reader args.
- `components/console/_ops/admin-center.tsx` — 0 wrappers; `route` deleted in `ProfileView` only, 1 reader arg.
- `components/console/_ops/admin-settings.tsx` — 0 wrappers; `route` deleted in both views, whole `usePathname` import removed, 2 reader args.
- `components/console/_ops/audit-log.tsx` — 0 wrappers; `route` deleted, whole `usePathname` import removed, 1 reader arg.
- `app/(portal)/_home/home-cranes.tsx` — 1 wrapper; telemetry import removed.
- `app/(portal)/_home/crane-composer.tsx` — 1 wrapper; telemetry import removed.
- `app/(portal)/_home/home-view.tsx` — 1 wrapper; import KEPT (`render`/`paint` still use it).
- `app/(portal)/_home/home-impact.tsx` — 2 wrappers; telemetry import removed.
- `app/(portal)/events/_events/events-data.ts` — 1 wrapper; `ROUTE` KEPT (feeds `render`).

## `route` kept vs removed

KEPT: drawer `route` prop + `navigation` wrappers (74, 103); `admin-center.tsx:323` `route` +
`navigation` (340) — different component from `ProfileView`, so its imports stay; shell
`pathname` (305-307, 312, 317, 355, 363, 431, 439, 452, 466); `home-view` `render`/`paint`;
`events-data` `render`. REMOVED only where the sole consumer was an `api` wrapper.

## Behaviour preserved

`ops-api.ts` 12s `AbortSignal.timeout` + `TimeoutError` → `ApiError(..., {status:408, code:'read_timeout'})`
untouched; `todos.ts` cache/in-flight untouched; `home-impact.tsx` `throw new Error('参与概览响应缺少统计数据')`
kept; `crane-composer.tsx` try/catch/finally, `mounted` guard and POST body unchanged.

## Verification (from `web/`, node v22.23.3, exit codes captured directly, no pipes)

- `npx tsc --noEmit` → **EXIT=0**, empty output. The 3 predicted pre-existing
  `_activity/table-state.ts` errors did NOT appear; nothing out of scope to report.
- `npx eslint <13 files> --max-warnings=0` → first run **EXIT=1**: 2 `react-hooks/exhaustive-deps`
  warnings, `pathname` became an unnecessary dep in `console-shell.tsx` `loadChromeData`/`refreshTodos`
  once the route args were gone. Fixed by emptying those two dep arrays (307/312/322 legitimately
  keep `pathname`). Re-run → **EXIT=0**, empty output.
- Re-grep `timeBrowserPhase\([^,]+,\s*'api'` over `web/`: only real code hits left are
  `_activity/activity-api.ts:30,114,155` — the 3 excluded sites owned by the other agent.
  Remaining hits are prose in specs/notes/header comments.

## Contradictions / notes for the main agent

1. Brief said "all 8 exported readers" in `ops-api.ts`; there are **7**. All 7 de-threaded.
2. `readNotifications`'s options object is still required, so the shell's no-refresh call is
   now `readNotifications({})`. No default added (deletion-only).
3. **Stale specs left untouched per exclusions**, still prescribing the removed pattern:
   `CONSOLE_FOUNDATION_SPEC.md:250,258,439` and `COMMUNITY_WARMTH_SPEC.md:1143`. Needs an owner
   with spec-edit rights.
4. `components/console/` and `events-data.ts` are **untracked** here, so absent from
   `git diff --stat` (only the 4 `_home` files are tracked). Edits are on disk, covered by tsc/eslint.
5. Nothing committed/staged/stashed/pushed. No build/dev/`check-web.mjs` run. `_activity/**`,
   `console/volunteers/**`, `console/calendar/**`, `lib/api.ts`, `lib/telemetry.ts`, all CSS untouched.