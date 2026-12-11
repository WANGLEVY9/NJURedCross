# `/community` + `/warmth` — implementation notes

Owner: the community implementer. Contract: `web/COMMUNITY_WARMTH_SPEC.md` (§12 rulings win over native).
Native sources: `public/app/portal/pages/warmth.js`, `warmth-birthday.js`, `warmth-legacy.js`,
`public/app/portal/uno-card.js`, `climate-card.js`, `public/styles/warmth.css`.

## File map

| file | role |
| --- | --- |
| `community/page.tsx` | thin route shell, `force-dynamic`, title 内建广场 |
| `../warmth/page.tsx` | thin alias shell, same view, **no redirect** (Q22) |
| `_community/community-view.tsx` | dispatcher: capability probe → loading / birthday / legacy |
| `_community/community-copy.ts` | every verbatim string, both branches |
| `_community/community-data.ts` | loaders + model types (capabilities, private state, acknowledge) |
| `_community/program-cards.tsx` | birthday/morning art cards + the two skeleton cards |
| `_community/game-cards.tsx` | UNO + climate entries (static, never remount) |
| `_community/birthday-view.tsx` | banner + mail desk + shared panels + care footer |
| `_community/legacy-view.tsx` | `.program` cards + timeline + warning notice |
| `_community/report-banner.tsx` | 我的举报受理状态 (Q10/Q11) |
| `_community/mail-desk.tsx` | 只属于你的信笺 |
| `_community/join-drawer.tsx` | birthday join (Q2/Q5/Q8) |
| `_community/legacy-join-drawer.tsx` | legacy join, both programs (Q13) |
| `_community/copy-code.tsx` | `copyableCode` — no shared primitive exists |
| `_community/use-narrow.ts` | SSR-safe `matchMedia` for Drawer→Sheet |
| `web/app/styles/community.css` | warmth.css segment 2 + report banner + effective cascade |

## Status

- [x] research: native sources, spec §0–§12, shared blessing layer, CSS cascade
- [x] route shells + dispatcher + hero + cards
- [x] birthday branch (code complete; **not exercisable in this environment**, see below)
- [x] legacy branch
- [x] community.css
- [x] lint / tsc — `npx eslint "app/(portal)/community" "app/(portal)/warmth/page.tsx" --max-warnings=0` → **exit 0**;
      `npx tsc --noEmit` → **exit 0**, 0 errors project-wide
- [x] browser verification — private script `/tmp/community-verify.cjs`, **exit 0, 0 problems**

## Verification results (1440 / 768 / 390 / 320 × dawn / sail / garden / iris / amber)

All 20 combinations, plus the `/warmth` alias and a delayed-probe first-paint pass:

- `documentElement.scrollWidth - clientWidth` = **0** at every width (checked on the document, not
  `.community-view`, whose `overflow-x:clip` would mask it).
- exactly **1** `h1`; `.page-art` **0**; `.plaza-intro` **0**; `.community-page` **1**;
  root is `.community-view.shell-container` **1**.
- edge alignment **0px**: hero / programmes grid / legacy guide section all `left 40, right 1400`
  at 1440 (content box 1360).
- grid: 1440 → `672px 672px`, gap 16 (2×2 equal, events-plaza.css:293); 768 → `736px` single column
  (**Q20 satisfied**); 390 → `358px`; 320 → `288px`. Legacy gap 20 below 1200 (portal-discovery.css:180).
- focus ring `3px solid rgb(181,11,48)` offset `4px` — no 2px residue.
- primary action height **46px** at every width.
- `.pnav` `flex` >1180 / `none` ≤1180; mobile dock `none` >960 / `flex` ≤960.
- `--plaza-paper` stays `#fcf9f5` in all five themes; `--art-paper/--art-accent/--hero-ink` vary.
- **0 app-code console errors, 0 app-code CSP violations.** The 35 `style-src-elem :: inline`
  violations seen on every route come from the `next-devtools` chunk (identical count on `/` and
  `/events`) and are excluded by convention.
