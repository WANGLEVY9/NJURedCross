"""Release packaging whitelist: only tracked runtime source may leave the repo."""
import importlib.util
import io
import json
import os
import tarfile
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('packager', Path(__file__).resolve().parents[1] / 'scripts/package-release.py')
packager = importlib.util.module_from_spec(spec)
spec.loader.exec_module(packager)


class RuntimePathTests(unittest.TestCase):
    def test_entry_points_and_runtime_trees_are_included(self):
        for name in ['server.js', 'package.json', 'package-lock.json', 'lib/events/workflow.js', 'public/index.html', 'public/app/main.js', 'public/styles/tokens.css']:
            self.assertTrue(packager.runtime_path(name), name)

    def test_documentation_and_tooling_are_excluded(self):
        for name in ['README.md', 'public/README.md', 'docs/API.md', 'scripts/preview-site.mjs', 'tests/format.test.mjs', 'lib/events/notes.txt']:
            self.assertFalse(packager.runtime_path(name), name)

    def test_environment_and_escape_paths_are_excluded(self):
        for name in ['.env', '.github/workflows/ci.yml', '../server.js', 'lib/../server.js', '/etc/passwd']:
            self.assertFalse(packager.runtime_path(name), name)

    def test_web_runtime_blob_is_the_only_whitelisted_web_path(self):
        self.assertTrue(packager.runtime_path('web/release/web-runtime.tar.gz'))
        for name in ['web/package.json', 'web/src/app/page.tsx', 'web/.next/standalone/server.js',
                     'web/node_modules/next/package.json', 'web/release/other.tar.gz',
                     'web/release/../../server.js', 'web/.env']:
            self.assertFalse(packager.runtime_path(name), name)


class PackageTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.cwd = os.getcwd()
        os.chdir(self.root)
        self.addCleanup(lambda: os.chdir(self.cwd))
        for name in ['server.js', 'lib/events/workflow.js', 'public/index.html', 'README.md', '.env']:
            target = self.root / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(f'synthetic {name}')
        # 样式 bundle 生成属于发布期步骤，单测默认桩掉（另有专门用例覆盖）。
        self.emit_run = patch.object(packager.subprocess, 'run')
        self.emit_mock = self.emit_run.start()
        self.addCleanup(self.emit_run.stop)

    def run_package(self, tracked):
        # git ls-files is decoded by the caller; git rev-parse is requested with text=True.
        listed = '\0'.join(tracked).encode() + b'\0'
        with patch.object(packager.subprocess, 'check_output', side_effect=[listed, 'abc123\n']):
            destination = self.root / 'out.tar.gz'
            packager.package(str(destination))
        with tarfile.open(destination, 'r:gz') as archive:
            names = archive.getnames()
            manifest = json.loads(archive.extractfile('manifest.json').read())
        return names, manifest

    def test_only_whitelisted_tracked_files_are_packaged(self):
        names, manifest = self.run_package(['server.js', 'lib/events/workflow.js', 'public/index.html', 'README.md', '.env'])
        self.assertIn('server.js', names)
        self.assertIn('lib/events/workflow.js', names)
        self.assertIn('public/index.html', names)
        self.assertNotIn('README.md', names)
        self.assertNotIn('.env', names)

    def test_manifest_records_the_commit_and_file_hashes(self):
        names, manifest = self.run_package(['server.js', 'public/index.html'])
        self.assertEqual(manifest['commit'], 'abc123')
        self.assertEqual(sorted(manifest['files']), ['public/index.html', 'server.js'])
        for name, digest in manifest['files'].items():
            self.assertEqual(len(digest), 64, name)

    def test_partial_package_keeps_full_manifest_and_only_changed_files(self):
        import hashlib
        baseline = {'files': {'server.js': hashlib.sha256((self.root / 'server.js').read_bytes()).hexdigest()}}
        with patch.object(packager.subprocess, 'check_output', side_effect=[b'server.js\0public/index.html\0', 'abc123\n']):
            destination = self.root / 'partial.tar.gz'
            packager.package(str(destination), baseline)
        with tarfile.open(destination, 'r:gz') as package:
            self.assertEqual(set(package.getnames()), {'public/index.html', 'manifest.json'})
            self.assertEqual(set(json.loads(package.extractfile('manifest.json').read())['files']), {'server.js', 'public/index.html'})

    def test_style_bundles_are_emitted_and_hashed(self):
        import hashlib
        commands = []

        def write_bundles(cmd, check=False, **kwargs):
            commands.append((cmd, check))
            target = self.root / 'public' / 'styles' / 'app.css'
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text('bundle')

        self.emit_mock.side_effect = write_bundles
        names, manifest = self.run_package(['server.js', 'public/index.html'])
        self.assertEqual(commands, [(['node', 'scripts/emit-style-bundles.mjs', 'public'], True),
                                    (['node', 'scripts/build-game-mounts.mjs'], True)])
        self.assertIn('public/styles/app.css', names)
        self.assertEqual(manifest['files']['public/styles/app.css'], hashlib.sha256(b'bundle').hexdigest())

    def test_manifest_json_is_not_mode_readable_by_others(self):
        with patch.object(packager.subprocess, 'check_output', side_effect=[b'server.js\0', 'abc123\n']):
            destination = self.root / 'mode.tar.gz'
            packager.package(str(destination))
        with tarfile.open(destination, 'r:gz') as archive:
            entry = archive.getmember('manifest.json')
        self.assertEqual(entry.mode & 0o077, 0)

    def test_web_runtime_blob_is_packaged_and_hashed(self):
        import hashlib
        blob = self.root / packager.WEB_RUNTIME_MEMBER
        blob.parent.mkdir(parents=True, exist_ok=True)
        blob.write_bytes(b'synthetic web runtime')
        with patch.object(packager, 'build_web_runtime', return_value=blob):
            names, manifest = self.run_package(['server.js', 'public/index.html'])
        self.assertIn(packager.WEB_RUNTIME_MEMBER, names)
        self.assertEqual(manifest['files'][packager.WEB_RUNTIME_MEMBER],
                         hashlib.sha256(b'synthetic web runtime').hexdigest())

    def test_unchanged_web_runtime_blob_is_not_retransmitted(self):
        import hashlib
        blob = self.root / packager.WEB_RUNTIME_MEMBER
        blob.parent.mkdir(parents=True, exist_ok=True)
        blob.write_bytes(b'synthetic web runtime')
        baseline = {'files': {packager.WEB_RUNTIME_MEMBER: hashlib.sha256(blob.read_bytes()).hexdigest()}}
        with patch.object(packager, 'build_web_runtime', return_value=blob):
            with patch.object(packager.subprocess, 'check_output', side_effect=[b'server.js\0', 'abc123\n']):
                destination = self.root / 'partial-web.tar.gz'
                packager.package(str(destination), baseline)
        with tarfile.open(destination, 'r:gz') as package:
            self.assertNotIn(packager.WEB_RUNTIME_MEMBER, package.getnames())
            self.assertIn(packager.WEB_RUNTIME_MEMBER,
                          json.loads(package.extractfile('manifest.json').read())['files'])


