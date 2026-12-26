from __future__ import annotations

import sys
import tempfile
import time
import unittest
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from diagnostics import Diagnostics  # noqa: E402


def sample(ts: float | None = None, title: str = "secret project.docx") -> dict:
    now = time.time() if ts is None else ts
    return {
        "ts": now,
        "event": "sample",
        "hwnd": 123,
        "pid": 456,
        "exe": r"C:\Users\tester\AppData\Local\XD.exe",
        "title": title,
        "desktop": "default",
        "idle": 1.0,
        "decision": "active",
        "reason_code": "active_ok",
        "app": "Adobe XD",
        "resolution": {
            "frame_exe": r"C:\Windows\System32\ApplicationFrameHost.exe",
            "resolved": True,
            "child_class": "Windows.UI.Core.CoreWindow",
        },
    }


class DiagnosticsTests(unittest.TestCase):
    def test_masks_title_on_disk_but_keeps_live_title(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            diag = Diagnostics(tmp)
            try:
                diag.record(sample(), full_title=False)
                diag.flush()
                live = diag.snapshot(1)[0]
                stored = diag.query(seconds=60, limit=10)[0]
                self.assertEqual(live["title"], "secret project.docx")
                self.assertEqual(stored["title"], "•••")
                self.assertTrue(stored["title_masked"])
                self.assertIn("<user>", stored["exe"])
            finally:
                diag.close()

    def test_history_survives_restart(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            diag = Diagnostics(tmp)
            try:
                diag.record(sample(), full_title=True)
                diag.flush()
            finally:
                diag.close()
            again = Diagnostics(tmp)
            try:
                rows = again.query(seconds=60, limit=10, mask_titles=False)
                self.assertEqual(len(rows), 1)
                self.assertEqual(rows[0]["decision"], "active")
                self.assertEqual(rows[0]["title"], "secret project.docx")
            finally:
                again.close()

    def test_export_bundle_contains_manifest_and_masked_samples(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            diag = Diagnostics(tmp)
            try:
                diag.record(sample(), full_title=False)
                blob = diag.export_bundle({"version": "test"})
                with zipfile.ZipFile(__import__("io").BytesIO(blob)) as archive:
                    names = set(archive.namelist())
                    self.assertIn("manifest.json", names)
                    self.assertIn("last-samples.json", names)
                    payload = archive.read("last-samples.json").decode("utf-8")
                    self.assertNotIn("secret project.docx", payload)
                    self.assertIn("•••", payload)
            finally:
                diag.close()


if __name__ == "__main__":
    unittest.main()
