import hashlib
import io
import json
from pathlib import Path
import os
import subprocess
import tarfile
import tempfile
import unittest
from unittest import mock
from importlib.util import module_from_spec, spec_from_file_location

ROOT = Path(__file__).resolve().parents[1]
SPEC = spec_from_file_location("main_sync", ROOT / "scripts/main_sync.py")
MAIN_SYNC = module_from_spec(SPEC)
SPEC.loader.exec_module(MAIN_SYNC)

BUILD_SPEC = spec_from_file_location("sync_build", ROOT / "ops/server/sync-build.py")
SYNC_BUILD = module_from_spec(BUILD_SPEC)
BUILD_SPEC.loader.exec_module(SYNC_BUILD)


class RuntimeWhitelistTests(unittest.TestCase):
    def test_runtime_whitelist_matches_receiver(self):
        for name in ("server.js", "package.json", "package-lock.json", "lib/events/a.js", "public/app/main.js", "public/styles/app.css"):
            self.assertTrue(MAIN_SYNC.runtime_path(name), name)
        for name in (".env", "docs/README.md", "public/README.md", "lib/readme.md", "public/.secret", "../server.js"):
            self.assertFalse(MAIN_SYNC.runtime_path(name), name)


class QualityGateTests(unittest.TestCase):
    def test_gate_requires_a_successful_quality_gate(self):
        self.assertEqual(MAIN_SYNC.classify_quality_gate([]), "pending")
        self.assertEqual(MAIN_SYNC.classify_quality_gate([{"name": "Quality gate", "status": "in_progress", "conclusion": None}]), "pending")
        self.assertEqual(MAIN_SYNC.classify_quality_gate([{"name": "Quality gate", "status": "completed", "conclusion": "success"}]), "success")
        self.assertEqual(MAIN_SYNC.classify_quality_gate([{"name": "Quality gate", "status": "completed", "conclusion": "failure"}]), "failed")
        self.assertEqual(MAIN_SYNC.classify_quality_gate([
            {"name": "Quality gate", "status": "completed", "conclusion": "failure"},
            {"name": "Quality gate", "status": "completed", "conclusion": "success"},
        ]), "success")


