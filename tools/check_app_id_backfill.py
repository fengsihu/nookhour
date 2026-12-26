"""验证 B 核心：老库升级后按 app_id 归并，历史分裂自动收敛。

只读副本，不改动 data/ 里的真实库。
用法：python tools/check_app_id_backfill.py <db_copy_path>
"""
from __future__ import annotations

import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import analytics  # noqa: E402
from store import Store  # noqa: E402

GROUPS = {
    "7zfm.exe": ["7-Zip", "7zfm"],
    "clipstudio.exe": ["CLIP STUDIO", "Clipstudio"],
    "paintman.exe": ["Paintman", "RETAS STUDIO PaintMan"],
    "nomacs.exe": ["Nomacs", "nomacs"],
    "prismlauncher.exe": ["Prism Launcher", "Prismlauncher"],
    "wuwatappo.exe": ["Wuwa Tappo", "Wuwatappo"],
}


def main() -> None:
    path = Path(sys.argv[1])
    store = Store(path)  # 触发迁移 + app_id 回填 + 遗留名一次性归并
    try:
        print(f"遗留名归并: {store.legacy_merged_rows} 行")
        if store.legacy_merge_backup:
            print(f"  备份: {Path(store.legacy_merge_backup).name}")
        rows = store.app_usage_summary()
        with_id = sum(1 for row in rows if row["app_id"])
        print(f"应用行数: {len(rows)}（其中带 app_id: {with_id}）")
        leftovers = [row["app"] for row in rows if not row["app_id"]]
        if leftovers:
            print("仍未绑定 app_id（需要手动合并）:", "、".join(leftovers[:12]))
        print()
        print("检查历史分裂是否已按 app_id 收敛：")
        by_name: dict[str, list[dict]] = {}
        for row in rows:
            by_name.setdefault(row["app"], []).append(row)
        ok = True
        for exe_base, names in GROUPS.items():
            present = [name for name in names if name in by_name]
            if not present:
                print(f"  {exe_base}: 未出现在当前数据里")
                continue
            ids = {row["app_id"] for name in present for row in by_name[name]}
            merged = "已合并为一条" if len(ids) == 1 else f"仍分裂 {len(ids)} 条"
            ok = ok and len(ids) == 1
            print(f"  {exe_base}: {', '.join(present)} -> {merged} {sorted(ids)[:2]}")
        # 归并后的总时长应与原始明细一致（不丢数据）
        now = time.time()
        total = sum(row["total_seconds"] for row in rows)
        raw = store.range_segments(0, now + 60)
        raw_total = int(
            round(sum(seg["end_ts"] - seg["start_ts"] for seg in raw if seg["kind"] == "active"))
        )
        print()
        print(f"汇总总时长 {total}s / 原始明细 {raw_total}s -> {'一致' if abs(total - raw_total) <= len(rows) * 2 else '不一致'}")
        # 今日聚合是否仍正常
        today = time.time()
        start = analytics.day_start(analytics.date.fromtimestamp(today))
        segs = analytics.clip_segments(store.range_segments(start, today), start, today)
        active, _, _, _, apps, _ = analytics.aggregate(segs, start, today)
        print(f"今日聚合: {len(apps)} 个应用，{active}s，首行 {apps[0]['name'] if apps else '—'}")
        print("RESULT:", "OK" if ok else "仍有分裂")
    finally:
        store.close()


if __name__ == "__main__":
    main()
