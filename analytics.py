"""Date-range aggregation used by the local dashboard API."""
from __future__ import annotations

import time
from collections import defaultdict
from collections.abc import Iterable
from datetime import date, datetime, timedelta
from datetime import time as dtime
from typing import Any

import categories
from store import Store


def _local_midnight_ts(day: date) -> float:
    """Unix timestamp of local midnight for *day*, correct across DST.

    A fixed UTC offset cached at import time is wrong for dates in the other
    DST phase (and after any system timezone change), so probe instead:
    interpret naive midnight with the current offset, then correct by however
    far the platform's own DST rules map it back. This converges in one
    iteration without DST and in two with it.
    """
    naive = datetime.combine(day, dtime.min)
    guess = naive.timestamp()
    for _ in range(3):
        mapped = datetime.fromtimestamp(guess).astimezone()
        drift = (mapped.replace(tzinfo=None) - naive).total_seconds()
        if drift == 0:
            return guess
        guess -= drift
    return naive.timestamp()


def local_midnight(day: date) -> float:
    return _local_midnight_ts(day)


def day_start(day: date) -> float:
    return local_midnight(day)


def day_end(day: date) -> float:
    return local_midnight(day + timedelta(days=1))


def week_start(day: date) -> date:
    return day - timedelta(days=day.weekday())


def parse_day(value: str | None, fallback: date | None = None) -> date:
    if value:
        try:
            return date.fromisoformat(value)
        except ValueError:
            pass
    return fallback or datetime.now().astimezone().date()


def _clip_segment(seg: dict[str, Any], start: float, end: float) -> dict[str, Any] | None:
    seg_start = max(float(seg["start_ts"]), start)
    seg_end = min(float(seg["end_ts"]), end)
    duration = seg_end - seg_start
    if duration <= 0.2:
        return None
    item = {
        "id": seg.get("id"),
        "start": round(seg_start, 3),
        "end": round(seg_end, 3),
        "duration": round(duration, 3),
        "kind": "idle" if seg["kind"] == "idle" else "active",
        "app": seg["app"] if seg["kind"] == "active" else "",
        "app_id": seg.get("app_id") or "",
        "title": seg["title"] or ("离开" if seg["kind"] == "idle" else seg["app"]),
        "source": seg.get("source") or "auto",
        "note": seg.get("note") or "",
    }
    return item


def clip_segments(segments: Iterable[dict[str, Any]], start: float, end: float) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for seg in segments:
        item = _clip_segment(seg, start, end)
        if item:
            out.append(item)
    return out


def aggregate(
    segments: Iterable[dict[str, Any]],
    start: float,
    end: float,
    display_names: dict[str, str] | None = None,
) -> tuple[int, int, int, int, list[dict[str, Any]], float]:
    """Return active seconds, idle seconds, switches, longest run, apps, longest.

    Segments must be chronological and already clipped to the range.

    分组以稳定的 ``app_id`` 为准（没有 app_id 的历史段回退到显示名），
    因此同一个应用换过几次显示名也只算一条；``display_names`` 是
    ``app_id -> 显示名`` 的覆盖映射，改名只影响这里，不改历史。
    """
    active = 0.0
    idle = 0.0
    switches = 0
    longest = 0.0
    apps: dict[str, dict[str, Any]] = {}
    current_run_app: str | None = None
    last_active_app: str | None = None
    run_start: float | None = None
    run_app: str | None = None

    for item in segments:
        duration = float(item["duration"])
        if item["kind"] != "active":
            idle += duration
            if run_app is not None and run_start is not None:
                longest = max(longest, float(item["start"]) - run_start)
            run_app = None
            run_start = None
            current_run_app = None
            continue

        app = item["app"] or "未知应用"
        app_id = str(item.get("app_id") or "")
        unit = f"id:{app_id}" if app_id else f"name:{app}"
        active += duration
        entry = apps.get(unit)
        if entry is None:
            entry = apps[unit] = {
                "id": app_id,
                "name": app,
                "seconds": 0.0,
                "sessions": 0,
                "last_ts": 0.0,
                "titles": defaultdict(float),
            }
        elif float(item["end"]) >= entry["last_ts"]:
            # 同一 app_id 换过名字时，用最近一次解析出来的名字做默认显示名。
            entry["name"] = app
        entry["seconds"] += duration
        entry["last_ts"] = max(entry["last_ts"], float(item["end"]))
        entry["titles"][item["title"] or app] += duration
        if unit != current_run_app:
            entry["sessions"] += 1
            current_run_app = unit
        if last_active_app is not None and unit != last_active_app:
            switches += 1
        last_active_app = unit

        if run_app != unit:
            if run_app is not None and run_start is not None:
                longest = max(longest, float(item["start"]) - run_start)
            run_app = unit
            run_start = float(item["start"])

    if run_app is not None and run_start is not None:
        last_end = max((float(item["end"]) for item in segments), default=run_start)
        longest = max(longest, last_end - run_start)

    result: list[dict[str, Any]] = []
    for entry in apps.values():
        titles = entry.pop("titles")
        app_id = str(entry.get("id") or "")
        name = entry["name"]
        if app_id and display_names:
            mapped = display_names.get(app_id)
            if mapped:
                name = mapped
        top_title = max(titles.items(), key=lambda kv: kv[1])[0] if titles else name
        result.append(
            {
                "id": app_id,
                "name": name,
                "seconds": int(round(entry["seconds"])),
                "sessions": entry["sessions"],
                "last_ts": entry["last_ts"],
                "top_title": top_title,
            }
        )
    result.sort(key=lambda a: (-a["seconds"], a["name"].lower()))
    return int(round(active)), int(round(idle)), switches, int(round(longest)), result, longest


