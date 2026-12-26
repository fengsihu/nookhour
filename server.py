"""Local-only HTTP dashboard and JSON API."""
from __future__ import annotations

import base64
import hashlib
import hmac
import io
import json
import logging
import mimetypes
import os
import re
import secrets
import sys
import tempfile
import threading
import time
import urllib.parse
import uuid
from collections.abc import Callable
from datetime import date, datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

import analytics
import autostart
import categories as category_defs
import icons as icon_defs
import reports as report_defs
import rollups
import summary as summary_mod
from config import Config
from store import Store

APP_VERSION = "1.6.0"
UNDO_LIMIT = 10
APP_NAME = "nookhour"
LOG = logging.getLogger("timetrace")


def _merge_app_settings(config: Config, sources: list[str], target: str) -> None:
    """手动合并应用时，把旧名相关的设置键迁移到合并后的名字上。"""
    updates: dict[str, Any] = {}
    for name in ("app_colors", "app_categories", "app_icon_styles", "app_names"):
        current = dict(getattr(config, name) or {})
        changed = False
        for source in sources:
            if source in current:
                value = current.pop(source)
                current.setdefault(target, value)  # 目标已有值时保留目标值
                changed = True
            if name == "app_names":
                for key, value in list(current.items()):
                    if value == source:
                        current[key] = target
                        changed = True
        if changed:
            updates[name] = current

    goals: list[dict[str, Any]] = [dict(row) for row in (config.goals or [])]
    renamed = False
    merged: dict[tuple[str, str], dict[str, Any]] = {}
    order: list[tuple[str, str]] = []
    for goal in goals:
        scope = str(goal.get("scope") or "")
        key = str(goal.get("key") or "")
        if scope == "app" and key in sources:
            key = target
            goal["key"] = target
            renamed = True
        pair = (scope, key)
        if pair in merged:
            kept = merged[pair]
            kept["minutes"] = max(
                float(kept.get("minutes") or 0), float(goal.get("minutes") or 0)
            )
            kept["enabled"] = bool(kept.get("enabled", True)) or bool(
                goal.get("enabled", True)
            )
        else:
            merged[pair] = goal
            order.append(pair)
    if renamed:
        updates["goals"] = [merged[pair] for pair in order]
    if updates:
        config.update(updates)


