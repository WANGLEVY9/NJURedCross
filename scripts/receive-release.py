#!/usr/bin/env python3
"""Restricted SSH receiver installed by the Owner outside the application tree."""
import fcntl
import hashlib
import io
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time
from datetime import datetime, timezone
from urllib.request import urlopen

ROOT = Path('/opt/njuredcross')
BACKUPS = Path('/opt/njuredcross-backups')
STATE = Path('/var/lib/njuredcross-deploy')
BRIDGE_CONTROL = Path('/usr/local/lib/njuredcross/deploy-bridge-control.mjs')
LOCAL_ORIGIN = 'http://127.0.0.1:3000'
PUBLIC_ORIGIN = 'https://njuredcross.cn'
ENDPOINTS = ('/', '/events', '/outreach', '/community', '/materials', '/login', '/about', '/styles/base.css', '/app/main.js')
# Strangler migration (2026-12): Next.js SSR sibling. The release carries its
# standalone runtime as ONE opaque, hash-verified member; the receiver extracts
# it into a versioned directory and atomically switches `current`. See
# scripts/receiver-migration.md (Owner installs this patched copy outside the tree).
WEB_RUNTIME_MEMBER = 'web/release/web-runtime.tar.gz'
WEB_ROOT = ROOT / 'web'
WEB_RELEASES = WEB_ROOT / 'releases'
WEB_CURRENT = WEB_ROOT / 'current'
WEB_SERVICE = 'njuredcross-web.service'
WEB_ORIGIN = 'http://127.0.0.1:3002'
# Local Next health list (loopback 3002), kept in sync with the nginx map and
# NEXT_MIGRATED_PATHS. The 30 static portal routes; the two dynamic patterns
# (/events/:id, /morning/plaza/:id) are routed by nginx but not health-checked
# without a stable id. /materials/inbound SSR-redirects to /materials/return,
# which urlopen follows to 200. Console routes stay native and are absent here.
WEB_ENDPOINTS = (
    '/', '/workflow-events', '/events', '/materials', '/materials/borrow',
    '/materials/return', '/materials/reimburse', '/materials/rooms', '/materials/inbound',
    '/outreach', '/morning', '/morning/plaza', '/morning/invite-feedback',
    '/games/uno', '/games/climate', '/community', '/reimbursements', '/submit',
    '/photos', '/tasks', '/showcase', '/warmth', '/status', '/about', '/login',
    '/register', '/verify-email', '/reset-password', '/me', '/change-password',
)
# Public health list mirrors the map; report-only (publicHealth semantics).
WEB_PUBLIC_ENDPOINTS = WEB_ENDPOINTS
MAX_SIZE = 128 * 1024 * 1024


def runtime_path(name):
    path = Path(name)
    if path.is_absolute() or '..' in path.parts or any(p.startswith('.') for p in path.parts):
        return False
    return name in ('server.js', 'package.json', 'package-lock.json', WEB_RUNTIME_MEMBER) or (name.startswith('lib/') and name.endswith('.js')) or (name.startswith('public/') and not name.endswith('README.md'))


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest() if path.is_file() else None


def run(*args):
    subprocess.run(args, cwd=ROOT, check=True, stdout=subprocess.DEVNULL)


def install_dependencies():
    """npm ci 会先删掉整个 node_modules；若此时线上服务仍在跑，任何一次重启都会因
    模块缺失而起不来，被 Restart=always 放大成 fork 风暴（2026-10-28 站点中断 2 小时）。
    因此装依赖前先停服务腾出内存，装完立刻拉起；并关掉 audit/fund、优先用本地缓存，
    减少内存与网络开销。"""
    active = subprocess.run(('systemctl', 'is-active', '--quiet', 'njuredcross.service'), cwd=ROOT).returncode == 0
    if active:
        subprocess.run(('systemctl', 'stop', 'njuredcross.service'), cwd=ROOT, check=False, stdout=subprocess.DEVNULL)
    try:
        subprocess.run(('npm', 'ci', '--ignore-scripts', '--omit=dev', '--no-audit', '--no-fund', '--prefer-offline'),
                       cwd=ROOT, check=True, stdout=subprocess.DEVNULL)
    finally:
        subprocess.run(('systemctl', 'start', 'njuredcross.service'), cwd=ROOT, check=False, stdout=subprocess.DEVNULL)

