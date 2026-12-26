"""Configuration and first-run language selection tests."""
from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from config import Config  # noqa: E402


class ConfigLanguageTests(unittest.TestCase):
    def test_installer_marker_sets_first_run_language(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            (folder / "installer-language.txt").write_text("en", encoding="utf-8")
            config = Config(folder / "settings.json")
            self.assertEqual(config.language, "en")

    def test_saved_language_wins_over_installer_marker(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            config = Config(folder / "settings.json")
            config.update({"language": "ja"})
            (folder / "installer-language.txt").write_text("en", encoding="utf-8")
            self.assertEqual(Config(folder / "settings.json").language, "ja")


    def test_font_scale_is_clamped(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            config = Config(Path(tmp) / "settings.json")
            config.update({"font_scale": 120})
            self.assertEqual(config.font_scale, 120)
            config.update({"font_scale": 999})
            self.assertEqual(config.font_scale, 120)

    def test_font_layer_scales_are_clamped(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            config = Config(Path(tmp) / "settings.json")
            config.update({"font_scale_small": 999, "font_scale_body": 70, "font_scale_large": 120})
            self.assertEqual(config.font_scale_small, 130)
            self.assertEqual(config.font_scale_body, 80)
            self.assertEqual(config.font_scale_large, 120)

    def test_boot_style_is_validated(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            config = Config(Path(tmp) / "settings.json")
            config.update({"boot_style": "hypergryph"})
            self.assertEqual(config.boot_style, "hypergryph")
            config.update({"boot_style": "other"})
            self.assertEqual(config.boot_style, "hypergryph")

    def test_custom_boot_media_is_validated(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            config = Config(Path(tmp) / "settings.json")
            config.update({"boot_style": "custom", "boot_custom": "gif", "boot_custom_name": "my intro.gif"})
            self.assertEqual(config.boot_style, "custom")
            self.assertEqual(config.boot_custom, "gif")
            self.assertEqual(config.boot_custom_name, "my intro.gif")
            config.update({"boot_custom": "../evil"})
            self.assertEqual(config.boot_custom, "gif")

    def test_per_app_icon_styles_are_validated(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            config = Config(Path(tmp) / "settings.json")
            config.update({"app_icon_styles": {"QQ": "native", "Custom": "custom", "Bad": "other"}})
            self.assertEqual(config.app_icon_styles, {"QQ": "native", "Custom": "custom"})
    def test_app_names_preserve_display_case(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            config = Config(Path(tmp) / "settings.json")
            config.update({"app_names": {"安装程序": "CLIP STUDIO PAINT"}})
            self.assertEqual(config.app_names, {"安装程序": "CLIP STUDIO PAINT"})
            reloaded = Config(Path(tmp) / "settings.json")
            self.assertEqual(reloaded.app_names["安装程序"], "CLIP STUDIO PAINT")

    def test_invalid_values_fall_back_to_chinese(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            (folder / "installer-language.txt").write_text("fr", encoding="utf-8")
            config = Config(folder / "settings.json")
            self.assertEqual(config.language, "zh")

    def test_close_behavior_is_validated(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            config = Config(Path(tmp) / "settings.json")
            self.assertEqual(config.close_behavior, "tray")
            self.assertFalse(config.close_hint_seen)
            config.update({"close_behavior": "quit", "close_hint_seen": True})
            self.assertEqual(config.close_behavior, "quit")
            self.assertTrue(config.close_hint_seen)
            config.update({"close_behavior": "banana"})
            self.assertEqual(config.close_behavior, "quit")

    def test_low_memory_mode_defaults_off_and_can_toggle(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            config = Config(Path(tmp) / "settings.json")
            self.assertFalse(config.low_memory_mode)
            config.update({"low_memory_mode": True})
            self.assertTrue(config.low_memory_mode)
            config.update({"low_memory_mode": False})
            self.assertFalse(config.low_memory_mode)

    def test_shortcuts_are_validated_and_completed(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            config = Config(Path(tmp) / "settings.json")
            self.assertEqual(config.shortcuts["today"], "T")
            config.update({"shortcuts": {
                "today": "Ctrl+T",
                "prev_day": "ArrowUp",
                "next_day": "Escape",
                "unknown": "X",
            }})
            self.assertEqual(config.shortcuts["today"], "Ctrl+T")
            self.assertEqual(config.shortcuts["prev_day"], "ArrowUp")
            self.assertEqual(config.shortcuts["next_day"], "ArrowRight")
            self.assertNotIn("unknown", config.shortcuts)
            self.assertEqual(set(config.shortcuts), {
                "prev_day", "next_day", "today", "toggle_tracking", "focus_search", "help", "command_palette", "undo",
            })

    def test_undo_steps_are_bounded(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            config = Config(Path(tmp) / "settings.json")
            self.assertEqual(config.undo_steps, 10)
            config.update({"undo_steps": 32})
            self.assertEqual(config.undo_steps, 32)
            config.update({"undo_steps": 1})
            self.assertEqual(config.undo_steps, 3)
            config.update({"undo_steps": 99})
            self.assertEqual(config.undo_steps, 32)

    def test_motion_preferences_default_on(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            config = Config(Path(tmp) / "settings.json")
            self.assertTrue(config.motion_follow_system)
            self.assertTrue(config.motion_entrance)
            self.assertTrue(config.motion_boot)
            self.assertTrue(config.motion_charts)
            config.update({
                "motion_follow_system": False,
                "motion_entrance": False,
                "motion_boot": False,
                "motion_charts": False,
            })
            self.assertFalse(config.motion_follow_system)
            self.assertFalse(config.motion_entrance)
            self.assertFalse(config.motion_boot)
            self.assertFalse(config.motion_charts)

    def test_goals_are_validated(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            config = Config(Path(tmp) / "settings.json")
            config.update({"goals": [
                {"scope": "app", "key": "CSP", "minutes": 120, "enabled": True},
                {"scope": "category", "key": "entertainment", "minutes": 180},
                {"scope": "app", "key": "CSP", "minutes": 60},
                {"scope": "app", "key": "", "minutes": 60},
                {"scope": "category", "key": "invalid", "minutes": 60},
            ]})
            self.assertEqual(config.goals, [
                {"scope": "app", "key": "CSP", "minutes": 120, "enabled": True},
                {"scope": "category", "key": "entertainment", "minutes": 180, "enabled": True},
            ])

    def test_notification_times_are_validated(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            config = Config(Path(tmp) / "settings.json")
            self.assertFalse(config.notify_daily)
            self.assertEqual(config.notify_daily_time, "22:00")
            config.update({"notify_daily": True, "notify_daily_time": "07:30", "notify_weekly_day": 3})
            self.assertTrue(config.notify_daily)
            self.assertEqual(config.notify_daily_time, "07:30")
            self.assertEqual(config.notify_weekly_day, 3)
            config.update({"notify_daily_time": "25:99", "notify_weekly_day": 99})
            self.assertEqual(config.notify_daily_time, "07:30")
            self.assertEqual(config.notify_weekly_day, 7)

    def test_night_panel_tone_is_bounded(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            config = Config(Path(tmp) / "settings.json")
            self.assertEqual(config.night_panel_tone, 50)
            config.update({"night_panel_tone": 0})
            self.assertEqual(config.night_panel_tone, 0)
            config.update({"night_panel_tone": 100})
            self.assertEqual(config.night_panel_tone, 100)
            config.update({"night_panel_tone": 200})
            self.assertEqual(config.night_panel_tone, 100)
            config.update({"night_panel_tone": -10})
            self.assertEqual(config.night_panel_tone, 0)

    def test_theme_mode_property_tracks_updates(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            config = Config(Path(tmp) / "settings.json")
            self.assertEqual(config.theme_mode, "light")
            config.update({"theme_mode": "dark"})
            self.assertEqual(config.theme_mode, "dark")
