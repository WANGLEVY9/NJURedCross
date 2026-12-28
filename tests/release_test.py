"""Synthetic deployment checks: no SSH, service restarts or external requests."""
import contextlib
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import tarfile
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('receiver', Path(__file__).resolve().parents[1] / 'scripts/receive-release.py')
receiver = importlib.util.module_from_spec(spec)
spec.loader.exec_module(receiver)


def archive(files, names=None):
    manifest = {'commit': 'a' * 40, 'files': {p: hashlib.sha256(v).hexdigest() for p, v in files.items()}}
    out = io.BytesIO()
    with tarfile.open(fileobj=out, mode='w:gz') as tar:
        for name, content in {**files, 'manifest.json': json.dumps(manifest).encode()}.items():
            entry = tarfile.TarInfo((names or {}).get(name, name))
            entry.size = len(content)
            tar.addfile(entry, io.BytesIO(content))
    out.seek(0)
    return out


def receipt_of(call):
    buffer = io.StringIO()
    with contextlib.redirect_stdout(buffer):
        call()
    return json.loads(buffer.getvalue().strip().splitlines()[-1])


def symlinks_supported():
    """Windows 默认不给普通用户符号链接权限；这条用例只在能建链接的平台上有意义。"""
    with tempfile.TemporaryDirectory() as probe:
        target = Path(probe) / 'target'
        target.mkdir()
        try:
            (Path(probe) / 'link').symlink_to(target, target_is_directory=True)
        except (OSError, NotImplementedError):
            return False
    return True


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        base = Path(self.temp.name)
        self.root = base / 'app'
        self.root.mkdir()
        (self.root / '.env').write_text('SYNTHETIC_SECRET=unchanged')
        self.patches = [patch.object(receiver, 'ROOT', self.root), patch.object(receiver, 'BACKUPS', base / 'backups'), patch.object(receiver, 'STATE', base / 'state'), patch.object(receiver, 'health'), patch.object(receiver.subprocess, 'run'), patch.object(receiver, 'public_health')]
        for p in self.patches:
            p.start()
        self.addCleanup(self.temp.cleanup)
        for p in self.patches:
            self.addCleanup(p.stop)

    def test_replacement_and_owned_deletion_preserve_environment(self):
        receiver.deploy(archive({'public/sample.css': b'first'}))
        receiver.deploy(archive({'public/next.css': b'second'}))
        self.assertFalse((self.root / 'public/sample.css').exists())
        self.assertEqual((self.root / 'public/next.css').read_bytes(), b'second')
        self.assertEqual((self.root / '.env').read_text(), 'SYNTHETIC_SECRET=unchanged')
        self.assertTrue(list(receiver.BACKUPS.glob('*/public/sample.css')))

    def test_partial_archive_reuses_only_hash_verified_existing_files(self):
        original = {'public/large.bin': b'existing', 'public/a.css': b'old'}
        receiver.deploy(archive(original))
        files = {'public/large.bin': b'existing', 'public/a.css': b'new'}
        full = archive(files)
        data = io.BytesIO()
        with tarfile.open(fileobj=full, mode='r:gz') as src, tarfile.open(fileobj=data, mode='w:gz') as dst:
            for entry in src.getmembers():
                if entry.name != 'public/large.bin':
                    dst.addfile(entry, src.extractfile(entry))
        data.seek(0)
        receiver.deploy(data)
        self.assertEqual((self.root / 'public/large.bin').read_bytes(), b'existing')
        self.assertEqual((self.root / 'public/a.css').read_bytes(), b'new')

    def test_partial_archive_rejects_missing_or_changed_existing_files(self):
        (self.root / 'public').mkdir()
        (self.root / 'public/large.bin').write_bytes(b'tampered')
        full = archive({'public/large.bin': b'expected'})
        data = io.BytesIO()
        with tarfile.open(fileobj=full, mode='r:gz') as src, tarfile.open(fileobj=data, mode='w:gz') as dst:
            entry = src.getmember('manifest.json')
            dst.addfile(entry, src.extractfile(entry))
        data.seek(0)
        with self.assertRaisesRegex(ValueError, 'Hash mismatch'):
            receiver.deploy(data)
        self.assertFalse((receiver.STATE / 'release.json').exists())

    def test_baseline_reports_actual_hash_not_stale_release_manifest(self):
        receiver.deploy(archive({'public/a.css': b'old'}))
        (self.root / 'public/a.css').write_bytes(b'changed')
        receipt = receipt_of(lambda: receiver.deploy(io.BytesIO(b'NJRC-MANIFEST-V1\n')))
        self.assertEqual(receipt['files']['public/a.css'], hashlib.sha256(b'changed').hexdigest())
        self.assertEqual(receipt['commit'], 'a' * 40)

    def test_baseline_without_release_state_has_an_empty_commit(self):
        receipt = receipt_of(lambda: receiver.deploy(io.BytesIO(b'NJRC-MANIFEST-V1\n')))
        self.assertEqual(receipt, {'commit': '', 'files': {}})

    def test_failed_health_restores_previous_files_and_state(self):
        receiver.deploy(archive({'public/sample.css': b'first'}))
        state = (receiver.STATE / 'release.json').read_bytes()
        with patch.object(receiver, 'health', side_effect=RuntimeError('synthetic health failure')):
            with self.assertRaises(RuntimeError):
                receiver.deploy(archive({'public/sample.css': b'changed', 'public/new.css': b'new'}))
        self.assertEqual((self.root / 'public/sample.css').read_bytes(), b'first')
        self.assertFalse((self.root / 'public/new.css').exists())
        self.assertEqual((receiver.STATE / 'release.json').read_bytes(), state)

    def test_private_paths_and_traversal_are_rejected(self):
        for name in ('.env', 'lib/../../secret.js', 'public/.private/data'):
            with self.subTest(name=name), self.assertRaises(ValueError):
                receiver.deploy(archive({name: b'no'}))

    def test_backend_restart_is_queued_and_resumed_before_public_health(self):
        with patch.object(receiver, 'bridge') as bridge:
            receiver.deploy(archive({'server.js': b'// synthetic backend'}))
        self.assertEqual([c.args for c in bridge.call_args_list], [('pause',), ('resume',)])

    def test_busy_bridge_aborts_without_restarting_the_running_application(self):
        (self.root / 'server.js').write_bytes(b'// previous backend')
        with patch.object(receiver, 'bridge', side_effect=RuntimeError('busy')), patch.object(receiver, 'run') as run:
            with self.assertRaisesRegex(RuntimeError, 'busy'):
                receiver.deploy(archive({'server.js': b'// changed backend'}))
        self.assertFalse(any(c.args[:2] == ('systemctl', 'restart') for c in run.call_args_list))
        self.assertEqual((self.root / 'server.js').read_bytes(), b'// previous backend')

    def test_health_rollback_queues_again_until_previous_backend_is_restored(self):
        (self.root / 'server.js').write_bytes(b'// previous backend')
        with patch.object(receiver, 'bridge') as bridge, patch.object(receiver, 'health', side_effect=RuntimeError('bad release')):
            with self.assertRaisesRegex(RuntimeError, 'bad release'):
                receiver.deploy(archive({'server.js': b'// changed backend'}))
        self.assertEqual([c.args for c in bridge.call_args_list], [('pause',), ('resume',), ('pause',), ('resume',)])
        self.assertEqual((self.root / 'server.js').read_bytes(), b'// previous backend')

    def test_rollback_resume_failure_keeps_original_error_and_previous_release(self):
        (self.root / 'server.js').write_bytes(b'// previous backend')
        receiver.STATE.mkdir(parents=True)
        state = json.dumps({'commit': 'b' * 40, 'files': {}})
        (receiver.STATE / 'release.json').write_text(state)
        with patch.object(receiver, 'bridge', side_effect=[None, RuntimeError('new backend not ready'), RuntimeError('previous backend not ready')]) as bridge:
            with self.assertRaisesRegex(RuntimeError, 'Deployment failed: new backend not ready; rollback failed: previous backend not ready') as failure:
                receiver.deploy(archive({'server.js': b'// changed backend'}))
        self.assertEqual(str(failure.exception.__cause__), 'new backend not ready')
        self.assertEqual((self.root / 'server.js').read_bytes(), b'// previous backend')
        self.assertEqual((receiver.STATE / 'release.json').read_text(), state)
        # 回滚再失败也必须最后再放行一次队列，不能把站点留在暂停态。
        self.assertEqual(len(bridge.call_args_list), 4)

    def test_slow_backend_is_reported_but_never_leaves_the_queue_paused(self):
        resume = {'action': 'resume', 'ready': False, 'waitedMs': 180000, 'lastError': 'ECONNREFUSED', 'bridge': {'paused': False, 'active': 0, 'queued': 0}}
        with patch.object(receiver, 'bridge', side_effect=[None, resume]):
            receipt = receipt_of(lambda: receiver.deploy(archive({'server.js': b'// cold start'})))
        self.assertIs(receipt['bridgeReady'], False)
        self.assertIs(receipt['localHealth'], True)
        self.assertEqual((self.root / 'server.js').read_bytes(), b'// cold start')

    def test_public_health_failure_keeps_the_verified_release(self):
        with patch.object(receiver, 'public_health', side_effect=RuntimeError('public down')):
            receipt = receipt_of(lambda: receiver.deploy(archive({'public/sample.css': b'first'})))
        self.assertIs(receipt['publicHealth'], False)
        self.assertIs(receipt['localHealth'], True)
        self.assertEqual((self.root / 'public/sample.css').read_bytes(), b'first')
        self.assertTrue((receiver.STATE / 'release.json').exists())

    def test_corrupt_payload_never_changes_runtime(self):
        payload = archive({'public/sample.css': b'original'})
        out = io.BytesIO()
        with tarfile.open(fileobj=payload, mode='r:gz') as source, tarfile.open(fileobj=out, mode='w:gz') as target:
            for entry in source.getmembers():
                data = source.extractfile(entry).read()
                if entry.name == 'public/sample.css':
                    data = b'tampered'
                entry.size = len(data)
                target.addfile(entry, io.BytesIO(data))
        out.seek(0)
        with self.assertRaisesRegex(ValueError, 'Hash mismatch'):
            receiver.deploy(out)
        self.assertFalse((self.root / 'public/sample.css').exists())
        self.assertFalse((receiver.STATE / 'release.json').exists())

    def test_health_retries_startup_but_persistent_failure_is_not_hidden(self):
        # Stop the setUp mock for this method only.
        self.patches[3].stop()
        with patch.object(receiver, 'health_once', side_effect=[OSError('starting'), None]) as check, patch.object(receiver.time, 'sleep'):
            receiver.health()
            self.assertEqual(check.call_count, 2)
        with patch.object(receiver, 'health_once', side_effect=OSError('unavailable')) as check, patch.object(receiver.time, 'sleep'):
            with self.assertRaises(OSError):
                receiver.health()
            self.assertEqual(check.call_count, 5)

    def test_local_health_uses_the_loopback_origin_and_public_health_is_separate(self):
        # 本地门槛直连后端端口，避免把 DNS/TLS/nginx 的抖动算成发布失败。
        with patch.object(receiver, 'run'), patch.object(receiver, 'urlopen') as open_url:
            open_url.return_value.__enter__.return_value.status = 200
            receiver.health_once()
        self.assertTrue(all(str(c.args[0]).startswith(receiver.LOCAL_ORIGIN) for c in open_url.call_args_list))
        with patch.object(receiver, 'urlopen') as open_url:
            open_url.return_value.__enter__.return_value.status = 200
            receiver.public_health_once()
        self.assertTrue(all(str(c.args[0]).startswith(receiver.PUBLIC_ORIGIN) for c in open_url.call_args_list))

    @unittest.skipUnless(symlinks_supported(), 'platform does not allow creating symlinks')
    def test_symlink_target_outside_runtime_is_rejected(self):
        outside = self.root.parent / 'outside'
        outside.mkdir()
        (self.root / 'public').symlink_to(outside, target_is_directory=True)
        with self.assertRaises(ValueError):
            receiver.deploy(archive({'public/sample.css': b'no'}))
        self.assertFalse((outside / 'sample.css').exists())


