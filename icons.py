"""Extract and cache native Windows application icons.

The dashboard only sends app names, so the store is asked for the most recent
executable path used by that app.  Icons are rendered with the Windows shell
and cached as PNG under ``data/app-icons``.  If extraction fails (UWP apps,
protected processes, missing files) the UI keeps its letter fallback.
"""
from __future__ import annotations

import ctypes
import hashlib
import os
import threading
from ctypes import wintypes
from pathlib import Path

from PIL import Image

_lib_lock = threading.Lock()
_shell32 = ctypes.windll.shell32
_user32 = ctypes.windll.user32
_gdi32 = ctypes.windll.gdi32

_SHGFI_ICON = 0x000000100
_SHGFI_LARGEICON = 0x000000000
_DIB_RGB_COLORS = 0
_BI_RGB = 0


class _SHFILEINFOW(ctypes.Structure):
    _fields_ = [
        ("hIcon", wintypes.HICON),
        ("iIcon", ctypes.c_int),
        ("dwAttributes", wintypes.DWORD),
        ("szDisplayName", wintypes.WCHAR * 260),
        ("szTypeName", wintypes.WCHAR * 80),
    ]


class _ICONINFO(ctypes.Structure):
    _fields_ = [
        ("fIcon", wintypes.BOOL),
        ("xHotspot", wintypes.DWORD),
        ("yHotspot", wintypes.DWORD),
        ("hbmMask", wintypes.HBITMAP),
        ("hbmColor", wintypes.HBITMAP),
    ]


class _BITMAP(ctypes.Structure):
    _fields_ = [
        ("bmType", wintypes.LONG),
        ("bmWidth", wintypes.LONG),
        ("bmHeight", wintypes.LONG),
        ("bmWidthBytes", wintypes.LONG),
        ("bmPlanes", wintypes.WORD),
        ("bmBitsPixel", wintypes.WORD),
        ("bmBits", ctypes.c_void_p),
    ]


class _BITMAPINFOHEADER(ctypes.Structure):
    _fields_ = [
        ("biSize", wintypes.DWORD),
        ("biWidth", wintypes.LONG),
        ("biHeight", wintypes.LONG),
        ("biPlanes", wintypes.WORD),
        ("biBitCount", wintypes.WORD),
        ("biCompression", wintypes.DWORD),
        ("biSizeImage", wintypes.DWORD),
        ("biXPelsPerMeter", wintypes.LONG),
        ("biYPelsPerMeter", wintypes.LONG),
        ("biClrUsed", wintypes.DWORD),
        ("biClrImportant", wintypes.DWORD),
    ]


class _RGBQUAD(ctypes.Structure):
    _fields_ = [
        ("rgbBlue", ctypes.c_ubyte),
        ("rgbGreen", ctypes.c_ubyte),
        ("rgbRed", ctypes.c_ubyte),
        ("rgbReserved", ctypes.c_ubyte),
    ]


class _BITMAPINFO(ctypes.Structure):
    _fields_ = [("bmiHeader", _BITMAPINFOHEADER), ("bmiColors", _RGBQUAD * 1)]


_shell32.SHGetFileInfoW.argtypes = [
    wintypes.LPCWSTR,
    wintypes.DWORD,
    ctypes.POINTER(_SHFILEINFOW),
    wintypes.UINT,
    wintypes.UINT,
]
_shell32.SHGetFileInfoW.restype = wintypes.DWORD
_user32.GetIconInfo.argtypes = [wintypes.HICON, ctypes.POINTER(_ICONINFO)]
_user32.GetIconInfo.restype = wintypes.BOOL
_user32.GetDC.argtypes = [wintypes.HWND]
_user32.GetDC.restype = wintypes.HDC
_user32.ReleaseDC.argtypes = [wintypes.HWND, wintypes.HDC]
_user32.ReleaseDC.restype = ctypes.c_int
_user32.DestroyIcon.argtypes = [wintypes.HICON]
_user32.DestroyIcon.restype = wintypes.BOOL
_gdi32.GetObjectW.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p]
_gdi32.GetObjectW.restype = ctypes.c_int
_gdi32.GetDIBits.argtypes = [
    wintypes.HDC,
    wintypes.HBITMAP,
    wintypes.UINT,
    wintypes.UINT,
    ctypes.c_void_p,
    ctypes.POINTER(_BITMAPINFO),
    wintypes.UINT,
]
_gdi32.GetDIBits.restype = ctypes.c_int
_gdi32.DeleteObject.argtypes = [wintypes.HANDLE]
_gdi32.DeleteObject.restype = wintypes.BOOL


