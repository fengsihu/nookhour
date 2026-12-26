"""Storage-layer regression tests (no GUI or Windows API required)."""
from __future__ import annotations

import sqlite3
import sys
import tempfile
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from store import SCHEMA_VERSION, Store  # noqa: E402


class StoreTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.db = Path(self.tmp.name) / "timetrace.db"

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def test_existing_v1_schema_is_migrated_without_data_loss(self) -> None:
        conn = sqlite3.connect(self.db)
        conn.executescript(
            """
            CREATE TABLE segments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                start_ts REAL NOT NULL,
                end_ts REAL NOT NULL,
                kind TEXT NOT NULL DEFAULT 'active',
                app TEXT NOT NULL DEFAULT '',
                exe TEXT NOT NULL DEFAULT '',
                title TEXT NOT NULL DEFAULT ''
            );
            INSERT INTO segments(start_ts,end_ts,kind,app,exe,title)
            VALUES (100,200,'active','Legacy','C:/Legacy.exe','old row');
            """
        )
        conn.commit()
        conn.close()

        store = Store(self.db)
        try:
            row = store.get_segment(1)
            self.assertIsNotNone(row)
            self.assertEqual(row["app"], "Legacy")
            self.assertEqual(row["source"], "auto")
            self.assertEqual(row["note"], "")
            version = store._conn.execute("PRAGMA user_version").fetchone()[0]
            self.assertEqual(version, SCHEMA_VERSION)
            # v4 迁移要给历史段补上稳定 app_id（没有 catalog 记录时用 exe: 前缀）
            self.assertEqual(row["app_id"], "exe:legacy.exe")
        finally:
            store.close()

    def test_split_away_merge(self) -> None:
        store = Store(self.db)
        try:
            start = time.time() - 1000
            segment_id = store.add_segment(start, start + 600, "active", "A", "A.exe", "a")
            second_id = store.split_segment(segment_id, start + 300)
            self.assertEqual(store.count(), 2)
            store.mark_segment_away(second_id)
            away = store.get_segment(second_id)
            self.assertEqual(away["kind"], "idle")
            self.assertEqual(away["app"], "")
            store.delete_segment(second_id)
            store.add_segment(start + 600, start + 700, "idle", "", "", "away")
            third_id = store.add_segment(start + 700, start + 800, "active", "B", "", "b")
            merged = store.merge_segment(third_id, "prev")
            self.assertEqual(merged["start_ts"], start + 600)
            self.assertEqual(merged["end_ts"], start + 800)
            store.maintenance()
        finally:
            store.close()

    def test_editing_invalidates_day_rollup(self) -> None:
        store = Store(self.db)
        try:
            from datetime import datetime

            start = time.time() - 600
            segment_id = store.add_segment(start, start + 120, "active", "A", "", "a")
            day = datetime.fromtimestamp(start).astimezone().date().isoformat()
            store.save_day_rollup(day, 120, 0, 0, 120, [{"name": "A", "seconds": 120, "sessions": 1}])
            self.assertTrue(store.rollup_summary_range(day, "9999-01-01"))
            store.split_segment(segment_id, start + 60)
            self.assertIn(day, store.dirty_days())
            self.assertEqual(store.rollup_summary_range(day, "9999-01-01"), [])
        finally:
            store.close()

    def test_manual_entry_does_not_duplicate_active_time(self) -> None:
        store = Store(self.db)
        try:
            now = time.time() - 100
            store.add_segment(now, now + 100, "active", "A", "", "a")
            with self.assertRaises(ValueError):
                store.add_manual_segment(now + 20, now + 40, "meeting", "")
            store.add_segment(now + 100, now + 200, "idle", "", "", "away")
            manual_id = store.add_manual_segment(now + 110, now + 150, "meeting", "notes")
            self.assertIsInstance(manual_id, int)
            events = store.range_segments(now, now + 201)
            self.assertEqual(sum(1 for row in events if row["app"] == "meeting"), 1)
        finally:
            store.close()


    def test_undo_restores_split_delete_and_merge(self) -> None:
        store = Store(self.db)
        try:
            base = time.time() - 3600
            original_id = store.add_segment(base, base + 600, "active", "A", "", "a")
            before = store.get_segment(original_id)
            new_id = store.split_segment(original_id, base + 300)
            store.apply_undo([before], [new_id])
            self.assertIsNone(store.get_segment(new_id))
            self.assertEqual(store.get_segment(original_id)["end_ts"], base + 600)

            second_id = store.add_segment(base + 600, base + 1200, "active", "B", "", "b")
            before_a = store.get_segment(original_id)
            before_b = store.get_segment(second_id)
            store.merge_segment(original_id, "next")
            store.apply_undo([before_a, before_b], [])
            self.assertIsNotNone(store.get_segment(second_id))
            self.assertEqual(store.get_segment(original_id)["end_ts"], base + 600)

            before_delete = store.get_segment(second_id)
            store.delete_segment(second_id)
            self.assertIsNone(store.get_segment(second_id))
            store.apply_undo([before_delete], [])
            self.assertIsNotNone(store.get_segment(second_id))
        finally:
            store.close()

    def test_storage_info_reports_health_and_backup_age(self) -> None:
        store = Store(self.db)
        try:
            backups = Path(self.tmp.name) / "backups"
            backups.mkdir()
            store.add_segment(time.time() - 60, time.time(), "active", "A", "", "a")
            info = store.storage_info(backups)
            self.assertEqual(info["segments"], 1)
            self.assertTrue(info["db_ok"])
            self.assertTrue(info["backup_stale"])
            self.assertIsNotNone(info["last_saved_at"])
            self.assertIn("schema_version", info)
            store.ensure_daily_backup(backups)
            info = store.storage_info(backups)
            self.assertEqual(info["backups"], 1)
            self.assertFalse(info["backup_stale"])
            self.assertIsNotNone(info["last_backup"])
        finally:
            store.close()

    def test_prune_removes_expired_daily_rollups_too(self) -> None:
        store = Store(self.db)
        try:
            now = time.time()
            # 一条很久以前、一条最近的 active 段。
            store.add_segment(now - 40 * 86400, now - 40 * 86400 + 60, "active", "Old", "", "old")
            store.add_segment(now - 60, now, "active", "New", "", "new")
            # 手动写入日级汇总：一个过期日、一个近期日。
            old_day = (__import__("datetime").datetime.fromtimestamp(now - 40 * 86400).astimezone().date().isoformat())
            recent_day = (__import__("datetime").datetime.fromtimestamp(now).astimezone().date().isoformat())
            store.save_day_rollup(old_day, 120, 0, 1, 120, [{"name": "Old", "seconds": 120, "sessions": 1, "last_ts": now}])
            store.save_day_rollup(recent_day, 60, 0, 1, 60, [{"name": "New", "seconds": 60, "sessions": 1, "last_ts": now}])

            removed = store.prune(7)  # 保留 7 天

            self.assertEqual(removed, 1)  # 只删了过期的那条 active 段
            summary_rows = store.rollup_summary_range("1970-01-01", "3000-01-01")
            days = [row["day"] for row in summary_rows]
            self.assertNotIn(old_day, days)  # 过期日汇总被同步删除
            self.assertIn(recent_day, days)   # 近期日汇总保留
        finally:
            store.close()


    def test_app_usage_summary_reports_windows(self) -> None:
        store = Store(self.db)
        try:
            now = time.time()
            # 最近一周内：计入总/今年/本月/本周
            store.add_segment(now - 100, now - 0.5, "active", "最近", "", "a")
            # 400 天前：只计入总时长
            store.add_segment(now - 400 * 86400, now - 400 * 86400 + 60, "active", "很久", "", "b")
            # 空闲段不应计入
            store.add_segment(now - 50, now - 40, "idle", "", "", "离开")
            rows = {row["app"]: row for row in store.app_usage_summary(now=now)}
            self.assertIn("最近", rows)
            self.assertIn("很久", rows)
            recent = rows["最近"]
            self.assertGreaterEqual(recent["total_seconds"], 99)
            self.assertGreaterEqual(recent["year_seconds"], 99)
            self.assertGreaterEqual(recent["month_seconds"], 99)
            self.assertGreaterEqual(recent["week_seconds"], 99)
            old = rows["很久"]
            self.assertGreaterEqual(old["total_seconds"], 59)
            self.assertEqual(old["year_seconds"], 0)
            self.assertEqual(old["week_seconds"], 0)
            self.assertEqual(old["segments"], 1)
        finally:
            store.close()

    def test_merge_apps_rewrites_segments_and_identity(self) -> None:
        store = Store(self.db)
        try:
            now = time.time()
            store.add_segment(now - 300, now - 200, "active", "旧名A", "C:/a.exe", "a")
            store.add_segment(now - 200, now - 100, "active", "旧名B", "C:/b.exe", "b")
            store.add_segment(now - 100, now - 10, "active", "保留", "C:/c.exe", "c")
            store.set_identity_mapping("exe", "a.exe", "user.a", "旧名A")
            stats = store.merge_apps("新名", ["旧名A", "旧名B"])
            self.assertEqual(stats["apps"], 2)
            self.assertEqual(stats["segments"], 2)
            self.assertEqual(stats["identities"], 1)
            apps = {}
            for row in store.range_segments(0, now + 10):
                apps[row["app"]] = apps.get(row["app"], 0) + 1
            self.assertEqual(apps.get("新名"), 2)
            self.assertNotIn("旧名A", apps)
            self.assertNotIn("旧名B", apps)
            self.assertEqual(apps.get("保留"), 1)
            mapping = {m["value"]: m["display_name"] for m in store.identity_mappings()}
            self.assertEqual(mapping.get("a.exe"), "新名")
        finally:
            store.close()


    def test_app_id_keeps_one_row_across_renames(self) -> None:
        """同一个 app_id 换过显示名，统计仍是一条（最近的名字为准）。"""
        store = Store(self.db)
        try:
            now = time.time()
            store.add_segment(
                now - 300, now - 200, "active", "旧名", "C:/x.exe", "t", app_id="exe:x.exe"
            )
            store.add_segment(
                now - 200, now - 100, "active", "新名", "C:/x.exe", "t", app_id="exe:x.exe"
            )
            store.add_segment(now - 100, now - 10, "active", "别的应用", "C:/y.exe", "t")
            rows = store.app_usage_summary(now=now)
            self.assertEqual(len(rows), 2, "同一个 app_id 不应裂成两行")
            merged = next(row for row in rows if row["app_id"] == "exe:x.exe")
            self.assertEqual(merged["app"], "新名")
            self.assertEqual(merged["segments"], 2)
            self.assertGreaterEqual(merged["total_seconds"], 199)
            legacy = next(row for row in rows if row["app"] == "别的应用")
            self.assertEqual(legacy["app_id"], "")
        finally:
            store.close()

    def test_legacy_names_without_exe_merge_into_app_id(self) -> None:
        """没有 exe 的老记录，按唯一名字并入稳定 app_id，并且只做一次。"""
        now = time.time()
        conn = sqlite3.connect(self.db)
        conn.executescript(
            f"""
            CREATE TABLE segments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                start_ts REAL NOT NULL,
                end_ts REAL NOT NULL,
                kind TEXT NOT NULL DEFAULT 'active',
                app TEXT NOT NULL DEFAULT '',
                exe TEXT NOT NULL DEFAULT '',
                title TEXT NOT NULL DEFAULT '',
                source TEXT NOT NULL DEFAULT 'auto',
                note TEXT NOT NULL DEFAULT ''
            );
            INSERT INTO segments(start_ts,end_ts,kind,app,exe,source)
            VALUES ({now - 7200},{now - 3600},'active','Nomacs','C:/Apps/nomacs.exe','auto');
            INSERT INTO segments(start_ts,end_ts,kind,app,exe,source)
            VALUES ({now - 3600},{now - 600},'active','Nomacs','','auto');
            """
        )
        conn.commit()
        conn.close()

        store = Store(self.db)
        try:
            self.assertEqual(store.legacy_merged_rows, 1, "没有 exe 的老记录应被并入")
            rows = store.range_segments(0, now + 60)
            legacy = [row for row in rows if not row["exe"]]
            self.assertTrue(legacy)
            self.assertTrue(all(row["app_id"] for row in legacy), "遗留记录应拿到 app_id")
            self.assertEqual(
                len({row["app_id"] for row in rows if row["app"] == "Nomacs"}), 1,
                "同名记录应指向同一个 app_id",
            )
            self.assertTrue(
                list(Path(self.db).parent.glob("*.bak-legacy-merge-*.db")),
                "合并前应自动备份",
            )
        finally:
            store.close()

        # 幂等：再次打开不应重复合并/备份
        again = Store(self.db)
        try:
            self.assertEqual(again.legacy_merged_rows, 0)
            backups = list(Path(self.db).parent.glob("*.bak-legacy-merge-*.db"))
            self.assertEqual(len(backups), 1)
        finally:
            again.close()

    def test_adopt_app_id_pulls_name_only_rows_in(self) -> None:
        store = Store(self.db)
        try:
            now = time.time()
            store.add_segment(now - 300, now - 200, "active", "旧名", "C:/x.exe", "t", app_id="exe:x.exe")
            store.add_segment(now - 200, now - 100, "active", "旧名", "", "t")
            self.assertEqual(store.adopt_app_id("旧名", "exe:x.exe"), 1)
            rows = store.range_segments(0, now + 60)
            self.assertTrue(all(row["app_id"] == "exe:x.exe" for row in rows))
            self.assertEqual(len(store.app_usage_summary(now=now)), 1)
        finally:
            store.close()

    def test_delete_app_records_removes_only_that_app(self) -> None:
        store = Store(self.db)
        try:
            now = time.time()
            store.add_segment(now - 300, now - 200, "active", "删除我", "C:/x.exe", "x")
            store.add_segment(now - 200, now - 100, "active", "删除我", "C:/x.exe", "x")
            store.add_segment(now - 100, now - 10, "active", "保留", "C:/y.exe", "y")
            store.add_segment(now - 10, now - 1, "idle", "", "", "离开")
            removed = store.delete_app_records(["删除我"])
            self.assertEqual(removed, 2)
            rows = store.range_segments(0, now + 10)
            apps = [row["app"] for row in rows]
            self.assertNotIn("删除我", apps)
            self.assertIn("保留", apps)
            self.assertIn("idle", [row["kind"] for row in rows])
        finally:
            store.close()


if __name__ == "__main__":
    unittest.main()
