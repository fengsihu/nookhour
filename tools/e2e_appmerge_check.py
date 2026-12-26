"""端到端验证「应用时长与手动合并」：起在 8880 的 demo 实例需要已运行。

1. 清掉之前编码失败留下的乱码测试段
2. 插入两个测试应用段（合并测试A / 合并测试B）
3. 校验 /api/app-usage 的四列
4. 调用 /api/app-merge 合并，校验历史已合并、备份已生成
"""
from __future__ import annotations

import json
import urllib.error
import urllib.request
from datetime import datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
_SERVER = json.loads((ROOT / "demo_data" / "server.json").read_text(encoding="utf-8"))
BASE = str(_SERVER.get("url") or f"http://127.0.0.1:{_SERVER['port']}")
TOKEN = _SERVER["token"]


def call(method: str, path: str, body: dict | None = None) -> dict:
    data = None
    headers = {"X-Timenook": TOKEN}
    if body is not None:
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(BASE + path, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=120) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "ignore")
        raise RuntimeError(f"{method} {path} -> {exc.code}: {detail}") from exc


def cleanup_garbage() -> int:
    """删除之前乱码写入的测试段。"""
    removed = 0
    dashboard = call("GET", "/api/dashboard?period=today")
    for item in dashboard.get("timeline") or []:
        app = str(item.get("app") or "")
        if "鍚" in app or "娴" in app or "鍒" in app:
            try:
                call("POST", "/api/segment", {"id": item["id"], "action": "delete"})
                removed += 1
            except Exception:
                pass
    return removed


def add_segment(app: str, start: datetime, end: datetime) -> int:
    payload = call(
        "POST",
        "/api/manual",
        {
            "start": start.strftime("%Y-%m-%dT%H:%M:%S"),
            "end": end.strftime("%Y-%m-%dT%H:%M:%S"),
            "app": app,
            "note": "e2e",
        },
    )
    return int(payload["id"])


def add_at_free_slot(app: str) -> int:
    """在若干历史候选时段里找一个空闲的插入，返回段 id。"""
    for year in (2015, 2016, 2017, 2018, 2019):
        for month in range(1, 13):
            base = datetime(year, month, 15, 4, 0)
            try:
                return add_segment(app, base, base + timedelta(hours=1))
            except RuntimeError:
                continue
    raise RuntimeError(f"找不到空闲时段插入 {app}")


def delete_segment(segment_id: int) -> None:
    try:
        call("POST", "/api/segment", {"id": segment_id, "action": "delete"})
    except Exception:
        pass


def rows_by_app() -> dict[str, dict]:
    payload = call("GET", "/api/app-usage")
    return {row["app"]: row for row in payload["rows"]}


def main() -> None:
    print(f"清理乱码段: {cleanup_garbage()}")
    id_a = add_at_free_slot("合并测试A")
    id_b = add_at_free_slot("合并测试B")
    before = rows_by_app()
    a, b = before.get("合并测试A"), before.get("合并测试B")
    assert a and b, "测试段未写入"
    for row in (a, b):
        for key in ("total_seconds", "year_seconds", "month_seconds", "week_seconds", "segments"):
            assert key in row, f"缺少字段 {key}"
    print(f"合并前: A total={a['total_seconds']}s seg={a['segments']} | B total={b['total_seconds']}s seg={b['segments']}")

    result = call(
        "POST",
        "/api/app-merge",
        {"confirm": True, "target": "合并测试", "sources": ["合并测试A", "合并测试B"]},
    )
    print("合并结果:", json.dumps(result, ensure_ascii=False))

    after = rows_by_app()
    assert "合并测试A" not in after and "合并测试B" not in after, "旧名仍存在"
    merged = after.get("合并测试")
    assert merged, "合并后的应用不存在"
    # demo 数据里可能残留此前失败运行的「合并测试」段，因此用增量判断。
    assert merged["segments"] >= a["segments"] + b["segments"], (
        f"片段未合并: {merged['segments']} < {a['segments']} + {b['segments']}"
    )
    assert merged["total_seconds"] >= a["total_seconds"] + b["total_seconds"] - 3, (
        f"时长未合并: {merged['total_seconds']} < {a['total_seconds']} + {b['total_seconds']}"
    )
    backups = sorted((ROOT / "demo_data" / "backups").glob("before-app-merge-*.db"))
    assert backups, "未生成合并前备份"
    print(
        f"合并后: 合并测试 total={merged['total_seconds']}s seg={merged['segments']}"
        f"（本次贡献 total={a['total_seconds'] + b['total_seconds']}s seg={a['segments'] + b['segments']}）；"
        f"备份 {backups[-1].name}"
    )
    # 清理本次插入的测试段，避免 demo 数据持续累积
    delete_segment(id_a)
    delete_segment(id_b)

    # ---- 改名同步 + 批量删除 ----
    add_at_free_slot("改名测试")
    call("POST", "/api/app-name", {"app": "改名测试", "name": "改名测试-新"})
    rows = rows_by_app()
    row = rows.get("改名测试")
    assert row, "改名后原始记录应仍存在（改名只影响显示）"
    assert row.get("display") == "改名测试-新", f"表格未拿到新显示名: {row.get('display')!r}"
    print(f"改名同步: app={row['app']} display={row['display']}")

    deleted = call(
        "POST", "/api/app-delete-records", {"confirm": True, "apps": ["改名测试"]}
    )
    print("批量删除:", json.dumps(deleted, ensure_ascii=False))
    assert deleted["ok"] and deleted["removed"] >= 1, "批量删除未生效"
    assert "改名测试" not in rows_by_app(), "删除后仍存在"
    assert list((ROOT / "demo_data" / "backups").glob("before-app-delete-*.db")), "删除前未备份"
    # 收尾：清掉演示设置里的改名别名
    call("POST", "/api/app-name", {"app": "改名测试", "name": ""})
    print("E2E OK")


if __name__ == "__main__":
    main()
