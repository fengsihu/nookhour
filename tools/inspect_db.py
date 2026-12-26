"""快速查看某个库的 schema 版本、app_id 覆盖情况和遗留行（只读）。"""
from __future__ import annotations

import sqlite3
import sys

path = sys.argv[1]
conn = sqlite3.connect(path)
cols = [row[1] for row in conn.execute("PRAGMA table_info(segments)")]
version = conn.execute("PRAGMA user_version").fetchone()[0]
print("user_version:", version, "| 有 app_id 列:", "app_id" in cols)
if "app_id" in cols:
    total = conn.execute(
        "SELECT COUNT(*) FROM segments WHERE kind='active' AND app<>''"
    ).fetchone()[0]
    blank = conn.execute(
        "SELECT COUNT(*) FROM segments WHERE kind='active' AND app<>'' AND app_id=''"
    ).fetchone()[0]
    print(f"active 段: {total}，app_id 为空: {blank}")
    for row in conn.execute(
        "SELECT app, COUNT(*) FROM segments WHERE kind='active' AND app<>'' "
        "AND app_id='' GROUP BY app ORDER BY 2 DESC LIMIT 10"
    ):
        print("  遗留:", row[0], row[1])
    marker = conn.execute(
        "SELECT value FROM meta WHERE key='legacy_app_id_merge_v1'"
    ).fetchone()
    print("legacy merge 标记:", marker[0] if marker else "未执行")
    for row in conn.execute(
        "SELECT app, app_id, COUNT(*) FROM segments WHERE kind='active' "
        "AND app LIKE '%时迹%' GROUP BY app, app_id"
    ):
        print("  时迹可见:", row[0], "|", row[1] or "(空)", "|", row[2], "段")
conn.close()
