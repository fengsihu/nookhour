"""Day-level rollups derived from raw segments.

Raw segments remain the source of truth.  These tables only make historical
calendar/monthly reads cheap and can always be rebuilt from raw data.
"""
from __future__ import annotations

import time
from datetime import date, datetime, timedelta

import analytics
from store import Store

BACKFILL_MARKER = "rollup_backfill_v3"


def rebuild_day(store: Store, day: date, now: float | None = None) -> None:
    now = time.time() if now is None else now
    start = analytics.day_start(day)
    end = min(analytics.day_end(day), now)
    if end <= start:
        store.save_day_rollup(day.isoformat(), 0, 0, 0, 0, [])
        return
    segments = analytics.clip_segments(store.range_segments(start, end), start, end)
    active, idle, switches, longest, apps, _ = analytics.aggregate(segments, start, end)
    store.save_day_rollup(day.isoformat(), active, idle, switches, longest, apps)


def rebuild_dirty(store: Store) -> int:
    days = store.dirty_days()
    for raw_day in days:
        try:
            rebuild_day(store, date.fromisoformat(raw_day))
        except (ValueError, OSError):
            continue
    return len(days)


def backfill_all(store: Store) -> int:
    bounds = store.raw_bounds()
    rebuilt = 0
    if bounds:
        first = datetime.fromtimestamp(bounds[0]).astimezone().date()
        today = datetime.now().astimezone().date()
        d = first
        while d < today:
            rebuild_day(store, d)
            rebuilt += 1
            d += timedelta(days=1)
    store.meta_set(BACKFILL_MARKER, "1")
    return rebuilt


def ensure_recent(store: Store) -> None:
    today = datetime.now().astimezone().date()
    yesterday = today - timedelta(days=1)
    rebuild_day(store, yesterday)
    rebuild_dirty(store)


def initialize(store: Store) -> None:
    if store.meta_get(BACKFILL_MARKER) != "1":
        backfill_all(store)
    rebuild_dirty(store)
    ensure_recent(store)
