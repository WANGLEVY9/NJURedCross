#!/usr/bin/env python3
"""Build a full receiver-compatible release from an extracted source tree.

Mirrors scripts/package-release.py (native runtime + emitted style bundles +
game mounts + Next standalone blob) but without requiring a Git checkout: the
commit SHA is supplied by the caller (the GitHub main SHA being synced).
Resource-capped for the 2 vCPU / 2 GiB production ECS: Next build runs with a
bounded old-space and the caller sets Nice/IOSchedulingClass idle.
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tarfile
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import importlib.util

_spec = importlib.util.spec_from_file_location(
    "package_release", Path(__file__).resolve().parents[2] / "scripts" / "package-release.py"
)
package_release = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(package_release)

_sync_spec = importlib.util.spec_from_file_location(
    "main_sync", Path(__file__).resolve().parents[2] / "scripts" / "main_sync.py"
)
main_sync = importlib.util.module_from_spec(_sync_spec)
_sync_spec.loader.exec_module(main_sync)

WEB_RUNTIME_MEMBER = package_release.WEB_RUNTIME_MEMBER
RELEASE_STATE = Path("/var/lib/njuredcross-deploy/release.json")
RUN_WEB_BLOB = Path("/opt/njuredcross/web/release/web-runtime.tar.gz")
HASH_VERSION = 4
NATIVE_INPUTS = json.loads((Path(__file__).resolve().parents[2] / "web" / "native-inputs.json").read_text(encoding="utf-8"))


def sha256_bytes(value: bytes) -> str:
    return hashlib.sha256(value).hexdigest()


def web_inputs_hash(root: Path) -> str:
    """Match web/next.config.ts, including imports outside the shared package."""
    # packages/shared 与 web 会直接 import public/app 下的真源；整体纳入 public/app，
    # 避免新增转发目标时漏哈希而静默复用旧 Next 包。
    names = {"package-lock.json", *NATIVE_INPUTS["files"]}
    for base in ("web", "packages/shared", *NATIVE_INPUTS["directories"]):
        for parent, dirs, files in os.walk(root / base):
            dirs[:] = [name for name in dirs if not name.startswith(".next")
                       and name not in {"node_modules", ".git", ".turbo", "release"}]
            for filename in files:
                # The receiver's app*.css bundles are outputs of emit-style-bundles.
                if Path(parent) == root / "public" / "styles" and filename.startswith("app") and filename.endswith(".css"):
                    continue
                if filename not in {"next-env.d.ts", "tsconfig.tsbuildinfo"}:
                    names.add((Path(parent) / filename).relative_to(root).as_posix())
    digest = hashlib.sha256()
    for name in sorted(names):
        path = root / name
        if path.is_file():
            digest.update(name.encode() + b"\0")
            digest.update(path.read_bytes())
            digest.update(b"\0")
    return digest.hexdigest()


def _prune_web_cache(cache_dir: Path, keep: int = 2) -> None:
    blobs = sorted(
        (p for p in cache_dir.glob("*.tar.gz") if p.is_file()),
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )
    for stale in blobs[keep:]:
        try:
            stale.unlink(missing_ok=True)
        except OSError:
            pass


def _reuse_deployed_blob(root: Path, commit: str, cache_key: str, cache_dir: Path):
    """Reuse the running web blob when web inputs are unchanged since deployment.

    Avoids a costly Next rebuild on the 2 GiB ECS for native-only commits.
    """
    if not RUN_WEB_BLOB.is_file():
        return None
    deployed = main_sync.read_json(RELEASE_STATE, {}).get("commit")
    if not deployed or deployed == commit:
        return None
    meta_path = cache_dir / "deployed-hash.json"
    meta = main_sync.read_json(meta_path, {}) if meta_path.is_file() else {}
    deployed_hash = (
        meta.get("hash")
        if meta.get("commit") == deployed and meta.get("version") == HASH_VERSION
        else None
    )
    if not deployed_hash:
        with tempfile.TemporaryDirectory(prefix="njuredcross-webcmp-") as temporary:
            source = Path(temporary) / "deployed.tar.gz"
            extracted = Path(temporary) / "deployed"
            try:
                main_sync.download_source("WANGLEVY9/NJURedCross", deployed, source, 90)
                main_sync.extract_full_source(source, extracted)
            except (main_sync.SyncError, OSError):
                return None
            deployed_hash = web_inputs_hash(extracted)
        cache_dir.mkdir(parents=True, exist_ok=True)
        main_sync.write_json_atomic(
            meta_path,
            {"commit": deployed, "version": HASH_VERSION, "hash": deployed_hash},
        )
    if deployed_hash != cache_key:
        return None
    blob = root / WEB_RUNTIME_MEMBER
    blob.parent.mkdir(parents=True, exist_ok=True)
    blob.write_bytes(RUN_WEB_BLOB.read_bytes())
    return blob


def build(root: Path, commit: str, destination: Path) -> dict:
    root = root.resolve()
    os.chdir(root)
    env = dict(os.environ, NEXT_TELEMETRY_DISABLED="1")
    # Bound Next/Node heap (tsc child needs >480 MB; 2 GiB RAM + 4 GiB swap handles 1280 MB).
    env.setdefault("NODE_OPTIONS", "--max-old-space-size=1280")
    env.setdefault("UV_THREADPOOL_SIZE", "2")
    files: dict[str, str] = {}
    for name in sorted(p.relative_to(root).as_posix() for p in root.rglob("*") if p.is_file()):
        if package_release.runtime_path(name):
            files[name] = sha256_bytes((root / name).read_bytes())
    required = {"server.js", "package.json", "package-lock.json"}
    missing = required - set(files)
    if missing:
        raise RuntimeError(f"运行文件不完整: {', '.join(sorted(missing))}")
    for bundle in package_release.emit_style_bundles("public"):
        name = bundle.as_posix()
        files[name] = sha256_bytes(bundle.read_bytes())
    subprocess.run(["node", "scripts/build-game-mounts.mjs"], check=True, env=env)
    for game_file in sorted(Path("public/games").rglob("*")):
        if game_file.is_file():
            name = game_file.as_posix()
            files[name] = sha256_bytes(game_file.read_bytes())
    for extra in [Path("lib/games/boai-room.js"), *sorted(Path("public/app/games/boai").rglob("*"))]:
        if extra.is_file():
            name = extra.as_posix()
            files[name] = sha256_bytes(extra.read_bytes())
    # 2 GiB ECS 上 Next 全量构建昂贵：按输入哈希复用 standalone blob，未变更不重建。
    cache_dir = Path("/var/lib/njuredcross-deploy/web-cache")
    cache_key = web_inputs_hash(root)
    cached = cache_dir / f"{cache_key}.tar.gz"
    if cached.is_file():
        blob = root / WEB_RUNTIME_MEMBER
        blob.parent.mkdir(parents=True, exist_ok=True)
        blob.write_bytes(cached.read_bytes())
        web_runtime = blob
    else:
        web_runtime = _reuse_deployed_blob(root, commit, cache_key, cache_dir)
        if web_runtime is None:
            web_runtime = package_release.build_web_runtime()
        if web_runtime is not None:
            cache_dir.mkdir(parents=True, exist_ok=True)
            pending = cached.with_name(cached.name + ".pending")
            pending.write_bytes(web_runtime.read_bytes())
            os.replace(pending, cached)
            main_sync.write_json_atomic(
                cache_dir / "deployed-hash.json",
                {"commit": commit, "version": HASH_VERSION, "hash": cache_key},
            )
            _prune_web_cache(cache_dir, keep=2)
    if web_runtime is not None:
        files[WEB_RUNTIME_MEMBER] = sha256_bytes(web_runtime.read_bytes())
    manifest = {"commit": commit, "files": files}
    with tarfile.open(destination, "w:gz") as archive:
        for name in sorted(files):
            archive.add(root / name, arcname=name, recursive=False)
        payload = json.dumps(manifest, sort_keys=True).encode()
        entry = tarfile.TarInfo("manifest.json")
        entry.size = len(payload)
        entry.mode = 0o600
        archive.addfile(entry, io.BytesIO(payload))
    return manifest


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--dest", required=True)
    args = parser.parse_args()
    manifest = build(Path(args.root), args.commit, Path(args.dest))
    print(json.dumps({"commit": args.commit, "files": len(manifest["files"])}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())