"""server.py 的业务集成测试：起真实 HTTP 服务，用真实 token 走关键 API 往返。

继承 test_server.py 的思路，但聚焦业务正确性（数据写入→读回、隐私开关、
手动补录、备份 JSON 往返），而非鉴权。
"""
from __future__ import annotations

import json
import socket
import sys
import tempfile
import time
import unittest
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import server as server_mod  # noqa: E402
from config import Config  # noqa: E402
from store import Store  # noqa: E402


def _free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


class _StubTracker:
    def __init__(self):
        self._paused = False

    @property
    def paused(self):
        return self._paused

    def snapshot(self):
        return {"status": "waiting", "app": "", "title": "", "start_ts": None, "elapsed": 0}

    def pause(self):
        self._paused = True

    def resume(self):
        self._paused = False

    def pause_for(self, seconds):
        self._paused = True

    def stop(self):
        pass

    def apply_settings(self):
        pass


class ServerIntegrationTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.data_dir = Path(self.tmp.name) / "data"
        self.data_dir.mkdir()
        self.store = Store(self.data_dir / "timetrace.db")
        self.config = Config(self.data_dir / "settings.json")
        self.tracker = _StubTracker()
        self.port = _free_port()
        self.server = server_mod.DashboardHTTPServer(
            store=self.store,
            tracker=self.tracker,
            config=self.config,
            data_dir=self.data_dir,
            web_dir=ROOT / "web",
            port=self.port,
            demo=True,
        )
        self.server.start()
        self._wait_ready()

    def tearDown(self):
        try:
            self.server.stop()
        except Exception:
            pass
        try:
            self.store.close()
        except Exception:
            pass
        self.tmp.cleanup()

    def _wait_ready(self):
        for _ in range(100):
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{self.port}/api/health", timeout=1):
                    return
            except Exception:
                time.sleep(0.05)
        self.fail("server did not start")

    def _get(self, path: str) -> dict:
        req = urllib.request.Request(
            f"http://127.0.0.1:{self.port}{path}",
            headers={"X-Timenook": self.server.token},
        )
        with urllib.request.urlopen(req, timeout=30) as resp:
            return json.loads(resp.read().decode("utf-8"))

    def _post(self, path: str, body: dict) -> dict:
        req = urllib.request.Request(
            f"http://127.0.0.1:{self.port}{path}",
            data=json.dumps(body).encode("utf-8"),
            headers={"Content-Type": "application/json", "X-Timenook": self.server.token},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=30) as resp:
            return json.loads(resp.read().decode("utf-8"))

    def test_dashboard_returns_structure(self):
        payload = self._get("/api/dashboard?period=today")
        self.assertIn("summary", payload)
        self.assertIn("apps", payload)
        self.assertIn("timeline", payload)
        self.assertEqual(payload["demo"], True)

    def test_privacy_accept_toggles_and_reports(self):
        before = self._get("/api/privacy")
        self.assertFalse(before["privacy_onboarded"])
        result = self._post("/api/privacy/accept", {})
        self.assertTrue(result["privacy_onboarded"])
        after = self._get("/api/privacy")
        self.assertTrue(after["privacy_onboarded"])

    def test_manual_segment_round_trip(self):
        end = time.time()
        start = end - 3600
        result = self._post("/api/manual", {
            "start": time.strftime("%Y-%m-%dT%H:%M:%S", time.localtime(start - 86400)),
            "end": time.strftime("%Y-%m-%dT%H:%M:%S", time.localtime(start - 86400 + 1800)),
            "app": "离线开会",
            "note": "会议",
        })
        self.assertIn("id", result)
        segment = self.store.get_segment(result["id"])
        self.assertEqual(segment["app"], "离线开会")
        self.assertEqual(segment["kind"], "active")

    def test_backup_json_round_trip(self):
        self.store.add_segment(time.time() - 60, time.time(), "active", "A", "", "a")
        req = urllib.request.Request(
            f"http://127.0.0.1:{self.port}/api/backup.json",
            headers={"X-Timenook": self.server.token},
        )
        with urllib.request.urlopen(req, timeout=30) as resp:
            doc = json.loads(resp.read().decode("utf-8"))
        self.assertEqual(doc["app"], "nookhour")
        self.assertIn("segments", doc)
        self.assertGreaterEqual(len(doc["segments"]), 1)

    def test_settings_save_and_read_back(self):
        result = self._post("/api/settings", {"sample_seconds": 7, "idle_seconds": 180})
        self.assertEqual(result["settings"]["sample_seconds"], 7)
        self.assertEqual(result["settings"]["idle_seconds"], 180)


    def test_app_usage_lists_windows(self):
        now = time.time()
        self.store.add_segment(now - 300, now - 200, "active", "旧名A", "C:/a.exe", "a")
        self.store.add_segment(now - 200, now - 100, "active", "旧名B", "C:/b.exe", "b")
        payload = self._get("/api/app-usage")
        rows = {row["app"]: row for row in payload["rows"]}
        self.assertIn("旧名A", rows)
        self.assertIn("旧名B", rows)
        for key in ("total_seconds", "year_seconds", "month_seconds", "week_seconds", "segments"):
            self.assertIn(key, rows["旧名A"])

    def test_app_merge_requires_confirm_and_merges(self):
        now = time.time()
        self.store.add_segment(now - 300, now - 200, "active", "旧名A", "C:/a.exe", "a")
        self.store.add_segment(now - 200, now - 100, "active", "旧名B", "C:/b.exe", "b")
        # 未确认 → 400
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            self._post("/api/app-merge", {"target": "新名", "sources": ["旧名A", "旧名B"]})
        self.assertEqual(ctx.exception.code, 400)
        # 确认后合并
        result = self._post(
            "/api/app-merge",
            {"confirm": True, "target": "新名", "sources": ["旧名A", "旧名B"]},
        )
        self.assertTrue(result["ok"])
        self.assertEqual(result["target"], "新名")
        apps = [row["app"] for row in self.store.range_segments(0, now + 60)]
        self.assertIn("新名", apps)
        self.assertNotIn("旧名A", apps)
        self.assertNotIn("旧名B", apps)
        # 操作前应有备份
        backups = list((self.data_dir / "backups").glob("before-app-merge-*.db"))
        self.assertTrue(backups, "合并前未生成备份")


    def test_app_delete_records_requires_confirm_and_deletes(self):
        now = time.time()
        self.store.add_segment(now - 300, now - 200, "active", "待删", "C:/x.exe", "x")
        self.store.add_segment(now - 200, now - 100, "active", "保留", "C:/y.exe", "y")
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            self._post("/api/app-delete-records", {"apps": ["待删"]})
        self.assertEqual(ctx.exception.code, 400)
        result = self._post("/api/app-delete-records", {"confirm": True, "apps": ["待删"]})
        self.assertTrue(result["ok"])
        self.assertEqual(result["removed"], 1)
        apps = [row["app"] for row in self.store.range_segments(0, now + 60)]
        self.assertNotIn("待删", apps)
        self.assertIn("保留", apps)
        backups = list((self.data_dir / "backups").glob("before-app-delete-*.db"))
        self.assertTrue(backups, "删除前未生成备份")


    def test_rename_by_app_id_keeps_history_untouched(self):
        now = time.time()
        self.store.add_segment(
            now - 400, now - 300, "active", "旧名", "C:/x.exe", "t", app_id="exe:x.exe"
        )
        self.store.add_segment(
            now - 300, now - 200, "active", "旧名", "C:/x.exe", "t", app_id="exe:x.exe"
        )
        before = {row["app_id"]: row for row in self._get("/api/app-usage")["rows"]}
        original = before["exe:x.exe"]["total_seconds"]
        result = self._post(
            "/api/app-name", {"app": "旧名", "app_id": "exe:x.exe", "name": "新名字"}
        )
        self.assertEqual(result["app_display_names"].get("exe:x.exe"), "新名字")
        after = {row["app_id"]: row for row in self._get("/api/app-usage")["rows"]}
        self.assertEqual(after["exe:x.exe"]["display"], "新名字")
        self.assertEqual(after["exe:x.exe"]["total_seconds"], original, "改名不应改动历史时长")
        names = {
            row["app"]
            for row in self.store.range_segments(0, now + 60)
            if row["kind"] == "active"
        }
        self.assertEqual(names, {"旧名"}, "历史段里的 app 字段不应被改写")


if __name__ == "__main__":
    unittest.main()