class ArchiveTests(unittest.TestCase):
    def _source_tar(self, path):
        files = {
            "repo-sha/server.js": b"console.log('ok')\n",
            "repo-sha/package.json": b"{}\n",
            "repo-sha/package-lock.json": b"{}\n",
            "repo-sha/lib/a.js": b"export {};\n",
            "repo-sha/public/index.html": b"<h1>ok</h1>\n",
            "repo-sha/public/README.md": b"excluded\n",
            "repo-sha/.env": b"SECRET=not-in-release\n",
            "repo-sha/docs/readme.md": b"excluded\n",
        }
        with tarfile.open(path, "w:gz") as archive:
            for name, data in files.items():
                entry = tarfile.TarInfo(name)
                entry.size = len(data)
                archive.addfile(entry, io.BytesIO(data))

    def test_extracts_only_runtime_files_and_builds_valid_manifest(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            source = root / "source.tar.gz"
            extracted = root / "runtime"
            release = root / "release.tar.gz"
            self._source_tar(source)
            MAIN_SYNC.extract_runtime_source(source, extracted)
            manifest = MAIN_SYNC.build_release(extracted, "a" * 40, release)
            self.assertEqual(set(manifest["files"]), {"server.js", "package.json", "package-lock.json", "lib/a.js", "public/index.html"})
            self.assertEqual(manifest["commit"], "a" * 40)
            with tarfile.open(release, "r:gz") as archive:
                names = {member.name for member in archive.getmembers()}
                self.assertEqual(names, set(manifest["files"]) | {"manifest.json"})
                manifest_json = json.loads(archive.extractfile("manifest.json").read())
                self.assertEqual(manifest_json["files"], manifest["files"])
                self.assertNotIn("public/README.md", names)
                self.assertNotIn(".env", names)
                for name, digest in manifest["files"].items():
                    self.assertEqual(hashlib.sha256(archive.extractfile(name).read()).hexdigest(), digest)

    def test_missing_required_runtime_file_fails_closed(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / "server.js").write_text("ok")
            with self.assertRaises(MAIN_SYNC.SyncError):
                MAIN_SYNC.build_release(root, "b" * 40, root / "release.tar.gz")

    def test_release_is_piped_to_the_existing_receiver(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            release = root / "release.tar.gz"
            release.write_bytes(b"synthetic release")
            receiver = root / "receiver.py"
            receiver.write_text(
                "import json, sys\n"
                "assert sys.stdin.buffer.read() == b'synthetic release'\n"
                "print(json.dumps({'deployedCommit': 'c' * 40}))\n"
            )
            self.assertEqual(
                MAIN_SYNC.deploy(str(receiver), release, 10),
                {"deployedCommit": "c" * 40},
            )


class SyncBuildTests(unittest.TestCase):
    def test_build_collects_relative_runtime_files_for_absolute_root(self):
        original_cwd = os.getcwd()
        with tempfile.TemporaryDirectory() as temporary:
            root = (Path(temporary) / "source").resolve()
            root.mkdir()
            (root / "server.js").write_text("console.log('ok');\n")
            (root / "package.json").write_text("{}\n")
            (root / "package-lock.json").write_text("{}\n")
            (root / "lib").mkdir()
            (root / "lib" / "mod.js").write_text("export {};\n")
            (root / "public" / "app" / "shared").mkdir(parents=True)
            (root / "public" / "app" / "shared" / "helper.js").write_text("export const x = 1;\n")
            (root / "public" / "styles").mkdir(parents=True)
            (root / "public" / "styles" / "base.css").write_text("body{}\n")
            (root / "public" / "games").mkdir(parents=True)
            (root / "public" / "app" / "games" / "boai").mkdir(parents=True)
            (root / "web").mkdir()
            (root / "web" / "package-lock.json").write_text("{}\n")
            dest = Path(temporary) / "release.tar.gz"
            try:
                with (
                    mock.patch.object(SYNC_BUILD.package_release, "emit_style_bundles", return_value=[]),
                    mock.patch.object(SYNC_BUILD.package_release, "build_web_runtime", return_value=None),
                    mock.patch.object(SYNC_BUILD, "_reuse_deployed_blob", return_value=None),
                    mock.patch.object(subprocess, "run"),
                ):
                    manifest = SYNC_BUILD.build(root, "d" * 40, dest)
            finally:
                os.chdir(original_cwd)
            self.assertEqual(
                set(manifest["files"]),
                {
                    "server.js",
                    "package.json",
                    "package-lock.json",
                    "lib/mod.js",
                    "public/app/shared/helper.js",
                    "public/styles/base.css",
                },
            )
            with tarfile.open(dest, "r:gz") as archive:
                names = {member.name for member in archive.getmembers()}
            self.assertEqual(names, set(manifest["files"]) | {"manifest.json"})

    def test_web_inputs_hash_tracks_shared_native_modules(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / "public" / "app" / "shared").mkdir(parents=True)
            helper = root / "public" / "app" / "shared" / "util.js"
            helper.write_text("export const v = 1;\n")
            first = SYNC_BUILD.web_inputs_hash(root)
            helper.write_text("export const v = 2;\n")
            second = SYNC_BUILD.web_inputs_hash(root)
            self.assertNotEqual(first, second)

    def test_next_cache_covers_home_and_games_but_ignores_server_only_changes(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            previous = SYNC_BUILD.web_inputs_hash(root)
            for name in (
                "public/app/portal/media-manifest.js", "public/app/portal/home-content.js",
                "public/app/portal/plaza-games.js", "public/app/games/uno/engine.js",
                "public/app/games/climate/site.js", "public/assets/page-art/game-city.webp",
                "public/styles/game-shelf.css", "public/app/core/format.js",
                "public/app/portal/new-forward.js", "public/app/console/added-later.js",
                "public/assets/climate/portraits/observer.webp",
            ):
                file = root / name
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_bytes(b"first")
                first = SYNC_BUILD.web_inputs_hash(root)
                self.assertNotEqual(previous, first, name)
                file.write_bytes(b"updated")
                previous = SYNC_BUILD.web_inputs_hash(root)
                self.assertNotEqual(first, previous, name)
            for name in ("lib/events/workflow.js", "web/.next/BUILD_ID",
                         "web/release/web-runtime.tar.gz", "web/next-env.d.ts", "public/styles/app-route-game.css"):
                file = root / name
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_bytes(b"ignored")
                self.assertEqual(previous, SYNC_BUILD.web_inputs_hash(root), name)

    def test_hash_matches_next_path_and_content_framing(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            expected = hashlib.sha256()
            for name in ("packages/shared/index.js", "public/app/portal/media-manifest.js", "web/app/page.tsx"):
                file = root / name
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_bytes(b"contents")
                expected.update(name.encode() + b"\0contents\0")
            self.assertEqual(expected.hexdigest(), SYNC_BUILD.web_inputs_hash(root))


if __name__ == "__main__":
    unittest.main()
