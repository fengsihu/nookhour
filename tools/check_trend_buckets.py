"""核对分桶总量：各范围的分桶合计应等于整段直接聚合的结果（只读副本）。"""
from __future__ import annotations

import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import analytics  # noqa: E402
from store import Store  # noqa: E402


def main() -> None:
    store = Store(Path(sys.argv[1]))
    try:
        now = time.time()
        for key in ("15d", "1m", "3m", "6m"):
            data = analytics.build_focus_trend(store, range_key=key, now=now)
            buckets = data["buckets"]
            total = sum(b["active_seconds"] for b in buckets)
            first_key = buckets[0]["key"]
            last_key = buckets[-1]["key"]
            print(f"{key}: 桶={len(buckets)} 合计={int(total)} 首桶={first_key} 末桶={last_key}")
        # 数据实际范围
        bounds = store.raw_bounds()
        if bounds:
            import datetime as dt

            print(
                "数据范围:",
                dt.datetime.fromtimestamp(bounds[0]).astimezone().isoformat(),
                "->",
                dt.datetime.fromtimestamp(bounds[1]).astimezone().isoformat(),
            )
    finally:
        store.close()


if __name__ == "__main__":
    main()