class DashboardHTTPServer:
    def __init__(
        self,
        *,
        store: Store,
        tracker: Any,
        config: Config,
        data_dir: Path,
        web_dir: Path,
        host: str = "127.0.0.1",
        port: int = 8765,
        on_quit: Callable[[], None] | None = None,
        on_restart: Callable[[], bool] | None = None,
        on_window_metrics: Callable[[dict[str, Any]], bool] | None = None,
        on_native_hover: Callable[[], int] | None = None,
        on_identity_change: Callable[[dict[str, Any]], bool] | None = None,
        on_focus: Callable[[], None] | None = None,
        on_language_changed: Callable[[], None] | None = None,
        on_settings_changed: Callable[[], None] | None = None,
        on_window_action: Callable[[str], bool] | None = None,
        on_window_resize: Callable[[str, str, int, int], bool] | None = None,
        on_window_move: Callable[[str, int, int], bool] | None = None,
        on_save_file: Callable[[str, str], str | None] | None = None,
        on_save_binary: Callable[[str, bytes], str | None] | None = None,
        on_notify_test: Callable[[], bool] | None = None,
        diagnostics: Any | None = None,
        demo: bool = False,
    ):
        self.store = store
        self.tracker = tracker
        self.config = config
        self.data_dir = data_dir
        self.web_dir = web_dir
        self.on_quit = on_quit
        self.on_restart = on_restart
        self.on_window_metrics = on_window_metrics
        self.on_native_hover = on_native_hover
        self.on_identity_change = on_identity_change
        self.on_focus = on_focus
        self.on_language_changed = on_language_changed
        self.on_settings_changed = on_settings_changed
        self.on_window_action = on_window_action
        self.on_window_resize = on_window_resize
        self.on_window_move = on_window_move
        self.on_save_file = on_save_file
        self.on_save_binary = on_save_binary
        self.on_notify_test = on_notify_test
        self.diagnostics = diagnostics
        self.demo = demo
        self.port = port
        # Per-session API token: regenerated on every start, persisted in
        # server.json for second-instance focus, and handed to the panel
        # through the startup URL. Never treat the old fixed header as secret.
        self.token = secrets.token_urlsafe(32)
        self._server: ThreadingHTTPServer | None = None
        self._thread: threading.Thread | None = None
        self._maintenance_stop = threading.Event()
        self.backups_dir = data_dir / "backups"
        self.reports = report_defs.ReportStore(data_dir / "summaries.json")
        self._undo_lock = threading.Lock()
        self._undo_stack: list[dict[str, Any]] = []
        if not demo:
            # An old installer location or a moved folder leaves the Run entry
            # pointing at a missing pythonw.exe, so start-up silently fails.
            try:
                autostart.repair_if_stale()
            except Exception:
                logging.getLogger("timetrace").exception("could not repair auto-start entry")
        try:
            store.ensure_daily_backup(self.backups_dir)
        except Exception:
            pass
        try:
            rollups.initialize(store)
        except Exception:
            pass

        outer = self

        class Handler(BaseHTTPRequestHandler):
            # 版本号跟随 APP_VERSION，避免每次发版都要手动同步这里的字符串
            server_version = f"{APP_NAME.capitalize()}/{APP_VERSION}"
            protocol_version = "HTTP/1.1"

            def log_message(self, fmt: str, *args: Any) -> None:
                return

            # ---------------------------------------------------------- helpers
            def _send(
                self,
                status: int,
                body: bytes,
                content_type: str,
                extra: dict[str, str] | None = None,
            ) -> None:
                self.send_response(status)
                self.send_header("Content-Type", content_type)
                self.send_header("Content-Length", str(len(body)))
                self.send_header("Cache-Control", "no-store")
                self.send_header("X-Content-Type-Options", "nosniff")
                self.send_header("Referrer-Policy", "no-referrer")
                if extra:
                    for key, value in extra.items():
                        self.send_header(key, value)
                self.end_headers()
                try:
                    self.wfile.write(body)
                except (BrokenPipeError, ConnectionResetError):
                    pass

            def _json(self, data: Any, status: int = 200) -> None:
                body = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
                self._send(status, body, "application/json; charset=utf-8")

            def _error(self, status: int, message: str) -> None:
                if status >= 500:
                    # 前端只会显示一句“读取失败”，把真正原因留在日志里方便排查。
                    LOG.error("%s %s -> %s", self.command, self.path, message)
                self._json({"ok": False, "error": message}, status)

            def _host_allowed(self) -> bool:
                """Reject requests whose Host header is not this loopback listener.

                This is the check that actually stops DNS rebinding: after a
                hostile domain rebinds to 127.0.0.1 the browser still sends the
                attacker's host name, which we refuse here for every request.
                """
                host_header = self.headers.get("Host", "")
                if not host_header:
                    return False
                if host_header.startswith("["):
                    close = host_header.find("]")
                    if close < 0:
                        return False
                    name = host_header[1:close].casefold()
                    port_text = host_header[close + 1 :].lstrip(":")
                else:
                    name, sep, port_text = host_header.rpartition(":")
                    if not sep:
                        port_text = ""
                    name = name.casefold()
                if name not in {"127.0.0.1", "localhost", "::1"}:
                    return False
                if port_text:
                    try:
                        if int(port_text) != outer.port:
                            return False
                    except ValueError:
                        return False
                return True

            def _authorized(self) -> bool:
                """Require the per-session token on top of a loopback Host.

                The token is not a fixed value any local web page can guess: it
                is generated per process, written to server.json and handed to
                the panel via the startup URL. A plain GET may also carry it as
                ``?token=`` so tokenized links work from any browser.
                """
                if not self._host_allowed():
                    self._error(403, "host not allowed")
                    return False
                provided = self.headers.get("X-Timenook") or ""
                if not hmac.compare_digest(provided, outer.token):
                    if self.command == "GET" and self._query().get("token") == [outer.token]:
                        pass
                    else:
                        self._error(403, "forbidden")
                        return False
                origin = self.headers.get("Origin")
                if origin:
                    allowed = {
                        f"http://127.0.0.1:{outer.port}",
                        f"http://localhost:{outer.port}",
                    }
                    if origin not in allowed:
                        self._error(403, "origin not allowed")
                        return False
                return True

            def _query(self) -> dict[str, list[str]]:
                return urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)

            # ------------------------------------------------------------- GET
            def do_GET(self) -> None:
                parsed = urllib.parse.urlparse(self.path)
                path = parsed.path
                if not self._host_allowed():
                    self._error(403, "host not allowed")
                    return
                if path == "/api/health":
                    self._json(
                        {
                            "ok": True,
                            "app": APP_NAME,
                            "version": APP_VERSION,
                            "pid": os.getpid(),
                            "demo": outer.demo,
                            "now": time.time(),
                        }
                    )
                    return
                # Static assets are not sensitive and must load before the
                # panel can know the token.
                if path in ("/", "/index.html"):
                    self._serve_file("index.html")
                    return
                if path in (
                    "/app.js",
                    "/i18n.js",
                    "/styles.css",
                    "/favicon.svg",
                    "/manifest.webmanifest",
                    "/boot.wav",
                    "/boot-hg.wav",
                ):
                    self._serve_file(path.lstrip("/"))
                    return
                if not path.startswith("/api/"):
                    self._error(404, "not found")
                    return
                # Media endpoints are loaded through <img>/CSS/audio elements
                # that cannot send custom headers; Host pinning above is their
                # access control. Everything else under /api/ requires the
                # session token.
                media_paths = {
                    "/api/background",
                    "/api/boot-media",
                    "/api/boot-sound",
                    "/api/app-icon",
                    "/api/app-custom-icon",
                }
                if path not in media_paths and not self._authorized():
                    return
                if path == "/api/app-identity/export":
                    try:
                        body = json.dumps(
                            {
                                "app": "nookhour",
                                "schema": 1,
                                "exported_at": time.time(),
                                "mappings": outer.store.identity_mappings(),
                            },
                            ensure_ascii=False,
                            indent=2,
                        ).encode("utf-8")
                        self._send(
                            200,
                            body,
                            "application/json; charset=utf-8",
                            {
                                "Content-Disposition": 'attachment; filename="nookhour-app-identity.json"'
                            },
                        )
                    except Exception as exc:
                        self._error(500, f"identity export failed: {exc}")
                    return
                if path == "/api/app-identity":
                    try:
                        self._json(
                            {
                                "ok": True,
                                "mappings": outer.store.identity_mappings(),
                            }
                        )
                    except Exception as exc:
                        self._error(500, f"identity mappings failed: {exc}")
                    return
                if path == "/api/app-usage":
                    try:
                        rows = outer.store.app_usage_summary()
                        names = outer.config.app_names
                        display_map = outer.config.app_display_names
                        for row in rows:
                            mapped = display_map.get(row.get("app_id") or "") or names.get(
                                row["app"], ""
                            )
                            row["display"] = mapped or row["app"]
                        self._json({"ok": True, "now": time.time(), "rows": rows})
                    except Exception as exc:
                        self._error(500, f"app usage failed: {exc}")
                    return
                if path == "/api/diagnostics":
                    try:
                        query = self._query()
                        requested = query.get("range", ["300"])[0]
                        try:
                            seconds = int(requested)
                        except ValueError:
                            seconds = 300
                        seconds = max(30, min(7 * 86400, seconds))
                        try:
                            limit = int(query.get("limit", ["300"])[0])
                        except ValueError:
                            limit = 300
                        limit = max(1, min(1000, limit))
                        if outer.diagnostics is None:
                            self._json(
                                {
                                    "ok": False,
                                    "enabled": bool(outer.config.diagnostics_enabled),
                                    "samples": [],
                                    "current": None,
                                }
                            )
                            return
                        samples = outer.diagnostics.query(
                            seconds=seconds, limit=limit, mask_titles=not bool(outer.config.diagnostics_full_title)
                        )
                        current = outer.diagnostics.latest(
                            mask_title=not bool(outer.config.diagnostics_full_title)
                        ) or (samples[0] if samples else None)
                        self._json(
                            {
                                "ok": True,
                                "enabled": bool(outer.config.diagnostics_enabled),
                                "full_title": bool(outer.config.diagnostics_full_title),
                                "current": current,
                                "samples": samples,
                                "stats": outer.diagnostics.stats(),
                                "now": time.time(),
                            }
                        )
                    except Exception as exc:
                        self._error(500, f"diagnostics failed: {exc}")
                    return
                if path == "/api/diagnostics/export":
                    if not self._authorized():
                        return
                    if outer.diagnostics is None:
                        self._error(404, "diagnostics unavailable")
                        return
                    try:
                        settings = outer.config.as_dict()
                        for key in ("ignored_apps", "title_keywords"):
                            if key in settings:
                                settings[key] = ["<hidden>"]
                        extra = {
                            "version": APP_VERSION,
                            "settings": settings,
                            "system": {
                                "platform": os.name,
                                "port": outer.port,
                                "data_dir": str(outer.data_dir),
                                "demo": outer.demo,
                            },
                        }
                        body = outer.diagnostics.export_bundle(extra)
                        filename = f"nookhour-diagnostics-{datetime.now().strftime('%Y%m%d-%H%M%S')}.zip"
                        self._send(
                            200,
                            body,
                            "application/zip",
                            {"Content-Disposition": f'attachment; filename="{filename}"'},
                        )
                    except Exception as exc:
                        self._error(500, f"diagnostics export failed: {exc}")
                    return
                if path == "/api/dashboard":
                    try:
                        query = self._query()
                        period = "week" if query.get("period", ["today"])[0] == "week" else "today"
                        anchor = analytics.parse_day(query.get("day", [None])[0])
                        payload = analytics.build_dashboard(
                            outer.store,
                            period=period,
                            anchor=anchor,
                            live=outer.tracker.snapshot(),
                            settings=outer.config.as_dict(),
                            category_overrides=outer.config.app_categories,
                        )
                        payload["demo"] = outer.demo
                        payload["version"] = APP_VERSION
                        payload["autostart"] = autostart.status()
                        payload["background"] = outer.background_info()
                        payload["boot_media"] = outer.boot_media_info()
                        payload["boot_sound_media"] = outer.boot_sound_info()
                        payload["app_catalog"] = outer.store.app_catalog()
                        payload["data_dir"] = str(outer.data_dir)
                        payload["storage"] = outer.store.storage_info(outer.backups_dir)
                        payload["notify_supported"] = bool(outer.on_notify_test)
                        payload["desktop_shell"] = bool(outer.on_window_action)
                        self._json(payload)
                    except Exception as exc:
                        self._error(500, f"dashboard failed: {exc}")
                    return
                if path == "/api/calendar":
                    try:
                        query = self._query()
                        year_raw = query.get("year", [str(date.today().year)])[0]
                        year = int(year_raw)
                        try:
                            rollups.ensure_recent(outer.store)
                        except Exception:
                            LOG.exception("rollup refresh failed before calendar")
                        self._json(
                            {"ok": True, "calendar": analytics.build_year_calendar(outer.store, year)}
                        )
                    except (TypeError, ValueError) as exc:
                        self._error(400, f"invalid year: {exc}")
                    except Exception as exc:
                        self._error(500, f"calendar failed: {exc}")
                    return
                if path == "/api/background":
                    file_path = outer.data_dir / "background.jpg"
                    query = urllib.parse.parse_qs(parsed.query)
                    if query.get("low") == ["1"]:
                        low_path = outer.low_background()
                        if low_path is not None:
                            try:
                                body = low_path.read_bytes()
                                self._send(
                                    200,
                                    body,
                                    "image/webp",
                                    {"Cache-Control": "private, max-age=60"},
                                )
                                return
                            except OSError:
                                pass
                    try:
                        body = file_path.read_bytes()
                    except OSError:
                        self._error(404, "no custom background")
                        return
                    self._send(200, body, "image/jpeg", {"Cache-Control": "private, max-age=60"})
                    return
                if path == "/api/boot-media":
                    ext = outer.config.boot_custom
                    if not ext:
                        self._error(404, "no custom boot animation")
                        return
                    file_path = outer.data_dir / f"boot-custom.{ext}"
                    try:
                        body = file_path.read_bytes()
                    except OSError:
                        self._error(404, "no custom boot animation")
                        return
                    mime = mimetypes.guess_type(file_path.name)[0] or "application/octet-stream"
                    self._send(200, body, mime, {"Cache-Control": "private, max-age=60"})
                    return
                if path == "/api/boot-sound":
                    file_path = outer.data_dir / "boot-sound.wav"
                    try:
                        body = file_path.read_bytes()
                    except OSError:
                        self._error(404, "no custom boot sound")
                        return
                    self._send(200, body, "audio/wav", {"Cache-Control": "private, max-age=60"})
                    return
                if path == "/api/autostart":
                    self._json({"ok": True, "autostart": autostart.status()})
                    return
                if path == "/api/privacy":
                    self._json(
                        {
                            "ok": True,
                            "privacy_onboarded": outer.config.privacy_onboarded,
                            "ignored_apps": outer.config.ignored_apps,
                            "title_keywords": outer.config.title_keywords,
                            "title_filter_mode": outer.config.title_filter_mode,
                        }
                    )
                    return
                if path == "/api/monthly-trend":
                    try:
                        query = self._query()
                        months = int(query.get("months", ["6"])[0])
                        # 汇总只是缓存预热，失败不该让整张趋势图 500
                        try:
                            rollups.ensure_recent(outer.store)
                        except Exception:
                            LOG.exception("rollup refresh failed before monthly trend")
                        self._json(
                            {
                                "ok": True,
                                **analytics.build_monthly_trend(
                                    outer.store,
                                    months=months,
                                    category_overrides=outer.config.app_categories,
                                ),
                            }
                        )
                    except (TypeError, ValueError) as exc:
                        self._error(400, f"invalid months: {exc}")
                    except Exception as exc:
                        self._error(500, f"monthly trend failed: {exc}")
                    return
                if path == "/api/focus-trend":
                    try:
                        query = self._query()
                        range_key = str(query.get("range", ["6m"])[0]).strip().lower()
                        if range_key not in analytics.TREND_RANGES:
                            range_key = "6m"
                        self._json(
                            {
                                "ok": True,
                                **analytics.build_focus_trend(
                                    outer.store,
                                    range_key=range_key,
                                    category_overrides=outer.config.app_categories,
                                    display_names=outer.config.app_display_names,
                                ),
                            }
                        )
                    except Exception as exc:
                        self._error(500, f"focus trend failed: {exc}")
                    return
                if path == "/api/usage-intraday":
                    try:
                        query = self._query()
                        day = analytics.parse_day(query.get("day", [None])[0])
                        minutes = int(query.get("minutes", ["15"])[0])
                        sub = int(query.get("sub", ["5"])[0])
                        candles = analytics.build_intraday_candles(
                            outer.store, day, bucket_minutes=minutes, sub_minutes=sub
                        )
                    except (TypeError, ValueError) as exc:
                        self._error(400, f"invalid intraday query: {exc}")
                        return
                    except Exception as exc:
                        self._error(500, f"intraday query failed: {exc}")
                        return
                    self._json(
                        {
                            "ok": True,
                            "day": day.isoformat(),
                            "minutes": minutes,
                            "sub": sub,
                            "candles": candles,
                        }
                    )
                    return
                if path == "/api/usage-candles":
                    try:
                        query = self._query()
                        days = int(query.get("days", ["30"])[0])
                        day = analytics.parse_day(query.get("day", [None])[0])
                        candles = analytics.build_usage_candles(
                            outer.store,
                            day,
                            days=days,
                            category_overrides=outer.config.app_categories,
                        )
                    except (TypeError, ValueError) as exc:
                        self._error(400, f"invalid candle query: {exc}")
                        return
                    except Exception as exc:
                        self._error(500, f"candle query failed: {exc}")
                        return
                    self._json({"ok": True, "days": max(7, min(90, days)), "end": day.isoformat(), "candles": candles})
                    return
                if path == "/api/app-custom-icon":
                    try:
                        app_name = self._query().get("app", [""])[0].strip()[:120]
                        if not app_name:
                            raise ValueError("missing app name")
                        key = hashlib.sha1(app_name.casefold().encode("utf-8", "ignore")).hexdigest()
                        file_path = outer.data_dir / "custom-icons" / f"{key}.png"
                        body = file_path.read_bytes()
                    except (TypeError, ValueError) as exc:
                        self._error(400, str(exc))
                        return
                    except OSError:
                        self._error(404, "no custom icon")
                        return
                    except Exception as exc:
                        self._error(500, f"custom icon failed: {exc}")
                        return
                    self._send(200, body, "image/png", {"Cache-Control": "no-cache"})
                    return
                if path == "/api/app-icon":
                    try:
                        query = self._query()
                        app_name = query.get("app", [""])[0].strip()[:120]
                        if not app_name:
                            raise ValueError("missing app name")
                        exe = outer.store.latest_exe_for_app(app_name)
                        icon_path = icon_defs.icon_for(exe, outer.data_dir) if exe else None
                        if not icon_path:
                            self._error(404, "no icon available")
                            return
                        body = icon_path.read_bytes()
                    except (TypeError, ValueError) as exc:
                        self._error(400, str(exc))
                        return
                    except OSError:
                        self._error(404, "no icon available")
                        return
                    except Exception as exc:
                        self._error(500, f"icon extraction failed: {exc}")
                        return
                    self._send(200, body, "image/png", {"Cache-Control": "private, max-age=86400"})
                    return
                if path == "/api/app-day":
                    try:
                        query = self._query()
                        day = analytics.parse_day(query.get("date", [None])[0])
                        app_name = query.get("app", [""])[0].strip()[:120]
                        if not app_name:
                            raise ValueError("missing app name")
                        start = analytics.day_start(day)
                        end = min(analytics.day_end(day), time.time())
                        rows = outer.store.range_segments(start, end) if end > start else []
                        periods: list[dict[str, object]] = []
                        total = 0.0
                        raw_count = 0
                        merge_gap = 30.0
                        for row in rows:
                            if row.get("kind") != "active" or row.get("app") != app_name:
                                continue
                            s = max(start, float(row["start_ts"]))
                            e = min(end, float(row["end_ts"]))
                            if e <= s:
                                continue
                            raw_count += 1
                            total += e - s
                            if periods and s - float(periods[-1]["end"]) <= merge_gap:
                                periods[-1]["end"] = e
                                periods[-1]["seconds"] = float(periods[-1]["seconds"]) + (e - s)
                            else:
                                periods.append({"start": s, "end": e, "seconds": e - s})
                        self._json(
                            {
                                "ok": True,
                                "app": app_name,
                                "date": day.isoformat(),
                                "total_seconds": total,
                                "raw_segments": raw_count,
                                "periods": periods,
                            }
                        )
                    except (TypeError, ValueError) as exc:
                        self._error(400, f"invalid app-day query: {exc}")
                    except Exception as exc:
                        self._error(500, f"app-day query failed: {exc}")
                    return
                if path == "/api/summary":
                    try:
                        query = self._query()
                        period = "month" if query.get("period", ["week"])[0] == "month" else "week"
                        anchor = analytics.parse_day(query.get("day", [None])[0])
                        payload = summary_mod.build_summary(
                            outer.store,
                            period=period,
                            anchor=anchor,
                            category_overrides=outer.config.app_categories,
                            goals=outer.config.goals,
                            display_names=outer.config.app_display_names,
                        )
                        payload["notes"] = outer.reports.get(payload["key"])
                        self._json({"ok": True, "summary": payload})
                    except Exception as exc:
                        self._error(500, f"summary failed: {exc}")
                    return

                if path == "/api/backup.json":
                    try:
                        doc = outer.build_backup_doc()
                        body = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
                        self._send(
                            200,
                            body,
                            "application/json; charset=utf-8",
                            {
                                "Content-Disposition": f'attachment; filename="nookhour-backup-{date.today().isoformat()}.json"'
                            },
                        )
                    except Exception as exc:
                        self._error(500, f"backup failed: {exc}")
                    return
                if path == "/api/backup.sqlite":
                    try:
                        tmp = tempfile.NamedTemporaryFile(
                            prefix="nookhour-backup-", suffix=".db", dir=outer.data_dir, delete=False
                        )
                        tmp.close()
                        try:
                            outer.store.backup_to(tmp.name)
                            body = Path(tmp.name).read_bytes()
                        finally:
                            try:
                                os.unlink(tmp.name)
                            except OSError:
                                pass
                        self._send(
                            200,
                            body,
                            "application/octet-stream",
                            {
                                "Content-Disposition": f'attachment; filename="nookhour-{date.today().isoformat()}.db"'
                            },
                        )
                    except Exception as exc:
                        self._error(500, f"sqlite backup failed: {exc}")
                    return
                if path == "/api/export.csv":
                    try:
                        query = self._query()
                        period = query.get("period", ["week"])[0]
                        day = analytics.parse_day(query.get("day", [None])[0])
                        start_ts: float | None = None
                        end_ts: float | None = None
                        if period == "today":
                            start_ts = analytics.day_start(day)
                            end_ts = min(analytics.day_end(day), time.time())
                        elif period == "week":
                            wstart = analytics.week_start(day)
                            start_ts = analytics.day_start(wstart)
                            end_ts = min(analytics.day_end(wstart), time.time())
                        csv_text = outer.store.export_csv(start_ts, end_ts)
                        body = ("\ufeff" + csv_text).encode("utf-8")
                        suffix = day.isoformat()
                        self._send(
                            200,
                            body,
                            "text/csv; charset=utf-8",
                            {"Content-Disposition": f'attachment; filename="nookhour-{suffix}.csv"'},
                        )
                    except Exception as exc:
                        self._error(500, f"export failed: {exc}")
                    return
                self._error(404, "not found")

            def _serve_file(self, name: str) -> None:
                file_path = outer.web_dir / name
                try:
                    body = file_path.read_bytes()
                except OSError:
                    self._error(404, "not found")
                    return
                mime = mimetypes.guess_type(file_path.name)[0] or "application/octet-stream"
                if file_path.suffix == ".js":
                    mime = "text/javascript"
                if file_path.suffix == ".svg":
                    mime = "image/svg+xml"
                self._send(200, body, f"{mime}; charset=utf-8")

            # ------------------------------------------------------------ POST
            def do_POST(self) -> None:
                if not self._authorized():
                    return
                path = urllib.parse.urlparse(self.path).path
                if path == "/api/background":
                    max_length = 12 * 1024 * 1024
                elif path == "/api/boot-animation":
                    max_length = 40 * 1024 * 1024
                elif path == "/api/boot-sound":
                    max_length = 12 * 1024 * 1024
                elif path == "/api/restore" or path == "/api/merge":
                    max_length = 64 * 1024 * 1024
                else:
                    max_length = 256 * 1024
                length_header = self.headers.get("Content-Length", "0")
                try:
                    length = min(int(length_header), max_length)
                except ValueError:
                    self._error(400, "bad content length")
                    return
                raw = self.rfile.read(length) if length else b"{}"
                try:
                    data = json.loads(raw.decode("utf-8") or "{}")
                except (UnicodeDecodeError, json.JSONDecodeError):
                    self._error(400, "invalid JSON")
                    return

                if path == "/api/track":
                    action = data.get("action")
                    if action == "pause":
                        outer.tracker.pause()
                    elif action == "resume":
                        outer.tracker.resume()
                    elif action == "pause_for":
                        try:
                            minutes = int(data.get("minutes", 15))
                        except (TypeError, ValueError):
                            self._error(400, "invalid minutes")
                            return
                        outer.tracker.pause_for(minutes * 60)
                    else:
                        self._error(400, "unknown action")
                        return
                    self._json({"ok": True, "live": outer.tracker.snapshot()})
                    return

                if path == "/api/privacy/accept":
                    outer.config.update({"privacy_onboarded": True})
                    if getattr(outer.tracker, "paused", False):
                        outer.tracker.resume()
                    self._json({"ok": True, "privacy_onboarded": True})
                    return

                if path == "/api/boot-sound":
                    action = str(data.get("action") or "save")
                    if action == "remove":
                        try:
                            (outer.data_dir / "boot-sound.wav").unlink()
                        except OSError:
                            pass
                        outer.config.update({"boot_sound_custom": "", "boot_sound_custom_name": ""})
                        self._json({"ok": True, "boot_sound_media": outer.boot_sound_info(), "settings": outer.config.as_dict()})
                        return
                    raw_url = str(data.get("data") or "")
                    header, _, payload = raw_url.partition(",")
                    if not payload or ";base64" not in header or not header.lower().startswith("data:audio/wav"):
                        self._error(400, "unsupported boot sound")
                        return
                    try:
                        raw = base64.b64decode(payload, validate=True)
                    except Exception:
                        self._error(400, "invalid boot sound data")
                        return
                    if len(raw) > 8 * 1024 * 1024:
                        self._error(413, "boot sound is too large")
                        return
                    target = outer.data_dir / "boot-sound.wav"
                    try:
                        tmp = outer.data_dir / "boot-sound.tmp"
                        tmp.write_bytes(raw)
                        os.replace(tmp, target)
                    except OSError as exc:
                        self._error(500, f"cannot save boot sound: {exc}")
                        return
                    name = Path(str(data.get("name") or "custom.wav")).name[:120]
                    outer.config.update({"boot_sound_custom": "wav", "boot_sound_custom_name": name})
                    self._json({"ok": True, "boot_sound_media": outer.boot_sound_info(), "settings": outer.config.as_dict()})
                    return

                if path == "/api/boot-animation":
                    action = str(data.get("action") or "save")
                    if action == "remove":
                        for old in outer.data_dir.glob("boot-custom.*"):
                            try:
                                old.unlink()
                            except OSError:
                                pass
                        outer.config.update({"boot_custom": "", "boot_custom_name": "", "boot_style": "classic"})
                        self._json({"ok": True, "boot_media": outer.boot_media_info(), "settings": outer.config.as_dict()})
                        return
                    raw_url = str(data.get("data") or "")
                    header, _, payload = raw_url.partition(",")
                    mime = str(data.get("type") or "").strip().lower()
                    if not mime and header.startswith("data:"):
                        mime = header[5:].split(";", 1)[0].strip().lower()
                    types = {
                        "image/gif": "gif",
                        "image/png": "png",
                        "image/jpeg": "jpg",
                        "image/jpg": "jpg",
                        "image/webp": "webp",
                        "image/apng": "apng",
                        "video/mp4": "mp4",
                        "video/webm": "webm",
                    }
                    ext = types.get(mime)
                    if not payload or ";base64" not in header or not ext:
                        self._error(400, "unsupported boot animation")
                        return
                    try:
                        raw = base64.b64decode(payload, validate=True)
                    except Exception:
                        self._error(400, "invalid boot animation data")
                        return
                    if len(raw) > 25 * 1024 * 1024:
                        self._error(413, "boot animation is too large")
                        return
                    target = outer.data_dir / f"boot-custom.{ext}"
                    try:
                        tmp = outer.data_dir / "boot-custom.tmp"
                        tmp.write_bytes(raw)
                        os.replace(tmp, target)
                        for old in outer.data_dir.glob("boot-custom.*"):
                            if old != target:
                                try:
                                    old.unlink()
                                except OSError:
                                    pass
                    except OSError as exc:
                        self._error(500, f"cannot save boot animation: {exc}")
                        return
                    name = Path(str(data.get("name") or f"custom.{ext}")).name[:120]
                    outer.config.update({"boot_custom": ext, "boot_custom_name": name})
                    self._json({"ok": True, "boot_media": outer.boot_media_info(), "settings": outer.config.as_dict()})
                    return

                if path == "/api/save-file":
                    filename = str(data.get("filename") or "nookhour-export.md").strip()[:180]
                    content = data.get("content")
                    if not filename or not isinstance(content, str):
                        self._error(400, "invalid export file")
                        return
                    if len(content) > 2_000_000:
                        self._error(413, "export file is too large")
                        return
                    if not outer.on_save_file:
                        self._json({"ok": False, "fallback": True})
                        return
                    try:
                        saved_path = outer.on_save_file(filename, content)
                    except Exception as exc:
                        self._error(500, f"save failed: {exc}")
                        return
                    if not saved_path:
                        self._json({"ok": False, "canceled": True})
                        return
                    self._json({"ok": True, "path": saved_path})
                    return

                if path == "/api/save-backup":
                    kind = data.get("kind")
                    if kind not in ("json", "sqlite", "csv"):
                        self._error(400, "invalid backup kind")
                        return
                    if not outer.on_save_binary:
                        self._json({"ok": False, "fallback": True})
                        return
                    today = date.today().isoformat()
                    try:
                        if kind == "json":
                            filename = f"nookhour-backup-{today}.json"
                            payload = json.dumps(outer.build_backup_doc(), ensure_ascii=False, separators=(",", ":"))
                            body = payload.encode("utf-8")
                        elif kind == "sqlite":
                            filename = f"nookhour-{today}.db"
                            tmp = tempfile.NamedTemporaryFile(
                                prefix="nookhour-backup-", suffix=".db", dir=outer.data_dir, delete=False
                            )
                            tmp.close()
                            try:
                                outer.store.backup_to(tmp.name)
                                body = Path(tmp.name).read_bytes()
                            finally:
                                try:
                                    os.unlink(tmp.name)
                                except OSError:
                                    pass
                        else:
                            query = self._query()
                            period = query.get("period", ["week"])[0]
                            target_day = analytics.parse_day(query.get("day", [None])[0])
                            start_ts: float | None = None
                            end_ts: float | None = None
                            if period == "today":
                                start_ts = analytics.day_start(target_day)
                                end_ts = min(analytics.day_end(target_day), time.time())
                            elif period == "week":
                                wstart = analytics.week_start(target_day)
                                start_ts = analytics.day_start(wstart)
                                end_ts = min(analytics.day_end(wstart), time.time())
                            filename = f"nookhour-{target_day.isoformat()}.csv"
                            body = ("\ufeff" + outer.store.export_csv(start_ts, end_ts)).encode("utf-8")
                    except Exception as exc:
                        self._error(500, f"backup build failed: {exc}")
                        return
                    try:
                        saved = outer.on_save_binary(filename, body)
                    except Exception as exc:
                        self._error(500, f"save backup failed: {exc}")
                        return
                    if not saved:
                        self._json({"ok": False, "canceled": True})
                        return
                    self._json({"ok": True, "path": saved})
                    return

                if path == "/api/summary-notes":
                    period = "month" if data.get("period") == "month" else "week"
                    anchor = analytics.parse_day(str(data.get("day") or ""))
                    key = summary_mod.period_key(period, anchor)
                    notes = outer.reports.save(key, data.get("notes") or {})
                    self._json({"ok": True, "key": key, "notes": notes})
                    return

                if path == "/api/clear-data":
                    if data.get("confirm") is not True:
                        self._error(400, "confirmation required")
                        return
                    was_paused = bool(getattr(outer.tracker, "paused", False))
                    if not was_paused:
                        outer.tracker.pause()
                    try:
                        removed = outer.store.clear_segments()
                        outer.reports.clear()
                    finally:
                        if not was_paused:
                            outer.tracker.resume()
                    self._json({"ok": True, "removed": removed})
                    return

                if path == "/api/delete-app-usage":
                    try:
                        app_name = str(data.get("app") or "").strip()[:120]
                        if not app_name:
                            raise ValueError("missing app name")
                        day = analytics.parse_day(str(data.get("day") or "") or None)
                        period = "week" if str(data.get("period") or "") == "week" else "day"
                        if period == "week":
                            first_day = analytics.week_start(day)
                            last_day = first_day + timedelta(days=7)
                        else:
                            first_day = day
                            last_day = day + timedelta(days=1)
                        result = outer.store.delete_app_range(
                            app_name,
                            analytics.day_start(first_day),
                            analytics.day_end(last_day),
                        )
                    except (TypeError, ValueError) as exc:
                        self._error(400, str(exc))
                        return
                    except Exception as exc:
                        self._error(500, f"delete app usage failed: {exc}")
                        return
                    rollups.rebuild_dirty(outer.store)
                    self._json({"ok": True, **result})
                    return

                if path == "/api/segment":
                    try:
                        segment_id = int(data.get("id"))
                        action = data.get("action")
                        before_rows: list[dict[str, Any]] = []
                        created_ids: list[int] = []
                        if action not in {"split", "delete", "away", "merge"}:
                            self._error(400, "unknown segment action")
                            return
                        before_rows = [row for row in [outer.store.get_segment(segment_id)] if row]
                        if action == "merge":
                            direction = str(data.get("direction", ""))
                            neighbor = outer.store.adjacent_segment(segment_id, direction)
                            if neighbor:
                                before_rows.append(neighbor)
                        if action == "split":
                            new_id = outer.store.split_segment(segment_id, float(data.get("at")))
                            created_ids = [new_id]
                            result = {"ok": True, "new_id": new_id}
                        elif action == "delete":
                            outer.store.delete_segment(segment_id)
                            result = {"ok": True}
                        elif action == "away":
                            outer.store.mark_segment_away(segment_id)
                            result = {"ok": True}
                        else:
                            merged = outer.store.merge_segment(segment_id, str(data.get("direction", "")))
                            result = {"ok": True, "segment": merged}
                        token = uuid.uuid4().hex
                        undo_limit = max(3, min(32, int(getattr(outer.config, "undo_steps", UNDO_LIMIT))))
                        with outer._undo_lock:
                            outer._undo_stack.append({
                                "token": token,
                                "action": action,
                                "before": before_rows,
                                "created": created_ids,
                            })
                            if len(outer._undo_stack) > undo_limit:
                                del outer._undo_stack[:len(outer._undo_stack) - undo_limit]
                            undo_count = len(outer._undo_stack)
                        result["undo_token"] = token
                        result["undo_count"] = undo_count
                    except (TypeError, ValueError) as exc:
                        self._error(400, str(exc))
                        return
                    except Exception as exc:
                        self._error(500, f"segment edit failed: {exc}")
                        return
                    rollups.rebuild_dirty(outer.store)
                    self._json(result)
                    return

                if path == "/api/undo":
                    token = str(data.get("token") or "")
                    with outer._undo_lock:
                        if not outer._undo_stack:
                            self._error(410, "nothing to undo")
                            return
                        undo = outer._undo_stack[-1]
                        if token and token != undo.get("token"):
                            self._error(410, "undo no longer available")
                            return
                        outer._undo_stack.pop()
                        next_token = outer._undo_stack[-1]["token"] if outer._undo_stack else ""
                        remaining = len(outer._undo_stack)
                    try:
                        outer.store.apply_undo(undo["before"], undo["created"])
                    except Exception as exc:
                        self._error(500, f"undo failed: {exc}")
                        return
                    rollups.rebuild_dirty(outer.store)
                    self._json({
                        "ok": True,
                        "action": undo["action"],
                        "next_token": next_token,
                        "remaining": remaining,
                    })
                    return

                if path == "/api/manual":
                    try:
                        start = datetime.fromisoformat(str(data.get("start"))).timestamp()
                        end = datetime.fromisoformat(str(data.get("end"))).timestamp()
                        if end > time.time() + 300:
                            raise ValueError("end time cannot be in the future")
                        new_id = outer.store.add_manual_segment(
                            start, end, str(data.get("app") or ""), str(data.get("note") or "")
                        )
                    except (TypeError, ValueError) as exc:
                        self._error(400, str(exc))
                        return
                    except Exception as exc:
                        self._error(500, f"manual entry failed: {exc}")
                        return
                    rollups.rebuild_dirty(outer.store)
                    self._json({"ok": True, "id": new_id})
                    return

                if path == "/api/merge":
                    doc = data.get("backup")
                    if not isinstance(doc, dict) or doc.get("app") not in {"timetrace", "timenook", "nookhour"}:
                        self._error(400, "不是有效的时隅备份文件")
                        return
                    segments = doc.get("segments")
                    if not isinstance(segments, list):
                        self._error(400, "备份中没有使用记录")
                        return
                    was_paused = bool(getattr(outer.tracker, "paused", False))
                    if not was_paused:
                        outer.tracker.pause()
                    try:
                        stamp = time.strftime("%Y%m%d-%H%M%S")
                        outer.store.backup_to(outer.backups_dir / f"before-merge-{stamp}.db")
                        inserted = outer.store.merge_segments(segments)
                        rollups.backfill_all(outer.store)
                    finally:
                        if not was_paused:
                            outer.tracker.resume()
                    self._json({"ok": True, "inserted": inserted})
                    return

                if path == "/api/repair":
                    try:
                        result = outer.store.repair()
                    except Exception as exc:
                        self._error(500, f"repair failed: {exc}")
                        return
                    self._json({"ok": True, **result})
                    return

                if path == "/api/restore":
                    if data.get("confirm") is not True:
                        self._error(400, "confirmation required")
                        return
                    doc = data.get("backup")
                    if not isinstance(doc, dict) or doc.get("app") not in {"timetrace", "timenook", "nookhour"}:
                        self._error(400, "不是有效的时隅备份文件")
                        return
                    segments = doc.get("segments")
                    if not isinstance(segments, list):
                        self._error(400, "备份中没有使用记录")
                        return
                    was_paused = bool(getattr(outer.tracker, "paused", False))
                    if not was_paused:
                        outer.tracker.pause()
                    try:
                        stamp = time.strftime("%Y%m%d-%H%M%S")
                        outer.store.backup_to(outer.backups_dir / f"before-restore-{stamp}.db")
                        imported = outer.store.replace_segments(segments)
                        rollups.backfill_all(outer.store)
                        settings = doc.get("settings")
                        if isinstance(settings, dict):
                            outer.config.update(settings)
                        mappings = doc.get("app_identity")
                        if isinstance(mappings, list):
                            for mapping in mappings:
                                if not isinstance(mapping, dict):
                                    continue
                                try:
                                    outer.store.set_identity_mapping(
                                        str(mapping.get("kind") or ""),
                                        str(mapping.get("value") or ""),
                                        str(mapping.get("app_id") or ""),
                                        str(mapping.get("display_name") or ""),
                                    )
                                except (TypeError, ValueError):
                                    pass
                            outer.tracker.identity.reload()
                        summaries = doc.get("summaries")
                        if isinstance(summaries, dict):
                            outer.reports.replace(summaries)
                        bg = doc.get("background_jpg_base64")
                        if isinstance(bg, str) and bg:
                            try:
                                (outer.data_dir / "background.jpg").write_bytes(base64.b64decode(bg))
                            except Exception:
                                pass
                    finally:
                        if not was_paused:
                            outer.tracker.resume()
                    self._json({"ok": True, "imported": imported})
                    return

                if path == "/api/app-color":
                    app = str(data.get("app") or "").strip()[:120]
                    if not app:
                        self._error(400, "missing app name")
                        return
                    colors = outer.config.app_colors
                    color = data.get("color")
                    if color in (None, ""):
                        colors.pop(app, None)
                    else:
                        color = str(color).strip().lower()
                        if not re.fullmatch(r"#[0-9a-f]{6}", color):
                            self._error(400, "invalid color")
                            return
                        colors[app] = color
                    outer.config.update({"app_colors": colors})
                    self._json({"ok": True, "app": app, "app_colors": outer.config.app_colors})
                    return

                if path == "/api/app-custom-icon":
                    try:
                        app_name = str(data.get("app") or "").strip()[:120]
                        image_data = data.get("image")
                        if not app_name or not isinstance(image_data, str) or ";base64," not in image_data:
                            raise ValueError("invalid custom icon")
                        raw = base64.b64decode(image_data.split(";base64,", 1)[1], validate=True)
                        if len(raw) > 5 * 1024 * 1024:
                            raise ValueError("icon image is too large")
                        from PIL import Image, ImageOps
                        image = ImageOps.exif_transpose(Image.open(io.BytesIO(raw))).convert("RGBA")
                        image.thumbnail((128, 128), Image.Resampling.LANCZOS)
                        canvas = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
                        canvas.alpha_composite(image, ((128 - image.width) // 2, (128 - image.height) // 2))
                        key = hashlib.sha1(app_name.casefold().encode("utf-8", "ignore")).hexdigest()
                        folder = outer.data_dir / "custom-icons"
                        folder.mkdir(parents=True, exist_ok=True)
                        destination = folder / f"{key}.png"
                        temporary = destination.with_suffix(".tmp")
                        canvas.save(temporary, "PNG", optimize=True)
                        os.replace(temporary, destination)
                        styles = outer.config.app_icon_styles
                        styles[app_name] = "custom"
                        outer.config.update({"app_icon_styles": styles})
                    except (TypeError, ValueError) as exc:
                        self._error(400, str(exc))
                        return
                    except Exception as exc:
                        self._error(500, f"custom icon failed: {exc}")
                        return
                    self._json({"ok": True, "app": app_name, "app_icon_styles": outer.config.app_icon_styles})
                    return

                if path == "/api/app-icon-style":
                    app = str(data.get("app") or "").strip()[:120]
                    if not app:
                        self._error(400, "missing app name")
                        return
                    styles = outer.config.app_icon_styles
                    style = str(data.get("style") or "").strip().lower()
                    if style in ("", "auto", "default"):
                        styles.pop(app, None)
                    elif style in {"simple", "native"}:
                        styles[app] = style
                    else:
                        self._error(400, "invalid icon style")
                        return
                    outer.config.update({"app_icon_styles": styles})
                    self._json({"ok": True, "app": app, "app_icon_styles": outer.config.app_icon_styles})
                    return

                if path == "/api/app-category":
                    app = str(data.get("app") or "").strip()[:120]
                    if not app:
                        self._error(400, "missing app name")
                        return
                    overrides = outer.config.app_categories
                    category = data.get("category")
                    if category in (None, "", "default"):
                        overrides.pop(app, None)
                    elif category in category_defs.CATEGORY_KEYS:
                        overrides[app] = str(category)
                    else:
                        self._error(400, "invalid category")
                        return
                    outer.config.update({"app_categories": overrides})
                    self._json({"ok": True, "app": app, "app_categories": outer.config.app_categories})
                    return

                if path == "/api/app-identity":
                    if not outer.on_identity_change:
                        self._error(501, "identity mapping unsupported")
                        return
                    if not bool(outer.on_identity_change(data)):
                        self._error(400, "invalid identity mapping")
                        return
                    self._json(
                        {
                            "ok": True,
                            "mappings": outer.store.identity_mappings(),
                        }
                    )
                    return
                if path == "/api/app-name":
                    app = str(data.get("app") or "").strip()[:120]
                    app_id = str(data.get("app_id") or "").strip()[:200]
                    if not app and not app_id:
                        self._error(400, "missing app name")
                        return
                    display = str(data.get("name") or "").strip()[:60]
                    if app_id:
                        # B 方案：改名只写 app_id -> 显示名 的映射，历史段一行不动。
                        mapping = outer.config.app_display_names
                        previous = mapping.get(app_id, "")
                        if display:
                            mapping[app_id] = display
                        else:
                            mapping.pop(app_id, None)
                        if app and display and display != app:
                            _merge_app_settings(outer.config, [app], display)
                        elif app and not display and previous:
                            _merge_app_settings(outer.config, [previous], app)
                        outer.config.update({"app_display_names": mapping})
                        names = outer.config.app_names
                        if app:
                            if display:
                                names[app] = display
                            else:
                                names.pop(app, None)
                        outer.config.update({"app_names": names})
                        self._json(
                            {
                                "ok": True,
                                "app": app,
                                "app_id": app_id,
                                "app_names": outer.config.app_names,
                                "app_display_names": outer.config.app_display_names,
                            }
                        )
                        return
                    names = outer.config.app_names
                    if display:
                        names[app] = display
                    else:
                        names.pop(app, None)
                    outer.config.update({"app_names": names})
                    self._json({"ok": True, "app": app, "app_names": outer.config.app_names})
                    return

                if path == "/api/app-merge":
                    if data.get("confirm") is not True:
                        self._error(400, "confirmation required")
                        return
                    target = str(data.get("target") or "").strip()[:120]
                    raw_sources = data.get("sources")
                    if not target or not isinstance(raw_sources, list):
                        self._error(400, "target and sources required")
                        return
                    sources = sorted(
                        {
                            str(item or "").strip()[:120]
                            for item in raw_sources
                            if str(item or "").strip()
                        }
                        - {target}
                    )[:50]
                    if not sources:
                        self._error(400, "no sources to merge")
                        return
                    was_paused = bool(getattr(outer.tracker, "paused", False))
                    if not was_paused:
                        outer.tracker.pause()
                    try:
                        stamp = time.strftime("%Y%m%d-%H%M%S")
                        outer.store.backup_to(
                            outer.backups_dir / f"before-app-merge-{stamp}.db"
                        )
                        stats = outer.store.merge_apps(target, sources)
                        source_app_ids = [
                            str(item or "").strip()[:200]
                            for item in (data.get("source_app_ids") or [])
                            if str(item or "").strip()
                        ]
                        target_app_id = str(data.get("target_app_id") or "").strip()[:200]
                        if target_app_id:
                            # 遗留的（没有 app_id 的）同名记录一并并入目标应用
                            stats["adopted"] = outer.store.adopt_app_id(target, target_app_id)
                        if target_app_id and source_app_ids:
                            # 按稳定 app_id 合并：把两个应用真正并成一条统计。
                            stats["app_ids"] = outer.store.merge_app_ids(
                                target_app_id, source_app_ids, target
                            )
                            mapping = outer.config.app_display_names
                            for source_id in source_app_ids:
                                mapping.pop(source_id, None)
                            mapping[target_app_id] = target
                            outer.config.update({"app_display_names": mapping})
                        _merge_app_settings(outer.config, sources, target)
                        rollups.backfill_all(outer.store)
                    except Exception as exc:
                        self._error(500, f"merge failed: {exc}")
                        return
                    finally:
                        if not was_paused:
                            outer.tracker.resume()
                    self._json(
                        {"ok": True, "target": target, "sources": sources, **stats}
                    )
                    return

                if path == "/api/app-delete-records":
                    if data.get("confirm") is not True:
                        self._error(400, "confirmation required")
                        return
                    raw_apps = data.get("apps")
                    if not isinstance(raw_apps, list):
                        self._error(400, "apps required")
                        return
                    apps = sorted(
                        {
                            str(item or "").strip()[:120]
                            for item in raw_apps
                            if str(item or "").strip()
                        }
                    )[:50]
                    raw_app_ids = data.get("app_ids")
                    app_ids = (
                        sorted(
                            {
                                str(item or "").strip()[:200]
                                for item in raw_app_ids
                                if str(item or "").strip()
                            }
                        )[:50]
                        if isinstance(raw_app_ids, list)
                        else []
                    )
                    if not apps and not app_ids:
                        self._error(400, "no apps selected")
                        return
                    was_paused = bool(getattr(outer.tracker, "paused", False))
                    if not was_paused:
                        outer.tracker.pause()
                    try:
                        stamp = time.strftime("%Y%m%d-%H%M%S")
                        outer.store.backup_to(
                            outer.backups_dir / f"before-app-delete-{stamp}.db"
                        )
                        removed = outer.store.delete_app_records(apps, app_ids)
                        rollups.backfill_all(outer.store)
                    except Exception as exc:
                        self._error(500, f"delete failed: {exc}")
                        return
                    finally:
                        if not was_paused:
                            outer.tracker.resume()
                    self._json(
                        {"ok": True, "apps": apps, "app_ids": app_ids, "removed": removed}
                    )
                    return

                if path == "/api/settings":
                    values = {
                        key: data[key]
                        for key in (
                            "sample_seconds",
                            "idle_seconds",
                            "fullscreen_idle_exempt",
                            "retention_days",
                            "panel_opacity",
                            "chrome_opacity",
                            "background_veil",
                            "panel_blur",
                            "theme_color",
                            "theme_mode",
                            "theme_gradient",
                            "ignored_apps",
                            "title_keywords",
                            "title_filter_mode",
                            "privacy_onboarded",
                            "app_colors",
                            "app_categories",
                            "app_names",
                            "boot_animation",
                            "boot_style",
                            "boot_sound",
                            "language",
                            "app_icon_style",
                            "font_scale",
                            "font_scale_small",
                            "font_scale_body",
                            "font_scale_large",
                            "close_behavior",
                            "shortcuts",
                            "undo_steps",
                            "motion_follow_system",
                            "motion_entrance",
                            "motion_boot",
                            "motion_charts",
                            "goals",
                            "notify_daily",
                            "notify_daily_time",
                            "notify_weekly",
                            "notify_weekly_day",
                            "notify_weekly_time",
                            "notify_goals",
                            "night_panel_tone",
                            "diagnostics_enabled",
                            "diagnostics_full_title",
                            "low_memory_mode",
                        )
                        if key in data
                    }
                    old_language = outer.config.language
                    updated = outer.config.update(values)
                    if outer.on_settings_changed:
                        try:
                            outer.on_settings_changed()
                        except Exception:
                            pass
                    with outer._undo_lock:
                        undo_limit = max(3, min(32, int(updated.get("undo_steps", 10))))
                        if len(outer._undo_stack) > undo_limit:
                            del outer._undo_stack[:len(outer._undo_stack) - undo_limit]
                    if hasattr(outer.tracker, "apply_settings"):
                        outer.tracker.apply_settings()
                    if updated.get("language") != old_language and outer.on_language_changed:
                        try:
                            outer.on_language_changed()
                        except Exception:
                            pass
                    self._json({"ok": True, "settings": updated})
                    return

                if path == "/api/autostart":
                    enabled = bool(data.get("enabled"))
                    try:
                        autostart.set_enabled(enabled)
                    except OSError as exc:
                        self._error(500, f"cannot update auto-start: {exc}")
                        return
                    self._json({"ok": True, "autostart": autostart.status()})
                    return
                if path == "/api/autostart-repair":
                    try:
                        changed = autostart.repair_if_stale()
                    except OSError as exc:
                        self._error(500, f"cannot repair auto-start: {exc}")
                        return
                    self._json({"ok": True, "changed": changed, "autostart": autostart.status()})
                    return
                if path == "/api/backup-now":
                    try:
                        target = outer.backups_dir / f"timetrace-{time.strftime('%Y%m%d-%H%M%S')}.db"
                        outer.store.backup_to(target)
                        try:
                            outer.store.ensure_daily_backup(outer.backups_dir)
                        except Exception:
                            pass
                        self._json({"ok": True, "path": str(target), "storage": outer.store.storage_info(outer.backups_dir)})
                    except Exception as exc:
                        self._error(500, f"backup failed: {exc}")
                    return
                if path == "/api/window-move":
                    if not outer.on_window_move:
                        self._json({"ok": False, "supported": False})
                        return
                    phase = str(data.get("phase") or "")
                    if phase not in {"start", "move", "end"}:
                        self._error(400, "invalid move request")
                        return
                    try:
                        result = bool(outer.on_window_move(
                            phase, int(data.get("x") or 0), int(data.get("y") or 0)
                        ))
                    except Exception as exc:
                        self._error(500, f"window move failed: {exc}")
                        return
                    self._json({"ok": result, "supported": True})
                    return
                if path == "/api/window-resize":
                    if not outer.on_window_resize:
                        self._json({"ok": False, "supported": False})
                        return
                    edge = str(data.get("edge") or "")
                    phase = str(data.get("phase") or "")
                    if edge not in {"n", "s", "e", "w", "ne", "nw", "se", "sw"} or phase not in {"start", "move", "end"}:
                        self._error(400, "invalid resize request")
                        return
                    try:
                        result = bool(outer.on_window_resize(
                            edge, phase, int(data.get("x") or 0), int(data.get("y") or 0)
                        ))
                    except Exception as exc:
                        self._error(500, f"window resize failed: {exc}")
                        return
                    self._json({"ok": result, "supported": True})
                    return
                if path == "/api/window-action":
                    if not outer.on_window_action:
                        self._json({"ok": False, "supported": False})
                        return
                    action = str(data.get("action") or "")
                    if action not in {"minimize", "maximize", "close", "drag", "menu"}:
                        self._error(400, "unknown window action")
                        return
                    try:
                        result = bool(outer.on_window_action(action))
                    except Exception as exc:
                        self._error(500, f"window action failed: {exc}")
                        return
                    self._json({"ok": result, "supported": True})
                    return
                if path == "/api/notify-test":
                    if not outer.on_notify_test:
                        self._json({"ok": False, "supported": False})
                        return
                    try:
                        sent = bool(outer.on_notify_test())
                    except Exception as exc:
                        self._error(500, f"notify test failed: {exc}")
                        return
                    self._json({"ok": sent, "supported": True})
                    return
                if path == "/api/open-backups":
                    try:
                        outer.backups_dir.mkdir(parents=True, exist_ok=True)
                        os.startfile(str(outer.backups_dir))
                        self._json({"ok": True, "path": str(outer.backups_dir)})
                    except OSError as exc:
                        self._error(500, f"cannot open backups: {exc}")
                    return

                if path == "/api/background":
                    target = outer.data_dir / "background.jpg"
                    if data.get("action") == "remove":
                        try:
                            target.unlink(missing_ok=True)
                            (outer.data_dir / "background-low.webp").unlink(missing_ok=True)
                        except OSError as exc:
                            self._error(500, f"cannot remove background: {exc}")
                            return
                        self._json({"ok": True, "background": outer.background_info()})
                        return
                    image_data = data.get("image")
                    if not isinstance(image_data, str) or ";base64," not in image_data:
                        self._error(400, "invalid image")
                        return
                    try:
                        raw_image = base64.b64decode(image_data.split(";base64,", 1)[1], validate=True)
                    except (ValueError, TypeError):
                        self._error(400, "invalid image encoding")
                        return
                    if len(raw_image) > 11 * 1024 * 1024:
                        self._error(413, "image is too large")
                        return
                    try:
                        from PIL import Image, ImageOps

                        image = Image.open(io.BytesIO(raw_image))
                        image.load()
                        image = ImageOps.exif_transpose(image)
                        if max(image.size) > 4096:
                            image.thumbnail((4096, 4096), Image.LANCZOS)
                        if image.mode != "RGB":
                            canvas = Image.new("RGB", image.size, (247, 244, 235))
                            if image.mode in ("RGBA", "LA"):
                                canvas.paste(image, mask=image.getchannel("A"))
                            else:
                                canvas.paste(image.convert("RGB"))
                            image = canvas
                        tmp = outer.data_dir / "background.tmp"
                        image.save(tmp, "JPEG", quality=88, optimize=True, progressive=True)
                        os.replace(tmp, target)
                        (outer.data_dir / "background-low.webp").unlink(missing_ok=True)
                    except Exception as exc:
                        self._error(400, f"cannot read image: {exc}")
                        return
                    self._json({"ok": True, "background": outer.background_info()})
                    return

                if path == "/api/focus":
                    if outer.on_focus:
                        try:
                            outer.on_focus()
                        except Exception as exc:
                            self._error(500, f"cannot focus window: {exc}")
                            return
                    self._json({"ok": True, "desktop": bool(outer.on_focus)})
                    return

                if path == "/api/open-data":
                    try:
                        os.startfile(str(outer.data_dir))  # type: ignore[attr-defined]
                    except OSError as exc:
                        self._error(500, f"cannot open folder: {exc}")
                        return
                    self._json({"ok": True})
                    return

                if path == "/api/window-metrics":
                    if not outer.on_window_metrics:
                        self._json({"ok": True, "native": False})
                        return
                    try:
                        ok = bool(outer.on_window_metrics(data))
                    except Exception as exc:
                        self._error(400, f"invalid window metrics: {exc}")
                        return
                    self._json(
                        {
                            "ok": True,
                            "native": ok,
                            "hover": int(outer.on_native_hover())
                            if outer.on_native_hover
                            else 0,
                        }
                    )
                    return
                if path == "/api/restart":
                    if not outer.on_restart:
                        self._error(501, "restart unsupported")
                        return
                    ok = False
                    try:
                        ok = bool(outer.on_restart())
                    except Exception as exc:
                        self._error(500, f"restart failed: {exc}")
                        return
                    self._json({"ok": ok})
                    return
                if path == "/api/quit":
                    self._json({"ok": True, "message": "Nookhour is stopping"})
                    try:
                        if outer.on_quit:
                            threading.Thread(target=outer.on_quit, daemon=True).start()
                    except Exception:
                        pass
                    return

                self._error(404, "not found")

        class QuietHTTPServer(ThreadingHTTPServer):
            """Suppress tracebacks for vanished clients (a closed window or tab
            aborts in-flight connections, which is normal, not an error)."""

            # 面板启动时会并发请求 dashboard / calendar / review / trend，
            # 默认 backlog 只有 5，Windows 下超出会直接 ECONNREFUSED，
            # 前端就会显示“趋势数据读取失败”。这里给足排队空间。
            request_queue_size = 128

            def handle_error(self, request: Any, client_address: Any) -> None:
                cls, _exc = sys.exc_info()[:2]
                if cls is not None and issubclass(cls, (ConnectionError, TimeoutError)):
                    return
                super().handle_error(request, client_address)

        self._httpd = QuietHTTPServer((host, port), Handler)
        self._httpd.daemon_threads = True
        self.port = int(self._httpd.server_address[1])
        self.host = host

    def boot_sound_info(self) -> dict[str, Any]:
        path = self.data_dir / "boot-sound.wav"
        try:
            stat = path.stat()
        except OSError:
            return {"url": None, "name": ""}
        stamp = int(stat.st_mtime_ns)
        return {
            "url": f"/api/boot-sound?v={stamp}",
            "name": str(getattr(self.config, "boot_sound_custom_name", "") or ""),
        }

    def boot_media_info(self) -> dict[str, Any]:
        ext = str(getattr(self.config, "boot_custom", "") or "")
        if not ext:
            return {"url": None, "kind": None, "ext": "", "name": ""}
        path = self.data_dir / f"boot-custom.{ext}"
        try:
            stat = path.stat()
        except OSError:
            return {"url": None, "kind": None, "ext": ext, "name": ""}
        stamp = int(stat.st_mtime_ns)
        kind = "video" if ext in {"mp4", "webm"} else "image"
        return {
            "url": f"/api/boot-media?v={stamp}",
            "kind": kind,
            "ext": ext,
            "name": str(getattr(self.config, "boot_custom_name", "") or ""),
        }

    def low_background(self) -> Path | None:
        """Build a small WebP copy for low-memory mode; source stays untouched."""
        source = self.data_dir / "background.jpg"
        target = self.data_dir / "background-low.webp"
        try:
            source_stat = source.stat()
        except OSError:
            return None
        try:
            if target.exists() and target.stat().st_mtime_ns >= source_stat.st_mtime_ns:
                return target
        except OSError:
            pass
        try:
            from PIL import Image, ImageOps

            with Image.open(source) as opened:
                image = ImageOps.exif_transpose(opened).convert("RGB")
                image.thumbnail((1600, 900), Image.Resampling.LANCZOS)
                tmp = target.with_suffix(".webp.tmp")
                image.save(tmp, "WEBP", quality=78, method=6)
                os.replace(tmp, target)
            return target
        except Exception:
            logging.getLogger("timetrace").exception("could not build low-memory background")
            return None

    def background_info(self) -> dict[str, Any]:
        path = self.data_dir / "background.jpg"
        try:
            stat = path.stat()
        except OSError:
            return {"url": None, "low_url": None, "updated": 0}
        stamp = int(stat.st_mtime_ns)
        return {
            "url": f"/api/background?v={stamp}",
            "low_url": f"/api/background?low=1&v={stamp}",
            "updated": stamp,
        }

    def build_backup_doc(self) -> dict[str, Any]:
        background = None
        bg_path = self.data_dir / "background.jpg"
        if bg_path.exists():
            background = base64.b64encode(bg_path.read_bytes()).decode("ascii")
        return {
            "app": "nookhour",
            "schema_version": 2,
            "exported_at": time.time(),
            "segments": self.store.export_json_data(),
            "settings": self.config.as_dict(),
            "summaries": self.reports.as_dict(),
            "app_identity": self.store.identity_mappings(),
            "background_jpg_base64": background,
        }

    def start(self) -> None:
        self._thread = threading.Thread(target=self._httpd.serve_forever, name="dashboard-http", daemon=True)
        self._thread.start()
        threading.Thread(target=self._maintenance_loop, name="data-maintenance", daemon=True).start()

    def _maintenance_loop(self) -> None:
        while not self._maintenance_stop.wait(6 * 3600):
            try:
                self.store.ensure_daily_backup(self.backups_dir)
                self.store.prune(self.config.retention_days)
                self.store.maintenance()
                rollups.ensure_recent(self.store)
            except Exception:
                pass

    def stop(self) -> None:
        self._maintenance_stop.set()
        try:
            self._httpd.shutdown()
        except Exception:
            pass
        try:
            self._httpd.server_close()
        except Exception:
            pass

    @property
    def url(self) -> str:
        return f"http://127.0.0.1:{self.port}"

