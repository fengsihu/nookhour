"""Deterministic demo data for UI previews (`python app.py --demo`)."""
from __future__ import annotations

import random
import time
from datetime import date, datetime, timedelta
from typing import Any

from store import Store

EXE = {
    "Visual Studio Code": r"C:\Program Files\Microsoft VS Code\Code.exe",
    "Microsoft Edge": r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    "微信": r"C:\Program Files (x86)\Tencent\WeChat\WeChat.exe",
    "Microsoft Word": r"C:\Program Files\Microsoft Office\root\Office16\WINWORD.EXE",
    "Windows Terminal": r"C:\Program Files\WindowsApps\Microsoft.WindowsTerminal_1.22\WindowsTerminal.exe",
    "文件资源管理器": r"C:\Windows\explorer.exe",
    "网易云音乐": r"C:\Program Files (x86)\Netease\CloudMusic\cloudmusic.exe",
    "哔哩哔哩": r"C:\Program Files\bilibili\哔哩哔哩\bilibili.exe",
}

TITLES = {
    "Visual Studio Code": [
        "tracker.py — timetrace",
        "analytics.py — timetrace",
        "app.js — timetrace",
        "styles.css — timetrace",
        "store.py — timetrace",
        "server.py — timetrace",
    ],
    "Microsoft Edge": [
        "时隅 · 使用概览",
        "DeepSeek",
        "GitHub · Let's build from here",
        "Figma — 时隅界面设计",
        "Notion — 周计划",
    ],
    "微信": ["微信", "时隅小分队 (6)", "文件传输助手"],
    "Microsoft Word": ["产品周报.docx - Word", "时隅 · 使用说明.docx - Word"],
    "Windows Terminal": ["PowerShell — timetrace", "python app.py — timetrace"],
    "文件资源管理器": ["timetrace", "下载", "图片"],
    "网易云音乐": ["网易云音乐", "私人漫游"],
    "哔哩哔哩": ["哔哩哔哩 · 科技区", "哔哩哔哩 · 纪录片"],
}

WEEKDAY_PLAN = [
    ("Microsoft Edge", 9),
    ("Visual Studio Code", 48),
    ("微信", 8),
    ("Visual Studio Code", 57),
    ("Microsoft Edge", 13),
    ("Visual Studio Code", 42),
    ("__idle__", 66),
    ("Microsoft Word", 38),
    ("Visual Studio Code", 56),
    ("Windows Terminal", 17),
    ("Visual Studio Code", 63),
    ("微信", 11),
    ("Microsoft Edge", 26),
    ("Visual Studio Code", 51),
    ("文件资源管理器", 6),
    ("Visual Studio Code", 29),
    ("__idle__", 93),
    ("网易云音乐", 39),
    ("哔哩哔哩", 36),
    ("Visual Studio Code", 44),
    ("Microsoft Edge", 25),
    ("__idle__", 30),
]

WEEKEND_PLAN = [
    ("Microsoft Edge", 22),
    ("网易云音乐", 31),
    ("Visual Studio Code", 72),
    ("__idle__", 68),
    ("哔哩哔哩", 48),
    ("Microsoft Edge", 32),
    ("Visual Studio Code", 84),
    ("__idle__", 23),
    ("Microsoft Word", 33),
    ("Microsoft Edge", 52),
    ("__idle__", 88),
    ("哔哩哔哩", 66),
    ("网易云音乐", 43),
    ("Visual Studio Code", 49),
    ("Microsoft Edge", 28),
    ("__idle__", 45),
]


def _dt(day: date, hour: int, minute: int) -> float:
    return datetime.combine(day, datetime.min.time()).replace(hour=hour, minute=minute).timestamp()


def _add(store: Store, start: float, end: float, app: str, title: str = "") -> None:
    if end <= start:
        return
    if app == "__idle__":
        store.add_segment(start, end, "idle", "", "", title or "离开电脑")
    else:
        exe = EXE.get(app, "")
        app_id = f"exe:{exe.replace(chr(92), '/').rsplit('/', 1)[-1].casefold()}" if exe else ""
        store.add_segment(
            start, end, "active", app, exe, title or app, app_id=app_id
        )


def seed_demo(store: Store, now: float | None = None) -> None:
    now = time.time() if now is None else now
    now_dt = datetime.fromtimestamp(now)
    today = now_dt.date()
    if store.count() > 0:
        return
    rng = random.Random(20261101)
    for offset in range(15, -1, -1):
        day = today - timedelta(days=offset)
        is_today = day == today
        # Today is still in the small hours at the time this preview is built.
        if is_today and now_dt.hour < 7:
            plan = [
                ("Microsoft Edge", 17),
                ("Visual Studio Code", 33),
                ("微信", 6),
                ("Visual Studio Code", 24),
                ("Microsoft Edge", 12),
            ]
        elif day.weekday() >= 5:
            plan = list(WEEKEND_PLAN)
        else:
            plan = list(WEEKDAY_PLAN)

        cursor = _dt(day, 8, 0)
        if is_today and now_dt.hour < 7:
            cursor = _dt(day, 0, 5)
        for app, minutes in plan:
            duration = max(3, int(minutes * rng.uniform(0.86, 1.12)))
            start = cursor
            end = start + duration * 60
            if start >= now - 10:
                break
            end = min(end, now - 2)
            if app == "__idle__":
                _add(store, start, end, app, "离开电脑")
            else:
                titles = TITLES.get(app, [app])
                title = titles[rng.randrange(len(titles))]
                _add(store, start, end, app, title)
            gap = rng.choice([40, 60, 90, 180, 420]) if app != "__idle__" else 0
            cursor = end + gap
        if is_today:
            _add(store, max(cursor, now - 180), now - 1, "Visual Studio Code", "app.js — timetrace")
    store.meta_set("demo_seeded", "1")


class DemoTracker:
    def __init__(self) -> None:
        self._paused = False
        self._since = time.time() - 214

    @property
    def paused(self) -> bool:
        return self._paused

    def start(self) -> None:
        return

    def pause(self) -> None:
        self._paused = True

    def pause_for(self, seconds: int) -> None:
        self._paused = True

    def resume(self) -> None:
        self._paused = False
        self._since = time.time() - 30

    def apply_settings(self) -> None:
        return

    def stop(self) -> None:
        return

    def snapshot(self) -> dict[str, Any]:
        if self._paused:
            return {"status": "paused", "app": "", "title": "", "elapsed": 0, "start_ts": None}
        return {
            "status": "active",
            "app": "Visual Studio Code",
            "title": "app.js — timetrace",
            "elapsed": max(1, int(time.time() - self._since)),
            "start_ts": self._since,
        }