- no runtime `<link rel=stylesheet>` for the game entries: `data-uno-entry-style` /
  `data-climate-entry-style` **0 hits**; only the 2 build-time Next CSS links.
- first paint (probe held 2.5s): **4** cards, **2** `aria-hidden` skeletons, button lines `[1,2,0,0]`,
  sr-only status exactly `正在加载参与计划`; after hydration the status node is gone and
  `window.__uno === document.querySelector('.community-program--uno')` and the same for climate —
  **both nodes reconciled, never remounted**, still `isConnected`.
- `/warmth` → HTTP 200, `location.pathname === '/warmth'` (no redirect, Q22), legacy hero title
  `把温暖留给身边的同伴` (no comma), 4 cards, UNO present.
- climate logo `/assets/climate/logo.webp` loads (200), `data-failed` absent, no placeholder.

### Environment gaps that limited verification

1. **The synthetic backend implements no warmth/morning endpoints.**
   `/api/public/warmth/capabilities`, `/api/portal/me?view=warmth`, `/api/morning/card`,
   `/api/public/warmth/blessings/*` all return `404 {"ok":false,"message":"合成界面测试不提供此接口"}`
   (`scripts/preview-workflow.mjs` has no warmth routes). The capability probe therefore fails and
   Q14's silent legacy fallback is what renders — **every screenshot is the legacy branch**. The
   birthday branch (art cards, report banner, mail desk, shared panels, join drawer, care footer) is
   code-complete and type/lint-clean but has **not** been exercised in a browser. It needs either a
   synthetic backend with those routes or a real session.
2. **The community hero slide's media is absent from this checkout.** `public/assets/plaza/` does not
   exist and `public/assets/volunteers/` has no `community-1*`. `COMMUNITY_SLIDES` points at
   `/assets/volunteers/community-1.webp`; both the optimized variant and the original 404.
   `PlazaHero` renders its own visible `这张影像暂未加载` notice and the hero keeps its copy and
   action — the Owner red line is honoured, nothing is hidden.
3. **Transient whole-site 500.** While the console implementer's `console-*.css` files were being
   created, the running dev server held a stale negative resolve for
   `./styles/console-activity.css` and every route (including `/` and `/events`) returned 500.
   It cleared on its own; no shared file was touched and the server was not restarted.

## Decisions already taken

1. **Static branch imports.** Native `await import(...)` exists only to code-split; the dispatcher's
   `.region__refresh-error` face ("参与计划暂时无法加载") is reachable in native *only* when that
   import throws. `birthdayAvailable()` swallows its own failure (Q14 → silent legacy fallback), so
   with static imports the error face is unreachable. Per Q5's "delete unreachable code" rule it is
   not ported. Recorded as a deliberate divergence.
2. **Hero lifted above the branch switch** (Q25 allows it: no `.page-art`). Changing `title` /
   `description` does not remount `PlazaHero` — it only resets on slide `generation` change.
3. **UNO + climate cards are always rendered**, in both the skeleton and both hydrated branches, at
   fixed positions 3 and 4, so React reconciles rather than remounts (§10.2). Q3 raises the skeleton
   from native's 3 cards to 4.
4. **Telemetry**: `request()` already reports the `api` phase itself, including `outcome:'network'`
   on a failed fetch (`web/lib/api.ts:194-219`). The capabilities loader therefore must **not** be
   wrapped in `timeBrowserPhase(...,'api',...)` — that would record the §8.1 fake success.
5. **`max-inline-size` instead of `max-width`** for the three text measures (`25em`, `29em`, `70em`,
   `70ch`). §10.5 greps `community.css` for `max-width`; §6.4 still requires the measures.
   `max-inline-size` is identical for horizontal writing mode and keeps the page cap solely in
   `.shell-container`. No `padding-inline` and no negative margin is declared either.
