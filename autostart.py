"""Per-user auto-start registration for Nookhour (HKCU Run)."""
from __future__ import annotations

import re
import sys
import winreg
from pathlib import Path

APP_NAME = "TimeTrace"  # legacy registry value name; keep for upgrades
RUN_KEY = r"Software\Microsoft\Windows\CurrentVersion\Run"
BASE_DIR = Path(__file__).resolve().parent
_QUOTED = re.compile(r'"([^"]+)"')


def launch_command() -> str:
    if getattr(sys, "frozen", False):
        exe = Path(sys.executable).resolve()
        return f'"{exe}" --background'

    python = Path(sys.executable).resolve()
    if python.name.lower() == "python.exe":
        pythonw = python.with_name("pythonw.exe")
        if pythonw.exists():
            python = pythonw
    script = BASE_DIR / "desktop.py"
    return f'"{python}" "{script}" --background'


def _read() -> str | None:
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY, 0, winreg.KEY_READ) as key:
            value, _ = winreg.QueryValueEx(key, APP_NAME)
            return str(value)
    except FileNotFoundError:
        return None
    except OSError:
        return None


def is_enabled() -> bool:
    return bool(_read())


def enabled_command() -> str:
    return _read() or ""


def command_targets(command: str) -> list[Path]:
    """Executable and script paths referenced by a Run value."""
    if not command:
        return []
    quoted = _QUOTED.findall(command)
    if quoted:
        return [Path(item) for item in quoted]
    head = command.split(" --")[0].strip()
    return [Path(head)] if head else []


def is_stale() -> bool:
    """True when a Run entry exists but points at files that no longer exist."""
    targets = command_targets(enabled_command())
    if not targets:
        return False
    return not all(path.exists() for path in targets)


def repair_if_stale() -> bool:
    """Rewrite a Run entry that points at a moved or deleted installation.

    Returns True when the registry value was changed.
    """
    command = enabled_command()
    if not command:
        return False
    expected = launch_command()
    if command == expected:
        return False
    if not is_stale():
        return False
    try:
        with winreg.CreateKeyEx(
            winreg.HKEY_CURRENT_USER, RUN_KEY, 0, winreg.KEY_SET_VALUE
        ) as key:
            winreg.SetValueEx(key, APP_NAME, 0, winreg.REG_SZ, expected)
    except OSError:
        return False
    return True


def set_enabled(enabled: bool) -> bool:
    if enabled:
        command = launch_command()
        with winreg.CreateKeyEx(
            winreg.HKEY_CURRENT_USER, RUN_KEY, 0, winreg.KEY_SET_VALUE
        ) as key:
            winreg.SetValueEx(key, APP_NAME, 0, winreg.REG_SZ, command)
    else:
        try:
            with winreg.OpenKey(
                winreg.HKEY_CURRENT_USER, RUN_KEY, 0, winreg.KEY_SET_VALUE
            ) as key:
                winreg.DeleteValue(key, APP_NAME)
        except FileNotFoundError:
            pass
        except OSError:
            pass
    return is_enabled()


def status() -> dict:
    return {
        "enabled": is_enabled(),
        "command": enabled_command(),
        "expected": launch_command(),
        "stale": is_stale(),
        "supported": True,
    }
