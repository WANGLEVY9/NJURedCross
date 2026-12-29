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

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import importlib.util

_spec = importlib.util.spec_from_file_location(
    "package_release", Path(__file__).resolve().parents[2] / "scripts" / "package-release.py"
)
package_release = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(package_release)

WEB_RUNTIME_MEMBER = package_release.WEB_RUNTIME_MEMBER


def sha256_bytes(value: bytes) -> str:
    return hashlib.sha256(value).hexdigest()


def build(root: Path, commit: str, destination: Path) -> dict:
    os.chdir(root)
    env = dict(os.environ, NEXT_TELEMETRY_DISABLED="1")
    # Bound Next/Node heap so a 2 GiB box swaps instead of OOM-killing the build.
    env.setdefault("NODE_OPTIONS", "--max-old-space-size=480")
    env.setdefault("UV_THREADPOOL_SIZE", "2")
    files: dict[str, str] = {}
    for name in sorted(p.as_posix() for p in root.rglob("*") if p.is_file()):
        if package_release.runtime_path(name):
            files[name] = sha256_bytes((root / name).read_bytes())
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
    web_runtime = package_release.build_web_runtime()
    if web_runtime is not None:
        files[WEB_RUNTIME_MEMBER] = sha256_bytes(web_runtime.read_bytes())
    manifest = {"commit": commit, "files": files}
    with tarfile.open(destination, "w:gz") as archive:
        for name in sorted(files):
            archive.add(name, arcname=name, recursive=False)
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