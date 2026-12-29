#!/usr/bin/env python3
"""Package tracked runtime source, never environment files or database content.

Strangler migration (2026-12): when the Next sibling app under web/ exists, also
build it and package its standalone runtime as ONE opaque, hash-verified member
(web/release/web-runtime.tar.gz). The receiver-side changes this requires are
documented in scripts/receiver-migration.md (Owner-installed, not in this repo's
release). Without web/, packaging is byte-for-byte the native-only behavior.
"""
import gzip
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tarfile

# The only web/ path allowed in a release: a generated standalone runtime blob.
# web/ source, node_modules and .next trees are never packaged directly; hidden
# path parts stay forbidden at the outer layer (the blob's inner .next layout is
# validated by the receiver/verifier against their own rules).
WEB_RUNTIME_MEMBER = 'web/release/web-runtime.tar.gz'
WEB_STANDALONE = Path('web/.next/standalone')
WEB_STATIC = Path('web/.next/static')
WEB_PUBLIC = Path('web/public')
# Keep in sync with MAX_SIZE in the receiver (scripts/receiver-migration.md).
WEB_RUNTIME_MAX_SIZE = 128 * 1024 * 1024


def runtime_path(name):
    path = Path(name)
    if path.is_absolute() or '..' in path.parts or any(p.startswith('.') for p in path.parts):
        return False
    return name in ('server.js', 'package.json', 'package-lock.json', WEB_RUNTIME_MEMBER) or (name.startswith('lib/') and name.endswith('.js')) or (name.startswith('public/') and not name.endswith('README.md'))


def build_web_runtime():
    """Build the Next sibling and assemble its standalone runtime tarball.

    Returns the blob path, or None when web/ does not exist yet (native-only
    release). Any failure raises: a broken Next build must never degrade into a
    silent native-only release (anti-false-green). The archive is deterministic
    (sorted names, zeroed metadata/mtime) so an unchanged web/ source tree can
    yield identical bytes across builds; pair this with a stable generateBuildId
    in web/next.config to keep native-only deployments from restarting Next.
    """
    if not Path('web/package.json').is_file():
        return None
    if not Path('web/package-lock.json').is_file():
        raise ValueError('web/package-lock.json is required for reproducible Next builds')
    env = dict(os.environ, NEXT_TELEMETRY_DISABLED='1')
    # 2 GiB 生产 ECS（含 4 GiB swap）：next build 的 tsc 子进程实测超过 480 MB RSS，
    # 放宽到 1280 MB 并使用 webpack（turbopack 会 OOM）+ 2 libuv 线程。
    env.setdefault('NODE_OPTIONS', '--max-old-space-size=1280')
    env.setdefault('UV_THREADPOOL_SIZE', '2')
    for cmd in (['npm', 'ci', '--no-audit', '--no-fund'], ['npm', 'run', 'build', '--', '--webpack']):
        try:
            subprocess.run(cmd, cwd='web', check=True, capture_output=True, text=True, env=env)
        except subprocess.CalledProcessError as error:
            detail = ((error.stdout or '') + '\n' + (error.stderr or '')).strip()[-2500:]
            raise RuntimeError(f"Command {cmd!r} failed ({error.returncode}):\n{detail}") from error
    # outputFileTracingRoot is the repo root (packages/shared lives outside web/),
    # so Next mirrors the workspace layout: the entry is standalone/web/server.js.
    if not (WEB_STANDALONE / 'web' / 'server.js').is_file():
        raise ValueError("Next build must produce standalone output (web/next.config: output: 'standalone')")
    if not WEB_STATIC.is_dir():
        raise ValueError('Next build produced no web/.next/static client assets')
    entries = {}

    def collect(directory, prefix):
        for file in sorted(directory.rglob('*')):
            if file.is_file():
                entries[prefix + file.relative_to(directory).as_posix()] = file

    collect(WEB_STANDALONE, '')
    # Static and public belong beside the server entry, where it resolves them.
    collect(WEB_STATIC, 'web/.next/static/')
    if WEB_PUBLIC.is_dir():
        collect(WEB_PUBLIC, 'web/public/')
    blob = Path(WEB_RUNTIME_MEMBER)
    blob.parent.mkdir(parents=True, exist_ok=True)
    with open(blob, 'wb') as raw:
        with gzip.GzipFile(filename='', mode='wb', fileobj=raw, mtime=0) as compressed:
            with tarfile.open(fileobj=compressed, mode='w') as archive:
                for name in sorted(entries):
                    data = entries[name].read_bytes()
                    entry = tarfile.TarInfo(name)
                    entry.size = len(data)
                    entry.mode = 0o644
                    entry.mtime = 0
                    archive.addfile(entry, io.BytesIO(data))
    if blob.stat().st_size > WEB_RUNTIME_MAX_SIZE:
        raise ValueError('web runtime blob exceeds the 128 MiB receiver limit')
    return blob


def emit_style_bundles(public_dir='public'):
    """生成运行时虚拟的 app*.css bundle，返回落盘路径（按名排序）。

    原生壳的 app*.css 是运行时虚拟 bundle；nginx 直 serv /styles/ 需要真实文件。
    """
    subprocess.run(['node', 'scripts/emit-style-bundles.mjs', public_dir], check=True)
    return sorted(Path(public_dir, 'styles').glob('app*.css'))


def package(destination, baseline=None):
    names = subprocess.check_output(['git', 'ls-files', '-z']).decode().split('\0')
    files = {name: hashlib.sha256(Path(name).read_bytes()).hexdigest() for name in names if name and runtime_path(name)}
    for bundle in emit_style_bundles('public'):
        name = bundle.as_posix()
        files[name] = hashlib.sha256(bundle.read_bytes()).hexdigest()
    # 独立游戏挂载（boai/uno-campus/avalon）为发布期生成，纳入发布清单。
    subprocess.run(['node', 'scripts/build-game-mounts.mjs'], check=True)
    for game_file in sorted(Path('public/games').rglob('*')):
        if game_file.is_file():
            name = game_file.as_posix()
            files[name] = hashlib.sha256(game_file.read_bytes()).hexdigest()
    # vendoring 的服务端房间与引擎（lib/ 与 public/app/games/boai） likewise 生成。
    for extra in [Path('lib/games/boai-room.js'), *sorted(Path('public/app/games/boai').rglob('*'))]:
        if extra.is_file():
            name = extra.as_posix()
            files[name] = hashlib.sha256(extra.read_bytes()).hexdigest()
    web_runtime = build_web_runtime()
    if web_runtime is not None:
        files[WEB_RUNTIME_MEMBER] = hashlib.sha256(web_runtime.read_bytes()).hexdigest()
    manifest = {'commit': subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip(), 'files': files}
    present = baseline.get('files', {}) if isinstance(baseline, dict) else {}
    included = [name for name, digest in files.items() if present.get(name) != digest]
    with tarfile.open(destination, 'w:gz') as archive:
        for name in included:
            archive.add(name, arcname=name, recursive=False)
        content = json.dumps(manifest, sort_keys=True).encode()
        entry = tarfile.TarInfo('manifest.json')
        entry.size = len(content)
        entry.mode = 0o600
        archive.addfile(entry, io.BytesIO(content))
    web_note = ' (including Next standalone runtime)' if web_runtime is not None else ''
    print(f"Packaged {len(files)} runtime files from {manifest['commit']}{web_note}")


if __name__ == '__main__':
    baseline = json.loads(Path(sys.argv[2]).read_text()) if len(sys.argv) > 2 else None
    package(sys.argv[1] if len(sys.argv) > 1 else '/tmp/njuredcross-release.tar.gz', baseline)