def bridge(action):
    """Control the deployment bridge. Returns its JSON receipt when one is printed."""
    if not BRIDGE_CONTROL.is_file():
        return None
    completed = subprocess.run(['node', str(BRIDGE_CONTROL), action], cwd=ROOT, check=True, capture_output=True, text=True)
    lines = str(getattr(completed, 'stdout', '') or '').strip().splitlines()
    if not lines:
        return None
    try:
        return json.loads(lines[-1])
    except (TypeError, ValueError):
        return {'output': lines[-1]}


def health_once():
    """Blocking gate: the service must be running and answering on the loopback origin."""
    run('systemctl', 'is-active', '--quiet', 'njuredcross.service')
    for endpoint in ENDPOINTS:
        with urlopen(LOCAL_ORIGIN + endpoint, timeout=5) as response:
            if response.status != 200:
                raise RuntimeError('Local page check failed: ' + endpoint)


def health(attempts=5, pause=2):
    # A restarted Node process may not accept connections immediately.
    for attempt in range(attempts):
        try:
            health_once()
            return
        except Exception:
            if attempt == attempts - 1:
                raise
            time.sleep(pause)


def public_health_once():
    """Report-only gate: proves the public path (DNS, TLS, nginx, bridge) works."""
    for endpoint in ENDPOINTS + WEB_PUBLIC_ENDPOINTS:
        with urlopen(PUBLIC_ORIGIN + endpoint, timeout=10) as response:
            if response.status != 200:
                raise RuntimeError('Public page check failed: ' + endpoint)


def public_health(attempts=2, pause=3):
    for attempt in range(attempts):
        try:
            public_health_once()
            return
        except Exception:
            if attempt == attempts - 1:
                raise
            time.sleep(pause)


