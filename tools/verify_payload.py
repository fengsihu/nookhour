"""打包后自查：payload 是否为新品牌 Nookhour，兼容标识是否保留，源码是否同步。"""
from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAYLOAD = ROOT / "installer_build" / "payload"

BRAND_CHECKS = [
    ("server.py", 'APP_NAME = "nookhour"'),
    ("desktop.py", 'TITLE = "时隅 Nookhour"'),
    ("web/index.html", "BUILD 1.6.0"),
    ("web/app.js", "Nookhour"),
    ("i18n_translations.json", '"en": "Nookhour"'),
]
COMPAT_CHECKS = [
    ("server.py", "X-Timenook"),
    ("desktop.py", "Local\\\\Timenook.SingleInstance"),
    ("desktop.py", "Timenook.App.1"),
    ("web/app.js", '"timenook.lang"'),
    ("autostart.py", 'APP_NAME = "TimeTrace"'),
    ("server.py", '{"timetrace", "timenook", "nookhour"}'),
]
STALE_TEXT = ["Timenook-Setup", "PROGRAMS\\\\Timenook"]
SCAN_SUFFIXES = {".py", ".js", ".html", ".json", ".txt"}


def run_checks(rows: list[tuple[str, str]], label: str, expected: bool) -> int:
    problems = 0
    for name, needle in rows:
        path = PAYLOAD / name
        if not path.exists():
            print(f"MISSING {name}")
            problems += 1
            continue
        text = path.read_text(encoding="utf-8", errors="ignore")
        found = needle in text
        if found != expected:
            problems += 1
            print(f"BAD {label} {name}: {needle!r} found={found}")
        source = ROOT / name
        same = (
            source.exists()
            and source.stat().st_size == path.stat().st_size
            and source.read_bytes() == path.read_bytes()
        )
        if not same:
            problems += 1
            print(f"STALE {name}: payload 与源码不一致")
    return problems


def main() -> None:
    problems = run_checks(BRAND_CHECKS, "brand", True)
    problems += run_checks(COMPAT_CHECKS, "compat", True)
    for path in PAYLOAD.rglob("*"):
        if path.is_file() and path.suffix in SCAN_SUFFIXES:
            text = path.read_text(encoding="utf-8", errors="ignore").lower()
            for needle in STALE_TEXT:
                if needle.lower() in text:
                    print(f"STALE brand in {path.relative_to(PAYLOAD)}: {needle}")
                    problems += 1
    caches = list(PAYLOAD.rglob("__pycache__"))
    if caches:
        print(f"STALE __pycache__ dirs: {len(caches)}")
        problems += 1
    print("RESULT:", "OK" if problems == 0 else f"{problems} problem(s)")


if __name__ == "__main__":
    main()
