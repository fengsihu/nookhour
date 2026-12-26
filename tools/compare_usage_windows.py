"""比对 /api/app-usage 的时间窗汇总与日级汇总（日历/月度用量）的口径差异。

在真实数据库的副本上运行，只读。
用法：python tools/compare_usage_windows.py <db_path>
"""
from __future__ import annotations

import sys
import time
from datetime import datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import analytics  # noqa: E402
import rollups  # noqa: E402
from store import Store  # noqa: E402


def main() -> None:
    db = Path(sys.argv[1])
    store = Store(db)
    try:
        now = time.time()
        today = datetime.fromtimestamp(now).astimezone().date()
        # 模拟服务端行为：日历/月度接口会先 ensure_recent
        rollups.ensure_recent(store)
        rows = store.app_usage_summary(now=now)
        sum_total = sum(row["total_seconds"] for row in rows)
        sum_year = sum(row["year_seconds"] for row in rows)
        sum_month = sum(row["month_seconds"] for row in rows)
        sum_week = sum(row["week_seconds"] for row in rows)

        year_start = today.replace(month=1, day=1)
        month_start = today.replace(day=1)
        week_start = today - timedelta(days=today.weekday())

        def rollup_since(day) -> int:
            result = store.rollup_summary_range(day.isoformat(), today.isoformat())
            return sum(int(row["active_seconds"] or 0) for row in result)

        print(f"today={today}")
        print(f"{'窗口':<6}{'表格(按应用)':>14}{'日级汇总':>12}{'差值':>10}")
        for label, table_value, day in (
            ("今年", sum_year, year_start),
            ("本月", sum_month, month_start),
            ("本周", sum_week, week_start),
        ):
            rollup_value = rollup_since(day)
            print(f"{label:<6}{table_value:>14}{rollup_value:>12}{table_value - rollup_value:>10}")

        # 原始明细直接求和（不经 app 分组），作为第三方口径
        raw_start = datetime.combine(year_start, datetime.min.time()).astimezone().timestamp()
        raw = [seg for seg in store.range_segments(raw_start, now) if seg["kind"] == "active"]
        raw_sum = int(round(sum(max(0, min(seg["end_ts"], now) - max(seg["start_ts"], raw_start)) for seg in raw)))
        print(f"\n今年原始明细求和: {raw_sum}")
        print(f"今年表格求和:     {sum_year}")
        print(f"今年日级汇总求和: {rollup_since(year_start)}")

        calendar = analytics.build_year_calendar(store, today.year, now=now)
        print(f"今年日历(summary): {calendar['summary']['active_seconds']}")
        print(f"\n总时长(表格求和): {sum_total}")
    finally:
        store.close()


if __name__ == "__main__":
    main()