def web_service_installed():
    return subprocess.run(('systemctl', 'cat', WEB_SERVICE),
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0


def extract_web_runtime(blob, release_id):
    """Extract the hash-verified standalone blob into a fresh version directory.

    The blob's inner .next/node_modules layout is legitimate build output; it is
    allowed only under WEB_RELEASES with absolute paths, '..' and non-regular
    files rejected. The outer release's hidden-path ban is unchanged.
    """
    target = WEB_RELEASES / release_id
    if target.exists():
        raise ValueError('Web release directory already exists: ' + release_id)
    target.mkdir(parents=True)
    try:
        with tarfile.open(blob, 'r:gz') as archive:
            members = archive.getmembers()
            if len(members) > 20000 or sum(m.size for m in members) > 512 * 1024 * 1024:
                raise ValueError('Web runtime content exceeds limit')
            names = [m.name for m in members]
            if len(set(names)) != len(names):
                raise ValueError('Duplicate web runtime entry')
            for member in members:
                path = PurePosixPath(member.name)
                if not member.isfile() or path.is_absolute() or '..' in path.parts:
                    raise ValueError('Unsafe web runtime entry')
            required = {'web/server.js', 'web/package.json', 'web/.next/required-server-files.json'}
            if not required.issubset(set(names)):
                raise ValueError('Web runtime missing standalone entry files')
            if not any(n.startswith('web/.next/static/') for n in names):
                raise ValueError('Web runtime missing client assets')
            for member in members:
                destination = target / member.name
                destination.parent.mkdir(parents=True, exist_ok=True)
                with archive.extractfile(member) as source:
                    destination.write_bytes(source.read())
    except Exception:
        shutil.rmtree(target, ignore_errors=True)
        raise
    return target


def switch_web_release(target):
    pending = WEB_CURRENT.with_name('current.pending')
    pending.unlink(missing_ok=True)
    pending.symlink_to(target, target_is_directory=True)
    os.replace(pending, WEB_CURRENT)


def web_health_once():
    run('systemctl', 'is-active', '--quiet', WEB_SERVICE)
    for endpoint in WEB_ENDPOINTS:
        with urlopen(WEB_ORIGIN + endpoint, timeout=5) as response:
            if response.status != 200:
                raise RuntimeError('Local Next page check failed: ' + endpoint)


def web_health(attempts=5, pause=2):
    for attempt in range(attempts):
        try:
            web_health_once()
            return
        except Exception:
            if attempt == attempts - 1:
                raise
            time.sleep(pause)


def deploy(stream):
    payload = stream.read(MAX_SIZE + 1)
    if len(payload) > MAX_SIZE:
        raise ValueError('Release exceeds size limit')
    if payload == b'NJRC-MANIFEST-V1\n':
        previous_path = STATE / 'release.json'
        previous = json.loads(previous_path.read_text()) if previous_path.exists() else {'commit': '', 'files': {}}
        actual = {}
        for name in previous.get('files', {}):
            target = ROOT / name
            if runtime_path(name) and target.resolve().is_relative_to(ROOT.resolve()):
                value = digest(target)
                if value is not None:
                    actual[name] = value
        print(json.dumps({'commit': previous.get('commit', ''), 'files': actual}))
        return
    STATE.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (STATE / 'deploy.lock').open('w') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        with tempfile.TemporaryDirectory(prefix='njuredcross-release-') as temporary:
            stage = Path(temporary)
            with tarfile.open(fileobj=io.BytesIO(payload), mode='r:gz') as archive:
                members = archive.getmembers()
                if len(members) > 20000 or sum(m.size for m in members) > MAX_SIZE:
                    raise ValueError('Release content exceeds limit')
                if any(not m.isfile() or (m.name != 'manifest.json' and not runtime_path(m.name)) for m in members):
                    raise ValueError('Unexpected archive entry')
                if len({m.name for m in members}) != len(members):
                    raise ValueError('Duplicate archive entry')
                for member in members:
                    destination = stage / member.name
                    destination.parent.mkdir(parents=True, exist_ok=True)
                    with archive.extractfile(member) as source:
                        destination.write_bytes(source.read())
            manifest = json.loads((stage / 'manifest.json').read_text())
            files = manifest['files']
            if not re.fullmatch(r'[0-9a-f]{40}', manifest['commit']):
                raise ValueError('Invalid commit')
            if not isinstance(files, dict) or not files or any(not runtime_path(p) or not re.fullmatch(r'[0-9a-f]{64}', value) for p, value in files.items()):
                raise ValueError('Invalid file manifest')
            included = {m.name for m in members} - {'manifest.json'}
            if not included.issubset(files):
                raise ValueError('Manifest does not match archive')
            for name, expected in files.items():
                target = ROOT / name
                if not target.resolve().is_relative_to(ROOT.resolve()):
                    raise ValueError('Target outside application')
                source = stage / name if name in included else target
                if digest(source) != expected:
                    raise ValueError('Hash mismatch: ' + name)
                if name in included and name.endswith('.js'):
                    subprocess.run(['node', '--check', str(source)], check=True, stdout=subprocess.DEVNULL)
            previous_path = STATE / 'release.json'
            previous = json.loads(previous_path.read_text()) if previous_path.exists() else {'files': {}}
            changed = [p for p, value in files.items() if digest(ROOT / p) != value]
            removed = [p for p in previous['files'] if p not in files and runtime_path(p) and (ROOT / p).is_file()]
            affected = changed + removed
            restart = any(not p.startswith('public/') and not p.startswith('web/') for p in affected)
            web_changed = WEB_RUNTIME_MEMBER in changed
            dependencies = any(p in ('package.json', 'package-lock.json') for p in affected)
            backup = BACKUPS / ('main-' + datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ') + '-' + manifest['commit'][:7])
            backup.mkdir(mode=0o700, parents=True)
            before = {p: digest(ROOT / p) for p in affected}
            for name, value in before.items():
                if value is not None:
                    destination = backup / name
                    destination.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(ROOT / name, destination)
            (backup / 'before.json').write_text(json.dumps(before))
            env_before = digest(ROOT / '.env')
            restart_attempted = False
            bridge_paused = False
            bridge_ready = None
            web_previous = None
            web_target = None
            try:
                # Modules first, index last; unchanged files are never replaced.
                for name in sorted(changed, key=lambda p: (p == 'public/index.html', p.endswith('.css'), p)):
                    target = ROOT / name
                    target.parent.mkdir(parents=True, exist_ok=True)
                    pending = target.with_name(target.name + '.deploy-pending')
                    shutil.copyfile(stage / name, pending)
                    pending.chmod(0o644)
                    os.replace(pending, target)
                for name in removed:
                    (ROOT / name).unlink()
                if dependencies:
                    install_dependencies()
                if restart:
                    bridge('pause')
                    bridge_paused = True
                    restart_attempted = True
                    run('systemctl', 'restart', 'njuredcross.service')
                    resume = bridge('resume')
                    bridge_paused = False
                    if isinstance(resume, dict) and 'ready' in resume:
                        bridge_ready = bool(resume.get('ready'))
                # Next sibling: nginx connects 3002 directly (no bridge), so a
                # migrated route has a seconds-long 502 window during its restart;
                # native routes are unaffected. Extract → atomic switch → restart.
                if web_changed:
                    if not web_service_installed():
                        raise RuntimeError('web runtime received but njuredcross-web.service is not installed')
                    release_id = manifest['commit'][:12] + '-' + datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
                    web_previous = WEB_CURRENT.resolve() if WEB_CURRENT.is_symlink() else None
                    web_target = extract_web_runtime(ROOT / WEB_RUNTIME_MEMBER, release_id)
                    switch_web_release(web_target)
                    run('systemctl', 'restart', WEB_SERVICE)
                    web_health()
                health()
                # A native-only release still verifies the sibling once it is live
                # (current exists). Before the first web deploy current is absent,
                # so an installed-but-not-started unit never fails a native release.
                if not web_changed and web_service_installed() and WEB_CURRENT.is_symlink():
                    web_health()
                if digest(ROOT / '.env') != env_before or any(digest(ROOT / p) != value for p, value in files.items()):
                    raise RuntimeError('Post-deployment verification failed')
            except Exception as deployment_error:
                try:
                    for name, value in before.items():
                        if value is None:
                            (ROOT / name).unlink(missing_ok=True)
                        else:
                            shutil.copy2(backup / name, ROOT / name)
                    if dependencies:
                        install_dependencies()
                    if restart_attempted:
                        if not bridge_paused:
                            bridge('pause')
                            bridge_paused = True
                        run('systemctl', 'restart', 'njuredcross.service')
                    if bridge_paused:
                        bridge('resume')
                        bridge_paused = False
                    if web_changed:
                        if web_previous is not None:
                            switch_web_release(web_previous)
                            run('systemctl', 'restart', WEB_SERVICE)
                            web_health()
                        else:
                            # First web release failed: the nginx map is still empty,
                            # so stop the sibling and remove current.
                            subprocess.run(('systemctl', 'stop', WEB_SERVICE), check=False, stdout=subprocess.DEVNULL)
                            WEB_CURRENT.unlink(missing_ok=True)
                        if web_target is not None:
                            shutil.rmtree(web_target, ignore_errors=True)
                except Exception as rollback_error:
                    raise RuntimeError(f'Deployment failed: {deployment_error}; rollback failed: {rollback_error}') from deployment_error
                raise
            finally:
                # 无论成功、失败还是回滚失败，都不能把队列留在暂停状态：
                # 2026-11-14 的 6 分钟全站 503 就是 pause 之后没人 resume 造成的。
                if bridge_paused:
                    try:
                        bridge('resume')
                        bridge_paused = False
                    except Exception as resume_error:
                        print(f'warning: deployment queue is still paused ({resume_error})', file=sys.stderr)
            # 文件与本地服务已核验，先把发布记录前移；公网链路随后只上报不阻塞——
            # 回滚代码修不好 DNS/TLS/nginx，把「公网健康检查没过」当成「发布失败」
            # 会在出口抖动时无故回滚一个好版本。
            manifest.update({'backup': str(backup), 'deployedAt': datetime.now(timezone.utc).isoformat()})
            if web_changed:
                manifest['webRelease'] = str(web_target)
            pending_state = STATE / 'release.pending.json'
            pending_state.write_text(json.dumps(manifest, indent=2))
            pending_state.chmod(0o600)
            os.replace(pending_state, previous_path)
            public_ok = True
            try:
                public_health()
            except Exception as public_error:
                public_ok = False
                print(f'warning: public health check failed ({public_error}); files and local service are verified, keeping the release', file=sys.stderr)
            print(json.dumps({
                'deployedCommit': manifest['commit'],
                'changedFiles': len(changed),
                'removedFiles': len(removed),
                'verifiedFiles': len(files),
                'restarted': restart,
                'bridgeReady': bridge_ready,
                'webRestarted': web_changed,
                'webHealth': True if web_changed else None,
                'localHealth': True,
                'publicHealth': public_ok,
                'backup': str(backup),
            }))


if __name__ == '__main__':
    deploy(sys.stdin.buffer)
