"""Foreground activity sampler and segment state machine."""
from __future__ import annotations

import logging
import re
import threading
import time
from pathlib import Path
from typing import Any

import app_catalog  # noqa: E402  (FRIENDLY_NAMES 派生自它)
from app_identity import AppIdentity
from config import Config
from store import Store
from wininfo import foreground, idle_seconds, input_desktop_name, process_name

LOG = logging.getLogger("timetrace.tracker")

# 同应用连续记录时 end 的落库间隔（秒）。低于采样频率的部分只在内存里推进，
# 到点/切段/标题变化时才写库，避免每 5 秒一次 COMMIT 的写放大。
PERSIST_INTERVAL = 30.0

# 显示名映射现在统一由 app_catalog 派生：stem -> 显示名。值不再手工维护，
# 避免与分类/识别漂移。保留该变量名是为兼容旧代码与测试。
FRIENDLY_NAMES: dict[str, str] = {
    alias.casefold(): entry.display
    for entry in app_catalog.APP_CATALOG
    for alias in entry.aliases
}

# Foreground surfaces that do not represent user work.
IGNORED_PROCESSES = {
    "lockapp",
    "logonui",
    "winlogon",
    "screensaver",
    "searchhost",
    "shellexperiencehost",
    "startmenuexperiencehost",
    "textinputhost",
    "pickerhost",
    "dwm",
    "applicationframehost",
}

TITLE_SUFFIXES = (
    " - Google Chrome",
    " - Microsoft​ Edge",
    " - Microsoft Edge",
    " - Mozilla Firefox",
    " - Visual Studio Code",
    " - Notepad++",
    " - 文件资源管理器",
    " - File Explorer",
)


def friendly_app(exe: str, title: str = "") -> str:
    name = process_name(exe)
    stem = Path(name).stem.lower() if name else ""
    if stem in {"python", "pythonw"} and any(word in title for word in ("时隅", "时迹", "Nookhour", "TimeTrace")):
        return "时隅"
    if stem in FRIENDLY_NAMES:
        return FRIENDLY_NAMES[stem]
    if stem:
        # Turn snake_case / kebab-case executable names into readable labels.
        label = re.sub(r"[_\-]+", " ", stem).strip()
        if label:
            return label[:1].upper() + label[1:48]
    # Last resort: many UWP apps expose a useful title while the process is odd.
    clean = title.split(" - ")[0].strip() if title else ""
    return clean[:48] or "未知应用"


def clean_title(title: str) -> str:
    title = (title or "").strip()
    for suffix in TITLE_SUFFIXES:
        if title.endswith(suffix):
            title = title[: -len(suffix)].strip()
            break
    return title[:240]