6. **Effective cascade, not §6.4's table.** The spec's CSS table omits the
   `events-plaza.css:293-316` overrides that actually win in native at ≥1200 / ≥1500. Implemented:
   2×2 equal + gap 16 + compact copy at ≥1200, 4 across at ≥1500, art shrunk at ≤1100, single column
   at ≤768 (Q20). Verified by measurement above.
7. **Legacy internal rhythm kept without the second frame.** Native legacy merges `.plaza-frame`
   into `.community-page`, so its sections are grid items with the frame's gap (24 / 22 ≥1200 /
   16 ≤640). Q7 removes the second frame; `.community-page:has(> .community-programs > .program)`
   reproduces just that internal gap. The birthday branch keeps native's margin/padding-driven
   spacing. The legacy gap is 20px below 1200 (portal-discovery.css:180) vs 24px for birthday —
   detected with `:has(> .program)` rather than a new class name.
8. **`.stagger` reproduced with `nth-child`, not `--i`.** Native `motion.js:191` writes `--i` per
   child from JS; under the nonce CSP the four delays are `:nth-child()` rules scoped to
   `.community-programs.stagger`. `uno-entry.css`'s `animation:none` exemption for the stable UNO
   node is re-asserted at higher specificity because the `@import` lands earlier in the file.
9. **`--tile-radius` / `--tile-border` are NOT declared.** portal-discovery.css:181 overrides the
   cube tile language for this page (`border-radius:20px`, `border:1px solid var(--border)`,
   `box-shadow:none`), so the tokens would be dead code (Q5).
10. **`react-hooks/static-components`**: `shellIcon(name)` may not be called in a component body.
    `program-cards.tsx` resolves the two programme icons once at module scope into a
    `Map<string, ReactNode>` of immutable element descriptors built from the same static copy.
11. **Plain `<img>` for the climate logo** with a scoped `eslint-disable-next-line
    @next/next/no-img-element`. Q18 requires the bare `/assets/climate/logo.webp` so SSR and
    hydration agree byte for byte; `next/image` / `ManagedImage` would rewrite the URL.
12. **Q8 loading gate** uses `aria-disabled` + onClick early-return. The shared Button only styles
    `[disabled]` and `[data-busy]`, so `community.css` adds the visual state for
    `[aria-disabled='true']:not([data-busy='true'])` (opacity .55, cursor progress) without
    removing the button from the tab order.
13. **No toast primitive exists in web** → `CommunityFeedback` is a fixed `role="status"` region at
    `--z-toast`, matching `components.css:1305-1331` geometry, with a 7s self-dismiss timer that is
    cleaned up on unmount (Q15). It clears the mobile dock at ≤960.

## Requests for the main agent (shared files — NOT touched here)

- `web/lib/navigation.ts`: add `'/community'` and `'/warmth'` to `MIGRATED_ROUTES` once this lands.
  Until then every outbound link from this page uses `leaveTo()` / plain `<a href>`.
- `web/components/portal/plaza-hero.tsx:266` passes `cssVars={{ 'hero-position': … }}`, which emits
  `style="--hero-position: center;"` on the slide `<img>` in SSR-visible markup. It is a custom
  property (governed by `style-src-attr`, and it fires no violation here), but it is the only inline
  style attribute inside `.community-view` and it contradicts the "never `style={{…}}` in SSR-visible
  markup" rule. Flagging for the shared-component owner; not changed from this domain.
- `native atmosphere.css:7` — `.portal:has(.community-page,.morning-view,.outreach-page){background:
  var(--canvas-paper)}` has no web equivalent. The page paints its own `--plaza-paper` via
  `.plaza-surface`, so only the area outside the page root differs. Shell owner's call.
- The synthetic backend (`scripts/preview-workflow.mjs`) needs warmth + morning routes before the
  birthday branch can be verified end to end.