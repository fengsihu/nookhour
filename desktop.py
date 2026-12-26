"""时隅 Nookhour — native desktop shell.

The same local recorder and dashboard, wrapped in a WebView2 window with a
system tray. Run this file directly for development, or build Nookhour.exe
with PyInstaller for distribution.
"""
from __future__ import annotations

import argparse
import ctypes
import json
import logging
import os
import shutil
import sys
import threading
import time
import urllib.parse
import urllib.request
import webbrowser
import winsound
from datetime import datetime
from pathlib import Path
from typing import Any

import pystray
import webview
from PIL import Image
from pystray import Menu, MenuItem

import analytics
import i18n_desktop as desktop_i18n  # noqa: E402
import notifications  # noqa: E402
from app import (
    APP_VERSION,
    default_data_dir,
    find_port,
    healthy,
    read_port_file,
    setup_logging,
    write_port_file,
)
from config import Config
from server import DashboardHTTPServer
from store import Store

# ---- 共享 Win32 结构体（模块级一次定义，供窗口移动/缩放/主题各函数复用） ----
if os.name == "nt":

    class _Rect(ctypes.Structure):
        _fields_ = [
            ("left", ctypes.c_long),
            ("top", ctypes.c_long),
            ("right", ctypes.c_long),
            ("bottom", ctypes.c_long),
        ]

    class _Point(ctypes.Structure):
        _fields_ = [("x", ctypes.c_long), ("y", ctypes.c_long)]

    class _MonitorInfo(ctypes.Structure):
        _fields_ = [
            ("cbSize", ctypes.c_ulong),
            ("rcMonitor", _Rect),
            ("rcWork", _Rect),
            ("dwFlags", ctypes.c_ulong),
        ]



TITLE = "时隅 Nookhour"
IS_FROZEN = bool(getattr(sys, "frozen", False))
BASE_DIR = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))
APP_DIR = Path(sys.executable).resolve().parent if IS_FROZEN else Path(__file__).resolve().parent
ICON_ICO = BASE_DIR / "timetrace.ico"
ICON_PNG = BASE_DIR / "icon.png"
WEB_DIR = BASE_DIR / "web"
BOOT_SOUND = WEB_DIR / "boot.wav"
BOOT_SOUND_HG = WEB_DIR / "boot-hg.wav"

# Regenerable WebView2 caches.  Keeping the profile itself preserves localStorage,
# but these directories can grow to tens of megabytes over time.
WEBVIEW_CACHE_PATHS = (
    "EBWebView/WidevineCdm",
    "EBWebView/component_crx_cache",
    "EBWebView/Subresource Filter",
    "EBWebView/GrShaderCache",
    "EBWebView/ShaderCache",
    "EBWebView/Speech Recognition",
    "EBWebView/BrowserMetrics",
    "EBWebView/BrowserMetrics-spare.pma",
    "EBWebView/Default/GPUCache",
    "EBWebView/Default/Cache",
    "EBWebView/Default/Code Cache",
    "EBWebView/Default/DawnWebGPUCache",
    "EBWebView/Default/DawnGraphiteCache",
)


def prune_webview_cache(data_dir: Path, logger: logging.Logger) -> None:
    """Delete only regenerable WebView2 caches, never user data or localStorage."""
    base = data_dir / "webview"
    freed = 0
    for relative in WEBVIEW_CACHE_PATHS:
        target = base / relative
        if not target.exists():
            continue
        try:
            if target.is_file():
                freed += target.stat().st_size
                target.unlink()
            else:
                freed += sum(item.stat().st_size for item in target.rglob("*") if item.is_file())
                shutil.rmtree(target)
        except OSError:
            continue
    if freed:
        logger.info("pruned WebView cache: %.1f MB", freed / (1024 * 1024))


def message_box(text: str, title: str = TITLE, error: bool = True) -> None:
    try:
        ctypes.windll.user32.MessageBoxW(0, text, title, 0x10 if error else 0x40)
    except Exception:
        pass


def webview2_available() -> bool:
    """Best-effort detection of the Microsoft Edge WebView2 Runtime."""
    roots = [
        os.environ.get("ProgramFiles(x86)"),
        os.environ.get("ProgramFiles"),
        os.environ.get("LOCALAPPDATA"),
    ]
    for root in roots:
        if not root:
            continue
        base = Path(root) / "Microsoft" / "EdgeWebView" / "Application"
        try:
            if base.is_dir() and any(base.iterdir()):
                return True
        except OSError:
            continue
    return False


_SINGLE_INSTANCE_HANDLE: Any = None


def acquire_single_instance() -> bool:
    """Create a per-session named mutex; return False for a second instance."""
    global _SINGLE_INSTANCE_HANDLE
    if os.name != "nt":
        return True
    try:
        kernel32 = ctypes.windll.kernel32
        handle = kernel32.CreateMutexW(None, False, "Local\\Timenook.SingleInstance")
        if not handle:
            return True
        if kernel32.GetLastError() == 183:  # ERROR_ALREADY_EXISTS
            kernel32.CloseHandle(handle)
            return False
        _SINGLE_INSTANCE_HANDLE = handle
        return True
    except Exception:
        return True


def _post_focus(url: str, token: str) -> bool:
    try:
        request = urllib.request.Request(
            url.rstrip("/") + "/api/focus",
            data=b"{}",
            method="POST",
            headers={"Content-Type": "application/json", "X-Timenook": token},
        )
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with opener.open(request, timeout=3) as response:
            return response.status == 200
    except Exception:
        return False


def existing_instance(url: str, background: bool, token: str) -> bool:
    if not healthy(url):
        return False
    if not background and not _post_focus(url, token):
        try:
            webbrowser.open(url, new=2)
        except Exception:
            pass
    return True


def bring_to_front() -> None:
    try:
        user32 = ctypes.windll.user32
        # 兼容旧品牌：1.5.x 及其之前窗口标题是「时隅 Timenook」，升级过程中
        # 旧进程可能仍在运行，按标题找不到窗口就只能干等。
        for title in (TITLE, "时隅 Timenook", "时迹"):
            hwnd = user32.FindWindowW(None, title)
            if hwnd:
                user32.ShowWindow(hwnd, 9)  # SW_RESTORE
                user32.SetForegroundWindow(hwnd)
                return
    except Exception:
        pass


