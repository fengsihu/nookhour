"""Local, privacy-aware sampling diagnostics.

The tracker emits one decision record per sample.  Records are kept in a small
in-memory ring for the live panel and appended asynchronously to rotating JSONL
files for post-mortem inspection.
"""
from __future__ import annotations

import copy
import gzip
import io
import json
import logging
import os
import queue
import re
import threading
import time
import zipfile
from collections import deque
from datetime import datetime
from pathlib import Path
from typing import Any

LOG = logging.getLogger("timetrace.diagnostics")

_TRACE_GLOB = "trace*.jsonl*"
_USER_PATH = re.compile(r"(?i)((?:[A-Z]:)?\\Users\\)[^\\]+")


def _redact_path(value: str) -> str:
    if not value:
        return ""
    return _USER_PATH.sub(r"\1<user>", str(value))


class Diagnostics:
    """Rolling in-memory + on-disk diagnostic event store."""

    def __init__(
        self,
        data_dir: os.PathLike[str] | str,
        *,
        max_memory: int = 120,
        max_file_bytes: int = 2 * 1024 * 1024,
        max_files: int = 5,
        retention_days: int = 7,
    ):
        self.directory = Path(data_dir) / "diagnostics"
        self.directory.mkdir(parents=True, exist_ok=True)
        self.trace_path = self.directory / "trace.jsonl"
        self.max_memory = max(20, int(max_memory))
        self.max_file_bytes = max(64 * 1024, int(max_file_bytes))
        self.max_files = max(2, int(max_files))
        self.retention_days = max(1, int(retention_days))
        self._memory: deque[dict[str, Any]] = deque(maxlen=self.max_memory)
        self._queue: queue.Queue[str | None] = queue.Queue(maxsize=2000)
        self._write_lock = threading.RLock()
        self._memory_lock = threading.RLock()
        self._stop = threading.Event()
        self._closed = False
        self._sequence = 0
        self._dropped = 0
        self._writer = threading.Thread(
            target=self._write_loop, name="diagnostics-writer", daemon=True
        )
        self._writer.start()

    # ------------------------------------------------------------------ input
    def record(self, sample: dict[str, Any], *, full_title: bool = False) -> None:
        if self._closed:
            return
        with self._memory_lock:
            self._sequence += 1
            sequence = self._sequence
            live = self._prepare(sample, sequence, mask_title=False)
            stored = self._prepare(sample, sequence, mask_title=not full_title)
            self._memory.append(live)
        line = json.dumps(stored, ensure_ascii=False, separators=(",", ":"))
        try:
            self._queue.put_nowait(line)
        except queue.Full:
            self._dropped += 1

    # ----------------------------------------------------------------- output
    def snapshot(self, limit: int = 50) -> list[dict[str, Any]]:
        with self._memory_lock:
            records = list(self._memory)
        return records[-max(1, int(limit)) :]

    def latest(self, *, mask_title: bool = True) -> dict[str, Any] | None:
        with self._memory_lock:
            if self._memory:
                item = copy.deepcopy(self._memory[-1])
                if mask_title and item.get("title"):
                    item["title"] = "•••"
                    item["title_masked"] = True
                return item
        records = self.query(seconds=24 * 3600, limit=1, mask_titles=mask_title)
        return records[0] if records else None

    def query(
        self, *, seconds: int = 300, limit: int = 300, mask_titles: bool = True
    ) -> list[dict[str, Any]]:
        cutoff = time.time() - max(1, int(seconds))
        limit = max(1, min(2000, int(limit)))
        found: dict[int, dict[str, Any]] = {}
        with self._memory_lock:
            memory = list(self._memory)
        for item in memory:
            if float(item.get("ts") or 0) >= cutoff:
                row = copy.deepcopy(item)
                if mask_titles and row.get("title"):
                    row["title"] = "•••"
                    row["title_masked"] = True
                found[int(row.get("seq") or 0)] = row
        for path in self._trace_files(newest_first=True):
            if len(found) >= limit:
                break
            for item in self._read_file(path):
                try:
                    ts = float(item.get("ts") or 0)
                except (TypeError, ValueError):
                    continue
                if ts < cutoff:
                    continue
                seq = int(item.get("seq") or 0)
                if seq and seq not in found:
                    found[seq] = item
                if len(found) >= limit:
                    break
        ordered = sorted(found.values(), key=lambda item: (float(item.get("ts") or 0), int(item.get("seq") or 0)), reverse=True)
        return copy.deepcopy(ordered[:limit])

    def stats(self) -> dict[str, Any]:
        files = self._trace_files(newest_first=False)
        size = 0
        for path in files:
            try:
                size += path.stat().st_size
            except OSError:
                pass
        with self._memory_lock:
            memory_count = len(self._memory)
        return {
            "directory": str(self.directory),
            "files": len(files),
            "bytes": size,
            "memory_samples": memory_count,
            "dropped": self._dropped,
            "retention_days": self.retention_days,
            "max_files": self.max_files,
            "max_file_bytes": self.max_file_bytes,
        }

    def flush(self, timeout: float = 2.0) -> None:
        if self._closed or not self._writer.is_alive():
            return
        try:
            self._queue.join()
        except Exception:
            LOG.debug("diagnostics flush failed", exc_info=True)

    def export_bundle(self, extra: dict[str, Any] | None = None) -> bytes:
        self.flush()
        buffer = io.BytesIO()
        generated_at = datetime.now().astimezone().isoformat(timespec="seconds")
        with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            manifest = {
                "schema": 1,
                "generated_at": generated_at,
                "stats": self.stats(),
                "note": "Local diagnostics only. Window titles are masked unless explicitly enabled.",
                **self._safe_extra(extra),
            }
            archive.writestr(
                "manifest.json",
                json.dumps(manifest, ensure_ascii=False, indent=2).encode("utf-8"),
            )
            archive.writestr(
                "last-samples.json",
                json.dumps(self._masked_snapshot(120), ensure_ascii=False, indent=2).encode("utf-8"),
            )
            for path in self._trace_files(newest_first=False):
                try:
                    archive.write(path, arcname=f"traces/{path.name}")
                except OSError:
                    continue
        return buffer.getvalue()

    # ---------------------------------------------------------------- internals
    def _masked_snapshot(self, limit: int) -> list[dict[str, Any]]:
        result = []
        for item in self.snapshot(limit):
            row = copy.deepcopy(item)
            if row.get("title"):
                row["title"] = "•••"
                row["title_masked"] = True
            result.append(row)
        return result

    def _prepare(self, sample: dict[str, Any], sequence: int, *, mask_title: bool) -> dict[str, Any]:
        item = copy.deepcopy(sample)
        item["seq"] = sequence
        for key in ("exe", "exe_path", "frame_exe", "host_exe"):
            if key in item:
                item[key] = _redact_path(str(item.get(key) or ""))
        resolution = item.get("resolution")
        if isinstance(resolution, dict):
            for key in ("frame_exe", "child_exe"):
                if key in resolution:
                    resolution[key] = _redact_path(str(resolution.get(key) or ""))
        if mask_title and item.get("title"):
            item["title"] = "•••"
            item["title_masked"] = True
        else:
            item["title_masked"] = False
        return item

    @staticmethod
    def _safe_extra(extra: dict[str, Any] | None) -> dict[str, Any]:
        if not isinstance(extra, dict):
            return {}
        safe = copy.deepcopy(extra)
        for key in ("ignored_apps", "title_keywords"):
            if key in safe:
                safe[key] = ["<hidden>"]
        return safe

    def _trace_files(self, *, newest_first: bool) -> list[Path]:
        paths = [path for path in self.directory.glob(_TRACE_GLOB) if path.is_file()]

        def mtime(path: Path) -> float:
            try:
                return path.stat().st_mtime
            except OSError:
                return 0.0

        return sorted(paths, key=mtime, reverse=newest_first)

    @staticmethod
    def _read_file(path: Path) -> list[dict[str, Any]]:
        try:
            opener = gzip.open if path.suffix == ".gz" else open
            with opener(path, "rt", encoding="utf-8") as handle:  # type: ignore[arg-type]
                records = []
                for line in handle:
                    line = line.strip()
                    if not line:
                        continue
                    try:
                        item = json.loads(line)
                    except ValueError:
                        continue
                    if isinstance(item, dict):
                        records.append(item)
                return records
        except (OSError, ValueError):
            return []

    def _write_loop(self) -> None:
        while True:
            line = self._queue.get()
            try:
                if line is None:
                    return
                payload = line + "\n"
                with self._write_lock:
                    self._rotate_if_needed(len(payload.encode("utf-8")))
                    with self.trace_path.open("a", encoding="utf-8") as handle:
                        handle.write(payload)
            except Exception:
                LOG.debug("diagnostics write failed", exc_info=True)
            finally:
                self._queue.task_done()

    def _rotate_if_needed(self, incoming_bytes: int) -> None:
        try:
            current_size = self.trace_path.stat().st_size if self.trace_path.exists() else 0
        except OSError:
            current_size = 0
        if current_size + incoming_bytes <= self.max_file_bytes:
            return
        if self.trace_path.exists():
            stamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
            target = self.directory / f"trace-{stamp}.jsonl"
            try:
                self.trace_path.replace(target)
            except OSError:
                try:
                    self.trace_path.unlink()
                except OSError:
                    return
        archives = [
            path
            for path in self._trace_files(newest_first=False)
            if path.name != self.trace_path.name and path.suffix == ".jsonl"
        ]
        while len(archives) > self.max_files - 1:
            oldest = archives.pop(0)
            try:
                with oldest.open("rb") as source, gzip.open(f"{oldest}.gz", "wb") as target_gz:
                    target_gz.write(source.read())
                oldest.unlink()
            except OSError:
                try:
                    oldest.unlink()
                except OSError:
                    pass
        self._prune_old_locked()

    def _prune_old_locked(self) -> None:
        cutoff = time.time() - self.retention_days * 86400
        for path in self._trace_files(newest_first=False):
            try:
                if path.stat().st_mtime < cutoff:
                    path.unlink()
            except OSError:
                continue

    def close(self) -> None:
        if self._closed:
            return
        self._closed = True
        try:
            self.flush()
        finally:
            try:
                self._queue.put_nowait(None)
            except queue.Full:
                pass
            self._writer.join(timeout=2.0)
