from __future__ import annotations

import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import tracker as tracker_module  # noqa: E402
from tracker import IGNORED_PROCESSES, PERSIST_INTERVAL, Tracker, friendly_app  # noqa: E402
from wininfo import Foreground  # noqa: E402


class FakeStore:
    def __init__(self):
        self.rows = []
        self.touch_count = 0
        self.title_updates = 0

    def add_segment(self, start, end, kind, app, exe, title, **kwargs):
        self.rows.append((start, end, kind, app, exe, title))
        return len(self.rows)

    def touch_segment(self, segment_id, end):
        self.touch_count += 1
        return None

    def update_title(self, segment_id, title):
        self.title_updates += 1
        return None

    def close_segment(self, segment_id, end_ts):
        return None


class FakeDiagnostics:
    def __init__(self):
        self.rows = []

    def record(self, sample, *, full_title=False):
        self.rows.append(dict(sample))


class TrackerDiagnosticsTests(unittest.TestCase):
    def _make_config(self, **overrides) -> SimpleNamespace:
        defaults = {
            "sample_seconds": 15,
            "idle_seconds": 120,
            "ignored_apps": [],
            "title_keywords": [],
            "title_filter_mode": "mask",
            "diagnostics_enabled": True,
            "diagnostics_full_title": False,
            "fullscreen_idle_exempt": True,
        }
        defaults.update(overrides)
        return SimpleNamespace(**defaults)

    def test_active_sample_is_emitted(self) -> None:
        config = self._make_config()
        diagnostics = FakeDiagnostics()
        tracker = Tracker(FakeStore(), config, diagnostics)
        foreground = Foreground(
            pid=42,
            exe=r"C:\Program Files\WindowsApps\Adobe.XD\XD.exe",
            title="Adobe XD",
            hwnd=100,
            frame_exe=r"C:\Windows\System32\ApplicationFrameHost.exe",
            host_child_class="Windows.UI.Core.CoreWindow",
            host_resolved=True,
        )
        with patch.object(tracker_module, "foreground", return_value=foreground), patch.object(
            tracker_module, "idle_seconds", return_value=1.0
        ), patch.object(tracker_module, "input_desktop_name", return_value="Default"):
            tracker.tick(now=1000.0)
        self.assertEqual(diagnostics.rows[-1]["decision"], "active")
        self.assertEqual(diagnostics.rows[-1]["app"], "Adobe XD")
        self.assertTrue(diagnostics.rows[-1]["resolution"]["resolved"])

    def test_fullscreen_idle_is_exempt_by_default(self) -> None:
        store = FakeStore()
        diagnostics = FakeDiagnostics()
        tracker = Tracker(store, self._make_config(), diagnostics)
        foreground = Foreground(
            pid=7,
            exe=r"C:\Media\player.exe",
            title="电影播放",
            hwnd=200,
            fullscreen=True,
        )
        # idle 远超阈值（120s），但全屏 → 应判为 active 而非 idle。
        with patch.object(tracker_module, "foreground", return_value=foreground), patch.object(
            tracker_module, "idle_seconds", return_value=600.0
        ), patch.object(tracker_module, "input_desktop_name", return_value="Default"):
            tracker.tick(now=2000.0)
        self.assertEqual(diagnostics.rows[-1]["decision"], "active")
        self.assertEqual(diagnostics.rows[-1]["reason_code"], "fullscreen_exempt")

    def test_fullscreen_exempt_can_be_disabled(self) -> None:
        store = FakeStore()
        diagnostics = FakeDiagnostics()
        tracker = Tracker(store, self._make_config(fullscreen_idle_exempt=False), diagnostics)
        foreground = Foreground(pid=7, exe=r"C:\Media\player.exe", title="电影", hwnd=200, fullscreen=True)
        with patch.object(tracker_module, "foreground", return_value=foreground), patch.object(
            tracker_module, "idle_seconds", return_value=600.0
        ), patch.object(tracker_module, "input_desktop_name", return_value="Default"):
            tracker.tick(now=2000.0)
        self.assertEqual(diagnostics.rows[-1]["decision"], "idle")
        self.assertEqual(diagnostics.rows[-1]["reason_code"], "idle_input")

    def test_idle_persist_is_throttled(self) -> None:
        store = FakeStore()
        diagnostics = FakeDiagnostics()
        tracker = Tracker(store, self._make_config(sample_seconds=5), diagnostics)
        foreground = Foreground(pid=7, exe=r"C:\App\a.exe", title="A", hwnd=1, fullscreen=False)
        # 同一应用连续 20 秒（4 个 5s tick），touch 次数应远小于 tick 次数。
        for i in range(4):
            with patch.object(tracker_module, "foreground", return_value=foreground), patch.object(
                tracker_module, "idle_seconds", return_value=0.0
            ), patch.object(tracker_module, "input_desktop_name", return_value="Default"):
                tracker.tick(now=100.0 + i * 5)
        self.assertEqual(store.touch_count, 0)  # 4 个 5s tick 均在 30s 节流窗口内，未落库
        # 标题变化应触发立即落库。
        for i in range(4):
            fg = Foreground(pid=7, exe=r"C:\App\a.exe", title="B" if i >= 2 else "A", hwnd=1, fullscreen=False)
            with patch.object(tracker_module, "foreground", return_value=fg), patch.object(
                tracker_module, "idle_seconds", return_value=0.0
            ), patch.object(tracker_module, "input_desktop_name", return_value="Default"):
                tracker.tick(now=200.0 + i * 5)
        self.assertEqual(store.title_updates, 1)

    def test_persist_interval_constant_is_reasonable(self) -> None:
        self.assertGreaterEqual(PERSIST_INTERVAL, 10.0)


class FriendlyAppTests(unittest.TestCase):
    def test_adobe_xd_is_readable(self) -> None:
        self.assertEqual(
            friendly_app(r"C:\Program Files\WindowsApps\Adobe.XD\XD.exe", "Adobe XD"),
            "Adobe XD",
        )

    def test_system_picker_is_ignored(self) -> None:
        self.assertIn("pickerhost", IGNORED_PROCESSES)


if __name__ == "__main__":
    unittest.main()