def _previous_range(start: float, end: float, period: str) -> tuple[float, float]:
    offset = 7 * 86400 if period == "week" else 86400
    return start - offset, max(start - offset, end - offset)


def build_dashboard(
    store: Store,
    *,
    period: str,
    anchor: date,
    now: float | None = None,
    live: dict[str, Any] | None = None,
    settings: dict[str, Any] | None = None,
    category_overrides: dict[str, str] | None = None,
) -> dict[str, Any]:
    now = time.time() if now is None else now
    today = datetime.now().astimezone().date()
    display_names: dict[str, str] = dict((settings or {}).get("app_display_names") or {})
    is_week = period == "week"
    if is_week:
        start_day = week_start(anchor)
        end_day = start_day + timedelta(days=7)
    else:
        start_day = anchor
        end_day = anchor + timedelta(days=1)
    start_ts = day_start(start_day)
    raw_end = day_end(end_day) if is_week else day_end(start_day)
    end_ts = min(raw_end, now)
    if end_ts < start_ts:
        end_ts = start_ts

    focus_start = day_start(anchor)
    focus_end = min(day_end(anchor), now)
    focus_end = max(focus_start, focus_end)

    segments = store.range_segments(start_ts, end_ts)
    period_segments = clip_segments(segments, start_ts, end_ts)
    active, idle, switches, longest, apps, _ = aggregate(
        period_segments, start_ts, end_ts, display_names
    )
    app_count = len(apps)
    for app in apps:
        app["percent"] = round((app["seconds"] / active * 100) if active else 0, 1)
        app["category"] = categories.resolve(app["name"], category_overrides)
    category_data = categories.summarize(apps, active)
    apps = apps[:24]

    prev_start, prev_end = _previous_range(start_ts, end_ts, period)
    prev_active = 0
    if prev_end > prev_start:
        prev_segments = clip_segments(store.range_segments(prev_start, prev_end), prev_start, prev_end)
        prev_active = aggregate(prev_segments, prev_start, prev_end)[0]
    delta = None
    if prev_active > 0:
        delta = round((active - prev_active) / prev_active * 100, 1)

    # Weekly rhythm, always for the week containing the anchor day.  Query one
    # day at a time so sessions crossing midnight are attributed correctly.
    week_begin = week_start(anchor)
    daily: list[dict[str, Any]] = []
    week_series: dict[str, list[float]] = {}
    for offset in range(7):
        d = week_begin + timedelta(days=offset)
        d_start = day_start(d)
        d_limit = min(day_end(d), now)
        if d_limit > d_start:
            day_items = clip_segments(store.range_segments(d_start, d_limit), d_start, d_limit)
        else:
            day_items = []
        day_active, day_idle, _, _, day_apps, _ = aggregate(
            day_items, d_start, max(d_start, d_limit), display_names
        )
        for day_app in day_apps:
            values = week_series.setdefault(day_app["name"], [0.0] * 7)
            values[offset] += float(day_app["seconds"] or 0)
        daily.append(
            {
                "date": d.isoformat(),
                "weekday": "一二三四五六日"[d.weekday()],
                "day": d.day,
                "active_seconds": day_active,
                "idle_seconds": day_idle,
                "top_app": day_apps[0]["name"] if day_apps else "",
                "top_seconds": day_apps[0]["seconds"] if day_apps else 0,
                "apps": [
                    {"name": app["name"], "seconds": app["seconds"]}
                    for app in day_apps[:4]
                ],
                "is_today": d == today,
                "is_future": d_start > now,
            }
        )

    focus_segments_raw = store.range_segments(focus_start, focus_end)
    focus_segments = clip_segments(focus_segments_raw, focus_start, focus_end)
    # Keep individual rows so the timeline can edit a specific segment.
    timeline: list[dict[str, Any]] = [dict(item) for item in focus_segments]

    recent = []
    for item in reversed(focus_segments):
        recent.append(
            {
                "start": item["start"],
                "end": item["end"],
                "duration": item["duration"],
                "kind": item["kind"],
                "app": item["app"] or "离开",
                "title": item["title"] or ("离开电脑" if item["kind"] == "idle" else ""),
                "id": item.get("id"),
                "source": item.get("source") or "auto",
                "note": item.get("note") or "",
            }
        )
        if len(recent) >= 14:
            break

    week_apps = [
        {
            "name": name,
            "total": int(round(sum(values))),
            "seconds": [int(round(value)) for value in values],
        }
        for name, values in week_series.items()
    ]
    week_apps.sort(key=lambda item: item["total"], reverse=True)

    active_total_week = sum(day["active_seconds"] for day in daily)
    title = f"{start_day.month}月{start_day.day}日"
    if is_week:
        last_day = start_day + timedelta(days=6)
        title = f"{start_day.month}月{start_day.day}日 – {last_day.month}月{last_day.day}日"

    return {
        "period": "week" if is_week else "today",
        "anchor": anchor.isoformat(),
        "today": today.isoformat(),
        "is_current_period": (start_day <= today < end_day),
        "range": {
            "start": start_ts,
            "end": end_ts,
            "start_day": start_day.isoformat(),
            "end_day": end_day.isoformat(),
            "label": title,
        },
        "focus": {
            "date": anchor.isoformat(),
            "start": focus_start,
            "end": focus_end,
            "is_today": anchor == today,
        },
        "summary": {
            "active_seconds": active,
            "idle_seconds": idle,
            "recorded_seconds": active + idle,
            "focus_ratio": round(active / (active + idle) * 100, 1) if active + idle else 0,
            "app_count": app_count,
            "switches": switches,
            "longest_seconds": longest,
            "delta_percent": delta,
            "previous_seconds": prev_active,
        },
        "categories": category_data["categories"],
        "category_focus": category_data["focus"],
        "apps": apps,
        "daily": daily,
        "week_apps": week_apps,
        "week_active_seconds": active_total_week,
        "timeline": timeline,
        "recent": recent,
        "live": live or {"status": "waiting", "app": "", "title": "", "elapsed": 0},
        "settings": settings or {},
        "now": now,
    }


