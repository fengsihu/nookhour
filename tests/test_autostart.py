"""Auto-start Run entry parsing and stale-entry repair."""
from __future__ import annotations

import sys
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import autostart  # noqa: E402


class AutostartTests(unittest.TestCase):
    def test_command_targets_parses_quoted_pair(self) -> None:
        targets = autostart.command_targets('"C:\\App\\pythonw.exe" "C:\\App\\desktop.py" --background')
        self.assertEqual(targets, [Path("C:\\App\\pythonw.exe"), Path("C:\\App\\desktop.py")])

    def test_command_targets_handles_unquoted_exe(self) -> None:
        targets = autostart.command_targets("C:\\App\\nookhour.exe --background")
        self.assertEqual(targets, [Path("C:\\App\\nookhour.exe")])

    def test_command_targets_empty(self) -> None:
        self.assertEqual(autostart.command_targets(""), [])

    def test_stale_detected_for_missing_files(self) -> None:
        with mock.patch.object(
            autostart, "_read", return_value='"C:\\Gone\\pythonw.exe" "C:\\Gone\\desktop.py" --background'
        ):
            self.assertTrue(autostart.is_stale())
            status = autostart.status()
            self.assertTrue(status["stale"])
            self.assertTrue(status["enabled"])
            self.assertEqual(status["command"], '"C:\\Gone\\pythonw.exe" "C:\\Gone\\desktop.py" --background')
            self.assertIn("desktop.py", status["expected"])

    def test_not_stale_when_targets_exist(self) -> None:
        existing = Path(__file__).resolve()
        with mock.patch.object(autostart, "_read", return_value=f'"{existing}" "{existing}" --background'):
            self.assertFalse(autostart.is_stale())

    def test_repair_rewrites_stale_entry(self) -> None:
        written: dict[str, str] = {}

        class FakeKey:
            def __enter__(self) -> FakeKey:
                return self

            def __exit__(self, *args: object) -> None:
                return None

        def fake_create(*args, **kwargs):
            return FakeKey()

        def fake_set(key, name, reserved, kind, value):
            written[name] = value

        with mock.patch.object(autostart, "_read", return_value='"C:\\Gone\\pythonw.exe" "C:\\Gone\\desktop.py" --background'), \
            mock.patch.object(autostart.winreg, "CreateKeyEx", side_effect=fake_create), \
            mock.patch.object(autostart.winreg, "SetValueEx", side_effect=fake_set):
            changed = autostart.repair_if_stale()

        self.assertTrue(changed)
        self.assertIn(autostart.APP_NAME, written)
        self.assertEqual(written[autostart.APP_NAME], autostart.launch_command())

    def test_repair_skips_when_no_entry(self) -> None:
        with mock.patch.object(autostart, "_read", return_value=None):
            self.assertFalse(autostart.repair_if_stale())

    def test_repair_skips_valid_entry(self) -> None:
        existing = Path(__file__).resolve()
        command = f'"{existing}" "{existing}" --background'
        with mock.patch.object(autostart, "_read", return_value=command):
            self.assertFalse(autostart.repair_if_stale())


if __name__ == "__main__":
    unittest.main()
