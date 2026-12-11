/**
 * @njuredcross/shared — framework-neutral semantic contracts.
 *
 * Consumable from Next (client + server components) and from plain Node ESM
 * (`node --test`), with no build step: every module is plain ESM JavaScript with
 * hand-written TypeScript declarations alongside it.
 *
 * Additive by design: the native modules under public/app/** stay in place and
 * remain the implementation source until their route migrates.
 */
export * from './activity-stage.js';
export * from './telemetry.js';
export * from './themes.js';
export * from './status-tone.js';