class Tracker:
    """Samples the foreground app and persists one row per continuous interval."""

    def __init__(self, store: Store, config: Config, diagnostics: Any | None = None):
        self.store = store
        self.config = config
        self.diagnostics = diagnostics
        self.identity = AppIdentity(store)
        self._lock = threading.RLock()
        self._stop = threading.Event()
        self._wake = threading.Event()
        self._paused = False
        self._current: dict[str, Any] | None = None
        self._last_sample_wall: float | None = None
        self._thread: threading.Thread | None = None
        self._pretend_paused = False  # used by the demo server
        self._pause_deadline: float | None = None
        self._pause_timer: threading.Timer | None = None
        self._last_active_at: float | None = None
        self._last_persist_ts: float | None = None  # 上次落库 wall time

    # ------------------------------------------------------------------ lifecycle
    def start(self) -> None:
        if self._thread and self._thread.is_alive():
            return
        self._stop.clear()
        self._thread = threading.Thread(target=self._run, name="time-sampler", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        self._wake.set()
        with self._lock:
            self._cancel_pause_timer()
            self._close_current(time.time())
            self._current = None
        if self._thread:
            self._thread.join(timeout=3)

    def _cancel_pause_timer(self) -> None:
        if self._pause_timer:
            try:
                self._pause_timer.cancel()
            except Exception:
                pass
            self._pause_timer = None
        self._pause_deadline = None

    def _timed_resume(self) -> None:
        with self._lock:
            if not self._paused or self._pause_deadline is None:
                return
        self.resume()
        LOG.info("timed pause finished")

    def pause(self) -> None:
        with self._lock:
            self._cancel_pause_timer()
            if self._paused:
                return
            self._paused = True
            self._close_current(time.time())
            self._current = None
        self._wake.set()
        LOG.info("tracking paused")

    def pause_for(self, seconds: int) -> None:
        seconds = max(60, min(24 * 3600, int(seconds)))
        with self._lock:
            self._cancel_pause_timer()
            self._paused = True
            self._close_current(time.time())
            self._current = None
            self._pause_deadline = time.time() + seconds
            timer = threading.Timer(seconds, self._timed_resume)
            timer.daemon = True
            self._pause_timer = timer
            timer.start()
        self._wake.set()
        LOG.info("tracking paused for %s seconds", seconds)

    def resume(self) -> None:
        with self._lock:
            self._cancel_pause_timer()
            if not self._paused:
                return
            self._paused = False
            self._last_sample_wall = time.time()
            self._current = None
            self._last_persist_ts = None
        self._wake.set()
        LOG.info("tracking resumed")

    @property
    def paused(self) -> bool:
        with self._lock:
            return self._paused

    def apply_settings(self) -> None:
        self._wake.set()

    # ------------------------------------------------------------------- sampling
    def _run(self) -> None:
        while not self._stop.is_set():
            try:
                self.tick()
            except Exception:
                LOG.exception("sampling failed")
            interval = max(2, self.config.sample_seconds)
            self._wake.wait(timeout=interval)
            self._wake.clear()

    def tick(self, now: float | None = None) -> None:
        now = time.time() if now is None else now
        with self._lock:
            if self._paused:
                self._close_current(now)
                self._current = None
                self._diagnose(
                    {
                        "ts": now,
                        "event": "sample",
                        "decision": "paused",
                        "reason_code": "paused",
                        "title": "",
                        "desktop": "",
                        "idle": 0.0,
                        "secure": False,
                    }
                )
                self._last_sample_wall = now
                return

            # A large gap means sleep/hibernate or a stalled process.  Never let
            # the previous foreground app absorb that wall-clock time.
            if self._last_sample_wall is not None:
                gap = now - self._last_sample_wall
                if gap > max(30.0, self.config.sample_seconds * 4):
                    self._handle_gap(now)
                    self._diagnose(
                        {
                            "ts": now,
                            "event": "gap",
                            "decision": "gap",
                            "reason_code": "sampling_gap",
                            "gap_seconds": round(gap, 1),
                            "title": "",
                        }
                    )

            fg = foreground()
            idle = idle_seconds()
            idle_threshold = self.config.idle_seconds
            desktop = input_desktop_name().casefold()
            secure = bool(desktop) and desktop not in {"default", "disconnect"}
            base = {
                "ts": now,
                "event": "sample",
                "hwnd": int(getattr(fg, "hwnd", 0) or 0) if fg else 0,
                "pid": int(fg.pid) if fg else 0,
                "exe": (fg.exe if fg else "") or "",
                "exe_path": (fg.exe if fg else "") or "",
                "title": clean_title(fg.title if fg else ""),
                "desktop": desktop or "unknown",
                "secure": secure,
                "idle": round(idle, 2),
                "resolution": {
                    "frame_exe": (getattr(fg, "frame_exe", "") if fg else ""),
                    "resolved": bool(getattr(fg, "host_resolved", False)) if fg else False,
                    "child_class": (getattr(fg, "host_child_class", "") if fg else ""),
                },
                "window_class": (getattr(fg, "window_class", "") if fg else ""),
                "aumid": (getattr(fg, "aumid", "") if fg else ""),
                "package_family": (getattr(fg, "package_family", "") if fg else ""),
                "session_id": int(getattr(fg, "session_id", 0) or 0) if fg else 0,
                "remote_session": bool(getattr(fg, "remote_session", False)) if fg else False,
                "elevated": getattr(fg, "elevated", None) if fg else None,
                "fullscreen": bool(getattr(fg, "fullscreen", False)) if fg else False,
                "virtual_machine": (getattr(fg, "virtual_machine", "") if fg else ""),
                "dpi": int(getattr(fg, "dpi", 96) or 96) if fg else 96,
                "monitor_count": int(getattr(fg, "monitor_count", 1) or 1) if fg else 1,
            }
            # Fullscreen transitions can briefly return no foreground window.
            # On the normal desktop, keep the current session alive for a short
            # grace period instead of turning it into system idle immediately.
            if (
                not fg
                and desktop == "default"
                and idle < idle_threshold
                and self._current
                and self._current.get("kind") == "active"
                and self._last_active_at is not None
                and now - self._last_active_at <= 12
            ):
                base.update(
                    {
                        "decision": "grace",
                        "reason_code": "foreground_grace",
                        "app": self._current.get("app", ""),
                        "segment_id": int(self._current.get("id") or 0),
                    }
                )
                self._diagnose(base)
                self._last_sample_wall = now
                return

            exe = base["exe"]
            proc = process_name(exe)
            stem = Path(proc).stem.lower() if proc else ""
            title = base["title"]

            ignored_apps = {
                entry.strip().casefold().removesuffix(".exe")
                for entry in self.config.ignored_apps
                if entry.strip()
            }
            keywords = [
                entry.strip().casefold()
                for entry in self.config.title_keywords
                if entry.strip()
            ]
            folder = proc.casefold().removesuffix(".exe")
            title_matches = bool(title) and any(word in title.casefold() for word in keywords)
            is_private = bool(folder) and (stem in ignored_apps or folder in ignored_apps)
            private_reason = "已排除的私密应用" if is_private else ""
            reason_code = "private_app" if is_private else ""
            if title_matches and not is_private:
                if self.config.title_filter_mode == "ignore":
                    is_private = True
                    private_reason = "已忽略的敏感窗口"
                    reason_code = "sensitive_title"
                else:
                    title = "••••••（敏感标题已隐藏）"
                    base["title"] = title
                    reason_code = "title_masked"

            is_ignored = (not fg) or stem in IGNORED_PROCESSES
            # 全屏前台应用（视频、演示、全屏游戏）豁免空闲判定：用户可能
            # 长时间不碰键鼠，但确实在"使用"这个应用。可配置关闭。
            fullscreen_exempt = bool(fg) and bool(base["fullscreen"]) and bool(
                getattr(self.config, "fullscreen_idle_exempt", True)
            )
            resolution = None
            effective_idle = idle if not fullscreen_exempt else 0.0
            if effective_idle >= idle_threshold or is_ignored or is_private:
                kind = "idle"
                app = ""
                if secure and not fg:
                    reason = "系统界面（安全桌面）"
                    reason_code = "secure_desktop"
                elif not fg:
                    reason = "系统界面"
                    reason_code = "idle_no_foreground"
                elif is_private:
                    reason = private_reason
                    reason_code = reason_code or "private_app"
                elif stem in IGNORED_PROCESSES:
                    reason = "系统界面"
                    reason_code = "ignored_process"
                elif fullscreen_exempt and idle >= idle_threshold:
                    # 全屏豁免被关闭时才走到这里；正常情况 effective_idle 已被置零。
                    reason = "离开电脑"
                    reason_code = "idle_input"
                else:
                    reason = "离开电脑"
                    reason_code = "idle_input"
                self._transition(
                    now=now,
                    kind="idle",
                    app="",
                    exe="",
                    title=reason,
                    idle_for=idle,
                )
            else:
                kind = "active"
                resolution = self.identity.resolve(fg, title)
                app = resolution.display_name
                self._last_active_at = now
                if fullscreen_exempt:
                    reason_code = reason_code or "fullscreen_exempt"
                else:
                    reason_code = reason_code or "active_ok"
                self._transition(
                    now=now,
                    kind="active",
                    app=app,
                    exe=exe,
                    title=title or app,
                    idle_for=idle,
                    app_id=resolution.app_id,
                )
            base.update(
                {
                    "decision": "idle" if kind == "idle" else "active",
                    "reason_code": reason_code,
                    "app": app if kind == "active" else "",
                    "app_id": resolution.app_id if resolution else "",
                    "identity_source": resolution.source if resolution else "",
                    "identity_confidence": resolution.confidence if resolution else 0,
                    "identity_evidence": resolution.evidence if resolution else {},
                    "segment_id": int(self._current.get("id") or 0) if self._current else 0,
                    "elapsed": round(
                        max(0.0, now - float(self._current.get("start", now))), 1
                    )
                    if self._current
                    else 0,
                }
            )
            self._diagnose(base)
            self._last_sample_wall = now

    def _diagnose(self, sample: dict[str, Any]) -> None:
        if self.diagnostics is None or not self.config.diagnostics_enabled:
            return
        try:
            self.diagnostics.record(
                sample,
                full_title=bool(self.config.diagnostics_full_title),
            )
        except Exception:
            LOG.debug("diagnostic record failed", exc_info=True)

    def _handle_gap(self, now: float) -> None:
        if self._current:
            old_end = float(self._current["end"])
            self._close_current(old_end)
            if now - old_end > 10:
                seg_id = self.store.add_segment(
                    old_end, now, "idle", "", "", "离开电脑（系统休眠）"
                )
                self._current = {
                    "id": seg_id,
                    "start": old_end,
                    "end": now,
                    "kind": "idle",
                    "app": "",
                    "exe": "",
                    "title": "离开电脑（系统休眠）",
                }
            else:
                self._current = None
        else:
            self._current = None
        self._last_sample_wall = now
        LOG.info("sampling gap handled at %.0f", now)

    def _transition(
        self,
        *,
        now: float,
        kind: str,
        app: str,
        exe: str,
        title: str,
        idle_for: float,
        app_id: str = "",
    ) -> None:
        current = self._current
        input_at = max(now - max(0.0, idle_for), now - 3600.0)

        # 用稳定 app_id 判断「还是同一个应用」：即使显示名变了也不新开一段。
        same_app = (
            (current.get("app_id") or current["app"]) == (app_id or app)
            if current
            else False
        )

        if current and current["kind"] == kind and same_app:
            # 同应用持续：先把标题变化（若有）立即落库，再按节流策略刷新 end。
            if title and title != current.get("title"):
                self.store.update_title(current["id"], title)
                current["title"] = title
            current["end"] = max(float(current["end"]), now)
            # 写放大优化：空闲采样周期内不每 5 秒提交 end，只更新内存；
            # 每 PERSIST_INTERVAL 秒、或标题变化时落库一次。切段时会立刻 close。
            if (
                self._last_persist_ts is None
                or now - self._last_persist_ts >= PERSIST_INTERVAL
            ):
                self.store.touch_segment(current["id"], now)
                self._last_persist_ts = now
            return

        # Choose whether the new interval may begin retroactively at the last
        # real input event.  Never move it before the current segment's start,
        # otherwise an idle row could overlap already-counted active time.
        start_at = now
        close_at = now
        if kind == "idle":
            # Don't count the detection threshold (usually two minutes) as
            # active screen time: the user stopped working at last input.
            idle_at = min(now, input_at)
            if current:
                idle_at = max(float(current["start"]), idle_at)
            start_at = idle_at
            close_at = idle_at
        elif current and current["kind"] == "idle":
            resume_at = min(now, input_at)
            resume_at = max(float(current["start"]), resume_at)
            start_at = resume_at
            close_at = resume_at

        if current:
            self._close_current(close_at)

        start_at = min(start_at, now)
        seg_id = self.store.add_segment(
            start_at, now, kind, app, exe, title, app_id=app_id
        )
        self._current = {
            "id": seg_id,
            "start": start_at,
            "end": now,
            "kind": kind,
            "app": app,
            "app_id": app_id,
            "exe": exe,
            "title": title,
        }
        self._last_persist_ts = now

    def _close_current(self, end_ts: float) -> None:
        current = self._current
        if not current:
            return
        try:
            self.store.close_segment(current["id"], end_ts)
        except Exception:
            LOG.exception("could not close segment")
        finally:
            self._current = None

    # -------------------------------------------------------------------- status
    def snapshot(self) -> dict[str, Any]:
        now = time.time()
        with self._lock:
            current = dict(self._current) if self._current else None
            paused = self._paused
            paused_until = self._pause_deadline
        if paused:
            return {
                "status": "paused",
                "app": "",
                "title": "",
                "start_ts": None,
                "elapsed": 0,
                "paused_until": paused_until,
            }
        if not current:
            return {"status": "waiting", "app": "", "title": "", "start_ts": None, "elapsed": 0}
        elapsed = max(0, int(now - float(current["start"]))) if current["kind"] == "active" else 0
        return {
            "status": "active" if current["kind"] == "active" else "idle",
            "app": current["app"] if current["kind"] == "active" else "",
            "title": current["title"],
            "start_ts": current["start"],
            "elapsed": elapsed,
        }
