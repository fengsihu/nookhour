"""Small JSON-backed settings store."""
from __future__ import annotations

import json
import os
import re
import threading
from pathlib import Path
from typing import Any

DEFAULTS: dict[str, Any] = {
    "sample_seconds": 5,
    "idle_seconds": 120,
    "fullscreen_idle_exempt": True,
    "retention_days": 3650,
    "panel_opacity": 88,
    "chrome_opacity": 82,
    "background_veil": 62,
    "panel_blur": 16,
    "theme_color": "#355f4d",
    "theme_mode": "light",
    "theme_gradient": "",
    "ignored_apps": [],
    "title_keywords": [],
    "title_filter_mode": "mask",
    "privacy_onboarded": False,
    "app_colors": {},
    "app_categories": {},
    "app_names": {},
    "app_display_names": {},
    "boot_animation": True,
    "boot_style": "classic",
    "boot_custom": "",
    "boot_custom_name": "",
    "boot_sound_custom": "",
    "boot_sound_custom_name": "",
    "boot_sound": True,
    "language": "zh",
    "app_icon_style": "simple",
    "app_icon_styles": {},
    "font_scale": 100,
    "font_scale_small": 100,
    "font_scale_body": 100,
    "font_scale_large": 100,
    "close_behavior": "tray",
    "close_hint_seen": False,
    "shortcuts": {},
    "undo_steps": 10,
    "motion_follow_system": True,
    "motion_entrance": True,
    "motion_boot": True,
    "motion_charts": True,
    "goals": [],
    "notify_daily": False,
    "notify_daily_time": "22:00",
    "notify_weekly": False,
    "notify_weekly_day": 1,
    "notify_weekly_time": "09:00",
    "notify_goals": True,
    "notify_last_daily": "",
    "notify_last_weekly": "",
    "night_panel_tone": 50,
    "diagnostics_enabled": True,
    "diagnostics_full_title": False,
    "low_memory_mode": False,
}

SHORTCUT_DEFAULTS: dict[str, str] = {
    "prev_day": "ArrowLeft",
    "next_day": "ArrowRight",
    "today": "T",
    "toggle_tracking": "Ctrl+P",
    "focus_search": "/",
    "help": "?",
    "command_palette": "Ctrl+K",
    "undo": "Ctrl+Z",
}
_SHORTCUT_RE = re.compile(
    r"^(?:(?:Ctrl|Alt|Shift|Win)\+)*(?:[A-Z0-9]|Arrow(?:Left|Right|Up|Down)|"
    r"/|\?|,|\.|;|'|\[|\]|-|=|`|F(?:[1-9]|1[0-2])|Space|Home|End|PageUp|PageDown)$"
)
DEFAULTS["shortcuts"] = dict(SHORTCUT_DEFAULTS)

LIMITS = {
    "sample_seconds": (2, 30),
    "idle_seconds": (30, 1800),
    "retention_days": (7, 3650),
    "panel_opacity": (0, 100),
    "chrome_opacity": (0, 100),
    "background_veil": (0, 95),
    "panel_blur": (0, 30),
    "font_scale": (90, 120),
    "font_scale_small": (80, 130),
    "font_scale_body": (80, 130),
    "font_scale_large": (80, 130),
    "undo_steps": (3, 32),
    "notify_weekly_day": (1, 7),
    "night_panel_tone": (0, 100),
}

STRING_KEYS = {"theme_color", "theme_mode", "theme_gradient", "title_filter_mode", "language", "app_icon_style", "boot_style", "boot_custom", "boot_custom_name", "boot_sound_custom", "boot_sound_custom_name", "close_behavior", "notify_daily_time", "notify_weekly_time", "notify_last_daily", "notify_last_weekly"}
LIST_KEYS = {"ignored_apps", "title_keywords"}
BOOL_KEYS = {"privacy_onboarded", "boot_animation", "boot_sound", "close_hint_seen", "motion_follow_system", "motion_entrance", "motion_boot", "motion_charts", "notify_daily", "notify_weekly", "notify_goals", "diagnostics_enabled", "diagnostics_full_title", "low_memory_mode", "fullscreen_idle_exempt"}
DICT_KEYS = {
    "app_colors",
    "app_categories",
    "app_icon_styles",
    "app_names",
    "app_display_names",
    "shortcuts",
}
GOAL_KEY = "goals"
CATEGORY_KEYS = {"work", "communication", "learning", "entertainment", "other"}
_HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
_TIME_RE = re.compile(r"^(?:[01]\d|2[0-3]):[0-5]\d$")


