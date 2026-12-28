/* global process, URL, fetch */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { setTimeout, clearTimeout } from 'node:timers';
import { setTimeout as delay } from 'node:timers/promises';

export async function start(t, enabled, pack) {
  const child = spawn(pack ? join(pack,'runtime','node.exe') : process.execPath, ['server.mjs', '--interactive'], {
    cwd: pack || new URL('../',import.meta.url), windowsHide: true,
    env: {...process.env, PLATFORM_TELEMETRY: String(enabled)}, stdio: ['pipe','pipe','inherit'],
  });
  const done = once(child,'exit');
  t.after(async () => {
    if (child.exitCode === null) child.stdin.end('Q\n');
    const timer = setTimeout(() => child.kill(), 4000);
    try { assert.equal((await done)[0],0); } finally { clearTimeout(timer); }
  });
  const lines = createInterface({input:child.stdout});
  const records = [];
  lines.on('line', line => { if (line.startsWith('{')) records.push(JSON.parse(line)); });
  const [first] = await Promise.race([once(lines,'line'),done.then(()=>{throw Error('server failed');})]);
  const origin = new URL(first).origin;
  const post = (path,body,headers={}) => fetch(origin+path, {
    method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body),
  });
  async function waitFor(match) {
    for(let i=0;i<400;i++){
      const found=records.find(match);
      if (found) return found;
      await delay(10);
    }
    assert.fail('Missing telemetry record');
  }
  return {origin,post,records,waitFor};
}
