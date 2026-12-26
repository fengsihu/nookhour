"""Deterministic app identity resolution with a small runtime fallback.

The catalog is intentionally explicit. Common apps should never depend on
guessing from a window title. When the catalog misses, a bounded evidence
fallback and user mappings keep unknown apps usable.
"""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import app_catalog  # noqa: E402  (BUILTIN_APPS 派生自它)


def _basename(value: str) -> str:
    return Path(value or "").name.casefold()


@dataclass(slots=True, frozen=True)
class AppResolution:
    app_id: str
    display_name: str
    source: str
    confidence: int
    evidence: dict[str, str]


# Matchers are ordered by confidence. Common apps that have a catalog entry gain
# a registry matcher derived from app_catalog, so recognition, display name and
# category stay in sync. Extend app_catalog (not this list) to add known apps.
# 注意 _keys()["exe"] 是含 .exe 后缀的 basename，故 matcher 值也带后缀。
BUILTIN_APPS: tuple[dict[str, Any], ...] = tuple(
    {
        "app_id": entry.app_id,
        "display_name": entry.display,
        "matchers": tuple(
            ("exe", f"{alias}.exe", 100) for alias in entry.aliases
        ) + tuple(entry.extra_matchers),
    }
    for entry in app_catalog.APP_CATALOG
)


