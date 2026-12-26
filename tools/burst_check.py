"""并发压测趋势/日历/总览接口，看是否会出现 500（定位偶发失败）。

用法：python tools/burst_check.py <base_url> <token> [rounds]
"""
from __future__ import annotations

import json
import sys
import threading
import urllib.error
import urllib.request

BASE = sys.argv[1].rstrip("/")
TOKEN = sys.argv[2]
ROUNDS = int(sys.argv[3]) if len(sys.argv) > 3 else 20
PATHS = [
    "/api/monthly-trend?months=6",
    "/api/calendar",
    "/api/dashboard?period=week",
    "/api/app-usage",
]
failures: list[str] = []
lock = threading.Lock()


def hit(path: str) -> None:
    request = urllib.request.Request(BASE + path, headers={"X-Timenook": TOKEN})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            response.read()
            if response.status != 200:
                with lock:
                    failures.append(f"{path} -> {response.status}")
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", "ignore")[:200]
        with lock:
            failures.append(f"{path} -> {exc.code} {body}")
    except Exception as exc:  # noqa: BLE001
        with lock:
            failures.append(f"{path} -> {type(exc).__name__}: {exc}")


threads = []
for _ in range(ROUNDS):
    for path in PATHS:
        thread = threading.Thread(target=hit, args=(path,))
        threads.append(thread)
for thread in threads:
    thread.start()
for thread in threads:
    thread.join()
print(f"requests={len(threads)} failures={len(failures)}")
for line in failures[:10]:
    print(" ", line)
print(json.dumps({"ok": not failures}))
