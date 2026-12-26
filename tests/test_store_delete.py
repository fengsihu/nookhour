"""Range-scoped app deletion keeps neighboring days intact."""
from __future__ import annotations

import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import analytics  # noqa: E402
from store import Store  # noqa: E402


class DeleteAppRangeTests(unittest.TestCase):
    def test_deletes_only_the_requested_day_and_trims_crossing_segments(self) -> None:
        day = date(2026, 1, 2)
        start = analytics.day_start(day)
        end = analytics.day_end(day)
        with tempfile.TemporaryDirectory() as tmp:
            store = Store(Path(tmp) / "timetrack.db")
            try:
                store.add_segment(start - 3600, start + 3600, "active", "A")
                store.add_segment(start + 7200, start + 10800, "active", "A")
                store.add_segment(end - 1800, end + 1800, "active", "A")
                store.add_segment(start + 3600, start + 7200, "active", "B")
                result = store.delete_app_range("A", start, end)
                rows = store.range_segments(start - 7200, end + 7200)
            finally:
                store.close()
        self.assertEqual(result["segments"], 3)
        self.assertEqual(result["seconds"], 9000)
        self.assertFalse(any(row["app"] == "A" and row["start_ts"] < end and row["end_ts"] > start for row in rows))
        self.assertTrue(any(row["app"] == "A" and row["end_ts"] == start for row in rows))
        self.assertTrue(any(row["app"] == "A" and row["start_ts"] == end for row in rows))
        self.assertTrue(any(row["app"] == "B" for row in rows))


if __name__ == "__main__":
    unittest.main()