def build_intraday_candles(
    store: Store,
    day: date,
    *,
    bucket_minutes: int = 15,
    sub_minutes: int = 5,
    now: float | None = None,
) -> list[dict[str, Any]]:
    """Return dense intraday candles: 15-minute buckets from 5-minute blocks."""
    now = time.time() if now is None else float(now)
    bucket_minutes = max(5, min(60, int(bucket_minutes)))
    sub_minutes = max(1, min(bucket_minutes, int(sub_minutes)))
    if bucket_minutes % sub_minutes:
        raise ValueError("bucket must be divisible by sub")
    start = day_start(day)
    end = min(day_end(day), now)
    sub_seconds = sub_minutes * 60
    bucket_count = 24 * 60 // bucket_minutes
    sub_per_bucket = bucket_minutes // sub_minutes
    values = [0.0] * (bucket_count * sub_per_bucket)
    if end > start:
        for row in clip_segments(store.range_segments(start, end), start, end):
            if row.get("kind") != "active":
                continue
            seg_start = float(row["start"])
            seg_end = float(row["end"])
            if seg_end <= seg_start:
                continue
            first = max(0, int((seg_start - start) // sub_seconds))
            last = min(len(values) - 1, int(max(seg_start, seg_end - 0.001) - start) // sub_seconds)
            for index in range(first, last + 1):
                sub_start = start + index * sub_seconds
                overlap = min(seg_end, sub_start + sub_seconds) - max(seg_start, sub_start)
                if overlap > 0:
                    values[index] += overlap
    candles: list[dict[str, Any]] = []
    for bucket in range(bucket_count):
        chunk = values[bucket * sub_per_bucket:(bucket + 1) * sub_per_bucket]
        if not chunk:
            continue
        candles.append(
            {
                "bucket": bucket,
                "start_seconds": bucket * bucket_minutes * 60,
                "open": int(round(chunk[0])),
                "close": int(round(chunk[-1])),
                "high": int(round(max(chunk))),
                "low": int(round(min(chunk))),
                "total": int(round(sum(chunk))),
            }
        )
    return candles


def build_usage_candles(
    store: Store,
    end_day: date,
    *,
    days: int = 30,
    category_overrides: dict[str, str] | None = None,
    now: float | None = None,
) -> list[dict[str, Any]]:
    """Build a stock-style daily activity series from four 6-hour blocks.

    This is an activity-rhythm view rather than a fake financial OHLC: open is
    the 00:00-12:00 total, close is 12:00-24:00, and the wick spans the busiest
    and quietest 6-hour blocks.  The tooltip also exposes the full-day total.
    """
    now = time.time() if now is None else float(now)
    days = max(7, min(90, int(days)))
    first_day = end_day - timedelta(days=days - 1)
    result: list[dict[str, Any]] = []
    cursor = first_day
    while cursor <= end_day:
        start = day_start(cursor)
        end = min(day_end(cursor), now)
        blocks = [0.0, 0.0, 0.0, 0.0]
        total = 0.0
        app_seconds: dict[str, float] = defaultdict(float)
        if end > start:
            for row in clip_segments(store.range_segments(start, end), start, end):
                if row.get("kind") != "active":
                    continue
                seg_start = float(row["start"])
                seg_end = float(row["end"])
                if seg_end <= seg_start:
                    continue
                duration = seg_end - seg_start
                total += duration
                app_seconds[str(row.get("app") or "其他")] += duration
                for index in range(4):
                    bucket_start = start + index * 21600
                    bucket_end = bucket_start + 21600
                    overlap = min(seg_end, bucket_end) - max(seg_start, bucket_start)
                    if overlap > 0:
                        blocks[index] += overlap
        app_rows = [
            {
                "name": app,
                "seconds": seconds,
                "category": categories.resolve(app, category_overrides),
            }
            for app, seconds in app_seconds.items()
        ]
        category_data = categories.summarize(app_rows, total)
        top_app = max(app_seconds, key=app_seconds.get) if app_seconds else ""
        top_app_category = categories.resolve(top_app, category_overrides) if top_app else "other"
        top_category = max(category_data["categories"], key=lambda item: item["seconds"])
        morning = blocks[0] + blocks[1]
        afternoon = blocks[2] + blocks[3]
        result.append(
            {
                "date": cursor.isoformat(),
                "total": int(round(total)),
                "open": int(round(morning)),
                "close": int(round(afternoon)),
                "high": int(round(total)),
                "low": int(round(min(blocks))),
                "blocks": [int(round(value)) for value in blocks],
                "top_app": top_app,
                "top_app_category": top_app_category,
                "top_category": top_category["key"],
                "top_category_label": top_category["label"],
                "top_category_color": top_category["color"],
                "categories": category_data["categories"],
                "focus_ratio": category_data["focus"]["ratio"],
            }
        )
        cursor += timedelta(days=1)
    return result


def build_year_calendar(
    store: Store, year: int, now: float | None = None
) -> dict[str, Any]:
    """Return every day of a year with active time and its top application.

    One indexed range query is split at local midnight, so a whole year can be
    browsed cheaply without issuing 365 SQL queries.
    """
    now = time.time() if now is None else now
    today = datetime.now().astimezone().date()
    if year < 1970 or year > 2100:
        raise ValueError("year out of range")

    first = date(year, 1, 1)
    last = date(year + 1, 1, 1)

    if year < today.year:
        summary_rows = store.rollup_summary_range(first.isoformat(), last.isoformat())
        if summary_rows:
            return _build_year_from_rollups(store, year, first, last, today, now, summary_rows)

    range_start = local_midnight(first)
    range_end = local_midnight(last)
    limit = min(range_end, now)
    raw = store.range_segments(range_start, limit) if limit > range_start else []

    seconds_by_day: dict[str, float] = defaultdict(float)
    apps_by_day: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    year_apps: dict[str, float] = defaultdict(float)

    for seg in raw:
        if seg["kind"] != "active":
            continue
        start = max(range_start, float(seg["start_ts"]))
        end = min(limit, float(seg["end_ts"]))
        app = seg["app"] or "未知应用"
        while start < end - 0.05:
            current = datetime.fromtimestamp(start).astimezone().date()
            boundary = min(end, day_end(current))
            duration = max(0.0, boundary - start)
            if duration > 0:
                key = current.isoformat()
                seconds_by_day[key] += duration
                apps_by_day[key][app] += duration
                year_apps[app] += duration
            if boundary <= start:
                break
            start = boundary

    days: list[dict[str, Any]] = []
    active_days = 0
    total_seconds = 0.0
    max_seconds = 0.0
    d = first
    while d < last:
        key = d.isoformat()
        seconds = int(round(seconds_by_day.get(key, 0.0)))
        apps = apps_by_day.get(key)
        top_app = ""
        top_seconds = 0
        if apps:
            top_name, top_value = max(apps.items(), key=lambda item: item[1])
            top_app = top_name
            top_seconds = int(round(top_value))
        if seconds > 0:
            active_days += 1
            total_seconds += seconds
            max_seconds = max(max_seconds, seconds)
        days.append(
            {
                "date": key,
                "day": d.day,
                "month": d.month,
                "weekday": d.weekday(),
                "active_seconds": seconds,
                "top_app": top_app,
                "top_seconds": top_seconds,
                "is_today": d == today,
                "is_future": day_start(d) > now,
            }
        )
        d += timedelta(days=1)

    top_year_app = ""
    if year_apps:
        top_year_app = max(year_apps.items(), key=lambda item: item[1])[0]

    return {
        "year": year,
        "today": today.isoformat(),
        "max_seconds": int(round(max_seconds)),
        "days": days,
        "summary": {
            "active_seconds": int(round(total_seconds)),
            "active_days": active_days,
            "average_seconds": int(round(total_seconds / active_days)) if active_days else 0,
            "top_app": top_year_app,
        },
        "now": now,
    }


def _build_year_from_rollups(
    store: Store,
    year: int,
    first: date,
    last: date,
    today: date,
    now: float,
    summary_rows: list[dict[str, Any]],
) -> dict[str, Any]:
    by_day = {row["day"]: row for row in summary_rows}
    top_by_day: dict[str, tuple[str, int]] = {}
    year_apps: dict[str, float] = defaultdict(float)
    for row in store.rollup_apps_range(first.isoformat(), last.isoformat()):
        app = str(row["app"] or "未知应用")
        seconds = int(row["active_seconds"] or 0)
        year_apps[app] += seconds
        if row["day"] not in top_by_day:
            top_by_day[row["day"]] = (app, seconds)
    days: list[dict[str, Any]] = []
    active_days = 0
    total_seconds = 0
    max_seconds = 0
    d = first
    while d < last:
        key = d.isoformat()
        row = by_day.get(key, {})
        seconds = int(row.get("active_seconds") or 0)
        top_app, top_seconds = top_by_day.get(key, ("", 0))
        if seconds > 0:
            active_days += 1
            total_seconds += seconds
            max_seconds = max(max_seconds, seconds)
        days.append(
            {
                "date": key,
                "day": d.day,
                "month": d.month,
                "weekday": d.weekday(),
                "active_seconds": seconds,
                "top_app": top_app,
                "top_seconds": top_seconds,
                "is_today": d == today,
                "is_future": day_start(d) > now,
            }
        )
        d += timedelta(days=1)
    top_year_app = max(year_apps.items(), key=lambda item: item[1])[0] if year_apps else ""
    return {
        "year": year,
        "today": today.isoformat(),
        "max_seconds": max_seconds,
        "days": days,
        "summary": {
            "active_seconds": total_seconds,
            "active_days": active_days,
            "average_seconds": int(round(total_seconds / active_days)) if active_days else 0,
            "top_app": top_year_app,
        },
        "now": now,
        "source": "rollup",
    }


def build_monthly_trend(
    store: Store,
    *,
    months: int = 6,
    category_overrides: dict[str, str] | None = None,
    now: float | None = None,
) -> dict[str, Any]:
    """Return category-stacked totals for the last N calendar months."""
    now = time.time() if now is None else now
    today = datetime.now().astimezone().date()
    months = max(3, min(12, int(months)))
    base_index = today.year * 12 + (today.month - 1)
    result: list[dict[str, Any]] = []
    for offset in range(months - 1, -1, -1):
        index = base_index - offset
        year, month = divmod(index, 12)
        month += 1
        next_year, next_month = divmod(index + 1, 12)
        start_date = date(year, month, 1)
        next_date = date(next_year, next_month + 1, 1)
        start = local_midnight(start_date)
        end = min(local_midnight(next_date), now)
        active = 0.0
        summary_categories = categories.summarize([], 0)["categories"]
        focus = 0.0
        completed_month = next_date <= today
        summary_rows = (
            store.rollup_summary_range(start_date.isoformat(), next_date.isoformat())
            if completed_month
            else []
        )
        if summary_rows:
            active = float(sum(int(row["active_seconds"] or 0) for row in summary_rows))
            apps: list[dict[str, Any]] = []
            for row in store.rollup_apps_range(start_date.isoformat(), next_date.isoformat()):
                apps.append(
                    {
                        "name": str(row["app"] or "未知应用"),
                        "seconds": int(row["active_seconds"] or 0),
                    }
                )
            for app in apps:
                app["category"] = categories.resolve(app["name"], category_overrides)
            category_data = categories.summarize(apps, active)
            summary_categories = category_data["categories"]
            focus = category_data["focus"]["ratio"]
        elif end > start:
            segments = clip_segments(store.range_segments(start, end), start, end)
            active, _, _, _, apps, _ = aggregate(segments, start, end)
            for app in apps:
                app["category"] = categories.resolve(app["name"], category_overrides)
            category_data = categories.summarize(apps, active)
            summary_categories = category_data["categories"]
            focus = category_data["focus"]["ratio"]
        result.append(
            {
                "key": f"{year:04d}-{month:02d}",
                "label": f"{month}月",
                "active_seconds": round(active, 1),
                "focus_ratio": round(focus, 1),
                "categories": summary_categories,
            }
        )
    return {
        "months": result,
        "generated_at": now,
    }


# 「专注与趋势」可切换的时间范围：键 -> (粒度, 桶数量)
TREND_RANGES: dict[str, tuple[str, int]] = {
    "15d": ("day", 15),
    "1m": ("day", 30),
    "3m": ("week", 13),
    "6m": ("month", 6),
}


def _trend_buckets(range_key: str, today: date, now: float) -> list[dict[str, Any]]:
    granularity, count = TREND_RANGES.get(range_key, TREND_RANGES["6m"])
    buckets: list[dict[str, Any]] = []
    if granularity == "day":
        for offset in range(count - 1, -1, -1):
            day = today - timedelta(days=offset)
            buckets.append(
                {
                    "key": day.isoformat(),
                    "label": f"{day.month}/{day.day}",
                    "start": day_start(day),
                    "end": min(day_end(day), now),
                }
            )
    elif granularity == "week":
        this_week = week_start(today)
        for offset in range(count - 1, -1, -1):
            first = this_week - timedelta(days=7 * offset)
            buckets.append(
                {
                    "key": first.isoformat(),
                    "label": f"{first.month}/{first.day}",
                    "start": day_start(first),
                    # 排他边界：下一周的周一 00:00（不能用 day_end(first+7)，
                    # 那会多算一天并与下一桶重叠）
                    "end": min(day_start(first + timedelta(days=7)), now),
                }
            )
    else:
        base_index = today.year * 12 + (today.month - 1)
        for offset in range(count - 1, -1, -1):
            index = base_index - offset
            year, month = divmod(index, 12)
            month += 1
            nxt = date(year + 1, 1, 1) if month == 12 else date(year, month + 1, 1)
            buckets.append(
                {
                    "key": f"{year:04d}-{month:02d}",
                    "label": f"{month}月",
                    "start": day_start(date(year, month, 1)),
                    "end": min(day_start(nxt), now),
                }
            )
    return buckets


def _focus_of(
    segments: list[dict[str, Any]],
    start: float,
    end: float,
    category_overrides: dict[str, str] | None,
    display_names: dict[str, str] | None,
) -> tuple[float, float, list[dict[str, Any]]]:
    """返回 (活跃秒数, 专注占比, 分类明细)。"""
    active, _, _, _, apps, _ = aggregate(segments, start, end, display_names)
    for app in apps:
        app["category"] = categories.resolve(app["name"], category_overrides)
    data = categories.summarize(apps, active)
    return active, float(data["focus"]["ratio"]), data["categories"]


def build_focus_trend(
    store: Store,
    *,
    range_key: str = "6m",
    category_overrides: dict[str, str] | None = None,
    display_names: dict[str, str] | None = None,
    now: float | None = None,
) -> dict[str, Any]:
    """按天/周/月分桶的专注趋势，支持 15 天 / 1 个月 / 3 个月 / 6 个月。"""
    now = time.time() if now is None else now
    today = datetime.now().astimezone().date()
    granularity, _ = TREND_RANGES.get(range_key, TREND_RANGES["6m"])
    buckets = _trend_buckets(range_key, today, now)
    if not buckets:
        return {
            "range": range_key,
            "granularity": granularity,
            "buckets": [],
            "summary": {"focus_ratio": 0.0, "previous_focus_ratio": 0.0},
            "generated_at": now,
        }
    span_start = buckets[0]["start"]
    span_end = buckets[-1]["end"]
    segments = store.range_segments(span_start, span_end) if span_end > span_start else []

    result: list[dict[str, Any]] = []
    for bucket in buckets:
        if bucket["end"] <= bucket["start"]:
            result.append(
                {
                    "key": bucket["key"],
                    "label": bucket["label"],
                    "active_seconds": 0,
                    "focus_ratio": 0.0,
                    "categories": categories.summarize([], 0)["categories"],
                }
            )
            continue
        clipped = clip_segments(segments, bucket["start"], bucket["end"])
        active, focus, rows = _focus_of(
            clipped, bucket["start"], bucket["end"], category_overrides, display_names
        )
        result.append(
            {
                "key": bucket["key"],
                "label": bucket["label"],
                "active_seconds": round(active, 1),
                "focus_ratio": round(focus, 1),
                "categories": rows,
            }
        )

    all_clipped = clip_segments(segments, span_start, span_end) if segments else []
    _, focus_all, _ = _focus_of(
        all_clipped, span_start, span_end, category_overrides, display_names
    )
    span_seconds = max(1.0, span_end - span_start)
    prev_start = span_start - span_seconds
    prev_end = span_start
    prev_segments = store.range_segments(prev_start, prev_end) if prev_start < prev_end else []
    if prev_segments:
        prev_clipped = clip_segments(prev_segments, prev_start, prev_end)
        _, prev_focus, _ = _focus_of(
            prev_clipped, prev_start, prev_end, category_overrides, display_names
        )
    else:
        prev_focus = 0.0
    return {
        "range": range_key,
        "granularity": granularity,
        "buckets": result,
        "summary": {
            "focus_ratio": round(focus_all, 1),
            "previous_focus_ratio": round(prev_focus, 1),
        },
        "generated_at": now,
    }