class WebRuntimeBuildTests(unittest.TestCase):
    """Next sibling build step: guarded, deterministic and never silently skipped."""

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.cwd = os.getcwd()
        os.chdir(self.root)
        self.addCleanup(lambda: os.chdir(self.cwd))

    def write_web_tree(self):
        for name in ['web/package.json', 'web/package-lock.json']:
            target = self.root / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text('{}')
        for name in ['web/.next/standalone/web/server.js',
                     'web/.next/standalone/web/package.json',
                     'web/.next/standalone/web/.next/required-server-files.json',
                     'web/.next/standalone/node_modules/next/package.json',
                     'web/.next/static/chunks/main-abc123.js',
                     'web/.next/static/css/app-def456.css',
                     'web/public/robots.txt']:
            target = self.root / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(f'synthetic {name}')

    def test_absent_web_app_is_inert(self):
        self.assertIsNone(packager.build_web_runtime())

    def test_missing_lockfile_is_a_hard_failure(self):
        (self.root / 'web').mkdir()
        (self.root / 'web/package.json').write_text('{}')
        with self.assertRaisesRegex(ValueError, 'package-lock'):
            packager.build_web_runtime()

    def test_missing_standalone_output_is_a_hard_failure(self):
        (self.root / 'web').mkdir()
        (self.root / 'web/package.json').write_text('{}')
        (self.root / 'web/package-lock.json').write_text('{}')
        with patch.object(packager.subprocess, 'run'):
            with self.assertRaisesRegex(ValueError, 'standalone'):
                packager.build_web_runtime()

    def test_build_assembles_standalone_static_and_public_deterministically(self):
        self.write_web_tree()
        with patch.object(packager.subprocess, 'run') as run:
            first = packager.build_web_runtime()
            first_bytes = first.read_bytes()
            second = packager.build_web_runtime()
        self.assertEqual(run.call_count, 4)  # npm ci + npm run build, twice
        self.assertEqual(first_bytes, second.read_bytes(), 'unchanged web source must yield identical blob bytes')
        with tarfile.open(first, 'r:gz') as archive:
            names = set(archive.getnames())
            for member in archive.getmembers():
                self.assertTrue(member.isfile())
                self.assertEqual(member.mtime, 0)
        for expected in ['web/server.js', 'web/package.json', 'web/.next/required-server-files.json',
                         'node_modules/next/package.json', 'web/.next/static/chunks/main-abc123.js',
                         'web/.next/static/css/app-def456.css', 'web/public/robots.txt']:
            self.assertIn(expected, names)


if __name__ == '__main__':
    unittest.main()