# --------------------------------------------------------------------- alerts
def _format_duration(controller: Any, seconds: float) -> str:
    seconds = max(0, int(round(seconds)))
    hours, minutes = divmod(seconds // 60, 60)
    if getattr(controller.config, "language", "zh") == "en":
        return f"{hours}h {minutes}m" if hours else f"{minutes}m"
    if getattr(controller.config, "language", "zh") == "ja":
        return f"{hours}時間{minutes}分" if hours else f"{minutes}分"
    return f"{hours} 小时 {minutes} 分钟" if hours else f"{minutes} 分钟"


def _fetch_local(server: Any, path: str) -> dict[str, Any]:
    request = urllib.request.Request(server.url + path, headers={"X-Timenook": server.token})
    with urllib.request.urlopen(request, timeout=8) as response:
        return json.loads(response.read().decode("utf-8"))


def _notification_time_reached(now: datetime, hhmm: str) -> bool:
    return notifications.notification_time_reached(now, hhmm)


def _goal_usage(goal: dict[str, Any], apps: list[dict[str, Any]]) -> float:
    total = 0.0
    for app in apps:
        match = (
            (app.get("category") or "other") == goal.get("key")
            if goal.get("scope") == "category"
            else app.get("name") == goal.get("key")
        )
        if match:
            total += float(app.get("seconds") or 0)
    return total


def _daily_notification(controller: Any, server: Any, day: str, catchup: bool) -> tuple[str, str] | None:
    dashboard = _fetch_local(server, "/api/dashboard?period=today&day=" + urllib.parse.quote(day))
    summary = dashboard.get("summary") or {}
    apps = dashboard.get("apps") or []
    if float(summary.get("active_seconds") or 0) <= 0:
        return None
    names = (dashboard.get("settings") or {}).get("app_names") or {}
    top = apps[0] if apps else None
    top_name = (names.get(top.get("name"), top.get("name")) if top else "")
    parts = [
        controller._t(
            f"使用 {_format_duration(controller, summary.get('active_seconds'))}",
            f"Used {_format_duration(controller, summary.get('active_seconds'))}",
            f"{_format_duration(controller, summary.get('active_seconds'))} 使用",
        )
    ]
    if top_name:
        parts.append(controller._t(f"{top_name} 最多", f"{top_name} top", f"{top_name} が最多"))
    if summary.get("recorded_seconds"):
        parts.append(controller._t(
            f"专注 {round(float(summary.get('focus_ratio') or 0))}%",
            f"focus {round(float(summary.get('focus_ratio') or 0))}%",
            f"集中 {round(float(summary.get('focus_ratio') or 0))}%",
        ))
    title = (
        controller._t("昨日小结（补发）", "Yesterday's summary (catch-up)", "昨日のまとめ（補完）")
        if catchup
        else controller._t("今日小结", "Today's summary", "今日のまとめ")
    )
    return title, " · ".join(parts)


def notification_loop(controller: Any, server: Any) -> None:
    """Local-time daily/weekly summaries and goal threshold reminders."""
    alerted: set[str] = set()
    alert_day = ""
    delay = 2
    while not controller._quitting.wait(delay):
        delay = 30
        try:
            if not controller._tray_ready.is_set():
                continue
            config = controller.config
            if config is None:
                continue
            now = datetime.now()
            today = now.date().isoformat()
            if today != alert_day:
                alert_day = today
                alerted.clear()
            dashboard = None

            if config.notify_daily:
                daily_time = _notification_time_reached(now, config.notify_daily_time)
                last_daily = config.notify_last_daily
                # 补发判定与防重复由纯函数承担（可单测）。Latch 在"昨天"自身，
                # 送达或空数据后都不会重复触发。
                if notifications.daily_catchup_due(last_daily, today, daily_time):
                    yesterday = notifications.daily_catchup_target(today)
                    notification = _daily_notification(controller, server, yesterday, catchup=True)
                    if notification:
                        if controller._notify(*notification):
                            config.update({"notify_last_daily": yesterday})
                    else:
                        config.update({"notify_last_daily": yesterday})
                if config.notify_last_daily != today and daily_time:
                    notification = _daily_notification(controller, server, today, catchup=False)
                    if notification:
                        if controller._notify(*notification):
                            config.update({"notify_last_daily": today})
                    else:
                        config.update({"notify_last_daily": today})

            if config.notify_weekly and notifications.weekly_reached(now, config.notify_weekly_day, config.notify_weekly_time):
                week_key = notifications.weekly_key(now)
                if config.notify_last_weekly != week_key:
                    weekly = _fetch_local(server, "/api/summary?period=week&day=" + urllib.parse.quote(today))
                    summary = ((weekly.get("summary") or {}).get("summary") or {})
                    active = float(summary.get("active_seconds") or 0)
                    if active > 0:
                        parts = [controller._t(
                            f"本周使用 {_format_duration(controller, active)}",
                            f"Used {_format_duration(controller, active)} this week",
                            f"今週は {_format_duration(controller, active)} 使用",
                        )]
                        delta = summary.get("total_delta_percent")
                        if delta is not None:
                            sign = "+" if float(delta) >= 0 else ""
                            parts.append(controller._t(
                                f"较上周 {sign}{round(float(delta))}%",
                                f"{sign}{round(float(delta))}% vs last week",
                                f"先週比 {sign}{round(float(delta))}%",
                            ))
                        top = (weekly.get("summary") or {}).get("top_app") or {}
                        if top.get("name"):
                            parts.append(controller._t(
                                f"{top.get('name')} 最多",
                                f"{top.get('name')} top",
                                f"{top.get('name')} が最多",
                            ))
                        if controller._notify(
                            controller._t("本周小结", "Weekly summary", "週間まとめ"),
                            " · ".join(parts),
                        ):
                            config.update({"notify_last_weekly": week_key})

            if config.notify_goals and config.goals:
                if dashboard is None:
                    dashboard = _fetch_local(server, "/api/dashboard?period=today")
                apps = dashboard.get("apps") or []
                names = (dashboard.get("settings") or {}).get("app_names") or {}
                for goal in config.goals:
                    if not goal.get("enabled", True):
                        continue
                    limit = float(goal.get("minutes") or 0) * 60
                    if limit <= 0:
                        continue
                    used = _goal_usage(goal, apps)
                    threshold = notifications.goal_threshold(used, limit)
                    if not threshold:
                        continue
                    alert_key = notifications.goal_alert_key(today, goal.get("scope"), goal.get("key"), threshold)
                    if alert_key in alerted:
                        continue
                    label = goal.get("key")
                    if goal.get("scope") == "app":
                        label = names.get(label, label)
                    if goal.get("scope") == "category":
                        label = notifications.category_label(label, controller._t)
                    if threshold >= 100:
                        title = controller._t("已达到每日上限", "Daily limit reached", "1日の上限に達しました")
                        message = controller._t(
                            f"{label} 已使用 {_format_duration(controller, used)}，目标 {_format_duration(controller, limit)}",
                            f"{label}: {_format_duration(controller, used)} used of {_format_duration(controller, limit)}",
                            f"{label}：{_format_duration(controller, used)} / 目標 {_format_duration(controller, limit)}",
                        )
                    else:
                        pct = round(used / limit * 100)
                        title = controller._t("接近每日上限", "Approaching daily limit", "1日の上限に近づいています")
                        message = controller._t(
                            f"{label} 已使用 {_format_duration(controller, used)}，达到目标的 {pct}%",
                            f"{label}: {_format_duration(controller, used)} used, {pct}% of goal",
                            f"{label}：{_format_duration(controller, used)} 使用、目標の {pct}%",
                        )
                    if controller._notify(title, message):
                        alerted.add(alert_key)
        except Exception:
            controller.logger.debug("notification loop tick failed", exc_info=True)


# --------------------------------------------------------------------- alerts
class DesktopController:
    def __init__(
        self,
        *,
        tracker: Any,
        data_dir: Path,
        logger: logging.Logger,
        background: bool,
        enable_tray: bool = True,
        store: Store | None = None,
        config: Any = None,
    ):
        self.tracker = tracker
        self.data_dir = data_dir
        self.logger = logger
        self.background = background
        self.enable_tray = enable_tray
        self.store = store
        self.config = config
        self.window: Any = None
        self.tray: pystray.Icon | None = None
        self._tray_ready = threading.Event()
        self._quitting = threading.Event()
        self._cleanup_done = threading.Event()
        self._close_allowed = threading.Event()
        self._boot_played = not background
        self._boot_lock = threading.Lock()
        self._tray_refresher_started = False
        self._hwnd: int | None = None
        self._resize_proc: Any = None
        self._old_wndproc: int | None = None
        self._resize_state: dict[str, Any] | None = None
        self._move_state: dict[str, Any] | None = None
        self._styles_configured = False
        self._native_chrome: Any = None
        self._native_hover_thread: threading.Thread | None = None
        self._native_hover_value = 0
        self._native_metrics: dict[str, Any] | None = None
        self._native_metrics_boxes: dict[str, tuple[int, int, int, int]] = {}

    # ------------------------------------------------------------------ window
    def attach_window(self, window: Any) -> None:
        self.window = window
        window.events.closing += self.on_closing
        try:
            window.events.loaded += self.apply_titlebar_theme
            window.events.shown += self.apply_titlebar_theme
        except Exception:
            self.logger.debug("could not bind titlebar theme event", exc_info=True)

    def window_move(self, phase: str, x: int, y: int) -> bool:
        if os.name != "nt" or not self._hwnd:
            return False
        try:
            user32 = ctypes.windll.user32

            RECT = _Rect
            POINT = _Point
            MONITORINFO = _MonitorInfo

            user32.GetWindowRect.argtypes = [ctypes.c_void_p, ctypes.POINTER(RECT)]
            user32.GetWindowRect.restype = ctypes.c_bool
            user32.SetWindowPos.argtypes = [
                ctypes.c_void_p, ctypes.c_void_p, ctypes.c_int, ctypes.c_int,
                ctypes.c_int, ctypes.c_int, ctypes.c_uint,
            ]
            user32.GetCursorPos.argtypes = [ctypes.POINTER(POINT)]
            user32.MonitorFromPoint.argtypes = [POINT, ctypes.c_ulong]
            user32.MonitorFromPoint.restype = ctypes.c_void_p
            user32.GetMonitorInfoW.argtypes = [ctypes.c_void_p, ctypes.POINTER(MONITORINFO)]
            user32.GetMonitorInfoW.restype = ctypes.c_bool
            hwnd = ctypes.c_void_p(self._hwnd)
            if phase == "start":
                if user32.IsZoomed(hwnd):
                    user32.ShowWindow(hwnd, 9)  # SW_RESTORE
                rect = RECT()
                cursor = POINT()
                if not user32.GetWindowRect(hwnd, ctypes.byref(rect)) or not user32.GetCursorPos(ctypes.byref(cursor)):
                    return False
                self._move_state = {
                    "x": int(cursor.x),
                    "y": int(cursor.y),
                    "left": int(rect.left),
                    "top": int(rect.top),
                    "width": int(rect.right - rect.left),
                    "height": int(rect.bottom - rect.top),
                }
                return True
            state = self._move_state
            if not state:
                return False
            if phase == "move":
                cursor = POINT()
                user32.GetCursorPos(ctypes.byref(cursor))
                dx = int(cursor.x) - int(state["x"])
                dy = int(cursor.y) - int(state["y"])
                user32.SetWindowPos(
                    hwnd, None, int(state["left"]) + dx, int(state["top"]) + dy,
                    int(state["width"]), int(state["height"]), 0x0004 | 0x0010
                )
                return True
            if phase == "end":
                self._move_state = None
                point = POINT()
                user32.GetCursorPos(ctypes.byref(point))
                monitor = user32.MonitorFromPoint(point, 2)  # nearest monitor
                info = MONITORINFO()
                info.cbSize = ctypes.sizeof(MONITORINFO)
                if not monitor or not user32.GetMonitorInfoW(monitor, ctypes.byref(info)):
                    return True
                work = info.rcWork
                dpi = 96
                get_dpi = getattr(user32, "GetDpiForWindow", None)
                if get_dpi:
                    dpi = int(get_dpi(hwnd))
                threshold = max(8, round(12 * dpi / 96))
                self._configure_maximized_bounds()
                near_left = point.x <= work.left + threshold
                near_right = point.x >= work.right - threshold
                near_top = point.y <= work.top + threshold
                half_w = (work.right - work.left) // 2
                half_h = (work.bottom - work.top) // 2
                if near_top and near_left:
                    user32.SetWindowPos(
                        hwnd, None, work.left, work.top, half_w, half_h,
                        0x0004 | 0x0010
                    )
                elif near_top and near_right:
                    user32.SetWindowPos(
                        hwnd, None, work.left + half_w, work.top, work.right - work.left - half_w, half_h,
                        0x0004 | 0x0010
                    )
                elif near_top:
                    user32.ShowWindow(hwnd, 3)  # SW_MAXIMIZE
                elif near_left:
                    user32.SetWindowPos(
                        hwnd, None, work.left, work.top, half_w, work.bottom - work.top,
                        0x0004 | 0x0010
                    )
                elif near_right:
                    user32.SetWindowPos(
                        hwnd, None, work.right - half_w, work.top, half_w, work.bottom - work.top,
                        0x0004 | 0x0010
                    )
                return True
            return False
        except Exception:
            self.logger.debug("window move failed", exc_info=True)
            return False

    def window_resize(self, edge: str, phase: str, x: int, y: int) -> bool:
        if os.name != "nt" or not self._hwnd:
            return False
        try:
            user32 = ctypes.windll.user32

            RECT = _Rect
            POINT = _Point

            user32.GetWindowRect.argtypes = [ctypes.c_void_p, ctypes.POINTER(RECT)]
            user32.GetWindowRect.restype = ctypes.c_bool
            user32.GetCursorPos.argtypes = [ctypes.POINTER(POINT)]
            user32.SetWindowPos.argtypes = [
                ctypes.c_void_p, ctypes.c_void_p, ctypes.c_int, ctypes.c_int,
                ctypes.c_int, ctypes.c_int, ctypes.c_uint,
            ]
            hwnd = ctypes.c_void_p(self._hwnd)
            if phase == "start":
                native = getattr(self.window, "native", None) if self.window else None
                try:
                    if native is not None and int(getattr(native, "WindowState", 0) or 0) == 2:
                        return False
                except Exception:
                    pass
                rect = RECT()
                cursor = POINT()
                if not user32.GetWindowRect(hwnd, ctypes.byref(rect)) or not user32.GetCursorPos(ctypes.byref(cursor)):
                    return False
                self._resize_state = {
                    "edge": edge,
                    "x": int(cursor.x),
                    "y": int(cursor.y),
                    "left": int(rect.left),
                    "top": int(rect.top),
                    "width": int(rect.right - rect.left),
                    "height": int(rect.bottom - rect.top),
                }
                return True
            state = self._resize_state
            if phase == "end" or not state:
                self._resize_state = None
                return True
            cursor = POINT()
            user32.GetCursorPos(ctypes.byref(cursor))
            dx = int(cursor.x) - int(state["x"])
            dy = int(cursor.y) - int(state["y"])
            left = int(state["left"])
            top = int(state["top"])
            width = int(state["width"])
            height = int(state["height"])
            minimum_w, minimum_h = 980, 680
            if "w" in edge:
                new_width = max(minimum_w, width - dx)
                left = left + (width - new_width)
                width = new_width
            if "e" in edge:
                width = max(minimum_w, width + dx)
            if "n" in edge:
                new_height = max(minimum_h, height - dy)
                top = top + (height - new_height)
                height = new_height
            if "s" in edge:
                height = max(minimum_h, height + dy)
            user32.SetWindowPos(
                hwnd, None, left, top, width, height,
                0x0004 | 0x0010,  # NOZORDER | NOACTIVATE
            )
            return True
        except Exception:
            self.logger.debug("window resize failed", exc_info=True)
            return False

    def window_action(self, action: str) -> bool:
        if not self.window:
            return False
        if not self._hwnd:
            self._hwnd = int(ctypes.windll.user32.FindWindowW(None, TITLE) or 0)
        if not self._hwnd:
            return False
        user32 = ctypes.windll.user32
        user32.PostMessageW.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_size_t, ctypes.c_ssize_t]
        if action == "drag":
            user32.ReleaseCapture()
            user32.PostMessageW(ctypes.c_void_p(self._hwnd), 0x00A1, 2, 0)
            return True
        if action == "menu":
            user32.GetSystemMenu.argtypes = [ctypes.c_void_p, ctypes.c_bool]
            user32.GetSystemMenu.restype = ctypes.c_void_p
            user32.GetCursorPos.argtypes = [ctypes.c_void_p]

            POINT = _Point

            point = POINT()
            user32.GetCursorPos(ctypes.byref(point))
            menu = user32.GetSystemMenu(ctypes.c_void_p(self._hwnd), False)
            if not menu:
                return False
            user32.SetForegroundWindow.argtypes = [ctypes.c_void_p]
            user32.SetForegroundWindow(ctypes.c_void_p(self._hwnd))
            user32.TrackPopupMenu.argtypes = [
                ctypes.c_void_p, ctypes.c_uint, ctypes.c_int, ctypes.c_int,
                ctypes.c_int, ctypes.c_void_p, ctypes.c_void_p,
            ]
            user32.TrackPopupMenu.restype = ctypes.c_uint
            command = user32.TrackPopupMenu(
                menu, 0x0100, point.x, point.y, 0, ctypes.c_void_p(self._hwnd), None
            )
            if command:
                user32.PostMessageW(ctypes.c_void_p(self._hwnd), 0x0112, int(command), 0)
            return True
        if action == "minimize":
            self.window.minimize()
            return True
        if action == "maximize":
            native = getattr(self.window, "native", None)
            try:
                state = int(getattr(native, "WindowState", 0) or 0) if native is not None else 0
            except Exception:
                state = 0
            if state == 2:
                self.window.restore()
            else:
                self._configure_maximized_bounds()
                self.window.maximize()
            return True
        if action == "close":
            if self.on_closing():
                self.window.destroy()
            return True
        return False

    def install_native_chrome(self) -> bool:
        """Install the C# native hit-test layer on the existing frameless HWND."""
        if os.name != "nt" or self._native_chrome is not None:
            return self._native_chrome is not None
        if not self._hwnd:
            native = getattr(self.window, "native", None) if self.window else None
            if native is not None:
                try:
                    self._hwnd = int(native.Handle.ToInt64())
                except Exception:
                    self._hwnd = None
        if not self._hwnd:
            self._hwnd = int(ctypes.windll.user32.FindWindowW(None, TITLE) or 0)
        if not self._hwnd:
            return False
        try:
            import clr

            dll = APP_DIR / "native" / "NativeChrome.dll"
            if not dll.exists():
                return False
            clr.AddReference(str(dll))
            from Nookhour import NativeChrome
            from System import IntPtr

            if not bool(NativeChrome.Install(IntPtr(int(self._hwnd)))):
                return False
            self._native_chrome = NativeChrome
            if self._native_metrics:
                self.set_native_chrome_metrics(self._native_metrics)
            try:
                self.window.evaluate_js(
                    "window.reportNativeChromeMetrics && window.reportNativeChromeMetrics()"
                )
            except Exception:
                pass
            self._native_hover_thread = threading.Thread(
                target=self._native_hover_loop, name="native-chrome-hover", daemon=True
            )
            self._native_hover_thread.start()
            self.logger.info("native window hit-test installed")
            return True
        except Exception:
            self._native_chrome = None
            self.logger.exception("could not install native window hit-test")
            return False

    def change_identity_mapping(self, data: dict[str, Any]) -> bool:
        try:
            if data.get("action") == "remove":
                self.store.delete_identity_mapping(
                    str(data.get("kind") or ""), str(data.get("value") or "")
                )
                self.tracker.identity.reload()
            else:
                self.tracker.identity.remember(
                    str(data.get("kind") or ""),
                    str(data.get("value") or ""),
                    str(data.get("app_id") or ""),
                    str(data.get("display_name") or ""),
                )
            return True
        except Exception:
            self.logger.exception("could not update identity mapping")
            return False

    def native_hover_zone(self) -> int:
        return int(self._native_hover_value)

    def set_native_chrome_metrics(self, metrics: dict[str, Any]) -> bool:
        self._native_metrics = dict(metrics)
        chrome = self._native_chrome
        if chrome is None:
            return False
        try:
            scale = max(0.5, min(4.0, float(metrics.get("scale") or 1.0)))

            def box(name: str) -> list[int]:
                value = metrics.get(name) or [0, 0, 0, 0]
                if not isinstance(value, (list, tuple)) or len(value) != 4:
                    return [0, 0, 0, 0]
                return [int(round(float(item) * scale)) for item in value]

            drag = box("drag")
            drag2 = box("drag2")
            minimum = box("min")
            maximum = box("max")
            close = box("close")
            topbar = int(round(float(metrics.get("topbarHeight") or 42) * scale))
            chrome.SetMetrics(
                topbar,
                drag[0], drag[1], drag[2], drag[3],
                drag2[0], drag2[1], drag2[2], drag2[3],
                minimum[0], minimum[1], minimum[2], minimum[3],
                maximum[0], maximum[1], maximum[2], maximum[3],
                close[0], close[1], close[2], close[3],
            )
            self._native_metrics_boxes = {
                "minimize": tuple(minimum),
                "maximize": tuple(maximum),
                "close": tuple(close),
            }
            return True
        except Exception:
            self.logger.exception("could not update native window metrics")
            return False

    def _native_hover_loop(self) -> None:
        chrome = self._native_chrome
        if chrome is None:
            return
        names = {8: "minimize", 9: "maximize", 20: "close"}
        while not self._quitting.is_set() and self.window is not None:
            try:
                value = int(chrome.CursorZone())
                if value != self._native_hover_value:
                    self._native_hover_value = value
                    zone = names.get(value, "")
                    self.window.evaluate_js(
                        f"window.setNativeChromeHover({json.dumps(zone)})"
                    )
            except Exception:
                pass
            time.sleep(0.05)

    def _install_resize_hit_test(self) -> None:
        """Restore invisible native resize borders on the frameless window."""
        if os.name != "nt" or self._resize_proc is not None or not self._hwnd:
            return
        try:
            user32 = ctypes.windll.user32

            RECT = _Rect

            user32.GetWindowRect.argtypes = [ctypes.c_void_p, ctypes.POINTER(RECT)]
            user32.GetWindowRect.restype = ctypes.c_bool
            user32.IsZoomed.argtypes = [ctypes.c_void_p]
            user32.IsZoomed.restype = ctypes.c_bool
            user32.CallWindowProcW.argtypes = [
                ctypes.c_void_p, ctypes.c_void_p, ctypes.c_uint, ctypes.c_size_t, ctypes.c_ssize_t
            ]
            user32.CallWindowProcW.restype = ctypes.c_ssize_t
            get_dpi = getattr(user32, "GetDpiForWindow", None)
            if get_dpi:
                get_dpi.argtypes = [ctypes.c_void_p]
                get_dpi.restype = ctypes.c_uint
            wndproc_type = ctypes.WINFUNCTYPE(
                ctypes.c_ssize_t, ctypes.c_void_p, ctypes.c_uint, ctypes.c_size_t, ctypes.c_ssize_t
            )

            def window_proc(hwnd: int, msg: int, wparam: int, lparam: int) -> int:
                try:
                    if msg == 0x0084 and not user32.IsZoomed(hwnd):  # WM_NCHITTEST
                        rect = RECT()
                        if user32.GetWindowRect(hwnd, ctypes.byref(rect)):
                            x = ctypes.c_short(lparam & 0xFFFF).value
                            y = ctypes.c_short((lparam >> 16) & 0xFFFF).value
                            dpi = int(get_dpi(hwnd)) if get_dpi else 96
                            border = max(4, round(6 * dpi / 96))
                            left = rect.left <= x < rect.left + border
                            right = rect.right - border <= x < rect.right
                            top = rect.top <= y < rect.top + border
                            bottom = rect.bottom - border <= y < rect.bottom
                            if left and top:
                                return 13  # HTTOPLEFT
                            if right and top:
                                return 14  # HTTOPRIGHT
                            if left and bottom:
                                return 16  # HTBOTTOMLEFT
                            if right and bottom:
                                return 17  # HTBOTTOMRIGHT
                            if left:
                                return 10  # HTLEFT
                            if right:
                                return 11  # HTRIGHT
                            if top:
                                return 12  # HTTOP
                            if bottom:
                                return 15  # HTBOTTOM
                except Exception:
                    pass
                return int(user32.CallWindowProcW(
                    ctypes.c_void_p(self._old_wndproc), hwnd, msg, wparam, lparam
                ))

            self._resize_proc = wndproc_type(window_proc)
            set_proc = getattr(user32, "SetWindowLongPtrW", None) or user32.SetWindowLongW
            set_proc.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_void_p]
            set_proc.restype = ctypes.c_void_p
            old = set_proc(ctypes.c_void_p(self._hwnd), -4, ctypes.cast(self._resize_proc, ctypes.c_void_p))
            if not old:
                self._resize_proc = None
                return
            self._old_wndproc = int(old)
        except Exception:
            self._resize_proc = None
            self.logger.debug("could not install resize hit test", exc_info=True)

    def _configure_window_styles(self) -> None:
        """Keep taskbar minimize/restore behavior on the frameless window."""
        if os.name != "nt" or not self._hwnd or self._styles_configured:
            return
        try:
            user32 = ctypes.windll.user32
            get_style = getattr(user32, "GetWindowLongPtrW", None) or user32.GetWindowLongW
            set_style = getattr(user32, "SetWindowLongPtrW", None) or user32.SetWindowLongW
            get_style.argtypes = [ctypes.c_void_p, ctypes.c_int]
            get_style.restype = ctypes.c_ssize_t
            set_style.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_ssize_t]
            set_style.restype = ctypes.c_ssize_t
            style = int(get_style(ctypes.c_void_p(self._hwnd), -16))
            # WS_MINIMIZEBOX | WS_MAXIMIZEBOX | WS_SYSMENU
            new_style = style | 0x00020000 | 0x00010000 | 0x00080000
            if new_style != style:
                set_style(ctypes.c_void_p(self._hwnd), -16, new_style)
                user32.SetWindowPos.argtypes = [
                    ctypes.c_void_p, ctypes.c_void_p, ctypes.c_int, ctypes.c_int,
                    ctypes.c_int, ctypes.c_int, ctypes.c_uint,
                ]
                user32.SetWindowPos(
                    ctypes.c_void_p(self._hwnd), None, 0, 0, 0, 0,
                    0x0001 | 0x0002 | 0x0004 | 0x0010 | 0x0020,
                )
            self._styles_configured = True
        except Exception:
            self.logger.debug("could not configure window styles", exc_info=True)

    def _configure_maximized_bounds(self) -> None:
        """Keep native maximize inside the monitor work area (above the taskbar)."""
        if not self.window or not self._hwnd:
            return
        try:
            user32 = ctypes.windll.user32

            user32.MonitorFromWindow.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
            user32.MonitorFromWindow.restype = ctypes.c_void_p
            user32.GetMonitorInfoW.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
            monitor = user32.MonitorFromWindow(ctypes.c_void_p(self._hwnd), 2)
            info = _MonitorInfo()
            info.cbSize = ctypes.sizeof(_MonitorInfo)
            if not monitor or not user32.GetMonitorInfoW(monitor, ctypes.byref(info)):
                return
            work = info.rcWork
            from System.Drawing import Rectangle  # type: ignore

            self.window.native.MaximizedBounds = Rectangle(
                work.left, work.top, work.right - work.left, work.bottom - work.top
            )
        except Exception:
            self.logger.debug("could not constrain maximize bounds", exc_info=True)

    def apply_titlebar_theme(self, *_args: Any) -> None:
        """Match the native Windows caption to the current app theme."""
        if os.name != "nt" or not self.window:
            return
        try:
            if not self._hwnd:
                native = getattr(self.window, "native", None)
                if native is not None:
                    try:
                        self._hwnd = int(native.Handle.ToInt64())
                    except Exception:
                        self._hwnd = None
            if not self._hwnd:
                self._hwnd = int(ctypes.windll.user32.FindWindowW(None, TITLE) or 0)
            if not self._hwnd:
                return
            hwnd = self._hwnd
            self._configure_window_styles()
            self._configure_maximized_bounds()
            self.logger.debug("theming titlebar dark=%s hwnd=%s", str(getattr(self.config, "theme_mode", "light")) == "dark", hwnd)
            dark = str(getattr(self.config, "theme_mode", "light")) == "dark"
            if dark:
                caption, text, border = 0x1B1B1B, 0xF0F0ED, 0x3B3B3B
            else:
                caption, text, border = 0xF3F0E7, 0x1D1D1D, 0xD8D1C0
            def colorref(value: int) -> int:
                r = (value >> 16) & 0xFF
                g = (value >> 8) & 0xFF
                b = value & 0xFF
                return (b << 16) | (g << 8) | r
            dwm = ctypes.windll.dwmapi
            dwm.DwmSetWindowAttribute.argtypes = [
                ctypes.c_void_p, ctypes.c_uint, ctypes.c_void_p, ctypes.c_uint
            ]
            dwm.DwmSetWindowAttribute.restype = ctypes.c_long
            hwnd_ptr = ctypes.c_void_p(hwnd)
            use_dark = ctypes.c_int(1 if dark else 0)
            attr_ok = False
            for attribute in (20, 19):
                if dwm.DwmSetWindowAttribute(hwnd_ptr, attribute, ctypes.byref(use_dark), ctypes.sizeof(use_dark)) == 0:
                    attr_ok = True
                    break
            for attribute, value in ((35, caption), (36, text), (34, border)):
                color = ctypes.c_uint(colorref(value))
                dwm.DwmSetWindowAttribute(hwnd_ptr, attribute, ctypes.byref(color), ctypes.sizeof(color))
            corner = ctypes.c_int(2)  # DWMWCP_ROUND
            dwm.DwmSetWindowAttribute(hwnd_ptr, 33, ctypes.byref(corner), ctypes.sizeof(corner))
            # Force a non-client repaint so the changes appear immediately.
            user32 = ctypes.windll.user32
            user32.SetWindowPos.argtypes = [
                ctypes.c_void_p, ctypes.c_void_p, ctypes.c_int, ctypes.c_int,
                ctypes.c_int, ctypes.c_int, ctypes.c_uint,
            ]
            user32.SetWindowPos(hwnd_ptr, None, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0004 | 0x0010)
            if not attr_ok:
                self.logger.debug("titlebar dark mode attribute not supported")
        except Exception:
            self.logger.debug("could not theme native titlebar", exc_info=True)

    def _t(self, zh: str, en: str, ja: str) -> str:
        language = str(getattr(self.config, "language", "zh") or "zh") if self.config is not None else "zh"
        # 静态文案优先走 i18n_desktop.json 单一来源；表缺项时回退到内联三元组。
        return desktop_i18n.translate(zh, en, ja, language)

    def _notify(self, title: str, message: str) -> bool:
        if not self.tray or not self._tray_ready.is_set():
            return False
        try:
            self.tray.notify(message, title)
            return True
        except Exception:
            return False

    def notify_test(self) -> bool:
        return self._notify(
            self._t("时隅通知", "Nookhour notification", "Nookhour 通知"),
            self._t(
                "通知工作正常。每天的小结和提醒会在这里出现。",
                "Notifications are working. Daily summaries and reminders will appear here.",
                "通知は正常です。毎日のまとめとリマインダーがここに表示されます。",
            ),
        )

    def on_closing(self) -> bool:
        if self._quitting.is_set() or self._close_allowed.is_set():
            return True
        if not self.tray or not self._tray_ready.is_set():
            # Never leave the user with an invisible app when the tray is absent.
            self._close_allowed.set()
            self._quitting.set()
            return True

        behavior = str(getattr(self.config, "close_behavior", "tray") or "tray")
        if behavior == "quit":
            self._close_allowed.set()
            self._quitting.set()
            try:
                self.tray.stop()
            except Exception:
                pass
            return True
        if behavior == "ask":
            choice = ctypes.windll.user32.MessageBoxW(
                0,
                self._t(
                    "是否最小化到系统托盘？\n\n是：继续在后台记录\n否：退出时隅\n取消：保持窗口打开",
                    "Minimize to the system tray?\n\nYes: keep recording in the background\nNo: quit Nookhour\nCancel: keep the window open",
                    "システムトレイに最小化しますか？\n\nはい：バックグラウンドで記録を続ける\nいいえ：Nookhourを終了\nキャンセル：ウィンドウを開いたままにする",
                ),
                TITLE,
                0x23,  # MB_YESNOCANCEL | MB_ICONQUESTION
            )
            if choice == 7:  # IDNO
                self._close_allowed.set()
                self._quitting.set()
                try:
                    self.tray.stop()
                except Exception:
                    pass
                return True
            if choice != 6:  # IDCANCEL
                return False

        try:
            self.window.hide()
        except Exception:
            self.logger.exception("could not hide window")
        if not getattr(self.config, "close_hint_seen", False):
            self._notify(
                self._t("时隅仍在后台记录", "Nookhour is still recording", "Nookhourはバックグラウンドで記録中です"),
                self._t(
                    "关闭窗口不会停止记录，可从系统托盘重新打开。",
                    "Closing the window won't stop recording. Reopen it from the system tray.",
                    "ウィンドウを閉じても記録は続きます。タスクトレイから再度開けます。",
                ),
            )
            try:
                self.config.update({"close_hint_seen": True})
            except Exception:
                pass
        return False

    def play_boot_sound(self) -> None:
        if self.config is not None and (
            not self.config.boot_sound or self.config.low_memory_mode
        ):
            return
        style = getattr(self.config, "boot_style", "classic") if self.config is not None else "classic"
        custom = self.data_dir / "boot-sound.wav"
        if custom.exists():
            sound = custom
        else:
            sound = BOOT_SOUND_HG if style == "hypergryph" and BOOT_SOUND_HG.exists() else BOOT_SOUND
        if not sound.exists():
            return
        try:
            winsound.PlaySound(
                str(sound),
                winsound.SND_FILENAME | winsound.SND_ASYNC | winsound.SND_NODEFAULT,
            )
        except Exception:
            self.logger.exception("could not play boot sound")

    def trigger_boot_animation(self) -> None:
        with self._boot_lock:
            if self._boot_played:
                return
            self._boot_played = True
        if self.config is None or self.config.boot_animation:
            try:
                self.window.evaluate_js("window.playBootSequence && window.playBootSequence()")
            except Exception:
                self.logger.exception("could not trigger boot animation")
        threading.Timer(0.12, self.play_boot_sound).start()

    def toggle_window(self, *_args: Any) -> None:
        if not self.window:
            return
        try:
            hwnd = self._hwnd or int(ctypes.windll.user32.FindWindowW(None, TITLE) or 0)
            user32 = ctypes.windll.user32
            visible = bool(hwnd and user32.IsWindowVisible(ctypes.c_void_p(hwnd)))
            iconic = bool(hwnd and user32.IsIconic(ctypes.c_void_p(hwnd)))
            if visible and not iconic:
                self.window.minimize()
            else:
                self.show_window()
        except Exception:
            self.logger.exception("could not toggle window")

    def show_window(self, *_args: Any) -> None:
        if not self.window:
            return
        try:
            self.window.show()
            self.window.restore()
            bring_to_front()
            if not self._boot_played:
                self.trigger_boot_animation()
        except Exception:
            self.logger.exception("could not show window")

    def focus_window(self) -> None:
        self.show_window()

    # -------------------------------------------------------------------- tray
    def _tray_image(self) -> Image.Image:
        try:
            resample = getattr(Image, "Resampling", Image).LANCZOS
            return Image.open(ICON_PNG).convert("RGBA").resize((64, 64), resample)
        except Exception:
            return Image.new("RGBA", (64, 64), (28, 43, 35, 255))

    def _update_tray(self) -> None:
        if not self.tray:
            return
        try:
            self.tray.title = self._tray_title()
            self.tray.menu = self._tray_menu()
            self.tray.update_menu()
        except Exception:
            self.logger.exception("could not refresh tray")

    def pause(self, *_args: Any) -> None:
        if not self.tracker.paused:
            self.tracker.pause()
            self._notify(
                self._t("记录已暂停", "Recording paused", "記録を一時停止しました"),
                self._t(
                    "时隅仍在托盘，点击“继续记录”即可恢复。",
                    "Nookhour is still in the tray. Choose Resume recording to continue.",
                    "Nookhourはトレイに残っています。「記録を再開」で再開できます。",
                ),
            )
        self._update_tray()

    def resume(self, *_args: Any) -> None:
        if self.tracker.paused:
            self.tracker.resume()
        self._update_tray()

    def open_data_dir(self, *_args: Any) -> None:
        try:
            os.startfile(str(self.data_dir))
        except OSError:
            self.logger.exception("could not open data folder")

    def open_settings(self, *_args: Any) -> None:
        self.show_window()
        try:
            self.window.evaluate_js("setTimeout(() => document.querySelector('#settingsBtn')?.click(), 180)")
        except Exception:
            self.logger.exception("could not open settings from tray")

    def save_text_file(self, filename: str, content: str) -> str | None:
        """Show a native Save As dialog and write a UTF-8 text file."""
        if not self.window:
            return None
        result = self.window.create_file_dialog(
            webview.FileDialog.SAVE,
            save_filename=filename,
            file_types=("Markdown (*.md)",),
        )
        if not result:
            return None
        path = Path(result[0] if isinstance(result, (list, tuple)) else result)
        path.write_text(content, encoding="utf-8")
        return str(path)

    def save_binary_file(self, filename: str, payload: bytes) -> str | None:
        """Show a native Save As dialog and write a backup file (json/db/csv)."""
        if not self.window:
            return None
        suffix = Path(filename).suffix.lower()
        file_types = {
            ".json": ("JSON 备份 (*.json)",),
            ".db": ("SQLite 数据库 (*.db)",),
            ".csv": ("CSV 表格 (*.csv)",),
        }.get(suffix, ("所有文件 (*.*)",))
        result = self.window.create_file_dialog(
            webview.FileDialog.SAVE,
            save_filename=filename,
            file_types=file_types,
        )
        if not result:
            return None
        path = Path(result[0] if isinstance(result, (list, tuple)) else result)
        if suffix and path.suffix.lower() != suffix:
            path = path.with_suffix(suffix)
        path.write_bytes(payload)
        return str(path)

    def _display_app(self, app: str) -> str:
        names = getattr(self.config, "app_names", {}) if self.config is not None else {}
        return str(names.get(app) or app)

    def _fmt_duration(self, seconds: float) -> str:
        total = max(0, int(seconds))
        hours, minutes = total // 3600, (total % 3600) // 60
        language = str(getattr(self.config, "language", "zh") or "zh") if self.config is not None else "zh"
        if language == "en":
            return f"{hours}h {minutes}m" if hours else f"{minutes}m"
        if language == "ja":
            return f"{hours}時間{minutes}分" if hours else f"{minutes}分"
        return f"{hours} 小时 {minutes} 分钟" if hours else f"{minutes} 分钟"

    def _today_overview(self) -> tuple[int, list[tuple[str, int]]]:
        if not self.store:
            return 0, []
        now = time.time()
        day = datetime.now().astimezone().date()
        start = analytics.day_start(day)
        end = min(analytics.day_end(day), now)
        if end <= start:
            return 0, []
        totals: dict[str, float] = {}
        total = 0.0
        try:
            rows = analytics.clip_segments(self.store.range_segments(start, end), start, end)
        except Exception:
            self.logger.exception("could not build tray overview")
            return 0, []
        for row in rows:
            if row.get("kind") != "active":
                continue
            duration = max(0.0, float(row.get("end", 0)) - float(row.get("start", 0)))
            if duration <= 0:
                continue
            app = str(row.get("app") or "")
            totals[app] = totals.get(app, 0.0) + duration
            total += duration
        top = sorted(totals.items(), key=lambda item: item[1], reverse=True)[:3]
        return int(round(total)), [(app, int(round(seconds))) for app, seconds in top]

    def _tray_menu(self) -> Menu:
        total, top_apps = self._today_overview()
        snapshot = self.tracker.snapshot() if self.tracker else {"status": "waiting", "app": ""}
        today_text = self._t(
            f"今天已使用 {self._fmt_duration(total)}",
            f"Today: {self._fmt_duration(total)}",
            f"今日: {self._fmt_duration(total)}",
        )
        if self.tracker and self.tracker.paused:
            current_text = self._t("记录已暂停", "Recording paused", "記録を一時停止中")
        elif snapshot.get("status") == "active" and snapshot.get("app"):
            current_text = self._t(
                f"正在使用：{self._display_app(str(snapshot['app']))}",
                f"Now: {self._display_app(str(snapshot['app']))}",
                f"使用中：{self._display_app(str(snapshot['app']))}",
            )
        elif snapshot.get("status") == "idle":
            current_text = self._t("暂时离开", "Away", "離席中")
        else:
            current_text = self._t("等待记录", "Waiting", "記録待機中")
        top_entries = [
            MenuItem(
                f"{self._display_app(app)}  ·  {self._fmt_duration(seconds)}",
                self._noop,
                enabled=False,
            )
            for app, seconds in top_apps
        ]
        if not top_entries:
            top_entries = [MenuItem(self._t("暂无记录", "No records", "記録なし"), self._noop, enabled=False)]
        return Menu(
            MenuItem(today_text, self._noop, enabled=False),
            MenuItem(current_text, self._noop, enabled=False),
            MenuItem(self._t("今天使用最多", "Top apps today", "本日の上位アプリ"), Menu(*top_entries)),
            Menu.SEPARATOR,
            MenuItem(
                self._t("最小化/还原时隅", "Minimize/restore Nookhour", "Nookhourを最小化/復元"),
                self.toggle_window,
                default=True,
            ),
            Menu.SEPARATOR,
            MenuItem(
                self._t("暂停记录", "Pause recording", "記録を一時停止"),
                self.pause,
                enabled=lambda item: not self.tracker.paused,
            ),
            MenuItem(
                self._t("继续记录", "Resume recording", "記録を再開"),
                self.resume,
                enabled=lambda item: self.tracker.paused,
            ),
            Menu.SEPARATOR,
            MenuItem(self._t("打开数据文件夹", "Open data folder", "データフォルダを開く"), self.open_data_dir),
            MenuItem(self._t("设置", "Settings", "設定"), self.open_settings),
            MenuItem(self._t("退出时隅", "Quit Nookhour", "Nookhourを終了"), self.quit_app),
        )

    @staticmethod
    def _noop(*_args: Any) -> None:
        return None

    def _tray_title(self) -> str:
        if self.tracker and self.tracker.paused:
            return self._t("时隅 · 已暂停", "Nookhour · Paused", "Nookhour・一時停止中")
        total, _ = self._today_overview()
        snapshot = self.tracker.snapshot() if self.tracker else {"status": "waiting", "app": ""}
        if snapshot.get("status") == "active" and snapshot.get("app"):
            app = self._display_app(str(snapshot["app"]))
            return self._t(
                f"时隅 · 今天 {self._fmt_duration(total)} · {app}",
                f"Nookhour · Today {self._fmt_duration(total)} · {app}",
                f"Nookhour・今日 {self._fmt_duration(total)}・{app}",
            )
        return self._t(
            f"时隅 · 今天 {self._fmt_duration(total)}",
            f"Nookhour · Today {self._fmt_duration(total)}",
            f"Nookhour・今日 {self._fmt_duration(total)}",
        )

    def refresh_language(self) -> None:
        """Refresh native tray labels after the UI language changes."""
        if not self.tray:
            return
        try:
            self._update_tray()
        except Exception:
            self.logger.exception("could not refresh tray language")

    def _promote_tray_icon(self) -> None:
        """Best-effort promotion of our Shell_NotifyIcon entry in Windows 11.

        Windows 11 keeps new tray icons in the overflow flyout by default. The
        per-icon preference lives in HKCU and can be set by the owning app.
        Explorer may apply it on the next icon creation or after a restart.
        """
        if os.name != "nt":
            return
        try:
            import winreg

            exe = os.path.normcase(os.path.abspath(sys.executable))
            root = winreg.OpenKey(
                winreg.HKEY_CURRENT_USER,
                r"Control Panel\NotifyIconSettings",
                0,
                winreg.KEY_READ | winreg.KEY_WRITE,
            )
            promoted = 0
            try:
                count = winreg.QueryInfoKey(root)[0]
                for index in range(count):
                    name = winreg.EnumKey(root, index)
                    try:
                        key = winreg.OpenKey(
                            root, name, 0, winreg.KEY_READ | winreg.KEY_SET_VALUE
                        )
                    except OSError:
                        continue
                    try:
                        try:
                            value = winreg.QueryValueEx(key, "ExecutablePath")[0]
                        except OSError:
                            continue
                        candidate = os.path.normcase(
                            os.path.abspath(os.path.expandvars(str(value)))
                        )
                        if candidate != exe:
                            continue
                        winreg.SetValueEx(key, "IsPromoted", 0, winreg.REG_DWORD, 1)
                        try:
                            winreg.SetValueEx(
                                key, "InitialTooltip", 0, winreg.REG_SZ, "时隅 Nookhour"
                            )
                        except OSError:
                            pass
                        promoted += 1
                    finally:
                        winreg.CloseKey(key)
            finally:
                winreg.CloseKey(root)
            if promoted:
                self.logger.info("promoted %s tray icon(s) for %s", promoted, exe)
        except Exception:
            # Missing key or a locked registry is harmless; the icon still works.
            self.logger.debug("could not promote tray icon", exc_info=True)

    def _run_tray(self) -> None:
        try:
            icon = pystray.Icon(
                "Nookhour",
                self._tray_image(),
                self._t("时隅 · 记录中", "Nookhour · Recording", "Nookhour・記録中"),
                self._tray_menu(),
            )
            self.tray = icon

            def on_ready(_icon: Any) -> None:
                # A custom setup callback must explicitly show the icon;
                # pystray's default setup is replaced when setup= is passed.
                _icon.visible = True
                self._tray_ready.set()
                self._promote_tray_icon()
                self._update_tray()
                if not self._tray_refresher_started:
                    self._tray_refresher_started = True
                    threading.Thread(target=self._tray_refresh_loop, name="tray-refresh", daemon=True).start()

            icon.run(setup=on_ready)
        except Exception:
            self.logger.exception("system tray failed")

    def _tray_refresh_loop(self) -> None:
        while not self._quitting.wait(30):
            self._update_tray()

    def start_tray(self) -> None:
        if not self.enable_tray:
            return
        self._promote_tray_icon()
        threading.Thread(target=self._run_tray, name="tray", daemon=True).start()

    # -------------------------------------------------------------------- quit
    def apply_webview_memory_target(self) -> None:
        """Ask WebView2 to keep its caches and background memory low."""
        last_error: Exception | None = None
        for _ in range(30):
            try:
                native = getattr(self.window, "native", None)
                browser = getattr(native, "browser", None)
                control = getattr(browser, "webview", None)
                if control is not None:
                    def set_low(_control: Any = control) -> None:
                        try:
                            core = _control.CoreWebView2
                            if core is None:
                                return
                            from Microsoft.Web.WebView2.Core import (
                                CoreWebView2MemoryUsageTargetLevel,
                            )

                            core.MemoryUsageTargetLevel = (
                                CoreWebView2MemoryUsageTargetLevel.Low
                            )
                            self.logger.info("WebView2 memory target set to low")
                        except Exception:
                            self.logger.exception("could not apply WebView2 memory target")

                    from System import Action

                    self._memory_action = Action(set_low)
                    control.BeginInvoke(self._memory_action)
                    return
            except Exception as exc:
                last_error = exc
            time.sleep(0.25)
        self.logger.warning("could not set WebView2 memory target: %s", last_error)

    def restart_app(self) -> bool:
        """Relaunch this copy after the current process releases its instance lock."""
        try:
            app_dir = Path(__file__).resolve().parent
            desktop = app_dir / "desktop.py"
            python = Path(sys.executable).resolve()
            if not desktop.exists() or not python.exists():
                return False
            launch = f'"{python}" "{desktop}"'
            helper = self.data_dir / "restart-nookhour.vbs"
            vbs = "\r\n".join(
                [
                    'Set sh = CreateObject("WScript.Shell")',
                    "WScript.Sleep 4000",
                    f'sh.Run "{launch.replace(chr(34), chr(34) * 2)}", 1, False',
                    'CreateObject("Scripting.FileSystemObject").DeleteFile WScript.ScriptFullName',
                ]
            )
            helper.write_text(vbs, encoding="utf-8")
            shell32 = ctypes.windll.shell32
            shell32.ShellExecuteW.argtypes = [
                ctypes.c_void_p, ctypes.c_wchar_p, ctypes.c_wchar_p,
                ctypes.c_wchar_p, ctypes.c_wchar_p, ctypes.c_int,
            ]
            shell32.ShellExecuteW.restype = ctypes.c_void_p
            result = shell32.ShellExecuteW(
                None, "open", "wscript.exe", f'"{helper}"', str(app_dir), 1
            )
            if not result or int(result) <= 32:
                return False
            threading.Timer(0.45, self.quit_app).start()
            return True
        except Exception:
            self.logger.exception("could not restart app")
            return False

    def quit_app(self, *_args: Any) -> None:
        if self._quitting.is_set():
            return
        self.logger.info("desktop quit requested")
        self._quitting.set()
        self._close_allowed.set()
        if self.tray:
            try:
                self.tray.stop()
            except Exception:
                pass
        if self.window:
            try:
                self.window.destroy()
            except Exception:
                self.logger.exception("could not destroy window")

    @property
    def quitting(self) -> bool:
        return self._quitting.is_set()

    def cleanup(self, server: DashboardHTTPServer | None, port_file: Path) -> None:
        if self._cleanup_done.is_set():
            return
        self._cleanup_done.set()
        self._quitting.set()
        if self._native_chrome is not None:
            try:
                self._native_chrome.Uninstall()
            except Exception:
                pass
        try:
            if self.tray:
                self.tray.stop()
        except Exception:
            pass
        try:
            if server:
                server.stop()
        except Exception:
            self.logger.exception("stopping server")
        try:
            self.tracker.stop()
        except Exception:
            self.logger.exception("stopping tracker")
        try:
            if self.store:
                self.store.maintenance()
                self.store.close()
        except Exception:
            pass
        try:
            data = read_port_file(port_file) or {}
            if int(data.get("pid", -1)) == os.getpid():
                port_file.unlink(missing_ok=True)
        except Exception:
            pass
        try:
            time.sleep(0.6)
            prune_webview_cache(self.data_dir, self.logger)
        except Exception:
            pass