class AppIdentity:
    def __init__(self, store: Any):
        self.store = store
        self._user_mappings: dict[tuple[str, str], tuple[str, str]] = {}
        self._file_cache: dict[str, dict[str, str]] = {}
        self.reload()

    def reload(self) -> None:
        try:
            rows = self.store.identity_mappings()
        except Exception:
            rows = []
        mappings: dict[tuple[str, str], tuple[str, str]] = {}
        for row in rows:
            kind = str(row.get("kind") or "").casefold()
            value = str(row.get("value") or "").casefold()
            app_id = str(row.get("app_id") or "")
            display = str(row.get("display_name") or "")
            if kind and value and app_id and display:
                mappings[(kind, value)] = (app_id, display)
        self._user_mappings = mappings

    def _keys(self, foreground: Any) -> dict[str, str]:
        exe = _basename(getattr(foreground, "exe", ""))
        frame = _basename(getattr(foreground, "frame_exe", ""))
        return {
            "aumid": str(getattr(foreground, "aumid", "") or "").casefold(),
            "package_family": str(
                getattr(foreground, "package_family", "") or ""
            ).casefold(),
            "exe": exe,
            "parent_exe": frame,
            "window_class": str(getattr(foreground, "window_class", "") or "").casefold(),
            "host_child_class": str(
                getattr(foreground, "host_child_class", "") or ""
            ).casefold(),
        }

    def _file_evidence(self, exe: str) -> dict[str, str]:
        key = str(exe or "").casefold()
        if key in self._file_cache:
            return self._file_cache[key]
        try:
            from wininfo import file_identity

            value = file_identity(exe)
        except Exception:
            value = {}
        value = {
            "publisher": str(value.get("publisher") or ""),
            "product": str(value.get("product") or ""),
            "description": str(value.get("description") or ""),
            "signature": str(value.get("signature") or "unknown"),
            "signer": str(value.get("signer") or ""),
        }
        self._file_cache[key] = value
        return value

    def resolve_evidence(self, evidence: dict[str, Any], title: str = "") -> AppResolution:
        """Resolve a recorded evidence snapshot (used by the replay fixtures)."""
        exe = str(evidence.get("exe") or "")
        key = str(exe).casefold()
        if key:
            self._file_cache[key] = {
                "publisher": str(evidence.get("publisher") or ""),
                "product": str(evidence.get("product") or ""),
                "description": str(evidence.get("description") or ""),
                "signature": str(evidence.get("signature") or "unknown"),
                "signer": str(evidence.get("signer") or ""),
            }
        foreground = SimpleNamespace(
            pid=int(evidence.get("pid") or 0),
            exe=exe,
            title=title,
            hwnd=0,
            frame_exe=str(evidence.get("parent_exe") or ""),
            host_child_class=str(evidence.get("host_child_class") or ""),
            host_resolved=bool(evidence.get("host_resolved", False)),
            window_class=str(evidence.get("window_class") or ""),
            aumid=str(evidence.get("aumid") or ""),
            package_family=str(evidence.get("package_family") or ""),
            session_id=int(evidence.get("session_id") or 0),
            remote_session=bool(evidence.get("remote_session", False)),
            elevated=evidence.get("elevated"),
            fullscreen=bool(evidence.get("fullscreen", False)),
            virtual_machine=str(evidence.get("virtual_machine") or ""),
            dpi=int(evidence.get("dpi") or 96),
            monitor_count=int(evidence.get("monitor_count") or 1),
        )
        return self.resolve(foreground, title)

    def resolve(self, foreground: Any, title: str = "") -> AppResolution:
        if foreground is None:
            return AppResolution("", "", "none", 0, {})
        keys = self._keys(foreground)
        evidence = {
            **keys,
            "session_id": str(getattr(foreground, "session_id", 0) or 0),
            "remote_session": str(bool(getattr(foreground, "remote_session", False))).lower(),
            "elevated": str(getattr(foreground, "elevated", None)).lower(),
            "fullscreen": str(bool(getattr(foreground, "fullscreen", False))).lower(),
            "virtual_machine": str(getattr(foreground, "virtual_machine", "") or ""),
            "dpi": str(getattr(foreground, "dpi", 96) or 96),
            "monitor_count": str(getattr(foreground, "monitor_count", 1) or 1),
        }

        # User mappings always win; they are the escape hatch for every
        # catalog mistake.
        for kind in ("aumid", "package_family", "exe", "parent_exe", "window_class"):
            value = keys.get(kind)
            if not value:
                continue
            found = self._user_mappings.get((kind, str(value).casefold()))
            if found:
                app_id, display = found
                return AppResolution(app_id, display, "user", 110, evidence)

        file_info = self._file_evidence(str(getattr(foreground, "exe", "") or ""))
        evidence.update(
            {
                "publisher": file_info["publisher"],
                "product": file_info["product"],
                "description": file_info["description"],
                "signature": file_info["signature"],
                "signer": file_info["signer"],
            }
        )

        best: AppResolution | None = None
        for entry in BUILTIN_APPS:
            for kind, value, confidence in entry["matchers"]:
                if keys.get(kind) == str(value).casefold():
                    candidate = AppResolution(
                        entry["app_id"], entry["display_name"], "registry", confidence, evidence
                    )
                    if best is None or candidate.confidence > best.confidence:
                        best = candidate
        if best is not None:
            return best

        # Bounded fallback: use the product name when file metadata is
        # available, otherwise fall back to the friendly executable name.
        from tracker import friendly_app

        fallback = friendly_app(str(getattr(foreground, "exe", "") or ""), title)
        publisher = file_info["publisher"]
        product = file_info["product"]
        confidence = 60 if publisher else 50
        if product and (
            not fallback
            or fallback.casefold() == Path(str(getattr(foreground, "exe", ""))).stem.casefold()
        ):
            fallback = product
        # 稳定身份：即使显示名以后变了（产品名 vs 文件名），app_id 不变，
        # 历史统计不会因此裂成两条。
        stable_id = ""
        if keys.get("aumid"):
            stable_id = f"aumid:{keys['aumid']}"
        elif keys.get("package_family"):
            stable_id = f"pkg:{keys['package_family']}"
        elif keys.get("exe"):
            stable_id = f"exe:{keys['exe']}"
        if fallback and fallback != "未知应用":
            return AppResolution(stable_id, fallback, "fallback", confidence, evidence)
        return AppResolution(stable_id, "未知应用", "unknown", 0, evidence)

    def remember(
        self, kind: str, value: str, app_id: str, display_name: str
    ) -> None:
        self.store.set_identity_mapping(kind, value, app_id, display_name)
        self.reload()
