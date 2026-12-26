"""用真实数据库的副本检查「应用时长」表，并找出疑似被记成多个名字的应用。

只读副本，不改动 data/ 里的真实数据。
用法（服务已用 TIMETRACE_DATA_DIR 指向副本启动时）：
    python tools/inspect_real_app_usage.py <data_dir>
"""
from __future__ import annotations

import json
import pathlib
import sys
import urllib.request
from collections import defaultdict


def main() -> None:
    data_dir = pathlib.Path(sys.argv[1])
    server = json.loads((data_dir / "server.json").read_text(encoding="utf-8"))
    base = str(server.get("url") or f"http://127.0.0.1:{server['port']}")
    token = server["token"]
    request = urllib.request.Request(
        base + "/api/app-usage", headers={"X-Timenook": token}
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        rows = json.loads(response.read().decode("utf-8"))["rows"]

    def hours(seconds: int) -> str:
        return f"{seconds / 3600:.1f}h"

    print(f"共 {len(rows)} 个应用记录")
    print(f"{'应用':<24}{'总时长':>9}{'今年':>9}{'本月':>9}{'本周':>9}{'片段':>7}  最近进程")
    for row in rows[:25]:
        exe = str(row.get("exe") or "").split("\\")[-1]
        print(
            f"{row['app'][:22]:<24}{hours(row['total_seconds']):>9}"
            f"{hours(row['year_seconds']):>9}{hours(row['month_seconds']):>9}"
            f"{hours(row['week_seconds']):>9}{row['segments']:>7}  {exe}"
        )

    # 同一进程文件对应多个显示名 → 很可能是改识别方式留下的分裂
    by_exe: dict[str, list[str]] = defaultdict(list)
    for row in rows:
        exe = str(row.get("exe") or "").split("\\")[-1].casefold()
        if exe:
            by_exe[exe].append(row["app"])
    groups = {exe: names for exe, names in by_exe.items() if len(names) > 1}
    print()
    if groups:
        print(f"发现 {len(groups)} 组疑似分裂（同一进程对应多个名字）：")
        for exe, names in sorted(groups.items()):
            print(f"  {exe}: {' / '.join(sorted(names))}")
    else:
        print("没有发现同一进程对应多个名字的情况。")


if __name__ == "__main__":
    main()
