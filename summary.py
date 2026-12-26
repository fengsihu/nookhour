"""Period review aggregation for weekly and monthly summary pages."""
from __future__ import annotations

import time
from collections import defaultdict
from datetime import date, datetime, timedelta
from typing import Any

import analytics
import categories
from store import Store


def period_bounds(period: str, anchor: date) -> tuple[date, date]:
    if period == "month":
        start = date(anchor.year, anchor.month, 1)
        end = date(start.year + (1 if start.month == 12 else 0), 1 if start.month == 12 else start.month + 1, 1)
        return start, end
    start = analytics.week_start(anchor)
    return start, start + timedelta(days=7)


def period_key(period: str, anchor: date) -> str:
    start, _ = period_bounds(period, anchor)
    return f"{period}:{start.isoformat()}"


def _previous_bounds(period: str, start: date, end: date) -> tuple[date, date]:
    if period == "month":
        previous_end = start
        previous_start = date(
            previous_end.year - (1 if previous_end.month == 1 else 0),
            12 if previous_end.month == 1 else previous_end.month - 1,
            1,
        )
        return previous_start, previous_end
    return start - timedelta(days=7), start


def _decorate_apps(
    apps: list[dict[str, Any]], total: float, overrides: dict[str, str] | None
) -> list[dict[str, Any]]:
    rows = []
    for app in apps:
        seconds = float(app.get("seconds") or 0)
        rows.append(
            {
                "name": app.get("name") or "",
                "seconds": int(round(seconds)),
                "percent": round((seconds / total * 100) if total else 0, 1),
                "category": categories.resolve(app.get("name") or "", overrides),
            }
        )
    return rows


def _longest_active(segments: list[dict[str, Any]]) -> int:
    longest = 0.0
    run_start: float | None = None
    last_end: float | None = None
    for segment in segments:
        if segment.get("kind") != "active":
            run_start = None
            last_end = None
            continue
        start = float(segment["start"])
        end = float(segment["end"])
        if run_start is None or (last_end is not None and start - last_end > 1.0):
            run_start = start
        longest = max(longest, end - run_start)
        last_end = end
    return int(round(longest))


def _day_rows(
    store: Store, start: date, end: date, now: float
) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    day = start
    while day < end:
        d_start = analytics.day_start(day)
        d_end = analytics.day_end(day)
        limit = min(d_end, now)
        day_segments = analytics.clip_segments(
            store.range_segments(d_start, max(d_start, limit)), d_start, max(d_start, limit)
        )
        active, idle, _, _, apps, _ = analytics.aggregate(day_segments, d_start, max(d_start, limit))
        rows.append(
            {
                "date": day.isoformat(),
                # Sunday=0 to match the dashboard/calendar JS convention.
                "weekday": (day.weekday() + 1) % 7,
                "day": day.day,
                "active_seconds": int(round(active)),
                "idle_seconds": int(round(idle)),
                "top_app": apps[0]["name"] if apps else "",
                "top_seconds": int(round(apps[0]["seconds"])) if apps else 0,
                "is_today": day == datetime.now().astimezone().date(),
                "is_future": d_start > now,
            }
        )
        day += timedelta(days=1)
    return rows


def _hour_metrics(segments: list[dict[str, Any]]) -> tuple[int, int]:
    """Return the busiest local hour and active seconds at night (22:00-06:00)."""
    by_hour: dict[int, float] = defaultdict(float)
    night = 0.0
    for segment in segments:
        if segment.get("kind") != "active":
            continue
        cursor = float(segment["start"])
        end = float(segment["end"])
        while cursor < end - 0.05:
            current = datetime.fromtimestamp(cursor)
            next_hour = (current.replace(minute=0, second=0, microsecond=0) + timedelta(hours=1)).timestamp()
            boundary = min(end, next_hour)
            chunk = max(0.0, boundary - cursor)
            if chunk:
                by_hour[current.hour] += chunk
                if current.hour >= 22 or current.hour < 6:
                    night += chunk
            if boundary <= cursor:
                break
            cursor = boundary
    peak_hour = max(by_hour.items(), key=lambda item: item[1])[0] if by_hour else 0
    return peak_hour, int(round(night))


