"""Analytics regression tests, including midnight category attribution."""
from __future__ import annotations

import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import analytics  # noqa: E402
import rollups  # noqa: E402
from store import Store  # noqa: E402


class AnalyticsTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.store = Store(Path(self.tmp.name) / "timetrace.db")
        self.day = date(2026, 1, 2)
        self.start = analytics.day_start(self.day)

    def tearDown(self) -> None:
        self.store.close()
        self.tmp.cleanup()

    def test_focus_trend_ranges_and_totals(self) -> None:
        """15 天 / 1 个月 / 3 个月 / 6 个月 的桶数量固定，且总量不因分桶而丢失。"""
        import time as _time
        from datetime import datetime, timedelta

        now = _time.time()
        today = datetime.now().astimezone().date()
        for offset in range(3):
            start = analytics.day_start(today - timedelta(days=offset)) + 3600
            self.store.add_segment(
                start,
                start + 600,
                "active",
                "Writer",
                "Writer.exe",
                "writing",
                app_id="exe:writer.exe",
            )
        expected = {"15d": 15, "1m": 30, "3m": 13, "6m": 6}
        totals = {}
        for key, count in expected.items():
            data = analytics.build_focus_trend(self.store, range_key=key, now=now)
            self.assertEqual(len(data["buckets"]), count, key)
            self.assertEqual(data["range"], key)
            total = sum(bucket["active_seconds"] for bucket in data["buckets"])
            totals[key] = total
            self.assertAlmostEqual(total, 1800, delta=5, msg=f"{key} 总量不一致: {total}")
            for bucket in data["buckets"]:
                self.assertIn("focus_ratio", bucket)
                self.assertEqual(len(bucket["categories"]), 5)
        # 数据都落在所有范围之内，任何范围的总量都不该不同（防桶重叠重复计算）
        self.assertEqual(
            len({round(value, 1) for value in totals.values()}),
            1,
            f"不同范围总量不一致（分桶可能重叠）: {totals}",
        )

    def test_aggregate_groups_by_app_id_with_display_override(self) -> None:
        self.store.add_segment(
            self.start + 60, self.start + 600, "active", "旧名", "x.exe", "t", app_id="exe:x.exe"
        )
        self.store.add_segment(
            self.start + 600, self.start + 1800, "active", "新名", "x.exe", "t", app_id="exe:x.exe"
        )
        segments = analytics.clip_segments(
            self.store.range_segments(self.start, self.start + 3600), self.start, self.start + 3600
        )
        _, _, _, _, apps, _ = analytics.aggregate(segments, self.start, self.start + 3600)
        self.assertEqual(len(apps), 1, "同一 app_id 应聚合为一条")
        self.assertEqual(apps[0]["id"], "exe:x.exe")
        self.assertEqual(apps[0]["name"], "新名")
        _, _, _, _, renamed, _ = analytics.aggregate(
            segments, self.start, self.start + 3600, {"exe:x.exe": "改名后"}
        )
        self.assertEqual(renamed[0]["name"], "改名后")
        self.assertEqual(renamed[0]["seconds"], apps[0]["seconds"])

    def test_categories_and_focus_are_computed(self) -> None:
        self.store.add_segment(
            self.start + 60,
            self.start + 1800,
            "active",
            "Writer",
            "Writer.exe",
            "writing",
            source="auto",
        )
        self.store.add_segment(
            self.start + 1800,
            self.start + 2400,
            "active",
            "Chat",
            "Chat.exe",
            "chat",
            source="auto",
        )
        payload = analytics.build_dashboard(
            self.store,
            period="today",
            anchor=self.day,
            now=self.start + 3600,
            live={},
            settings={},
            category_overrides={"Writer": "work", "Chat": "communication"},
        )
        self.assertEqual(payload["focus"]["date"], self.day.isoformat())
        self.assertEqual(payload["category_focus"]["ratio"], 74.4)
        by_key = {row["key"]: row for row in payload["categories"]}
        self.assertEqual(by_key["work"]["seconds"], 1740)
        self.assertEqual(by_key["communication"]["seconds"], 600)
        self.assertEqual(by_key["other"]["seconds"], 0)

    def test_cross_midnight_is_clipped_to_the_requested_day(self) -> None:
        previous = date(2026, 1, 1)
        last = analytics.day_end(previous)
        self.store.add_segment(last - 1800, last + 1800, "active", "Late", "", "late")
        payload = analytics.build_dashboard(
            self.store,
            period="today",
            anchor=previous,
            now=last + 3600,
            live={},
            settings={},
            category_overrides={"Late": "learning"},
        )
        self.assertAlmostEqual(payload["summary"]["active_seconds"], 1800, delta=1)
        self.assertEqual(payload["category_focus"]["ratio"], 100.0)
        self.assertEqual(payload["apps"][0]["name"], "Late")

    def test_completed_year_reads_rollups(self) -> None:
        old_day = date(2025, 6, 3)
        start = analytics.day_start(old_day)
        self.store.add_segment(start + 10, start + 190, "active", "Writer", "", "w")
        rollups.rebuild_day(self.store, old_day, now=start + 3600)
        payload = analytics.build_year_calendar(self.store, 2025, now=start + 86400)
        self.assertEqual(payload.get("source"), "rollup")
        row = next(day for day in payload["days"] if day["date"] == old_day.isoformat())
        self.assertEqual(row["active_seconds"], 180)
        self.assertEqual(row["top_app"], "Writer")


    def test_weekly_app_series_contains_each_day(self) -> None:
        week_start = self.day - __import__("datetime").timedelta(days=self.day.weekday())
        monday = analytics.day_start(week_start)
        self.store.add_segment(monday + 60, monday + 660, "active", "Writer", "", "w")
        self.store.add_segment(monday + 86400 + 60, monday + 86400 + 960, "active", "Writer", "", "w")
        self.store.add_segment(monday + 86400 + 60, monday + 86400 + 360, "active", "Chat", "", "c")
        payload = analytics.build_dashboard(
            self.store,
            period="week",
            anchor=self.day,
            now=monday + 3 * 86400,
            live={},
            settings={},
        )
        by_name = {row["name"]: row for row in payload["week_apps"]}
        self.assertEqual(by_name["Writer"]["seconds"][0], 600)
        self.assertEqual(by_name["Writer"]["seconds"][1], 900)
        self.assertEqual(by_name["Chat"]["seconds"][0], 0)
        self.assertEqual(by_name["Chat"]["seconds"][1], 300)


    def test_common_app_presets(self) -> None:
        import categories

        self.assertEqual(categories.resolve("Microsoft Word.exe"), "work")
        self.assertEqual(categories.resolve("Adobe Photoshop 2024"), "work")
        self.assertEqual(categories.resolve("微信"), "communication")
        self.assertEqual(categories.resolve("WeChat"), "communication")
        self.assertEqual(categories.resolve("Steam"), "entertainment")
        self.assertEqual(categories.resolve("哔哩哔哩"), "entertainment")
        self.assertEqual(categories.resolve("Kindle"), "learning")
        self.assertEqual(categories.resolve("Microsoft Edge"), "other")
        self.assertEqual(categories.resolve("Unknown app"), "other")
        self.assertEqual(categories.resolve("微信", {"微信": "work"}), "work")

    def test_monthly_trend_shape(self) -> None:
        self.store.add_segment(self.start + 10, self.start + 610, "active", "Writer", "", "w")
        trend = analytics.build_monthly_trend(
            self.store,
            months=3,
            category_overrides={"Writer": "work"},
            now=self.start + 3600,
        )
        self.assertEqual(len(trend["months"]), 3)
        self.assertTrue(all("focus_ratio" in month for month in trend["months"]))
        self.assertTrue(all("categories" in month for month in trend["months"]))


if __name__ == "__main__":
    unittest.main()