def _render_icon(exe: Path, destination: Path) -> bool:
    info = _SHFILEINFOW()
    result = _shell32.SHGetFileInfoW(
        str(exe),
        0,
        ctypes.byref(info),
        ctypes.sizeof(info),
        _SHGFI_ICON | _SHGFI_LARGEICON,
    )
    hicon = info.hIcon
    if not result or not hicon:
        return False
    icon_info = _ICONINFO()
    hdc = None
    try:
        if not _user32.GetIconInfo(hicon, ctypes.byref(icon_info)):
            return False
        color_bitmap = icon_info.hbmColor
        if not color_bitmap:
            return False
        bitmap = _BITMAP()
        if not _gdi32.GetObjectW(color_bitmap, ctypes.sizeof(bitmap), ctypes.byref(bitmap)):
            return False
        width = int(bitmap.bmWidth)
        height = int(bitmap.bmHeight)
        if width <= 0 or height <= 0 or width > 512 or height > 512:
            return False
        header = _BITMAPINFOHEADER()
        header.biSize = ctypes.sizeof(_BITMAPINFOHEADER)
        header.biWidth = width
        header.biHeight = -height
        header.biPlanes = 1
        header.biBitCount = 32
        header.biCompression = _BI_RGB
        bmi = _BITMAPINFO()
        bmi.bmiHeader = header
        buffer = ctypes.create_string_buffer(width * height * 4)
        hdc = _user32.GetDC(None)
        if not hdc:
            return False
        lines = _gdi32.GetDIBits(
            hdc, color_bitmap, 0, height, buffer, ctypes.byref(bmi), _DIB_RGB_COLORS
        )
        if lines != height:
            return False
        image = Image.frombuffer("RGBA", (width, height), buffer, "raw", "BGRA", 0, 1).copy()
        if not image.getchannel("A").getbbox():
            image.putalpha(255)
        bounds = image.getbbox()
        if bounds and bounds != (0, 0, width, height):
            image = image.crop(bounds)
        image.thumbnail((64, 64), Image.Resampling.LANCZOS)
        canvas = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
        canvas.alpha_composite(image, ((64 - image.width) // 2, (64 - image.height) // 2))
        destination.parent.mkdir(parents=True, exist_ok=True)
        temporary = destination.with_suffix(".tmp")
        canvas.save(temporary, "PNG", optimize=True)
        os.replace(temporary, destination)
        return True
    finally:
        if hdc:
            _user32.ReleaseDC(None, hdc)
        if icon_info.hbmColor:
            _gdi32.DeleteObject(icon_info.hbmColor)
        if icon_info.hbmMask:
            _gdi32.DeleteObject(icon_info.hbmMask)
        _user32.DestroyIcon(hicon)


def icon_for(exe: str, data_dir: Path) -> Path | None:
    """Return a cached 64px PNG for an executable, or None if unavailable."""
    executable = Path(str(exe or "")).expanduser()
    try:
        if not executable.is_file():
            return None
        stat = executable.stat()
    except OSError:
        return None
    key = hashlib.sha1(str(executable).casefold().encode("utf-8", "ignore")).hexdigest()[:24]
    destination = Path(data_dir) / "app-icons" / f"{key}.png"
    try:
        if destination.is_file() and destination.stat().st_mtime >= stat.st_mtime:
            return destination
    except OSError:
        pass
    with _lib_lock:
        try:
            if destination.is_file() and destination.stat().st_mtime >= stat.st_mtime:
                return destination
        except OSError:
            pass
        try:
            if _render_icon(executable, destination):
                return destination
        except Exception:
            pass
    return None
