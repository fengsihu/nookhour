"""Native Save As path for JSON / SQLite / CSV backups."""
from __future__ import annotations

import json
import sys
import tempfile
import unittest
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import server as server_mod  # noqa: E402
from config import Config  # noqa: E402
from store import Store  # noqa: E402


def _free_port() -> int:
    import socket

    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


class SaveBackupTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.data_dir = Path(self.tmp.name) / "data"
        self.data_dir.mkdir()
        self.out_dir = Path(self.tmp.name) / "out"
        self.out_dir.mkdir()
        self.store = Store(self.data_dir / "timetrace.db")
        self.config = Config(self.data_dir / "settings.json")
        self.port = _free_port()
        self.saved: list[tuple[str, bytes]] = []

        def fake_save(filename: str, payload: bytes) -> str:
            self.saved.append((filename, payload))
            target = self.out_dir / filename
            target.write_bytes(payload)
            return str(target)

        self.server = server_mod.DashboardHTTPServer(
            store=self.store,
            tracker=None,
            config=self.config,
            data_dir=self.data_dir,
            web_dir=ROOT / "web",
            port=self.port,
            on_save_binary=fake_save,
        )
        self.server.start()
        self._wait_ready()

    def tearDown(self) -> None:
        try:
            self.server.stop()
        except Exception:
            pass
        self.store.close()
        self.tmp.cleanup()

    def _wait_ready(self) -> None:
        import time

        for _ in range(100):
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{self.port}/api/health", timeout=1):
                    return
            except Exception:
                time.sleep(0.05)
        self.fail("server did not start")

    def _post(self, path: str, body: dict) -> tuple[int, dict]:
        request = urllib.request.Request(
            f"http://127.0.0.1:{self.port}{path}",
            data=json.dumps(body).encode("utf-8"),
            headers={"Content-Type": "application/json", "X-Timenook": self.server.token},
            method="POST",
        )
        with urllib.request.urlopen(request, timeout=60) as response:
            return response.status, json.loads(response.read().decode("utf-8"))

    def test_json_backup_writes_document(self) -> None:
        status, payload = self._post("/api/save-backup?kind=json", {"kind": "json"})
        self.assertEqual(status, 200)
        self.assertTrue(payload["ok"])
        filename, body = self.saved[-1]
        self.assertTrue(filename.startswith("nookhour-backup-"))
        self.assertTrue(filename.endswith(".json"))
        doc = json.loads(body.decode("utf-8"))
        self.assertEqual(doc["app"], "nookhour")
        self.assertIn("segments", doc)
        self.assertTrue(Path(payload["path"]).exists())

    def test_sqlite_backup_is_database(self) -> None:
        status, payload = self._post("/api/save-backup?kind=sqlite", {"kind": "sqlite"})
        self.assertEqual(status, 200)
        self.assertTrue(payload["ok"])
        filename, body = self.saved[-1]
        self.assertTrue(filename.endswith(".db"))
        self.assertTrue(body.startswith(b"SQLite format 3"))

    def test_csv_backup_has_header(self) -> None:
        status, payload = self._post("/api/save-backup?kind=csv&period=week", {"kind": "csv"})
        self.assertEqual(status, 200)
        self.assertTrue(payload["ok"])
        filename, body = self.saved[-1]
        self.assertTrue(filename.endswith(".csv"))
        self.assertIn("开始时间", body.decode("utf-8-sig"))

    def test_backup_now_creates_new_database_copy(self) -> None:
        status, payload = self._post("/api/backup-now", {})
        self.assertEqual(status, 200)
        self.assertTrue(payload["ok"])
        target = Path(payload["path"])
        self.assertTrue(target.exists())
        self.assertTrue(target.name.startswith("timetrace-"))
        self.assertGreaterEqual(payload["storage"]["backups"], 1)

    def test_segment_edit_undo_round_trip(self) -> None:
        import time as time_mod

        start = time_mod.time() - 600
        segment_id = self.store.add_segment(start, start + 600, "active", "A", "", "a")
        status, split = self._post("/api/segment", {"id": segment_id, "action": "split", "at": start + 300})
        self.assertEqual(status, 200)
        self.assertIn("undo_token", split)
        status, undone = self._post("/api/undo", {"token": split["undo_token"]})
        self.assertEqual(status, 200)
        self.assertTrue(undone["ok"])
        restored = self.store.get_segment(segment_id)
        self.assertEqual(restored["end_ts"], start + 600)
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            self._post("/api/undo", {"token": split["undo_token"]})
        self.assertEqual(ctx.exception.code, 410)

    def test_undo_history_keeps_only_ten_steps(self) -> None:
        import time as time_mod

        ids = []
        base = time_mod.time() - 7200
        for index in range(11):
            ids.append(self.store.add_segment(base + index * 60, base + index * 60 + 30, "active", f"A{index}", "", "a"))
        for segment_id in ids:
            status, _ = self._post("/api/segment", {"id": segment_id, "action": "delete"})
            self.assertEqual(status, 200)
        for _ in range(10):
            status, payload = self._post("/api/undo", {})
            self.assertEqual(status, 200)
            self.assertTrue(payload["ok"])
        self.assertIsNone(self.store.get_segment(ids[0]))
        for segment_id in ids[1:]:
            self.assertIsNotNone(self.store.get_segment(segment_id))
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            self._post("/api/undo", {})
        self.assertEqual(ctx.exception.code, 410)

    def test_goals_and_notification_settings_round_trip(self) -> None:
        status, payload = self._post("/api/settings", {
            "notify_daily": True,
            "notify_daily_time": "07:30",
            "notify_weekly": True,
            "notify_weekly_day": 3,
            "notify_weekly_time": "18:15",
            "goals": [
                {"scope": "app", "key": "CSP", "minutes": 90},
                {"scope": "category", "key": "entertainment", "minutes": 180, "enabled": False},
                {"scope": "app", "key": "", "minutes": 10},
            ],
        })
        self.assertEqual(status, 200)
        settings = payload["settings"]
        self.assertTrue(settings["notify_daily"])
        self.assertEqual(settings["notify_daily_time"], "07:30")
        self.assertTrue(settings["notify_weekly"])
        self.assertEqual(settings["notify_weekly_day"], 3)
        self.assertEqual(settings["notify_weekly_time"], "18:15")
        self.assertEqual(settings["goals"], [
            {"scope": "app", "key": "CSP", "minutes": 90, "enabled": True},
            {"scope": "category", "key": "entertainment", "minutes": 180, "enabled": False},
        ])

    def test_unknown_kind_is_rejected(self) -> None:
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            self._post("/api/save-backup?kind=zip", {"kind": "zip"})
        self.assertEqual(ctx.exception.code, 400)

    def test_missing_callback_requests_fallback(self) -> None:
        port = _free_port()
        server = server_mod.DashboardHTTPServer(
            store=self.store,
            tracker=None,
            config=self.config,
            data_dir=self.data_dir,
            web_dir=ROOT / "web",
            port=port,
        )
        server.start()
        try:
            import time

            for _ in range(100):
                try:
                    with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/health", timeout=1):
                        break
                except Exception:
                    time.sleep(0.05)
            request = urllib.request.Request(
                f"http://127.0.0.1:{port}/api/save-backup?kind=json",
                data=json.dumps({"kind": "json"}).encode("utf-8"),
                headers={"Content-Type": "application/json", "X-Timenook": server.token},
                method="POST",
            )
            with urllib.request.urlopen(request, timeout=30) as response:
                payload = json.loads(response.read().decode("utf-8"))
            self.assertFalse(payload["ok"])
            self.assertTrue(payload["fallback"])
        finally:
            server.stop()


if __name__ == "__main__":
    unittest.main()
