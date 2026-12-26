"""通知决策纯逻辑 + 桌面翻译单一来源的回归测试。"""
from __future__ import annotations

import sys
import unittest
from datetime import date, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import i18n_desktop as desktop_i18n  # noqa: E402
import notifications  # noqa: E402


class NotificationLogicTests(unittest.TestCase):
    def test_time_reached(self) -> None:
        now = datetime(2026, 1, 1, 22, 5, 0)
        self.assertTrue(notifications.notification_time_reached(now, "22:00"))
        self.assertFalse(notifications.notification_time_reached(now, "23:00"))
        self.assertFalse(notifications.notification_time_reached(now, "bad"))

    def test_daily_catchup_fires_once_and_latches(self) -> None:
        today = date(2026, 1, 3)
        # last_daily 是前天（1/1），早于昨天（1/2）→ 触发
        self.assertTrue(notifications.daily_catchup_due("2026-01-01", today, False))
        # last_daily 已是昨天（1/2）→ 不再触发（修复了原 "< today" 重复轰炸 bug）
        self.assertFalse(notifications.daily_catchup_due("2026-01-02", today, False))
        # 日常时间已到 → 不补发
        self.assertFalse(notifications.daily_catchup_due("2026-01-01", today, True))
        # 空 last_daily → 不补发
        self.assertFalse(notifications.daily_catchup_due("", today, False))

    def test_weekly_key_and_reached(self) -> None:
        now = datetime(2026, 1, 7, 9, 30)  # 周三 2026-01-07
        self.assertEqual(notifications.weekly_key(now), "2026-W02")
        self.assertTrue(notifications.weekly_reached(now, 3, "09:00"))
        self.assertFalse(notifications.weekly_reached(now, 5, "09:00"))  # 周五未到
        self.assertFalse(notifications.weekly_reached(now, 3, "10:00"))

    def test_goal_threshold_steps(self) -> None:
        self.assertEqual(notifications.goal_threshold(0, 0), 0)
        self.assertEqual(notifications.goal_threshold(50 * 60, 60 * 60), 80)
        self.assertEqual(notifications.goal_threshold(60 * 60, 60 * 60), 100)
        self.assertEqual(notifications.goal_threshold(30 * 60, 60 * 60), 0)

    def test_category_label_falls_back(self) -> None:
        self.assertEqual(notifications.category_label("work"), "工作")
        self.assertEqual(notifications.category_label("weird"), "weird")
        self.assertEqual(
            notifications.category_label("work", lambda zh, en, ja: ja),
            "仕事",
        )


class DesktopI18nTests(unittest.TestCase):
    def test_translate_hits_table_for_all_languages(self) -> None:
        self.assertEqual(desktop_i18n.translate("工作", "Work", "仕事", "zh"), "工作")
        self.assertEqual(desktop_i18n.translate("工作", "Work", "仕事", "en"), "Work")
        self.assertEqual(desktop_i18n.translate("工作", "Work", "仕事", "ja"), "仕事")

    def test_translate_falls_back_when_missing(self) -> None:
        # 表缺项时回退到内联三元组
        self.assertEqual(desktop_i18n.translate("未收录", "EN", "JA", "en"), "EN")
        self.assertEqual(desktop_i18n.translate("未收录", "EN", "JA", "ja"), "JA")

    def test_table_keys_are_present_and_valid(self) -> None:
        keys = desktop_i18n.keys()
        self.assertGreater(len(keys), 20)
        for key in keys:
            self.assertTrue(key.strip(), "空键出现在表中")


if __name__ == "__main__":
    unittest.main()
