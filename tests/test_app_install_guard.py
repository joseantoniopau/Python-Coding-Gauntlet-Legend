"""A running bundle cannot be replaced underneath its loaded Python server."""
import importlib.util
from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
spec = importlib.util.spec_from_file_location(
    "app_install_guard", ROOT / "scripts/check_app_closed.py")
guard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(guard)


class AppInstallGuard(unittest.TestCase):
    def test_only_launcher_processes_are_candidates(self):
        processes = "\n".join([
            "11 /opt/python -u -m gauntlet.launcher",
            "12 /opt/python run.py serve --port 8897",
            "13 /bin/sh -c echo -m gauntlet.launcher done",
            "14 /usr/bin/python3 -m gauntlet.launcher",
        ])
        self.assertEqual(guard.launcher_pids(processes), [11, 14])

    def test_installed_and_previously_moved_bundle_are_guarded(self):
        bundle = Path('/Users/player/Applications/Gauntlet.app')
        for root in (bundle, Path('/Users/player/Applications/Backups/old/Gauntlet.app')):
            with self.subTest(root=root):
                self.assertTrue(guard.belongs_to_bundle(root / 'Contents/Resources/app', [bundle]))
        self.assertFalse(guard.belongs_to_bundle(Path('/Users/player/project'), [bundle]))
        self.assertFalse(guard.belongs_to_bundle(Path('/Users/player/Other.app'), [bundle]))

    def test_process_inspection_failure_does_not_allow_replacement(self):
        with patch.object(guard.subprocess, 'run', side_effect=subprocess.TimeoutExpired('ps', 5)):
            self.assertEqual(guard.main(['/Applications/Gauntlet.app']), 1)

    def test_active_bundle_is_refused_and_closed_bundle_is_allowed(self):
        with patch.object(guard, 'running_bundles', return_value=[11]):
            self.assertEqual(guard.main(['/Applications/Gauntlet.app']), 1)
        with patch.object(guard, 'running_bundles', return_value=[]):
            self.assertEqual(guard.main(['/Applications/Gauntlet.app']), 0)

    def test_the_installer_closes_a_running_game_and_waits_for_it(self):
        seen = [[11], [11], []]
        with patch.object(guard, 'running_bundles', side_effect=lambda _: seen.pop(0)), \
                patch.object(guard.os, 'kill') as kill, patch.object(guard.time, 'sleep'):
            self.assertEqual(guard.main(['--quit', '/Applications/Gauntlet.app']), 0)
        kill.assert_called_once_with(11, guard.signal.SIGTERM)

    def test_a_game_that_will_not_close_is_not_replaced(self):
        with patch.object(guard, 'running_bundles', return_value=[11]), patch.object(guard.os, 'kill'), \
                patch.object(guard.time, 'sleep'), patch.object(guard.time, 'monotonic', side_effect=[0, 1, 99]):
            self.assertEqual(guard.main(['--quit', '/Applications/Gauntlet.app']), 1)

    def test_the_game_ends_when_its_window_does(self):
        from gauntlet.launcher import window_closed as closed
        self.assertFalse(closed(0, None, 500, 0, True))      # playing
        self.assertTrue(closed(0, None, 500, 15, False))      # Mac: the page left, Chrome did not
        self.assertFalse(closed(0, None, 500, 9, False))     # a reload
        self.assertTrue(closed(0, 40, 41, 0, True))          # Windows: the browser ended
        self.assertFalse(closed(0, 1, 20, 0, True))          # handed to a browser already open
        self.assertTrue(closed(0, 1, 40, 0, False))          # and nothing ever came of it

    def test_a_page_on_its_way_is_not_a_page_that_left(self):
        from gauntlet import server
        with patch.object(server, 'PAGES', set()), patch.object(server, '_SEEN', {"any": False, "at": 0.0, "loading": -1e9}), \
                patch.object(server.time, 'monotonic', return_value=1000.0) as clock:
            self.assertEqual(server.alone_for(), 0)          # nobody has come yet
            server.page('a', True)
            self.assertEqual(server.alone_for(), 0)
            server.page('a', False)
            server._SEEN["at"] = 1000.0
            clock.return_value = 1020.0
            self.assertEqual(server.alone_for(), 20)         # gone
            server._SEEN["loading"] = 1001.0
            self.assertEqual(server.alone_for(), 0)          # it was a reload
            server.page('b', True)
            clock.return_value = 5000.0
            self.assertEqual(server.alone_for(), 0)

    def test_build_checks_before_any_bundle_mutation(self):
        script = (ROOT / 'scripts/build_app.sh').read_text()
        self.assertLess(script.index('scripts/check_app_closed.py'), script.index('rm -rf'))

    def test_install_rechecks_after_staging_before_replacing(self):
        script = (ROOT / 'scripts/build_app.sh').read_text()
        last_check = script.rindex('scripts/check_app_closed.py')
        self.assertLess(script.index('cp -R "$APP" "$STAGING/"'), last_check)
        self.assertLess(last_check, script.index('mv "$INSTALLED" "$BACKUP_DIR/"'))


if __name__ == '__main__':
    unittest.main()
