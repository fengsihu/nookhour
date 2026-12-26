"""Daily candle prototype uses four 6-hour activity blocks."""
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


class UsageCandleTests(unittest.TestCase):
    def test_blocks_and_candle_shape(self) -> None:
        day = date(2026, 1, 2)
        start = analytics.day_start(day)
        end = analytics.day_end(day)
        with tempfile.TemporaryDirectory() as tmp:
            store = Store(Path(tmp) / "timetrack.db")
            try:
                store.add_segment(start + 3600 * 9, start + 3600 * 10, "active", "A")
                store.add_segment(start + 3600 * 13, start + 3600 * 14, "active", "A")
                store.add_segment(start + 3600 * 19, start + 3600 * 20, "active", "A")
                candles = analytics.build_usage_candles(store, day, days=7, now=end)
            finally:
                store.close()
        candle = candles[-1]
        self.assertEqual(candle["date"], day.isoformat())
        self.assertEqual(candle["total"], 10800)
        self.assertEqual(candle["open"], 3600)
        self.assertEqual(candle["close"], 7200)
        self.assertEqual(candle["high"], 10800)
        self.assertEqual(candle["low"], 0)
        self.assertIn("categories", candle)
        self.assertEqual(len(candle["categories"]), 5)
        self.assertEqual(candle["top_app"], "A")
        self.assertGreaterEqual(candle["high"], max(candle["open"], candle["close"]))
        self.assertLessEqual(candle["low"], min(candle["open"], candle["close"]))


if __name__ == "__main__":
    unittest.main()
