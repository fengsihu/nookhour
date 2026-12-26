"""SQLite persistence for Nookhour (时隅).

Every foreground-app interval is stored as a segment.  Segments are extended
while they are active, so the database stays small even if the sampler runs for
months.  All timestamps are Unix seconds (local dates are derived by the API).
"""
from __future__ import annotations

import csv
import io
import os
import shutil
import sqlite3
import threading
import time
from collections.abc import Iterable
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

SCHEMA_VERSION = 4

SCHEMA = """
CREATE TABLE IF NOT EXISTS segments (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    start_ts REAL    NOT NULL,
    end_ts   REAL    NOT NULL,
    kind     TEXT    NOT NULL DEFAULT 'active',
    app      TEXT    NOT NULL DEFAULT '',
    app_id   TEXT    NOT NULL DEFAULT '',
    exe      TEXT    NOT NULL DEFAULT '',
    title    TEXT    NOT NULL DEFAULT '',
    source   TEXT    NOT NULL DEFAULT 'auto',
    note     TEXT    NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_segments_start ON segments(start_ts);
CREATE INDEX IF NOT EXISTS idx_segments_end   ON segments(end_ts);
CREATE INDEX IF NOT EXISTS idx_segments_kind  ON segments(kind);
CREATE INDEX IF NOT EXISTS idx_segments_kind_start ON segments(kind, start_ts);
CREATE INDEX IF NOT EXISTS idx_segments_app_start  ON segments(app, start_ts);
CREATE TABLE IF NOT EXISTS meta (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS daily_totals (
    day             TEXT PRIMARY KEY,
    active_seconds  INTEGER NOT NULL DEFAULT 0,
    idle_seconds    INTEGER NOT NULL DEFAULT 0,
    switches        INTEGER NOT NULL DEFAULT 0,
    longest_seconds INTEGER NOT NULL DEFAULT 0,
    updated_at      REAL    NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS daily_app (
    day            TEXT NOT NULL,
    app            TEXT NOT NULL,
    active_seconds INTEGER NOT NULL DEFAULT 0,
    sessions       INTEGER NOT NULL DEFAULT 0,
    last_ts        REAL NOT NULL DEFAULT 0,
    PRIMARY KEY (day, app)
);
CREATE INDEX IF NOT EXISTS idx_daily_app_app_day ON daily_app(app, day);
CREATE TABLE IF NOT EXISTS rollup_dirty (
    day TEXT PRIMARY KEY
);
CREATE TABLE IF NOT EXISTS app_identity (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    kind         TEXT NOT NULL,
    value        TEXT NOT NULL,
    app_id       TEXT NOT NULL,
    display_name TEXT NOT NULL,
    created_at   REAL NOT NULL DEFAULT 0,
    UNIQUE(kind, value)
);
"""


def _safe_text(value: Any, limit: int) -> str:
    if value is None:
        return ""
    text = str(value).replace("\x00", " ").strip()
    return text[:limit]