def _goal_review(
    goals: list[dict[str, Any]],
    period_segments: list[dict[str, Any]],
    daily: list[dict[str, Any]],
    start_ts: float,
    end_ts: float,
    category_overrides: dict[str, str] | None,
) -> list[dict[str, Any]]:
    """Compare daily goals against each elapsed day in the review period."""
    if not goals:
        return []
    elapsed_days = [str(row["date"]) for row in daily if not row.get("is_future")]
    if not elapsed_days:
        return []

    usage: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    categories_by_app: dict[str, str] = {}
    for segment in period_segments:
        if segment.get("kind") != "active":
            continue
        app = str(segment.get("app") or "")
        cursor = max(float(segment.get("start") or segment.get("start_ts") or 0), start_ts)
        finish = min(float(segment.get("end") or segment.get("end_ts") or 0), end_ts)
        while cursor < finish:
            day = datetime.fromtimestamp(cursor).astimezone().date()
            next_midnight = analytics.day_start(day + timedelta(days=1))
            stop = min(finish, next_midnight)
            if stop <= cursor:
                break
            usage[day.isoformat()][app] += stop - cursor
            cursor = stop

    rows: list[dict[str, Any]] = []
    for goal in goals:
        if not goal.get("enabled", True):
            continue
        scope = goal.get("scope")
        key = str(goal.get("key") or "")
        minutes = int(goal.get("minutes") or 0)
        if scope not in {"app", "category"} or not key or minutes <= 0:
            continue
        limit = minutes * 60
        exceeded_days = 0
        total_used = 0.0
        total_overrun = 0.0
        max_day = ""
        max_used = 0.0
        for day in elapsed_days:
            used = 0.0
            for app, seconds in usage.get(day, {}).items():
                if scope == "app":
                    matches = app == key
                else:
                    if app not in categories_by_app:
                        categories_by_app[app] = categories.resolve(app, category_overrides)
                    matches = categories_by_app[app] == key
                if matches:
                    used += seconds
            total_used += used
            if used > limit:
                exceeded_days += 1
                total_overrun += used - limit
            if used > max_used:
                max_used = used
                max_day = day
        rows.append({
            "scope": scope,
            "key": key,
            "minutes": minutes,
            "total_days": len(elapsed_days),
            "achieved_days": len(elapsed_days) - exceeded_days,
            "exceeded_days": exceeded_days,
            "total_seconds": int(round(total_used)),
            "average_seconds": int(round(total_used / max(1, len(elapsed_days)))),
            "overrun_seconds": int(round(total_overrun)),
            "max_day": max_day,
            "max_seconds": int(round(max_used)),
        })
    return rows


