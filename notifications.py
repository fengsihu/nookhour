"""通知决策的纯逻辑（可单元测试，不依赖托盘/网络）。

从 desktop.py 的通知循环里抽出"该不该发、发什么"的判定部分，
使补发防重复、时间到点判断、目标阈值这些容易出错的逻辑可独立回归。
"""
from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Any


def notification_time_reached(now: datetime, hhmm: str) -> bool:
    """判断 now 是否已到 hhmm（HH:MM）时刻。"""
    try:
        hour, minute = [int(part) for part in hhmm.split(":", 1)]
    except (TypeError, ValueError):
        return False
    target = now.replace(hour=hour, minute=minute, second=0, microsecond=0)
    return now >= target


def daily_catchup_due(last_daily: str, today: date, daily_time_reached: bool) -> bool:
    """昨天的补发是否应当触发。

    防重复关键：只有 last_daily 严格早于昨天时才补发，且仅在日常时间未到时。
    （原 bug 用 ``< today`` 导致每个 tick 重复补发。）
    """
    if daily_time_reached:
        return False
    yesterday = (today - timedelta(days=1)).isoformat()
    return bool(last_daily) and last_daily < yesterday


def daily_catchup_target(today: date) -> str:
    return (today - timedelta(days=1)).isoformat()


def weekly_key(now: datetime) -> str:
    return f"{now.isocalendar().year}-W{now.isocalendar().week:02d}"


def weekly_reached(now: datetime, day: int, hhmm: str) -> bool:
    """周报是否到点：星期 day（1-7）且时间到达 hhmm 之后。"""
    return now.isoweekday() >= day and notification_time_reached(now, hhmm)


def goal_threshold(used_seconds: float, limit_seconds: float) -> int:
    """返回目标提醒阈值百分比档：100 / 80 / 0（未达提醒线）。"""
    if limit_seconds <= 0:
        return 0
    pct = used_seconds / limit_seconds * 100
    if pct >= 100:
        return 100
    if pct >= 80:
        return 80
    return 0


def goal_alert_key(today: date, scope: str, key: str, threshold: int) -> str:
    return f"{today.isoformat()}:{scope}:{key}:{threshold}"


def category_label(key: str, t: Any = None) -> str:
    """分类键 → 本地化标签（t 为 _t(zh,en,ja) 翻译器，可空）。"""
    labels = {
        "work": ("工作", "Work", "仕事"),
        "communication": ("沟通", "Communication", "コミュニケーション"),
        "learning": ("学习", "Learning", "学習"),
        "entertainment": ("娱乐", "Entertainment", "娯楽"),
        "other": ("其他", "Other", "その他"),
    }
    zh, en, ja = labels.get(key, (key, key, key))
    if t is not None:
        return t(zh, en, ja)
    return zh