def _watch_background_startup(controller: DesktopController, window: Any) -> None:
    time.sleep(2.5)
    if controller.quitting:
        return
    if not controller._tray_ready.is_set():
        try:
            window.show()
        except Exception:
            pass


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=TITLE)
    parser.add_argument("--background", action="store_true", help="start minimized to the tray")
    parser.add_argument("--no-tray", action="store_true", help="disable the system tray")
    parser.add_argument("--port", type=int, default=None)
    parser.add_argument("--data-dir", type=str, default=None)
    parser.add_argument("--demo", action="store_true", help="use isolated demo data")
    args = parser.parse_args(argv)

    if os.name != "nt":
        message_box("时隅目前仅支持 Windows。")
        return 2
    if not webview2_available():
        message_box(
            "没有检测到 Microsoft Edge WebView2 Runtime。\n\n"
            "时隅窗口需要 WebView2。请先从微软官网安装 WebView2 Runtime：\n"
            "https://developer.microsoft.com/microsoft-edge/webview2/\n\n"
            "或使用 app.py 的浏览器面板版本。",
            error=False,
        )
        return 2

    data_dir = (
        Path(args.data_dir).expanduser().resolve()
        if args.data_dir
        else (APP_DIR / "demo_data" if args.demo else default_data_dir())
    )
    data_dir.mkdir(parents=True, exist_ok=True)
    logger = setup_logging(data_dir)
    port_file = data_dir / "server.json"

    if not args.demo and not acquire_single_instance():
        previous = read_port_file(port_file)
        old_url = str(previous.get("url", "")) if previous else ""
        if old_url:
            existing_instance(old_url, False, str(previous.get("token") or "1"))
        return 0

    previous = read_port_file(port_file)
    if previous and not args.demo:
        old_url = str(previous.get("url", ""))
        # Fall back to the legacy fixed header for an old version that may
        # still be running and predates per-session tokens.
        token = str(previous.get("token") or "1")
        if old_url and existing_instance(old_url, args.background, token):
            return 0
        time.sleep(0.35)
        if old_url and existing_instance(old_url, args.background, token):
            return 0

    if not args.demo:
        prune_webview_cache(data_dir, logger)

    if args.demo:
        from demo import DemoTracker, seed_demo

    store = Store(data_dir / "timetrace.db")
    config = Config(data_dir / "settings.json")
    if config.low_memory_mode:
        store.set_low_memory(True)
        extra_args = os.environ.get("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", "").strip()
        if "--disable-gpu" not in extra_args:
            extra_args = f"{extra_args} --disable-gpu".strip()
        if "--js-flags=--max-old-space-size" not in extra_args:
            extra_args = f"{extra_args} --js-flags=--max-old-space-size=128".strip()
        os.environ["WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"] = extra_args
    from diagnostics import Diagnostics

    diagnostics = Diagnostics(data_dir)
    if args.demo:
        seed_demo(store)
        tracker: Any = DemoTracker()
    else:
        from tracker import Tracker

        tracker = Tracker(store, config, diagnostics)

    controller = DesktopController(
        tracker=tracker,
        data_dir=data_dir,
        logger=logger,
        background=args.background,
        enable_tray=not args.no_tray,
        store=store,
        config=config,
    )

    preferred = args.port
    if preferred is None:
        try:
            preferred = int(os.environ.get("TIMETRACE_PORT", "8765"))
        except ValueError:
            preferred = 8765
    port = find_port(preferred)
    try:
        server = DashboardHTTPServer(
            store=store,
            tracker=tracker,
            config=config,
            data_dir=data_dir,
            web_dir=WEB_DIR,
            port=port,
            on_quit=controller.quit_app,
            on_restart=controller.restart_app,
            on_window_metrics=controller.set_native_chrome_metrics,
            on_native_hover=controller.native_hover_zone,
            on_identity_change=controller.change_identity_mapping,
            on_focus=controller.focus_window,
            on_language_changed=controller.refresh_language,
            on_settings_changed=controller.apply_titlebar_theme,
            on_window_action=controller.window_action,
            on_window_resize=controller.window_resize,
            on_window_move=controller.window_move,
            on_save_file=controller.save_text_file,
            on_save_binary=controller.save_binary_file,
            on_notify_test=controller.notify_test,
            diagnostics=diagnostics,
            demo=args.demo,
        )
    except OSError as exc:
        logger.exception("could not start local server")
        store.close()
        message_box(f"本地服务启动失败：{exc}")
        return 1

    if not args.demo and not config.privacy_onboarded:
        tracker.pause()
    tracker.start()
    server.start()
    threading.Thread(
        target=notification_loop, args=(controller, server), name="notifications", daemon=True
    ).start()
    write_port_file(
        port_file,
        {
            "pid": os.getpid(),
            "port": server.port,
            "url": server.url,
            "version": APP_VERSION,
            "desktop": True,
            "token": server.token,
        },
    )
    try:
        store.prune(config.retention_days)
    except Exception:
        logger.exception("retention prune failed")

    try:
        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID("Timenook.App.1")
    except Exception:
        pass

    if config.low_memory_mode or not config.boot_animation:
        boot_query = "?boot=off"
    elif args.background:
        boot_query = "?boot=deferred"
    else:
        boot_query = ""
    boot_style = getattr(config, "boot_style", "classic")
    if boot_style not in {"classic", "hypergryph", "custom"}:
        boot_style = "classic"
    custom_media = None
    if boot_style == "custom":
        ext = str(getattr(config, "boot_custom", "") or "")
        media_path = data_dir / f"boot-custom.{ext}" if ext else None
        if not ext or media_path is None or not media_path.exists():
            boot_style = "classic"
        else:
            custom_media = (
                int(media_path.stat().st_mtime_ns),
                "video" if ext in {"mp4", "webm"} else "image",
            )
    boot_query += ("&" if boot_query else "?") + f"boot_style={boot_style}"
    if config.low_memory_mode:
        boot_query += "&low_memory=1"
    if custom_media:
        boot_query += f"&boot_media=1&boot_media_ver={custom_media[0]}&boot_kind={custom_media[1]}"
    # Hand the session token to the panel through the startup URL; the panel
    # then sends it back on every API request.
    boot_query += ("&" if boot_query else "?") + f"token={server.token}"
    start_url = server.url + boot_query
    window = webview.create_window(
        TITLE,
        start_url,
        width=1320,
        height=920,
        min_size=(980, 680),
        background_color="#111111",
        hidden=args.background,
        confirm_close=False,
        text_select=True,
        zoomable=True,
        frameless=True,
        easy_drag=False,
    )
    controller.attach_window(window)
    if not args.no_tray:
        controller.start_tray()
    titlebar_timer = threading.Timer(2.0, controller.apply_titlebar_theme)
    titlebar_timer.daemon = True
    titlebar_timer.start()

    def after_gui() -> None:
        threading.Timer(0.8, controller.install_native_chrome).start()
        if config.low_memory_mode:
            threading.Timer(2.0, controller.apply_webview_memory_target).start()
        if args.background and not args.no_tray:
            threading.Thread(
                target=_watch_background_startup, args=(controller, window), daemon=True
            ).start()
        elif not args.background and config.boot_sound and not config.low_memory_mode:
            threading.Timer(0.35, controller.play_boot_sound).start()

    logger.info("Nookhour %s desktop listening on %s (data: %s)", APP_VERSION, server.url, data_dir)
    try:
        webview.start(
            after_gui,
            gui="edgechromium",
            icon=str(ICON_ICO) if ICON_ICO.exists() else None,
            private_mode=False,
            storage_path=str(data_dir / "webview"),
        )
    except Exception:
        logger.exception("desktop window failed")
        if not args.background:
            message_box("时隅窗口启动失败。可以运行 app.py 使用浏览器面板版本。")
    finally:
        try:
            diagnostics.close()
        except Exception:
            logger.debug("diagnostics close failed", exc_info=True)
        controller.cleanup(server, port_file)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