def build_summary(
    store: Store,
    *,
    period: str,
    anchor: date,
    now: float | None = None,
    category_overrides: dict[str, str] | None = None,
    goals: list[dict[str, Any]] | None = None,
    display_names: dict[str, str] | None = None,
) -> dict[str, Any]:
    period = "month" if period == "month" else "week"
    now = time.time() if now is None else now
    today = datetime.now().astimezone().date()
    start_day, end_day = period_bounds(period, anchor)
    start_ts = analytics.day_start(start_day)
    end_ts = min(analytics.day_end(end_day), now)
    if end_ts < start_ts:
        end_ts = start_ts

    period_segments = analytics.clip_segments(store.range_segments(start_ts, end_ts), start_ts, end_ts)
    active, idle, switches, longest, apps, _ = analytics.aggregate(
        period_segments, start_ts, end_ts, display_names
    )
    longest = _longest_active(period_segments)
    for app in apps:
        app["category"] = categories.resolve(app.get("name") or "", category_overrides)
    app_rows = _decorate_apps(apps, active, category_overrides)
    category_data = categories.summarize(apps, active)

    daily = _day_rows(store, start_day, end_day, now)
    active_days = sum(1 for row in daily if row["active_seconds"] > 0)
    peak_day = max(daily, key=lambda row: row["active_seconds"], default=None)
    peak_hour, night_seconds = _hour_metrics(period_segments)
    weekend_seconds = sum(
        row["active_seconds"] for row in daily if row["weekday"] in {0, 6}
    )
    elapsed_days = max(1.0, (min(now, analytics.day_end(end_day)) - start_ts) / 86400)

    previous_start, previous_end = _previous_bounds(period, start_day, end_day)
    previous_start_ts = analytics.day_start(previous_start)
    previous_end_ts = min(
        previous_start_ts + max(0.0, end_ts - start_ts),
        analytics.day_end(previous_end),
    )
    previous_segments = analytics.clip_segments(
        store.range_segments(previous_start_ts, previous_end_ts),
        previous_start_ts,
        previous_end_ts,
    )
    previous_active, previous_idle, previous_switches, previous_longest, previous_apps, _ = analytics.aggregate(
        previous_segments, previous_start_ts, previous_end_ts
    )
    previous_longest = _longest_active(previous_segments)
    for app in previous_apps:
        app["category"] = categories.resolve(app.get("name") or "", category_overrides)
    previous_app_rows = _decorate_apps(previous_apps, previous_active, category_overrides)
    previous_categories = categories.summarize(previous_apps, previous_active)["categories"]
    previous_by_name = {row["name"]: row for row in previous_app_rows}

    category_rows = []
    previous_category_by_key = {row["key"]: row for row in previous_categories}
    for row in category_data["categories"]:
        previous = previous_category_by_key.get(row["key"], {})
        category_rows.append(
            {
                **row,
                "previous_percent": previous.get("percent", 0),
                "delta_percent": round(row["percent"] - float(previous.get("percent", 0)), 1),
            }
        )

    top_apps = []
    for row in app_rows[:8]:
        previous = previous_by_name.get(row["name"])
        top_apps.append(
            {
                **row,
                "previous_seconds": previous["seconds"] if previous else 0,
                "delta_percent": round(
                    (row["seconds"] - previous["seconds"]) / previous["seconds"] * 100, 1
                ) if previous and previous["seconds"] else None,
                "is_new": previous is None,
            }
        )

    new_apps = [
        row for row in app_rows
        if row["seconds"] >= 60 and row["name"] not in previous_by_name
    ][:4]

    total_delta = None
    if previous_active > 0:
        total_delta = round((active - previous_active) / previous_active * 100, 1)

    return {
        "key": period_key(period, anchor),
        "period": period,
        "anchor": anchor.isoformat(),
        "start_day": start_day.isoformat(),
        "end_day": end_day.isoformat(),
        "is_current": start_day <= today < end_day,
        "today": today.isoformat(),
        "elapsed_days": round(elapsed_days, 2),
        "summary": {
            "active_seconds": int(round(active)),
            "idle_seconds": int(round(idle)),
            "recorded_seconds": int(round(active + idle)),
            "app_count": len(app_rows),
            "active_days": active_days,
            "switches": switches,
            "longest_seconds": int(round(longest)),
            "daily_average_seconds": int(round(active / elapsed_days)),
            "focus_ratio": category_data["focus"]["ratio"],
            "total_delta_percent": total_delta,
            "previous_active_seconds": int(round(previous_active)),
            "peak_day": peak_day["date"] if peak_day and peak_day["active_seconds"] else "",
            "peak_day_seconds": peak_day["active_seconds"] if peak_day else 0,
            "peak_hour": peak_hour,
            "night_seconds": night_seconds,
            "weekend_seconds": weekend_seconds,
        },
        "comparison": {
            "previous_active_seconds": int(round(previous_active)),
            "previous_idle_seconds": int(round(previous_idle)),
            "previous_switches": previous_switches,
            "previous_longest_seconds": int(round(previous_longest)),
            "previous_focus_ratio": categories.summarize(previous_apps, previous_active)["focus"]["ratio"],
        },
        "categories": category_rows,
        "apps": app_rows[:12],
        "top_apps": top_apps,
        "new_apps": new_apps,
        "daily": daily,
        "previous_range": {
            "start_day": previous_start.isoformat(),
            "end_day": previous_end.isoformat(),
        },
        "current_range": {
            "start_day": start_day.isoformat(),
            "end_day": end_day.isoformat(),
        },
        "top_app": app_rows[0] if app_rows else None,
        "top_app_seconds": app_rows[0]["seconds"] if app_rows else 0,
        "goal_review": _goal_review(
            goals or [],
            period_segments,
            daily,
            start_ts,
            end_ts,
            category_overrides,
        ),
    }
