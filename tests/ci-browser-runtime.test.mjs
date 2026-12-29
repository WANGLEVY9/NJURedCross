import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('all browser CI jobs use the locked Playwright image without apt or download fallback',async()=>{
 const workflow=(await readFile(new URL('../.github/workflows/ci.yml',import.meta.url),'utf8')).replaceAll('\r\n','\n');
 const lock=JSON.parse(await readFile(new URL('../package-lock.json',import.meta.url),'utf8'));
 const version=lock.packages['node_modules/@playwright/test'].version;
 for(const job of ['browser','visual','cross-browser']){
  const start=workflow.indexOf(`  ${job}:\n`);assert.ok(start>=0);
  const tail=workflow.slice(start+1),next=tail.search(/\n {2}[a-z][\w-]*:\n/);
  const block=next<0?tail:tail.slice(0,next);
  assert.ok(block.includes(`image: mcr.microsoft.com/playwright:v${version}-noble`),`${job} image must match the lockfile`);
  assert.ok(block.includes('HOME: /root'),`${job} must retain Firefox-compatible HOME`);
  assert.ok(block.includes('timeout-minutes: 2\n        run: node scripts/check-browser-runtime.mjs'),`${job} must check its preinstalled runtime with a bounded step`);
  assert.doesNotMatch(block,/run:.*(?:playwright install|apt-get|apt install)/);
  assert.ok(block.includes('npm ci'),`${job} must install project dependencies`);
  if (job === 'browser') {
   assert.ok(block.includes('node scripts/run-browser-shard.mjs'),'browser must run the shard wrapper');
   assert.ok(block.includes('--project=') && block.includes('--shard='),'browser must keep project/shard coverage');
   const shard=await readFile(new URL('../scripts/run-browser-shard.mjs',import.meta.url),'utf8');
   assert.ok(shard.includes("'playwright', 'test'"),'shard wrapper must invoke Playwright');
  } else assert.ok(block.includes('npm run test:browser'),`${job} must still run the tests`);
 }
});

test('missing or cancelled verification continues to block deployment',async()=>{
 const workflow=(await readFile(new URL('../.github/workflows/ci.yml',import.meta.url),'utf8')).replaceAll('\r\n','\n');
 // 2026-12：strangler 迁移新增 web job；原生六类门禁一个不少，web 同样被强制。
 assert.match(workflow,/needs: \[verify, release-tests, browser, cross-browser, timezones, coverage, web\]/);
 assert.ok(workflow.includes('node scripts/ci-quality-report.mjs quality "$RESULTS"'));
 const report=await readFile(new URL('../scripts/ci-quality-report.mjs',import.meta.url),'utf8');
 assert.match(report,/process\.exitCode = failed\.length \|\| cancelled\.length \? 1 : 0/);
 assert.match(workflow,/name: Deploy main to production\n {4}needs: quality/);
});

test('Next sibling gates are required, guarded and never silently skipped',async()=>{
 const workflow=(await readFile(new URL('../.github/workflows/ci.yml',import.meta.url),'utf8')).replaceAll('\r\n','\n');
 const start=workflow.indexOf('  web:\n');assert.ok(start>=0,'web job must exist');
 const tail=workflow.slice(start+1),next=tail.search(/\n {2}[a-z][\w-]*:\n/);
 const block=next<0?tail:tail.slice(0,next);
 assert.ok(block.includes('node scripts/check-web.mjs'),'web job must run the Next gate runner');
 assert.ok(block.includes('web/package.json'),'web job must detect the sibling app explicitly');
 assert.ok(block.includes('steps.detect.outputs.present'),'gate steps must be guarded by the detection result');
 assert.ok(block.includes('cache-dependency-path: web/package-lock.json'),'web installs must be lockfile-pinned');
 assert.doesNotMatch(block,/continue-on-error/,'Next gates must never be non-blocking');
 const gate=await readFile(new URL('../scripts/check-web.mjs',import.meta.url),'utf8');
 const generate=gate.indexOf("run(next, ['typegen']");
 assert.ok(generate>=0&&generate<gate.indexOf("run(tsc, ['--noEmit']"),'clean checkouts need the Next image and route types before tsc');
 assert.ok(gate.includes('--noEmit'),'typecheck must not emit');
 assert.ok(gate.includes("standalone"),'gate must enforce the standalone release contract');
});