class Store:
    """Thread-safe wrapper around a single SQLite connection."""

    def __init__(self, path: os.PathLike[str] | str):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._conn = sqlite3.connect(str(self.path), timeout=15, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        with self._lock:
            self._conn.execute("PRAGMA journal_mode=WAL")
            self._conn.execute("PRAGMA synchronous=NORMAL")
            self._conn.execute("PRAGMA busy_timeout=10000")
            self._conn.executescript(SCHEMA)
            self.legacy_merged_rows = 0
            self.legacy_merge_backup = ""
            self._migrate()
            self._conn.commit()

    def set_low_memory(self, enabled: bool) -> None:
        """Reduce SQLite page cache/mmap usage while low-memory mode is active."""
        with self._lock:
            self._conn.execute("PRAGMA mmap_size=0")
            self._conn.execute(
                "PRAGMA cache_size=-1024" if enabled else "PRAGMA cache_size=-2000"
            )
            if enabled:
                self._conn.execute("PRAGMA shrink_memory")

    def _migrate(self) -> None:
        columns = {
            str(row["name"])
            for row in self._conn.execute("PRAGMA table_info(segments)").fetchall()
        }
        if "source" not in columns:
            self._conn.execute(
                "ALTER TABLE segments ADD COLUMN source TEXT NOT NULL DEFAULT 'auto'"
            )
        if "note" not in columns:
            self._conn.execute(
                "ALTER TABLE segments ADD COLUMN note TEXT NOT NULL DEFAULT ''"
            )
        if "app_id" not in columns:
            self._conn.execute(
                "ALTER TABLE segments ADD COLUMN app_id TEXT NOT NULL DEFAULT ''"
            )
            self._backfill_app_ids()
        self._conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_segments_app_id_start "
            "ON segments(app_id, start_ts)"
        )
        # 一次性把没有 exe 的遗留名字并入 app_id（内置标记保证只执行一次）
        self._merge_legacy_names_once()
        version = int(self._conn.execute("PRAGMA user_version").fetchone()[0])
        if version < SCHEMA_VERSION:
            self._conn.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
        self._conn.execute(
            "INSERT INTO meta(key, value) VALUES ('schema_version', ?) "
            "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (str(SCHEMA_VERSION),),
        )

    def _backfill_app_ids(self) -> None:
        """一次性为历史段回填稳定 app_id（只按 exe 推断，不改 app 显示名）。

        已知应用用 catalog 里的 app_id；其余归到 ``exe:<文件名>``。
        没有 exe 的老数据保持空，聚合时回退到按显示名分组。
        """
        from app_catalog import APP_CATALOG

        exe_map: dict[str, str] = {}
        for entry in APP_CATALOG:
            for alias in entry.aliases:
                exe_map[f"{alias}.exe".casefold()] = entry.app_id
        rows = self._conn.execute(
            "SELECT DISTINCT exe FROM segments "
            "WHERE app_id = '' AND kind = 'active' AND exe <> ''"
        ).fetchall()
        for row in rows:
            exe = str(row["exe"] or "")
            base = exe.replace("\\", "/").rsplit("/", 1)[-1].casefold()
            if not base:
                continue
            app_id = exe_map.get(base) or f"exe:{base}"
            self._conn.execute(
                "UPDATE segments SET app_id = ? WHERE app_id = '' AND exe = ?",
                (app_id, exe),
            )

    def adopt_app_id(self, app: str, app_id: str) -> int:
        """把某个名字下还没 app_id 的历史段并入指定 app_id（合并遗留记录时用）。"""
        name = _safe_text(app, 120)
        target = _safe_text(app_id, 200)
        if not name or not target:
            return 0
        with self._lock:
            cursor = self._conn.execute(
                "UPDATE segments SET app_id = ? WHERE kind = 'active' "
                "AND app = ? AND app_id = ''",
                (target, name),
            )
            moved = int(cursor.rowcount or 0)
            self._conn.commit()
        return moved

    def _legacy_merge_plan(self) -> dict[str, tuple[str, str]]:
        """没有 app_id 的历史显示名 -> (目标 app_id, 规范显示名)。

        只做「有把握」的归并：名字能唯一定位到某个 app_id 才处理，
        有歧义（同名对应多个应用）就跳过，留给手动合并。
        """
        from app_catalog import APP_CATALOG

        def norm(value: str) -> str:
            return " ".join(str(value or "").casefold().split())

        groups = self._conn.execute(
            "SELECT app_id, app, MAX(end_ts) AS last_ts FROM segments "
            "WHERE app_id <> '' AND app <> '' GROUP BY app_id, app "
            "ORDER BY last_ts ASC"
        ).fetchall()
        ids_by_name: dict[str, set[str]] = {}
        name_for_id: dict[str, str] = {}
        for row in groups:
            app_id = str(row["app_id"])
            name = str(row["app"])
            ids_by_name.setdefault(norm(name), set()).add(app_id)
            name_for_id[app_id] = name  # 更晚出现的名字覆盖更早的
        for entry in APP_CATALOG:
            for name in (entry.display, *entry.aliases):
                ids_by_name.setdefault(norm(name), set()).add(entry.app_id)
            name_for_id.setdefault(entry.app_id, entry.display)

        legacy = self._conn.execute(
            "SELECT app, COUNT(*) AS n FROM segments "
            "WHERE app_id = '' AND kind = 'active' AND app <> '' GROUP BY app"
        ).fetchall()
        plan: dict[str, tuple[str, str]] = {}
        for row in legacy:
            name = str(row["app"])
            ids = ids_by_name.get(norm(name)) or set()
            if len(ids) != 1:
                continue
            app_id = next(iter(ids))
            plan[name] = (app_id, name_for_id.get(app_id) or name)
        return plan

    def _merge_legacy_names_once(self) -> int:
        """一次性把没有 exe 的老名字并入稳定 app_id；先整库备份，之后不再执行。"""
        if self.meta_get("legacy_app_id_merge_v1") == "1":
            return 0
        plan = self._legacy_merge_plan()
        merged = 0
        if plan:
            stamp = time.strftime("%Y%m%d-%H%M%S")
            backup = self.path.with_name(
                f"{self.path.stem}.bak-legacy-merge-{stamp}.db"
            )
            try:
                shutil.copy2(self.path, backup)
            except OSError:
                backup = None
            for name, (app_id, canonical) in plan.items():
                rows = self._conn.execute(
                    "SELECT start_ts, end_ts FROM segments "
                    "WHERE app_id = '' AND kind = 'active' AND app = ?",
                    (name,),
                ).fetchall()
                if not rows:
                    continue
                cursor = self._conn.execute(
                    "UPDATE segments SET app_id = ?, app = ? "
                    "WHERE app_id = '' AND kind = 'active' AND app = ?",
                    (app_id, canonical, name),
                )
                merged += int(cursor.rowcount or 0)
                try:
                    self._invalidate_rollups(
                        min(float(row["start_ts"]) for row in rows),
                        max(float(row["end_ts"]) for row in rows),
                    )
                except (OSError, ValueError, OverflowError):
                    # 极端时间戳下 localtime 可能失败；迁移不能因此中断
                    pass
            self.legacy_merged_rows = merged
            self.legacy_merge_backup = str(backup or "")
        self.meta_set("legacy_app_id_merge_v1", "1")
        self._conn.commit()
        return merged

    # ------------------------------------------------------------------ writes
    def add_segment(
        self,
        start_ts: float,
        end_ts: float,
        kind: str,
        app: str = "",
        exe: str = "",
        title: str = "",
        source: str = "auto",
        note: str = "",
        app_id: str = "",
    ) -> int:
        start_ts = float(start_ts)
        end_ts = max(start_ts, float(end_ts))
        kind = "idle" if kind == "idle" else "active"
        with self._lock:
            cur = self._conn.execute(
                "INSERT INTO segments(start_ts, end_ts, kind, app, app_id, exe, title, source, note) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    start_ts,
                    end_ts,
                    kind,
                    _safe_text(app, 120),
                    _safe_text(app_id, 200),
                    _safe_text(exe, 400),
                    _safe_text(title, 300),
                    _safe_text(source, 24),
                    _safe_text(note, 500),
                ),
            )
            self._conn.commit()
            return int(cur.lastrowid)

    def touch_segment(self, segment_id: int, end_ts: float, title: str | None = None) -> None:
        with self._lock:
            if title is None:
                self._conn.execute(
                    "UPDATE segments SET end_ts = MAX(end_ts, ?) WHERE id = ?",
                    (float(end_ts), int(segment_id)),
                )
            else:
                self._conn.execute(
                    "UPDATE segments SET end_ts = MAX(end_ts, ?), title = ? WHERE id = ?",
                    (float(end_ts), _safe_text(title, 300), int(segment_id)),
                )
            self._conn.commit()

    def close_segment(self, segment_id: int, end_ts: float) -> None:
        """Finish a segment, allowing a retroactive, shorter end time."""
        with self._lock:
            row = self._conn.execute(
                "SELECT start_ts FROM segments WHERE id = ?", (int(segment_id),)
            ).fetchone()
            if not row:
                return
            start_ts = float(row["start_ts"])
            end_ts = max(start_ts, float(end_ts))
            if end_ts - start_ts < 0.15:
                self._conn.execute("DELETE FROM segments WHERE id = ?", (int(segment_id),))
            else:
                self._conn.execute(
                    "UPDATE segments SET end_ts = ? WHERE id = ?", (end_ts, int(segment_id))
                )
            self._conn.commit()

    def update_title(self, segment_id: int, title: str) -> None:
        with self._lock:
            self._conn.execute(
                "UPDATE segments SET title = ? WHERE id = ?",
                (_safe_text(title, 300), int(segment_id)),
            )
            self._conn.commit()

    def prune(self, retention_days: int) -> int:
        cutoff = time.time() - max(1, int(retention_days)) * 86400
        with self._lock:
            cur = self._conn.execute("DELETE FROM segments WHERE end_ts < ?", (cutoff,))
            removed = int(cur.rowcount or 0)
            # 同步删除过期日的日级汇总，保持"保留期"与"彻底删除"的语义一致。
            cutoff_day = datetime.fromtimestamp(cutoff).astimezone().date().isoformat()
            self._conn.execute("DELETE FROM daily_totals WHERE day < ?", (cutoff_day,))
            self._conn.execute("DELETE FROM daily_app WHERE day < ?", (cutoff_day,))
            self._conn.commit()
            return removed

    def clear_segments(self) -> int:
        """Delete all usage history while preserving preferences/appearance."""
        with self._lock:
            before = int(
                self._conn.execute("SELECT COUNT(*) AS n FROM segments").fetchone()["n"]
            )
            self._conn.execute("DELETE FROM segments")
            self._conn.execute("DELETE FROM daily_totals")
            self._conn.execute("DELETE FROM daily_app")
            self._conn.execute("DELETE FROM rollup_dirty")
            self._conn.execute("DELETE FROM sqlite_sequence WHERE name = 'segments'")
            self._conn.commit()
            try:
                self._conn.execute("VACUUM")
            except sqlite3.Error:
                pass
            return before

    # ------------------------------------------------------------------- reads
    def identity_mappings(self) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT kind, value, app_id, display_name, created_at "
                "FROM app_identity ORDER BY id"
            ).fetchall()
        return [
            {
                "kind": str(row["kind"]),
                "value": str(row["value"]),
                "app_id": str(row["app_id"]),
                "display_name": str(row["display_name"]),
                "created_at": float(row["created_at"] or 0),
            }
            for row in rows
        ]

    def set_identity_mapping(
        self, kind: str, value: str, app_id: str, display_name: str
    ) -> None:
        kind = str(kind or "").strip().casefold()
        value = str(value or "").strip().casefold()
        if kind not in {"aumid", "package_family", "exe", "parent_exe", "window_class"}:
            raise ValueError("invalid identity kind")
        if not value or not app_id or not display_name:
            raise ValueError("empty identity mapping")
        with self._lock:
            self._conn.execute(
                "INSERT INTO app_identity(kind, value, app_id, display_name, created_at) "
                "VALUES (?, ?, ?, ?, ?) "
                "ON CONFLICT(kind, value) DO UPDATE SET "
                "app_id = excluded.app_id, display_name = excluded.display_name, "
                "created_at = excluded.created_at",
                (kind, value, str(app_id)[:120], str(display_name)[:120], time.time()),
            )
            self._conn.commit()

    def delete_identity_mapping(self, kind: str, value: str) -> None:
        with self._lock:
            self._conn.execute(
                "DELETE FROM app_identity WHERE kind = ? AND value = ?",
                (str(kind).casefold(), str(value).casefold()),
            )
            self._conn.commit()

    def app_catalog(self, limit: int = 80) -> list[dict[str, Any]]:
        cutoff = time.time() - 365 * 86400
        with self._lock:
            rows = self._conn.execute(
                "SELECT app, exe, MAX(end_ts) AS last_ts "
                "FROM segments WHERE kind = 'active' AND app <> '' AND exe <> '' "
                "AND end_ts > ? GROUP BY app, exe ORDER BY last_ts DESC LIMIT ?",
                (cutoff, int(limit)),
            ).fetchall()
        return [
            {"app": row["app"], "exe": row["exe"], "last_ts": float(row["last_ts"])}
            for row in rows
        ]

    def app_usage_summary(self, now: float | None = None) -> list[dict[str, Any]]:
        """每个应用的总/今年/本月/本周时长，供「应用时长与合并」表使用。

        各窗口都用 MIN/MAX 裁剪，避免跨越窗口边界的时间段被重复计算。
        """
        now = time.time() if now is None else now
        today = datetime.fromtimestamp(now).astimezone().date()
        midnight = datetime.min.time()
        week_start = datetime.combine(
            today - timedelta(days=today.weekday()), midnight
        ).astimezone().timestamp()
        month_start = datetime.combine(
            today.replace(day=1), midnight
        ).astimezone().timestamp()
        year_start = datetime.combine(
            today.replace(month=1, day=1), midnight
        ).astimezone().timestamp()

        rows: dict[str, dict[str, Any]] = {}
        # 有 app_id 的行按 app_id 归并（改名不再分裂），没有的历史行回退到按名字。
        group_expr = "COALESCE(NULLIF(app_id, ''), '@' || app)"
        with self._lock:
            totals = self._conn.execute(
                f"SELECT {group_expr} AS k, app, SUM(end_ts - start_ts) AS seconds, "
                "COUNT(*) AS segments, MAX(end_ts) AS last_ts FROM segments "
                "WHERE kind = 'active' AND app <> '' GROUP BY k, app"
            ).fetchall()
            for row in totals:
                key = str(row["k"])
                name = str(row["app"])
                last_ts = float(row["last_ts"] or 0)
                entry = rows.get(key)
                if entry is None:
                    entry = rows[key] = {
                        "app_id": "" if key.startswith("@") else key,
                        "app": name,
                        "total_seconds": 0,
                        "year_seconds": 0,
                        "month_seconds": 0,
                        "week_seconds": 0,
                        "segments": 0,
                        "last_ts": 0.0,
                        "exe": "",
                        "_name_ts": 0.0,
                    }
                entry["total_seconds"] += int(round(float(row["seconds"] or 0)))
                entry["segments"] += int(row["segments"] or 0)
                entry["last_ts"] = max(entry["last_ts"], last_ts)
                # 同一 app_id 在不同时期可能有不同显示名，取最近使用的那一个。
                if last_ts >= entry["_name_ts"]:
                    entry["_name_ts"] = last_ts
                    entry["app"] = name
            for key, window_start in (
                ("year_seconds", year_start),
                ("month_seconds", month_start),
                ("week_seconds", week_start),
            ):
                window = self._conn.execute(
                    f"SELECT {group_expr} AS k, "
                    "SUM(MIN(end_ts, ?) - MAX(start_ts, ?)) AS seconds "
                    "FROM segments WHERE kind = 'active' AND app <> '' "
                    "AND end_ts > ? AND start_ts < ? GROUP BY k",
                    (now, window_start, window_start, now),
                ).fetchall()
                for row in window:
                    target = rows.get(str(row["k"]))
                    if target is not None:
                        target[key] = int(round(float(row["seconds"] or 0)))
            # 最近使用过的进程路径：用于区分同名但不同来源的应用。
            latest = self._conn.execute(
                f"SELECT {group_expr} AS k, exe FROM segments "
                "WHERE kind = 'active' AND app <> '' AND exe <> '' "
                "ORDER BY end_ts DESC LIMIT 4000"
            ).fetchall()
            for row in latest:
                target = rows.get(str(row["k"]))
                if target is not None and not target["exe"]:
                    target["exe"] = str(row["exe"])
        for entry in rows.values():
            entry.pop("_name_ts", None)
        return sorted(rows.values(), key=lambda item: item["total_seconds"], reverse=True)

    def merge_app_ids(
        self, target_id: str, source_ids: Iterable[str], target_name: str = ""
    ) -> int:
        """把若干稳定 app_id 合并为一个（把两个应用真正并成一条）。"""
        target_id = _safe_text(target_id, 200)
        srcs = sorted({_safe_text(item, 200) for item in source_ids} - {target_id, ""})
        if not target_id or not srcs:
            return 0
        placeholders = ",".join("?" for _ in srcs)
        name = _safe_text(target_name, 120)
        with self._lock:
            cursor = self._conn.execute(
                f"UPDATE segments SET app_id = ?, "
                f"app = CASE WHEN ? <> '' THEN ? ELSE app END "
                f"WHERE kind = 'active' AND app_id IN ({placeholders})",
                (target_id, name, name, *srcs),
            )
            moved = int(cursor.rowcount or 0)
            self._conn.execute(
                f"UPDATE app_identity SET app_id = ? WHERE app_id IN ({placeholders})",
                (target_id, *srcs),
            )
            self._conn.commit()
        return moved

    def merge_apps(self, target: str, sources: Iterable[str]) -> dict[str, int]:
        """把若干应用名合并为一条：改写历史段与用户纠正映射。

        设置键（颜色/分类/图标/改名/目标）由调用方迁移；日级汇总由
        rollups 重建，这里不改缓存表。
        """
        target = _safe_text(target, 120)
        srcs = sorted({_safe_text(item, 120) for item in sources} - {target, ""})
        if not target or not srcs:
            return {"segments": 0, "identities": 0, "apps": 0}
        placeholders = ",".join("?" for _ in srcs)
        with self._lock:
            cursor = self._conn.execute(
                f"UPDATE segments SET app = ? WHERE kind = 'active' "
                f"AND app IN ({placeholders})",
                (target, *srcs),
            )
            segments = int(cursor.rowcount or 0)
            identity = self._conn.execute(
                f"UPDATE app_identity SET display_name = ? "
                f"WHERE display_name IN ({placeholders})",
                (target, *srcs),
            )
            identities = int(identity.rowcount or 0)
            self._conn.commit()
        return {"segments": segments, "identities": identities, "apps": len(srcs)}

    def delete_app_records(
        self, apps: Iterable[str], app_ids: Iterable[str] = ()
    ) -> int:
        """删除若干应用（按名字或稳定 app_id）的全部使用记录，返回删除的片段数。"""
        names = sorted({_safe_text(item, 120) for item in apps} - {""})
        ids = sorted({_safe_text(item, 200) for item in app_ids} - {""})
        if not names and not ids:
            return 0
        clauses: list[str] = []
        params: list[Any] = []
        if names:
            clauses.append(f"app IN ({','.join('?' for _ in names)})")
            params.extend(names)
        if ids:
            clauses.append(f"app_id IN ({','.join('?' for _ in ids)})")
            params.extend(ids)
        with self._lock:
            cursor = self._conn.execute(
                "DELETE FROM segments WHERE kind = 'active' "
                f"AND ({' OR '.join(clauses)})",
                tuple(params),
            )
            removed = int(cursor.rowcount or 0)
            self._conn.commit()
        return removed

    def range_segments(self, start_ts: float, end_ts: float) -> list[dict[str, Any]]:
        """Return segments overlapping [start_ts, end_ts), ordered by start."""
        with self._lock:
            rows = self._conn.execute(
                "SELECT id, start_ts, end_ts, kind, app, app_id, exe, title, source, note "
                "FROM segments WHERE end_ts > ? AND start_ts < ? "
                "ORDER BY start_ts ASC, id ASC",
                (float(start_ts), float(end_ts)),
            ).fetchall()
        return [dict(row) for row in rows]

    def latest_exe_for_app(self, app: str) -> str:
        """Return the most recent executable path recorded for an app name."""
        app_name = _safe_text(app, 120)
        if not app_name:
            return ""
        with self._lock:
            row = self._conn.execute(
                "SELECT exe FROM segments WHERE kind = 'active' AND app = ? "
                "AND exe <> '' ORDER BY end_ts DESC, id DESC LIMIT 1",
                (app_name,),
            ).fetchone()
        return str(row["exe"]) if row else ""

    def get_segment(self, segment_id: int) -> dict[str, Any] | None:
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM segments WHERE id = ?", (int(segment_id),)
            ).fetchone()
        return dict(row) if row else None

    def adjacent_segment(self, segment_id: int, direction: str) -> dict[str, Any] | None:
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM segments WHERE id = ?", (int(segment_id),)
            ).fetchone()
            if not row:
                return None
            if direction == "prev":
                neighbor = self._conn.execute(
                    "SELECT * FROM segments WHERE end_ts <= ? + 1 ORDER BY end_ts DESC LIMIT 1",
                    (float(row["start_ts"]),),
                ).fetchone()
            else:
                neighbor = self._conn.execute(
                    "SELECT * FROM segments WHERE start_ts >= ? - 1 ORDER BY start_ts ASC LIMIT 1",
                    (float(row["end_ts"]),),
                ).fetchone()
        return dict(neighbor) if neighbor else None

    def segments_overlapping(self, start_ts: float, end_ts: float) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT * FROM segments WHERE end_ts > ? AND start_ts < ? ORDER BY start_ts, id",
                (float(start_ts), float(end_ts)),
            ).fetchall()
        return [dict(row) for row in rows]

    def apply_undo(self, before_rows: list[dict[str, Any]], created_ids: list[int]) -> None:
        """Restore a small set of rows captured immediately before an edit."""
        if not before_rows and not created_ids:
            raise ValueError("empty undo")
        with self._lock:
            for segment_id in created_ids:
                self._conn.execute("DELETE FROM segments WHERE id = ?", (int(segment_id),))
            for row in before_rows:
                self._conn.execute(
                    "INSERT OR REPLACE INTO segments"
                    "(id,start_ts,end_ts,kind,app,exe,title,source,note) "
                    "VALUES (?,?,?,?,?,?,?,?,?)",
                    (
                        int(row["id"]),
                        float(row["start_ts"]),
                        float(row["end_ts"]),
                        str(row.get("kind") or "active"),
                        str(row.get("app") or ""),
                        str(row.get("exe") or ""),
                        str(row.get("title") or ""),
                        str(row.get("source") or "edited"),
                        str(row.get("note") or ""),
                    ),
                )
            starts = [float(row["start_ts"]) for row in before_rows]
            ends = [float(row["end_ts"]) for row in before_rows]
            if starts and ends:
                self._invalidate_rollups(min(starts), max(ends))
            self._conn.commit()

    @staticmethod
    def _local_day_key(ts: float) -> str:
        return datetime.fromtimestamp(float(ts)).astimezone().date().isoformat()

    def _invalidate_rollups(self, start_ts: float, end_ts: float) -> None:
        """Mark local days touched by an edit; summaries are rebuilt later."""
        start = datetime.fromtimestamp(float(start_ts)).astimezone().date()
        finish = datetime.fromtimestamp(max(float(start_ts), float(end_ts) - 0.001)).astimezone().date()
        d = start
        while d <= finish:
            key = d.isoformat()
            self._conn.execute("DELETE FROM daily_totals WHERE day = ?", (key,))
            self._conn.execute("DELETE FROM daily_app WHERE day = ?", (key,))
            self._conn.execute("INSERT OR IGNORE INTO rollup_dirty(day) VALUES (?)", (key,))
            d += timedelta(days=1)

    def dirty_days(self) -> list[str]:
        with self._lock:
            rows = self._conn.execute("SELECT day FROM rollup_dirty ORDER BY day").fetchall()
        return [str(row["day"]) for row in rows]

    def save_day_rollup(
        self,
        day: str,
        active_seconds: int,
        idle_seconds: int,
        switches: int,
        longest_seconds: int,
        apps: Iterable[dict[str, Any]],
    ) -> None:
        with self._lock:
            self._conn.execute("DELETE FROM daily_totals WHERE day = ?", (day,))
            self._conn.execute("DELETE FROM daily_app WHERE day = ?", (day,))
            self._conn.execute(
                "INSERT INTO daily_totals(day,active_seconds,idle_seconds,switches,longest_seconds,updated_at) "
                "VALUES (?,?,?,?,?,?)",
                (day, int(active_seconds), int(idle_seconds), int(switches), int(longest_seconds), time.time()),
            )
            self._conn.executemany(
                "INSERT INTO daily_app(day,app,active_seconds,sessions,last_ts) VALUES (?,?,?,?,?)",
                [
                    (
                        day,
                        _safe_text(app.get("name"), 120),
                        int(round(float(app.get("seconds") or 0))),
                        int(app.get("sessions") or 0),
                        float(app.get("last_ts") or 0),
                    )
                    for app in apps
                    if app.get("name")
                ],
            )
            self._conn.execute("DELETE FROM rollup_dirty WHERE day = ?", (day,))
            self._conn.commit()

    def rollup_summary_range(self, start_day: str, end_day: str) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT day,active_seconds,idle_seconds,switches,longest_seconds "
                "FROM daily_totals WHERE day >= ? AND day < ? ORDER BY day",
                (start_day, end_day),
            ).fetchall()
        return [dict(row) for row in rows]

    def rollup_apps_range(self, start_day: str, end_day: str) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT day,app,active_seconds,sessions,last_ts FROM daily_app "
                "WHERE day >= ? AND day < ? ORDER BY day, active_seconds DESC",
                (start_day, end_day),
            ).fetchall()
        return [dict(row) for row in rows]

    def raw_bounds(self) -> tuple[float, float] | None:
        with self._lock:
            row = self._conn.execute(
                "SELECT MIN(start_ts) AS first, MAX(end_ts) AS last FROM segments"
            ).fetchone()
        if not row or row["first"] is None:
            return None
        return float(row["first"]), float(row["last"])

    def clear_rollups(self) -> None:
        with self._lock:
            self._conn.execute("DELETE FROM daily_totals")
            self._conn.execute("DELETE FROM daily_app")
            self._conn.execute("DELETE FROM rollup_dirty")
            self._conn.commit()

    def split_segment(self, segment_id: int, at_ts: float) -> int:
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM segments WHERE id = ?", (int(segment_id),)
            ).fetchone()
            if not row:
                raise ValueError("segment not found")
            start, end = float(row["start_ts"]), float(row["end_ts"])
            at_ts = float(at_ts)
            if at_ts <= start + 0.5 or at_ts >= end - 0.5:
                raise ValueError("split point outside segment")
            self._conn.execute(
                "UPDATE segments SET end_ts = ?, source = 'edited' WHERE id = ?",
                (at_ts, int(segment_id)),
            )
            cur = self._conn.execute(
                "INSERT INTO segments(start_ts,end_ts,kind,app,exe,title,source,note) "
                "VALUES (?,?,?,?,?,?,?,?)",
                (
                    at_ts,
                    end,
                    row["kind"],
                    row["app"],
                    row["exe"],
                    row["title"],
                    "edited",
                    row["note"],
                ),
            )
            self._invalidate_rollups(start, end)
            self._conn.commit()
            return int(cur.lastrowid)

    def delete_segment(self, segment_id: int) -> None:
        with self._lock:
            row = self._conn.execute(
                "SELECT start_ts,end_ts FROM segments WHERE id = ?", (int(segment_id),)
            ).fetchone()
            self._conn.execute("DELETE FROM segments WHERE id = ?", (int(segment_id),))
            if row:
                self._invalidate_rollups(float(row["start_ts"]), float(row["end_ts"]))
            self._conn.commit()

    def delete_app_range(self, app: str, start_ts: float, end_ts: float) -> dict[str, float]:
        """Remove one app's active time inside a local time range.

        Segments crossing either range boundary are trimmed, not deleted whole,
        so deleting "today" never removes yesterday's or tomorrow's usage.
        """
        app_name = _safe_text(app, 120)
        start = float(start_ts)
        end = float(end_ts)
        if not app_name or end <= start:
            raise ValueError("invalid app range")
        removed_seconds = 0.0
        changed = 0
        with self._lock:
            rows = self._conn.execute(
                "SELECT * FROM segments WHERE kind = 'active' AND app = ? "
                "AND end_ts > ? AND start_ts < ? ORDER BY start_ts, id",
                (app_name, start, end),
            ).fetchall()
            for row in rows:
                seg_start = float(row["start_ts"])
                seg_end = float(row["end_ts"])
                overlap_start = max(seg_start, start)
                overlap_end = min(seg_end, end)
                if overlap_end <= overlap_start:
                    continue
                removed_seconds += overlap_end - overlap_start
                changed += 1
                if seg_start < start - 0.5 and seg_end > end + 0.5:
                    # The segment spans the whole range: keep the left part and
                    # recreate the right part after the range.
                    self._conn.execute(
                        "UPDATE segments SET end_ts = ?, source = 'edited' WHERE id = ?",
                        (start, int(row["id"])),
                    )
                    self._conn.execute(
                        "INSERT INTO segments(start_ts,end_ts,kind,app,exe,title,source,note) "
                        "VALUES (?,?,?,?,?,?,?,?)",
                        (
                            end,
                            seg_end,
                            row["kind"],
                            row["app"],
                            row["exe"],
                            row["title"],
                            "edited",
                            row["note"],
                        ),
                    )
                elif seg_start < start - 0.5:
                    self._conn.execute(
                        "UPDATE segments SET end_ts = ?, source = 'edited' WHERE id = ?",
                        (start, int(row["id"])),
                    )
                elif seg_end > end + 0.5:
                    self._conn.execute(
                        "UPDATE segments SET start_ts = ?, source = 'edited' WHERE id = ?",
                        (end, int(row["id"])),
                    )
                else:
                    self._conn.execute("DELETE FROM segments WHERE id = ?", (int(row["id"]),))
            if changed:
                self._invalidate_rollups(start, end)
                self._conn.commit()
        return {"segments": changed, "seconds": removed_seconds}

    def mark_segment_away(self, segment_id: int) -> None:
        with self._lock:
            row = self._conn.execute(
                "SELECT start_ts,end_ts FROM segments WHERE id = ?", (int(segment_id),)
            ).fetchone()
            self._conn.execute(
                "UPDATE segments SET kind = 'idle', app = '', exe = '', "
                "title = '手动设为离开', source = 'edited' WHERE id = ?",
                (int(segment_id),),
            )
            if row:
                self._invalidate_rollups(float(row["start_ts"]), float(row["end_ts"]))
            self._conn.commit()

    def merge_segment(self, segment_id: int, direction: str) -> dict[str, Any]:
        if direction not in {"prev", "next"}:
            raise ValueError("invalid merge direction")
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM segments WHERE id = ?", (int(segment_id),)
            ).fetchone()
            if not row:
                raise ValueError("segment not found")
            if direction == "prev":
                neighbor = self._conn.execute(
                    "SELECT * FROM segments WHERE end_ts <= ? + 1 ORDER BY end_ts DESC LIMIT 1",
                    (float(row["start_ts"]),),
                ).fetchone()
            else:
                neighbor = self._conn.execute(
                    "SELECT * FROM segments WHERE start_ts >= ? - 1 ORDER BY start_ts ASC LIMIT 1",
                    (float(row["end_ts"]),),
                ).fetchone()
            if not neighbor:
                raise ValueError("no adjacent segment")
            new_start = min(float(row["start_ts"]), float(neighbor["start_ts"]))
            new_end = max(float(row["end_ts"]), float(neighbor["end_ts"]))
            self._conn.execute(
                "UPDATE segments SET start_ts = ?, end_ts = ?, source = 'edited' WHERE id = ?",
                (new_start, new_end, int(segment_id)),
            )
            self._conn.execute("DELETE FROM segments WHERE id = ?", (int(neighbor["id"]),))
            self._invalidate_rollups(new_start, new_end)
            self._conn.commit()
        return self.get_segment(int(segment_id)) or {}

    def add_manual_segment(
        self, start_ts: float, end_ts: float, app: str, note: str = ""
    ) -> int:
        start, end = float(start_ts), float(end_ts)
        if end <= start:
            raise ValueError("end must be after start")
        if end - start > 86400:
            raise ValueError("manual segment is too long")
        label = _safe_text(app, 120) or "手动记录"
        with self._lock:
            rows = self._conn.execute(
                "SELECT * FROM segments WHERE end_ts > ? AND start_ts < ? "
                "ORDER BY start_ts ASC",
                (start, end),
            ).fetchall()
            if any(row["kind"] != "idle" for row in rows):
                raise ValueError("该时间段已有应用使用记录，请先拆分或删除原记录")
            for row in rows:
                s, e = float(row["start_ts"]), float(row["end_ts"])
                if s < start and e > end:
                    self._conn.execute(
                        "UPDATE segments SET end_ts = ? WHERE id = ?", (start, row["id"])
                    )
                    self._conn.execute(
                        "INSERT INTO segments(start_ts,end_ts,kind,app,exe,title,source,note) "
                        "VALUES (?,?,'idle','','',?,?,?)",
                        (end, e, row["title"], row["source"], row["note"]),
                    )
                elif s < start:
                    self._conn.execute(
                        "UPDATE segments SET end_ts = ? WHERE id = ?", (start, row["id"])
                    )
                elif e > end:
                    self._conn.execute(
                        "UPDATE segments SET start_ts = ? WHERE id = ?", (end, row["id"])
                    )
                else:
                    self._conn.execute("DELETE FROM segments WHERE id = ?", (row["id"],))
            cur = self._conn.execute(
                "INSERT INTO segments(start_ts,end_ts,kind,app,exe,title,source,note) "
                "VALUES (?,?,'active',?,'',?,'manual',?)",
                (start, end, label, _safe_text(note, 500) or label, _safe_text(note, 500)),
            )
            self._invalidate_rollups(start, end)
            self._conn.commit()
            return int(cur.lastrowid)

    def export_json_data(self) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT * FROM segments ORDER BY start_ts ASC, id ASC"
            ).fetchall()
        return [dict(row) for row in rows]

    def replace_segments(self, rows: Iterable[dict[str, Any]]) -> int:
        prepared: list[tuple[Any, ...]] = []
        for row in rows:
            try:
                start = float(row["start_ts"])
                end = float(row["end_ts"])
            except (KeyError, TypeError, ValueError):
                continue
            if end <= start:
                continue
            kind = "idle" if row.get("kind") == "idle" else "active"
            prepared.append(
                (
                    start,
                    end,
                    kind,
                    _safe_text(row.get("app"), 120),
                    _safe_text(row.get("exe"), 400),
                    _safe_text(row.get("title"), 300),
                    _safe_text(row.get("source") or "auto", 24),
                    _safe_text(row.get("note"), 500),
                )
            )
            if len(prepared) >= 2_000_000:
                break
        with self._lock:
            self._conn.execute("DELETE FROM segments")
            self._conn.executemany(
                "INSERT INTO segments(start_ts,end_ts,kind,app,exe,title,source,note) "
                "VALUES (?,?,?,?,?,?,?,?)",
                prepared,
            )
            self._conn.execute("DELETE FROM daily_totals")
            self._conn.execute("DELETE FROM daily_app")
            self._conn.execute("DELETE FROM rollup_dirty")
            self._conn.commit()
        return len(prepared)

    def merge_segments(self, rows: Iterable[dict[str, Any]]) -> int:
        prepared: list[tuple[Any, ...]] = []
        for row in rows:
            try:
                start = float(row["start_ts"])
                end = float(row["end_ts"])
            except (KeyError, TypeError, ValueError):
                continue
            if end <= start:
                continue
            kind = "idle" if row.get("kind") == "idle" else "active"
            prepared.append(
                (
                    start,
                    end,
                    kind,
                    _safe_text(row.get("app"), 120),
                    _safe_text(row.get("exe"), 400),
                    _safe_text(row.get("title"), 300),
                    _safe_text(row.get("source") or "auto", 24),
                    _safe_text(row.get("note"), 500),
                )
            )
            if len(prepared) >= 2_000_000:
                break
        inserted = 0
        with self._lock:
            for item in prepared:
                exists = self._conn.execute(
                    "SELECT 1 FROM segments WHERE start_ts = ? AND end_ts = ? "
                    "AND kind = ? AND app = ? AND exe = ? LIMIT 1",
                    (item[0], item[1], item[2], item[3], item[4]),
                ).fetchone()
                if exists:
                    continue
                self._conn.execute(
                    "INSERT INTO segments(start_ts,end_ts,kind,app,exe,title,source,note) "
                    "VALUES (?,?,?,?,?,?,?,?)",
                    item,
                )
                inserted += 1
            self._conn.execute("DELETE FROM daily_totals")
            self._conn.execute("DELETE FROM daily_app")
            self._conn.execute("DELETE FROM rollup_dirty")
            self._conn.commit()
        return inserted

    def repair(self) -> dict[str, Any]:
        with self._lock:
            check = str(self._conn.execute("PRAGMA quick_check(1)").fetchone()[0])
            self._conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
            self._conn.execute("PRAGMA optimize")
            self._conn.commit()
            free = int(self._conn.execute("PRAGMA freelist_count").fetchone()[0])
            pages = int(self._conn.execute("PRAGMA page_count").fetchone()[0])
            if pages > 200 and free / max(1, pages) > 0.08:
                self._conn.execute("VACUUM")
                self._conn.commit()
            total = int(
                self._conn.execute("SELECT COUNT(*) FROM segments").fetchone()[0]
            )
        return {"ok": check.casefold() == "ok", "check": check, "segments": total}

    def maintenance(self) -> None:
        """Checkpoint WAL, optimize query planning and occasionally reclaim space."""
        with self._lock:
            try:
                self._conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
                self._conn.execute("PRAGMA optimize")
                self._conn.commit()
            except sqlite3.Error:
                pass
            try:
                free = int(self._conn.execute("PRAGMA freelist_count").fetchone()[0])
                pages = int(self._conn.execute("PRAGMA page_count").fetchone()[0])
                last = self.meta_get("last_vacuum")
                last_ts = float(last) if last else 0
                if pages > 200 and free / max(1, pages) > 0.12 and time.time() - last_ts > 30 * 86400:
                    self._conn.execute("VACUUM")
                    self.meta_set("last_vacuum", str(time.time()))
            except (sqlite3.Error, ValueError):
                pass

    def backup_to(self, path: os.PathLike[str] | str) -> Path:
        target = Path(path)
        target.parent.mkdir(parents=True, exist_ok=True)
        with self._lock:
            dest = sqlite3.connect(str(target))
            try:
                self._conn.backup(dest)
            finally:
                dest.close()
        return target

    def ensure_daily_backup(self, backups_dir: os.PathLike[str] | str, keep: int = 7) -> Path | None:
        folder = Path(backups_dir)
        folder.mkdir(parents=True, exist_ok=True)
        today = time.strftime("%Y%m%d")
        target = folder / f"timetrace-{today}.db"
        created = None
        if not target.exists():
            self.backup_to(target)
            created = target
        backups = sorted(folder.glob("timetrace-*.db"), key=lambda p: p.stat().st_mtime, reverse=True)
        for old in backups[max(1, int(keep)):]:
            try:
                old.unlink()
            except OSError:
                pass
        return created

    def storage_info(self, backups_dir: os.PathLike[str] | str) -> dict[str, Any]:
        folder = Path(backups_dir)
        backups = sorted(folder.glob("timetrace-*.db"), key=lambda p: p.stat().st_mtime, reverse=True) if folder.exists() else []
        db_size = self.path.stat().st_size if self.path.exists() else 0
        wal_path = Path(str(self.path) + "-wal")
        shm_path = Path(str(self.path) + "-shm")
        wal_size = wal_path.stat().st_size if wal_path.exists() else 0
        shm_size = shm_path.stat().st_size if shm_path.exists() else 0
        backups_size = sum(p.stat().st_size for p in backups)
        db_mtime = self.path.stat().st_mtime if self.path.exists() else 0
        wal_mtime = wal_path.stat().st_mtime if wal_path.exists() else 0
        last_saved = max(db_mtime, wal_mtime)
        with self._lock:
            count = int(self._conn.execute("SELECT COUNT(*) AS n FROM segments").fetchone()["n"])
            version = int(self._conn.execute("PRAGMA user_version").fetchone()[0])
            try:
                check = self._conn.execute("PRAGMA quick_check(1)").fetchone()[0]
                db_ok = str(check).lower() == "ok"
                db_error = "" if db_ok else str(check)[:200]
            except Exception as exc:
                db_ok = False
                db_error = str(exc)[:200]
        last_backup = backups[0].stat().st_mtime if backups else None
        return {
            "db_bytes": db_size,
            "wal_bytes": wal_size + shm_size,
            "backup_bytes": backups_size,
            "total_bytes": db_size + wal_size + shm_size + backups_size,
            "segments": count,
            "backups": len(backups),
            "last_backup": last_backup,
            "last_saved_at": last_saved or None,
            "backup_stale": bool(last_backup is None or time.time() - last_backup > 36 * 3600),
            "backup_writable": folder.exists() and os.access(folder, os.W_OK),
            "db_ok": db_ok,
            "db_error": db_error,
            "schema_version": version,
        }

    def last_end(self) -> float | None:
        with self._lock:
            row = self._conn.execute("SELECT MAX(end_ts) AS value FROM segments").fetchone()
        return float(row["value"]) if row and row["value"] is not None else None

    def has_data(self) -> bool:
        with self._lock:
            row = self._conn.execute("SELECT 1 FROM segments LIMIT 1").fetchone()
        return row is not None

    def count(self) -> int:
        with self._lock:
            row = self._conn.execute("SELECT COUNT(*) AS n FROM segments").fetchone()
        return int(row["n"])

    def meta_set(self, key: str, value: str) -> None:
        with self._lock:
            self._conn.execute(
                "INSERT INTO meta(key, value) VALUES (?, ?) "
                "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (key, value),
            )
            self._conn.commit()

    def meta_get(self, key: str, default: str | None = None) -> str | None:
        with self._lock:
            row = self._conn.execute("SELECT value FROM meta WHERE key = ?", (key,)).fetchone()
        return row["value"] if row else default

    def export_csv(self, start_ts: float | None = None, end_ts: float | None = None) -> str:
        with self._lock:
            if start_ts is None:
                rows = self._conn.execute(
                    "SELECT * FROM segments ORDER BY start_ts ASC"
                ).fetchall()
            else:
                rows = self._conn.execute(
                    "SELECT * FROM segments WHERE end_ts > ? AND start_ts < ? "
                    "ORDER BY start_ts ASC",
                    (float(start_ts), float(end_ts or time.time())),
                ).fetchall()
        buf = io.StringIO()
        writer = csv.writer(buf, lineterminator="\n")
        writer.writerow(["开始时间", "结束时间", "时长(秒)", "类型", "软件", "进程", "窗口标题"])
        for row in rows:
            start = float(row["start_ts"])
            end = float(row["end_ts"])
            writer.writerow(
                [
                    time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(start)),
                    time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(end)),
                    round(max(0.0, end - start), 1),
                    "使用" if row["kind"] == "active" else "离开",
                    row["app"],
                    Path(row["exe"]).name if row["exe"] else "",
                    row["title"],
                ]
            )
        return buf.getvalue()

    def close(self) -> None:
        with self._lock:
            try:
                self._conn.commit()
                self._conn.close()
            except sqlite3.Error:
                pass