def web_blob(extra=None):
    """A minimal but contract-complete standalone runtime blob."""
    files = {
        'web/server.js': b'// synthetic next server',
        'web/package.json': b'{"name":"web"}',
        'web/.next/required-server-files.json': b'{}',
        'web/.next/static/chunks/main.js': b'// synthetic client asset',
    }
    files.update(extra or {})
    out = io.BytesIO()
    with tarfile.open(fileobj=out, mode='w:gz') as tar:
        for name, content in files.items():
            entry = tarfile.TarInfo(name)
            entry.size = len(content)
            tar.addfile(entry, io.BytesIO(content))
    return out.getvalue()


@unittest.skipUnless(symlinks_supported(), 'platform does not allow creating symlinks')
class WebRuntimeTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        base = Path(self.temp.name)
        self.root = base / 'app'
        self.root.mkdir()
        (self.root / '.env').write_text('SYNTHETIC_SECRET=unchanged')
        self.web_root = self.root / 'web'
        self.patches = [
            patch.object(receiver, 'ROOT', self.root),
            patch.object(receiver, 'BACKUPS', base / 'backups'),
            patch.object(receiver, 'STATE', base / 'state'),
            patch.object(receiver, 'WEB_ROOT', self.web_root),
            patch.object(receiver, 'WEB_RELEASES', self.web_root / 'releases'),
            patch.object(receiver, 'WEB_CURRENT', self.web_root / 'current'),
            patch.object(receiver, 'health'),
            patch.object(receiver, 'public_health'),
            patch.object(receiver, 'web_health'),
            patch.object(receiver, 'web_service_installed', return_value=True),
            patch.object(receiver.subprocess, 'run'),
        ]
        for p in self.patches:
            p.start()
        self.addCleanup(self.temp.cleanup)
        for p in self.patches:
            self.addCleanup(p.stop)

    def test_web_release_extracts_switches_current_and_reports(self):
        receipt = receipt_of(lambda: receiver.deploy(archive({receiver.WEB_RUNTIME_MEMBER: web_blob()})))
        self.assertIs(receipt['webRestarted'], True)
        self.assertIs(receipt['webHealth'], True)
        self.assertIs(receipt['restarted'], False)  # blob alone never restarts native
        current = receiver.WEB_CURRENT
        self.assertTrue(current.is_symlink())
        self.assertTrue((current / 'web/server.js').is_file())
        self.assertTrue((current / 'web/.next/static/chunks/main.js').is_file())
        state = json.loads((receiver.STATE / 'release.json').read_text())
        self.assertEqual(Path(state['webRelease']).resolve(), current.resolve())
        self.assertEqual((self.root / '.env').read_text(), 'SYNTHETIC_SECRET=unchanged')

    def test_blob_change_does_not_restart_the_native_service(self):
        receiver.deploy(archive({receiver.WEB_RUNTIME_MEMBER: web_blob()}))
        # run() passes the command as one tuple positional to subprocess.run.
        restarts = [c.args[0] for c in receiver.subprocess.run.call_args_list
                    if c.args and c.args[0][:2] == ('systemctl', 'restart')]
        self.assertEqual(restarts, [('systemctl', 'restart', receiver.WEB_SERVICE)])

    def test_web_runtime_without_installed_service_is_rejected(self):
        with patch.object(receiver, 'web_service_installed', return_value=False):
            with self.assertRaisesRegex(RuntimeError, 'njuredcross-web.service is not installed'):
                receiver.deploy(archive({receiver.WEB_RUNTIME_MEMBER: web_blob()}))
        self.assertFalse(receiver.WEB_CURRENT.exists())
        self.assertFalse((receiver.STATE / 'release.json').exists())

    def test_unsafe_blob_members_are_rejected(self):
        for extra in ({'/etc/passwd': b'x'}, {'web/../escape.js': b'x'}):
            with self.subTest(extra=extra), self.assertRaises(ValueError):
                receiver.deploy(archive({receiver.WEB_RUNTIME_MEMBER: web_blob(extra)}))
            self.assertFalse(receiver.WEB_CURRENT.exists())

    def test_blob_missing_standalone_entry_files_is_rejected(self):
        out = io.BytesIO()
        with tarfile.open(fileobj=out, mode='w:gz') as tar:
            for name in ('web/server.js', 'web/.next/static/chunks/main.js'):
                entry = tarfile.TarInfo(name)
                entry.size = 3
                tar.addfile(entry, io.BytesIO(b'abc'))
        with self.assertRaisesRegex(ValueError, 'missing standalone entry files'):
            receiver.deploy(archive({receiver.WEB_RUNTIME_MEMBER: out.getvalue()}))

    def test_failed_web_health_rolls_back_first_release(self):
        with patch.object(receiver, 'web_health', side_effect=RuntimeError('next not ready')):
            with self.assertRaisesRegex(RuntimeError, 'next not ready'):
                receiver.deploy(archive({receiver.WEB_RUNTIME_MEMBER: web_blob()}))
        self.assertFalse(receiver.WEB_CURRENT.exists())
        self.assertFalse((receiver.STATE / 'release.json').exists())
        self.assertEqual(list((self.web_root / 'releases').glob('*')), [])

    def test_failed_web_health_restores_previous_release(self):
        receiver.deploy(archive({receiver.WEB_RUNTIME_MEMBER: web_blob()}))
        previous = receiver.WEB_CURRENT.resolve()
        state = (receiver.STATE / 'release.json').read_bytes()
        with patch.object(receiver, 'web_health', side_effect=RuntimeError('bad next release')):
            with self.assertRaisesRegex(RuntimeError, 'bad next release'):
                receiver.deploy(archive({receiver.WEB_RUNTIME_MEMBER: web_blob({'web/server.js': b'// changed'})}))
        self.assertEqual(receiver.WEB_CURRENT.resolve(), previous)
        self.assertEqual((receiver.STATE / 'release.json').read_bytes(), state)

    def test_native_only_release_verifies_live_sibling(self):
        receiver.deploy(archive({receiver.WEB_RUNTIME_MEMBER: web_blob()}))
        with patch.object(receiver, 'web_health') as check:
            receiver.deploy(archive({'public/a.css': b'native'}))
        check.assert_called_once()

    def test_native_only_release_before_first_web_deploy_skips_sibling_health(self):
        with patch.object(receiver, 'web_health') as check:
            receiver.deploy(archive({'public/a.css': b'native'}))
        check.assert_not_called()


if __name__ == '__main__':
    unittest.main()