class Config:
    def __init__(self, path: os.PathLike[str] | str):
        self.path = Path(path)
        self._lock = threading.RLock()
        self._data = dict(DEFAULTS)
        self._load()

    def _load(self) -> None:
        try:
            raw = json.loads(self.path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            raw = {}
        if isinstance(raw, dict):
            if "language" not in raw:
                marker = self.path.parent / "installer-language.txt"
                try:
                    marker_language = marker.read_text(encoding="utf-8").strip().lower()
                except OSError:
                    marker_language = ""
                if marker_language in {"zh", "en", "ja"}:
                    raw["language"] = marker_language
            for key in DEFAULTS:
                if key in raw:
                    if key in STRING_KEYS:
                        self._coerce_string(key, raw[key])
                    elif key in LIST_KEYS:
                        self._coerce_list(key, raw[key])
                    elif key in BOOL_KEYS:
                        self._coerce_bool(key, raw[key])
                    elif key in DICT_KEYS:
                        self._coerce_dict(key, raw[key])
                    elif key == GOAL_KEY:
                        self._coerce_goals(raw[key])
                    else:
                        self._coerce_into(key, raw[key])

    def _coerce_into(self, key: str, value: Any) -> None:
        try:
            number = int(value)
        except (TypeError, ValueError):
            return
        low, high = LIMITS[key]
        self._data[key] = min(high, max(low, number))

    def _coerce_string(self, key: str, value: Any) -> None:
        text = str(value or "").strip()
        if key == "theme_color" and _HEX.fullmatch(text):
            self._data[key] = text.lower()
        elif key == "theme_mode" and text in {"light", "dark"}:
            self._data[key] = text
        elif key == "theme_gradient":
            if not text:
                self._data[key] = ""
            elif re.fullmatch(r"#[0-9a-fA-F]{6},#[0-9a-fA-F]{6}", text):
                self._data[key] = text.lower()
        elif key == "title_filter_mode" and text in {"mask", "ignore"} or key == "language" and text in {"zh", "en", "ja"} or key == "app_icon_style" and text in {"simple", "native"} or key == "boot_style" and text in {"classic", "hypergryph", "custom"} or key == "boot_custom" and text in {"", "gif", "png", "jpg", "jpeg", "webp", "apng", "mp4", "webm"}:
            self._data[key] = text
        elif key == "boot_custom_name":
            self._data[key] = text[:120]
        elif key == "boot_sound_custom" and text in {"", "wav"}:
            self._data[key] = text
        elif key == "boot_sound_custom_name":
            self._data[key] = text[:120]
        elif key == "close_behavior" and text in {"tray", "quit", "ask"} or key in {"notify_daily_time", "notify_weekly_time"} and _TIME_RE.fullmatch(text):
            self._data[key] = text
        elif key in {"notify_last_daily", "notify_last_weekly"}:
            self._data[key] = text[:40]

    def _coerce_list(self, key: str, value: Any) -> None:
        if isinstance(value, str):
            values = [part.strip() for part in value.replace("\n", ",").split(",")]
        elif isinstance(value, (list, tuple)):
            values = [str(part).strip() for part in value]
        else:
            return
        cleaned: list[str] = []
        seen: set[str] = set()
        for item in values:
            item = item.strip()[:100]
            if not item:
                continue
            marker = item.casefold()
            if marker in seen:
                continue
            seen.add(marker)
            cleaned.append(item)
            if len(cleaned) >= 100:
                break
        self._data[key] = cleaned

    def _coerce_bool(self, key: str, value: Any) -> None:
        if isinstance(value, str):
            self._data[key] = value.strip().lower() in {"1", "true", "yes", "on"}
        else:
            self._data[key] = bool(value)

    def _coerce_dict(self, key: str, value: Any) -> None:
        if not isinstance(value, dict):
            return
        if key == "shortcuts":
            cleaned = dict(SHORTCUT_DEFAULTS)
            for raw_name, raw_value in value.items():
                name = str(raw_name or "").strip()
                if name not in SHORTCUT_DEFAULTS:
                    continue
                item = str(raw_value or "").strip()
                if _SHORTCUT_RE.fullmatch(item):
                    cleaned[name] = item
            self._data[key] = cleaned
            return
        cleaned: dict[str, str] = {}
        for raw_name, raw_value in value.items():
            name = str(raw_name or "").strip()[:120]
            if not name:
                continue
            if key in {"app_names", "app_display_names"}:
                display = str(raw_value or "").strip()[:60]
                if display:
                    cleaned[name] = display
                if len(cleaned) >= 200:
                    break
                continue
            item = str(raw_value or "").strip().lower()
            if key == "app_colors":
                if not _HEX.fullmatch(item):
                    continue
            elif key == "app_categories":
                if item not in CATEGORY_KEYS:
                    continue
            elif key == "app_icon_styles":
                if item not in {"simple", "native", "custom"}:
                    continue
            else:
                continue
            cleaned[name] = item
            if len(cleaned) >= 200:
                break
        self._data[key] = cleaned

    def _coerce_goals(self, value: Any) -> None:
        if not isinstance(value, list):
            return
        cleaned: list[dict[str, Any]] = []
        seen: set[tuple[str, str]] = set()
        for raw in value:
            if not isinstance(raw, dict):
                continue
            scope = str(raw.get("scope") or "").strip()
            key = str(raw.get("key") or "").strip()[:120]
            if scope not in {"app", "category"} or not key:
                continue
            if scope == "category" and key not in CATEGORY_KEYS:
                continue
            try:
                minutes = int(raw.get("minutes"))
            except (TypeError, ValueError):
                continue
            minutes = min(1440, max(1, minutes))
            marker = (scope, key)
            if marker in seen:
                continue
            seen.add(marker)
            cleaned.append({
                "scope": scope,
                "key": key,
                "minutes": minutes,
                "enabled": bool(raw.get("enabled", True)),
            })
            if len(cleaned) >= 50:
                break
        self._data["goals"] = cleaned

    @property
    def sample_seconds(self) -> int:
        with self._lock:
            return int(self._data["sample_seconds"])

    @property
    def idle_seconds(self) -> int:
        with self._lock:
            return int(self._data["idle_seconds"])

    @property
    def retention_days(self) -> int:
        with self._lock:
            return int(self._data["retention_days"])

    @property
    def ignored_apps(self) -> list[str]:
        with self._lock:
            return list(self._data["ignored_apps"])

    @property
    def title_keywords(self) -> list[str]:
        with self._lock:
            return list(self._data["title_keywords"])

    @property
    def title_filter_mode(self) -> str:
        with self._lock:
            return str(self._data["title_filter_mode"])

    @property
    def privacy_onboarded(self) -> bool:
        with self._lock:
            return bool(self._data["privacy_onboarded"])

    @property
    def app_colors(self) -> dict[str, str]:
        with self._lock:
            return dict(self._data["app_colors"])

    @property
    def app_categories(self) -> dict[str, str]:
        with self._lock:
            return dict(self._data["app_categories"])

    @property
    def app_names(self) -> dict[str, str]:
        with self._lock:
            return dict(self._data["app_names"])

    @property
    def app_display_names(self) -> dict[str, str]:
        """按稳定 app_id 记录的显示名（改名的真正落点）。"""
        with self._lock:
            return dict(self._data["app_display_names"])

    @property
    def app_icon_styles(self) -> dict[str, str]:
        with self._lock:
            return dict(self._data["app_icon_styles"])

    @property
    def boot_animation(self) -> bool:
        with self._lock:
            return bool(self._data["boot_animation"])

    @property
    def boot_style(self) -> str:
        with self._lock:
            return str(self._data["boot_style"])

    @property
    def boot_custom(self) -> str:
        with self._lock:
            return str(self._data["boot_custom"])

    @property
    def boot_custom_name(self) -> str:
        with self._lock:
            return str(self._data["boot_custom_name"])

    @property
    def boot_sound_custom(self) -> str:
        with self._lock:
            return str(self._data["boot_sound_custom"])

    @property
    def boot_sound_custom_name(self) -> str:
        with self._lock:
            return str(self._data["boot_sound_custom_name"])

    @property
    def boot_sound(self) -> bool:
        with self._lock:
            return bool(self._data["boot_sound"])

    @property
    def language(self) -> str:
        with self._lock:
            return str(self._data["language"])

    @property
    def theme_mode(self) -> str:
        with self._lock:
            return str(self._data["theme_mode"])

    @property
    def font_scale(self) -> int:
        with self._lock:
            return int(self._data["font_scale"])

    @property
    def font_scale_small(self) -> int:
        with self._lock:
            return int(self._data["font_scale_small"])

    @property
    def font_scale_body(self) -> int:
        with self._lock:
            return int(self._data["font_scale_body"])

    @property
    def font_scale_large(self) -> int:
        with self._lock:
            return int(self._data["font_scale_large"])

    @property
    def close_behavior(self) -> str:
        with self._lock:
            return str(self._data["close_behavior"])

    @property
    def close_hint_seen(self) -> bool:
        with self._lock:
            return bool(self._data["close_hint_seen"])

    @property
    def shortcuts(self) -> dict[str, str]:
        with self._lock:
            return dict(self._data["shortcuts"])

    @property
    def undo_steps(self) -> int:
        with self._lock:
            return int(self._data["undo_steps"])

    @property
    def motion_follow_system(self) -> bool:
        with self._lock:
            return bool(self._data["motion_follow_system"])

    @property
    def motion_entrance(self) -> bool:
        with self._lock:
            return bool(self._data["motion_entrance"])

    @property
    def motion_boot(self) -> bool:
        with self._lock:
            return bool(self._data["motion_boot"])

    @property
    def motion_charts(self) -> bool:
        with self._lock:
            return bool(self._data["motion_charts"])

    @property
    def goals(self) -> list[dict[str, Any]]:
        with self._lock:
            return [dict(row) for row in self._data["goals"]]

    @property
    def notify_daily(self) -> bool:
        with self._lock:
            return bool(self._data["notify_daily"])

    @property
    def notify_daily_time(self) -> str:
        with self._lock:
            return str(self._data["notify_daily_time"])

    @property
    def notify_weekly(self) -> bool:
        with self._lock:
            return bool(self._data["notify_weekly"])

    @property
    def notify_weekly_day(self) -> int:
        with self._lock:
            return int(self._data["notify_weekly_day"])

    @property
    def notify_weekly_time(self) -> str:
        with self._lock:
            return str(self._data["notify_weekly_time"])

    @property
    def notify_goals(self) -> bool:
        with self._lock:
            return bool(self._data["notify_goals"])

    @property
    def notify_last_daily(self) -> str:
        with self._lock:
            return str(self._data["notify_last_daily"])

    @property
    def notify_last_weekly(self) -> str:
        with self._lock:
            return str(self._data["notify_last_weekly"])

    @property
    def night_panel_tone(self) -> int:
        with self._lock:
            return int(self._data["night_panel_tone"])

    @property
    def diagnostics_enabled(self) -> bool:
        with self._lock:
            return bool(self._data["diagnostics_enabled"])

    @property
    def diagnostics_full_title(self) -> bool:
        with self._lock:
            return bool(self._data["diagnostics_full_title"])

    @property
    def low_memory_mode(self) -> bool:
        with self._lock:
            return bool(self._data["low_memory_mode"])

    def as_dict(self) -> dict[str, Any]:
        with self._lock:
            return dict(self._data)

    def update(self, values: dict[str, Any]) -> dict[str, Any]:
        with self._lock:
            for key, value in values.items():
                if key not in DEFAULTS:
                    continue
                if key in STRING_KEYS:
                    self._coerce_string(key, value)
                elif key in LIST_KEYS:
                    self._coerce_list(key, value)
                elif key in BOOL_KEYS:
                    self._coerce_bool(key, value)
                elif key in DICT_KEYS:
                    self._coerce_dict(key, value)
                elif key == GOAL_KEY:
                    self._coerce_goals(value)
                else:
                    self._coerce_into(key, value)
            self._data["sample_seconds"] = int(self._data["sample_seconds"])
            self.path.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.path.with_suffix(".tmp")
            tmp.write_text(
                json.dumps(self._data, ensure_ascii=False, indent=2), encoding="utf-8"
            )
            os.replace(tmp, self.path)
            return dict(self._data)
