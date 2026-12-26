"""Small, local JSON store for editable weekly/monthly review notes."""
from __future__ import annotations

import json
import os
import threading
from pathlib import Path
from typing import Any

NOTE_FIELDS = ("highlights", "issues", "next", "notes")


def _clean_notes(value: Any) -> dict[str, str]:
    if not isinstance(value, dict):
        return dict.fromkeys(NOTE_FIELDS, "")
    return {field: str(value.get(field) or "")[:4000] for field in NOTE_FIELDS}


class ReportStore:
    def __init__(self, path: Path):
        self.path = Path(path)
        self._lock = threading.RLock()
        self._data: dict[str, dict[str, str]] = {}
        try:
            raw = json.loads(self.path.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                for key, value in raw.items():
                    if isinstance(key, str) and isinstance(value, dict):
                        self._data[key] = _clean_notes(value)
        except (OSError, ValueError):
            self._data = {}

    def get(self, key: str) -> dict[str, str]:
        with self._lock:
            return dict(self._data.get(key, _clean_notes({})))

    def save(self, key: str, notes: dict[str, Any]) -> dict[str, str]:
        with self._lock:
            cleaned = _clean_notes(notes)
            self._data[key] = cleaned
            self._write()
            return dict(cleaned)

    def clear(self) -> None:
        with self._lock:
            self._data = {}
            try:
                self.path.unlink(missing_ok=True)
            except OSError:
                pass

    def as_dict(self) -> dict[str, dict[str, str]]:
        with self._lock:
            return {key: dict(value) for key, value in self._data.items()}

    def replace(self, values: Any) -> None:
        if not isinstance(values, dict):
            return
        with self._lock:
            self._data = {
                str(key): _clean_notes(value)
                for key, value in values.items()
                if isinstance(key, str) and isinstance(value, dict)
            }
            self._write()

    def _write(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(self._data, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(tmp, self.path)
