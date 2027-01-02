/** Local integrated preview of the standalone portal and the synthetic workflow server.
 * Run after the web build. No production accounts, database or deployment are required.
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cp, access } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const host = '127.0.0.1';
const port = Number(process.env.SAMPLE_PORT || 3177);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid SAMPLE_PORT');
const testing = process.argv.includes('--test');
const member = testing || process.argv.includes('--admin');
const build = join(root, 'web', '.next');
const standalone = join(build, 'standalone', 'web');
const children = new Set();
const origin = 'http://' + host + ':' + port;
// Packaged games import the same /public and /shared aliases as lib/http/static.js.
const native = /^\/(?:api|app|public|shared|assets|icons|styles|vendor|fonts|uploads|media|games\/(?:boai|avalon|uno-campus))(?:\/|$)/;

// The fixture server and standalone portal should never inherit deployment
// credentials or optional PREVIEW_* switches that expose non-synthetic media.
const systemKeys = new Set([
  'PATH', 'HOME', 'LANG', 'LC_ALL', 'TZ', 'USERPROFILE', 'TEMP', 'TMP', 'TMPDIR',
  'SYSTEMROOT', 'APPDATA', 'LOCALAPPDATA', 'COMSPEC', 'PATHEXT', 'WINDIR', 'SYSTEMDRIVE',
  'NUMBER_OF_PROCESSORS', 'PLAYWRIGHT_BROWSERS_PATH', 'PORTAL_CHROME', 'NEXT_ENGINE',
]);
const systemEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => systemKeys.has(key.toUpperCase())));
let stopping = false;

function run(file, env) {
  if (stopping) throw new Error('Preview stopped');
  const child = spawn(process.execPath, [file], {
    cwd: root, stdio: 'inherit', windowsHide: true,
    env: { ...systemEnv, NEXT_TELEMETRY_DISABLED: '1', ...env },
  });
  children.add(child);
  child.once('exit', () => children.delete(child));
  return child;
}

async function service(script, health, env) {
  const probe = createServer();
  probe.listen(0, host);
  await once(probe, 'listening');
  const target = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const child = run(script, { ...env, PORT: String(target), HOSTNAME: host });
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline && children.has(child)) {
    const response = await fetch('http://' + host + ':' + target + health, {
      signal: AbortSignal.timeout(2000),
    }).catch(() => null);
    await response?.body?.cancel();
    if (response?.ok) return target;
    await delay(200);
  }
  throw new Error('Local preview failed to start ' + script);
}

let webPort;
let fixturePort;
const proxy = createServer((req, res) => {
  if (!webPort || !fixturePort) return res.writeHead(503).end();
  if (req.headers.host !== host + ':' + port || (req.headers.origin && req.headers.origin !== origin)) {
    return res.writeHead(403).end();
  }
  const path = req.url.split('?')[0];
  const target = native.test(path) || path === '/favicon.ico' ? fixturePort : webPort;
  const upstream = request({
    hostname: host, port: target, method: req.method, path: req.url,
    // The synthetic API compares Origin with Host for writes. Retain the
    // already validated preview host while targeting its own loopback port.
    headers: { ...req.headers, host: target === fixturePort ? req.headers.host : host + ':' + target,
      'x-forwarded-host': req.headers.host, 'x-forwarded-proto': 'http' },
  }, reply => {
    const headers = { ...reply.headers };
    if (headers.location) headers.location = headers.location.replace('http://' + host + ':' + target, origin);
    res.writeHead(reply.statusCode, headers);
    reply.pipe(res);
  });
  upstream.on('error', () => {
    if (!res.headersSent) res.writeHead(502);
    res.end();
  });
  req.pipe(upstream);
});

function stop() {
  if (stopping) return;
  stopping = true;
  if (proxy.listening) proxy.close();
  proxy.closeAllConnections();
  for (const child of children) child.kill();
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
try {
  await access(join(standalone, 'server.js')).catch(() => {
    throw new Error('请先在项目根目录运行 npm run check:web 生成本机预览版本');
  });
  proxy.listen(port, host);
  await once(proxy, 'listening');
  // Next hashes the chunks. A second local preview must not replace files being served.
  await cp(join(build, 'static'), join(standalone, '.next', 'static'), { recursive: true, force: false });
  webPort = await service(join(standalone, 'server.js'), '/', {});
  fixturePort = await service(join(root, 'scripts', 'preview-workflow.mjs'), '/api/auth/session', {
    PREVIEW_START_SIGNED_OUT: member ? '0' : '1', PREVIEW_CONSOLE_PHASE4C: '1',
    PREVIEW_SUPER_ADMIN: '1', PREVIEW_REIMBURSEMENTS: '1', PREVIEW_SPECIAL_ACTIVITIES: '1',
  });
  console.log('红会网站本机预览（合成数据） ' + origin + (member ? '/console/overview' : '/'));
  const serviceExited = Promise.race([...children].map(child => once(child, 'exit'))).then(([code]) => {
    if (!stopping) throw new Error('Preview service stopped (' + code + ')');
  });
  if (testing) {
    const child = run(join(root, 'tests', 'portal-responsive-next-e2e.mjs'), { SAMPLE_PORT: String(port) });
    await Promise.race([serviceExited, once(child, 'exit').then(([code]) => { process.exitCode = code ?? 1; })]);
  } else {
    await serviceExited;
  }
} finally {
  stop();
}
