import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * 公网只读冒烟（scripts/smoke-public.mjs）的「原生 / Next 双契约」判据。
 *
 * 背景：strangler 迁移里，路由在 nginx 侧切到 Next 由 Owner 完成，CI 变量
 * NEXT_MIGRATED_PATHS 却要另外补一条。两者不同步时，脚本会拿原生契约
 * （id="root" + script-src 'self'）去断言一个 Next 页面，于是恒红。2026-12-13
 * 的 908ed3fe 就是这样：/console/login 已切 Next，变量未同步，公共冒烟
 * 报「/console/login is missing the application root」失败。
 *
 * 这里守三条，防止用「把路径从 pages 里删掉」的方式绕过问题：
 * 1. 必须按页面实际形态自动识别（正文含 /_next/static ⇒ 走 Next 契约）；
 * 2. 自动识别必须发生在原生 #root 断言之前，否则已迁移路由仍会假红；
 * 3. /console/login 必须仍在 pages 列表里，保持被断言。
 */
const source = readFileSync(new URL('../scripts/smoke-public.mjs', import.meta.url), 'utf8');

function checkPageBody() {
  const start = source.indexOf('async function checkPage');
  const end = source.indexOf('async function checkAsset');
  assert.ok(start > 0 && end > start, 'smoke-public.mjs 应仍定义 checkPage 与 checkAsset');
  return source.slice(start, end);
}

test('冒烟脚本按页面实际形态自动识别 Next 路由', () => {
  const body = checkPageBody();
  assert.match(body, /\/_next\/static\//, 'checkPage 应识别 /_next/static 资产以判断路由已迁移到 Next');
  assert.match(body, /return await checkNextPage\(baseUrl, path\)/, '命中 Next 形态时应改用 checkNextPage 断言');
});

test('自动识别先于原生 #root 断言，避免已迁移路由假红', () => {
  const body = checkPageBody();
  const detect = body.indexOf('/_next/static/');
  const nativeRoot = body.indexOf('id="root"');
  assert.ok(detect > 0, 'checkPage 应包含 Next 形态识别');
  assert.ok(nativeRoot > 0, 'checkPage 应保留原生 #root 断言');
  assert.ok(detect < nativeRoot, 'Next 形态识别必须排在 #root 断言之前');
});

test('/console/login 仍被公网冒烟覆盖，不得靠删路径消除告警', () => {
  const pagesLine = source.split('\n').find((line) => line.includes('const pages = ['));
  assert.ok(pagesLine, 'smoke-public.mjs 应仍定义 pages 列表');
  assert.ok(pagesLine.includes("'/console/login'"), 'pages 列表必须保留 /console/login');
});
