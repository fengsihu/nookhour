"""Summary metrics and editable report-note storage."""
from __future__ import annotations

import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import analytics  # noqa: E402
import summary  # noqa: E402
from reports import ReportStore  # noqa: E402
from store import Store  # noqa: E402


class SummaryTests(unittest.TestCase):
    def test_week_summary_has_metrics_categories_and_daily(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            store = Store(Path(tmp) / "timetrack.db")
            try:
                day = date(2026, 1, 2)
                start = analytics.day_start(day)
                store.add_segment(start + 60, start + 3660, "active", "Writer", "", "w")
                store.add_segment(start + 86400 + 60, start + 86400 + 1860, "active", "Chat", "", "c")
                payload = summary.build_summary(
                    store,
                    period="week",
                    anchor=day,
                    now=start + 3 * 86400,
                    category_overrides={"Writer": "work", "Chat": "communication"},
                    goals=[{"scope": "app", "key": "Writer", "minutes": 30, "enabled": True}],
                )
            finally:
                store.close()
        metrics = payload["summary"]
        self.assertEqual(metrics["active_seconds"], 5400)
        self.assertEqual(metrics["app_count"], 2)
        self.assertEqual(metrics["active_days"], 2)
        self.assertEqual(metrics["focus_ratio"], 66.7)
        self.assertEqual(payload["top_app"]["name"], "Writer")
        self.assertEqual(len(payload["daily"]), 7)
        self.assertEqual(payload["categories"][0]["seconds"], 3600)
        goal = payload["goal_review"][0]
        self.assertEqual(goal["total_seconds"], 3600)
        self.assertEqual(goal["exceeded_days"], 1)
        self.assertEqual(goal["achieved_days"], goal["total_days"] - 1)

    def test_report_store_round_trip(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "summaries.json"
            reports = ReportStore(path)
            saved = reports.save("week:2026-01-01", {"highlights": "shipped", "notes": "keep"})
            self.assertEqual(saved["highlights"], "shipped")
            self.assertEqual(ReportStore(path).get("week:2026-01-01")["notes"], "keep")
            reports.clear()
            self.assertEqual(reports.get("week:2026-01-01")["highlights"], "")


if __name__ == "__main__":
    unittest.main()
