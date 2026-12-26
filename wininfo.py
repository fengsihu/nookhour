"""Windows foreground-window and input-idle helpers (stdlib only)."""
from __future__ import annotations

import ctypes
import os
import subprocess
from ctypes import wintypes
from dataclasses import dataclass
from pathlib import Path

PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
TH32CS_SNAPPROCESS = 0x00000002
MAX_PATH = 32768
_VM_NAME_CACHE: str | None = None
_MONITOR_COUNT_CACHE: int | None = None
_FILE_IDENTITY_CACHE: dict[str, dict[str, str]] = {}


@dataclass(slots=True)
class Foreground:
    pid: int
    exe: str
    title: str
    hwnd: int = 0
    frame_exe: str = ""
    host_child_class: str = ""
    host_resolved: bool = False
    window_class: str = ""
    aumid: str = ""
    package_family: str = ""
    session_id: int = 0
    remote_session: bool = False
    elevated: bool | None = None
    fullscreen: bool = False
    virtual_machine: str = ""
    dpi: int = 96
    monitor_count: int = 1


class LASTINPUTINFO(ctypes.Structure):
    _fields_ = [("cbSize", wintypes.UINT), ("dwTime", wintypes.DWORD)]


class PROCESSENTRY32W(ctypes.Structure):
    _fields_ = [
        ("dwSize", wintypes.DWORD),
        ("cntUsage", wintypes.DWORD),
        ("th32ProcessID", wintypes.DWORD),
        ("th32DefaultHeapID", ctypes.POINTER(ctypes.c_ulong)),
        ("th32ModuleID", wintypes.DWORD),
        ("cntThreads", wintypes.DWORD),
        ("th32ParentProcessID", wintypes.DWORD),
        ("pcPriClassBase", ctypes.c_long),
        ("dwFlags", wintypes.DWORD),
        ("szExeFile", wintypes.WCHAR * 260),
    ]


if os.name == "nt":
    user32 = ctypes.WinDLL("user32", use_last_error=True)
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    try:
        ctypes.WinDLL("shcore").SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
    except Exception:
        pass

    user32.GetForegroundWindow.restype = wintypes.HWND
    user32.GetWindowTextLengthW.argtypes = [wintypes.HWND]
    user32.GetWindowTextLengthW.restype = ctypes.c_int
    user32.GetWindowTextW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
    user32.GetWindowTextW.restype = ctypes.c_int
    user32.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
    user32.GetWindowThreadProcessId.restype = wintypes.DWORD
    user32.GetClassNameW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
    user32.GetClassNameW.restype = ctypes.c_int
    user32.EnumChildWindows.argtypes = [wintypes.HWND, ctypes.c_void_p, wintypes.LPARAM]
    user32.EnumChildWindows.restype = wintypes.BOOL
    user32.OpenInputDesktop.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    user32.OpenInputDesktop.restype = wintypes.HANDLE
    user32.GetUserObjectInformationW.argtypes = [
        wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD,
        ctypes.POINTER(wintypes.DWORD),
    ]
    user32.GetUserObjectInformationW.restype = wintypes.BOOL
    user32.CloseDesktop.argtypes = [wintypes.HANDLE]
    user32.CloseDesktop.restype = wintypes.BOOL

    kernel32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    kernel32.OpenProcess.restype = wintypes.HANDLE
    kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
    kernel32.CloseHandle.restype = wintypes.BOOL
    kernel32.QueryFullProcessImageNameW.argtypes = [
        wintypes.HANDLE,
        wintypes.DWORD,
        wintypes.LPWSTR,
        ctypes.POINTER(wintypes.DWORD),
    ]
    kernel32.QueryFullProcessImageNameW.restype = wintypes.BOOL
    kernel32.CreateToolhelp32Snapshot.argtypes = [wintypes.DWORD, wintypes.DWORD]
    kernel32.CreateToolhelp32Snapshot.restype = wintypes.HANDLE
    kernel32.Process32FirstW.argtypes = [wintypes.HANDLE, ctypes.POINTER(PROCESSENTRY32W)]
    kernel32.Process32FirstW.restype = wintypes.BOOL
    kernel32.Process32NextW.argtypes = [wintypes.HANDLE, ctypes.POINTER(PROCESSENTRY32W)]
    kernel32.Process32NextW.restype = wintypes.BOOL
    kernel32.GetTickCount64.restype = ctypes.c_ulonglong
    kernel32.GetApplicationUserModelId.argtypes = [
        wintypes.HANDLE,
        ctypes.POINTER(wintypes.DWORD),
        wintypes.LPWSTR,
    ]
    kernel32.GetApplicationUserModelId.restype = wintypes.LONG
    kernel32.GetPackageFamilyName.argtypes = [
        wintypes.HANDLE,
        ctypes.POINTER(wintypes.DWORD),
        wintypes.LPWSTR,
    ]
    kernel32.GetPackageFamilyName.restype = wintypes.LONG
    kernel32.ProcessIdToSessionId.argtypes = [
        wintypes.DWORD,
        ctypes.POINTER(wintypes.DWORD),
    ]
    kernel32.ProcessIdToSessionId.restype = wintypes.BOOL
    user32.GetWindowRect.argtypes = [wintypes.HWND, ctypes.c_void_p]
    user32.GetWindowRect.restype = wintypes.BOOL
    user32.MonitorFromWindow.argtypes = [wintypes.HWND, wintypes.DWORD]
    user32.MonitorFromWindow.restype = wintypes.HANDLE
    user32.GetMonitorInfoW.argtypes = [wintypes.HANDLE, ctypes.c_void_p]
    user32.GetMonitorInfoW.restype = wintypes.BOOL
    user32.GetSystemMetrics.argtypes = [ctypes.c_int]
    user32.GetSystemMetrics.restype = ctypes.c_int
    user32.GetDpiForWindow.argtypes = [wintypes.HWND]
    user32.GetDpiForWindow.restype = wintypes.UINT
else:
    user32 = kernel32 = None


def _window_text(hwnd: int) -> str:
    length = user32.GetWindowTextLengthW(hwnd)
    if length <= 0:
        return ""
    buf = ctypes.create_unicode_buffer(length + 1)
    user32.GetWindowTextW(hwnd, buf, length + 1)
    return buf.value.strip()


def _window_class(hwnd: int) -> str:
    buf = ctypes.create_unicode_buffer(256)
    if user32.GetClassNameW(hwnd, buf, 256):
        return buf.value.strip()
    return ""


class _RECT(ctypes.Structure):
    _fields_ = [
        ("left", ctypes.c_long),
        ("top", ctypes.c_long),
        ("right", ctypes.c_long),
        ("bottom", ctypes.c_long),
    ]


class _MONITORINFO(ctypes.Structure):
    _fields_ = [
        ("cbSize", wintypes.DWORD),
        ("rcMonitor", _RECT),
        ("rcWork", _RECT),
        ("dwFlags", wintypes.DWORD),
    ]


def _package_family_from_path(exe: str) -> str:
    """Recover a package family from a WindowsApps executable path."""
    try:
        parts = Path(exe).parts
        for index, part in enumerate(parts):
            if part.casefold() != "windowsapps" or index + 1 >= len(parts):
                continue
            full_name = parts[index + 1]
            pieces = full_name.split("_")
            if len(pieces) >= 5 and pieces[-1]:
                return f"{pieces[0]}_{pieces[-1]}"
    except Exception:
        pass
    return ""


def _process_package_identity(pid: int) -> tuple[str, str]:
    if os.name != "nt" or not pid:
        return "", ""
    handle = kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid)
    if not handle:
        return "", ""
    try:
        values: list[str] = []
        for function in (
            kernel32.GetApplicationUserModelId,
            kernel32.GetPackageFamilyName,
        ):
            length = wintypes.DWORD(0)
            result = function(handle, ctypes.byref(length), None)
            if result != 122 or not length.value:  # ERROR_INSUFFICIENT_BUFFER
                values.append("")
                continue
            buffer = ctypes.create_unicode_buffer(length.value)
            if function(handle, ctypes.byref(length), buffer):
                values.append(buffer.value.strip())
            else:
                values.append("")
        return values[0], values[1]
    finally:
        kernel32.CloseHandle(handle)


def _process_elevated(pid: int) -> bool | None:
    if os.name != "nt" or not pid:
        return None
    kernel32_handle = kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid)
    if not kernel32_handle:
        return None
    token = wintypes.HANDLE()
    try:
        advapi32 = ctypes.WinDLL("advapi32", use_last_error=True)
        advapi32.OpenProcessToken.argtypes = [
            wintypes.HANDLE,
            wintypes.DWORD,
            ctypes.POINTER(wintypes.HANDLE),
        ]
        advapi32.OpenProcessToken.restype = wintypes.BOOL
        advapi32.GetTokenInformation.argtypes = [
            wintypes.HANDLE,
            ctypes.c_int,
            ctypes.c_void_p,
            wintypes.DWORD,
            ctypes.POINTER(wintypes.DWORD),
        ]
        advapi32.GetTokenInformation.restype = wintypes.BOOL
        if not advapi32.OpenProcessToken(kernel32_handle, 0x0008, ctypes.byref(token)):
            return None

        class TOKEN_ELEVATION(ctypes.Structure):
            _fields_ = [("TokenIsElevated", wintypes.DWORD)]

        elevation = TOKEN_ELEVATION()
        needed = wintypes.DWORD()
        if advapi32.GetTokenInformation(
            token,
            20,  # TokenElevation
            ctypes.byref(elevation),
            ctypes.sizeof(elevation),
            ctypes.byref(needed),
        ):
            return bool(elevation.TokenIsElevated)
        return None
    finally:
        if token.value:
            kernel32.CloseHandle(token)
        kernel32.CloseHandle(kernel32_handle)


def _is_fullscreen(hwnd: int) -> bool:
    if os.name != "nt" or not hwnd:
        return False
    rect = _RECT()
    if not user32.GetWindowRect(hwnd, ctypes.byref(rect)):
        return False
    monitor = user32.MonitorFromWindow(hwnd, 2)  # MONITOR_DEFAULTTONEAREST
    if not monitor:
        return False
    info = _MONITORINFO()
    info.cbSize = ctypes.sizeof(_MONITORINFO)
    if not user32.GetMonitorInfoW(monitor, ctypes.byref(info)):
        return False
    screen = info.rcMonitor
    return (
        rect.left <= screen.left
        and rect.top <= screen.top
        and rect.right >= screen.right
        and rect.bottom >= screen.bottom
    )


def _monitor_count() -> int:
    global _MONITOR_COUNT_CACHE
    if _MONITOR_COUNT_CACHE is not None:
        return _MONITOR_COUNT_CACHE
    if os.name != "nt":
        return 1
    count = 0
    callback_type = ctypes.WINFUNCTYPE(
        wintypes.BOOL, wintypes.HANDLE, wintypes.HDC, ctypes.c_void_p, wintypes.LPARAM
    )

    def visit(_monitor: int, _dc: int, _rect: int, _data: int) -> bool:
        nonlocal count
        count += 1
        return True

    callback = callback_type(visit)
    try:
        user32.EnumDisplayMonitors(None, None, callback, 0)
    except Exception:
        _MONITOR_COUNT_CACHE = 1
        return 1
    _MONITOR_COUNT_CACHE = max(1, count)
    return _MONITOR_COUNT_CACHE


def _virtual_machine_name() -> str:
    global _VM_NAME_CACHE
    if _VM_NAME_CACHE is not None:
        return _VM_NAME_CACHE
    if os.name != "nt":
        return ""
    try:
        import winreg

        with winreg.OpenKey(
            winreg.HKEY_LOCAL_MACHINE,
            r"HARDWARE\DESCRIPTION\System\BIOS",
        ) as key:
            values = []
            for name in ("SystemManufacturer", "SystemProductName"):
                try:
                    values.append(str(winreg.QueryValueEx(key, name)[0]))
                except OSError:
                    pass
        text = " ".join(values).casefold()
        for marker, label in (
            ("vmware", "VMware"),
            ("virtualbox", "VirtualBox"),
            ("qemu", "QEMU"),
            ("xen", "Xen"),
            ("parallels", "Parallels"),
            ("hyper-v", "Hyper-V"),
            ("virtual machine", "Virtual Machine"),
        ):
            if marker in text:
                _VM_NAME_CACHE = label
                return _VM_NAME_CACHE
    except Exception:
        pass
    # BIOS strings are not always populated; fall back to one cached CIM query.
    try:
        output = _run_powershell(
            "$c = Get-CimInstance Win32_ComputerSystem; "
            "$c.Manufacturer + '|' + $c.Model",
            timeout=4.0,
        ).casefold()
        for marker, label in (
            ("vmware", "VMware"),
            ("virtualbox", "VirtualBox"),
            ("qemu", "QEMU"),
            ("xen", "Xen"),
            ("parallels", "Parallels"),
            ("hyper-v", "Hyper-V"),
            ("virtual machine", "Virtual Machine"),
        ):
            if marker in output:
                _VM_NAME_CACHE = label
                return _VM_NAME_CACHE
    except Exception:
        pass
    _VM_NAME_CACHE = ""
    return ""


def _file_version_strings(path: str) -> dict[str, str]:
    if os.name != "nt" or not path:
        return {}
    try:
        version = ctypes.WinDLL("version", use_last_error=True)
        version.GetFileVersionInfoSizeW.argtypes = [wintypes.LPCWSTR, ctypes.POINTER(wintypes.DWORD)]
        version.GetFileVersionInfoSizeW.restype = wintypes.DWORD
        version.GetFileVersionInfoW.argtypes = [
            wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, ctypes.c_void_p
        ]
        version.GetFileVersionInfoW.restype = wintypes.BOOL
        version.VerQueryValueW.argtypes = [
            ctypes.c_void_p, wintypes.LPCWSTR, ctypes.POINTER(ctypes.c_void_p),
            ctypes.POINTER(wintypes.UINT),
        ]
        version.VerQueryValueW.restype = wintypes.BOOL

        ignored = wintypes.DWORD()
        size = version.GetFileVersionInfoSizeW(str(path), ctypes.byref(ignored))
        if not size:
            return {}
        buffer = ctypes.create_string_buffer(size)
        if not version.GetFileVersionInfoW(str(path), 0, size, buffer):
            return {}

        pointer = ctypes.c_void_p()
        length = wintypes.UINT()
        translations: list[tuple[int, int]] = []
        if version.VerQueryValueW(
            buffer, r"\VarFileInfo\Translation", ctypes.byref(pointer), ctypes.byref(length)
        ) and pointer.value and length.value >= 4:
            raw = ctypes.string_at(pointer.value, length.value)
            for offset in range(0, len(raw) - 3, 4):
                language = int.from_bytes(raw[offset : offset + 2], "little")
                codepage = int.from_bytes(raw[offset + 2 : offset + 4], "little")
                translations.append((language, codepage))
        if not translations:
            translations = [(0x0409, 0x04B0)]

        result: dict[str, str] = {}
        for language, codepage in translations[:4]:
            prefix = f"\\StringFileInfo\\{language:04x}{codepage:04x}\\"
            for key in ("CompanyName", "ProductName", "FileDescription", "OriginalFilename"):
                pointer = ctypes.c_void_p()
                length = wintypes.UINT()
                if version.VerQueryValueW(
                    buffer,
                    prefix + key,
                    ctypes.byref(pointer),
                    ctypes.byref(length),
                ) and pointer.value:
                    value = ctypes.wstring_at(pointer.value, max(1, length.value)).strip("\x00").strip()
                    if value:
                        result.setdefault(key, value)
        return result
    except Exception:
        return {}


def _signature_status(path: str) -> str:
    if os.name != "nt" or not path:
        return "unknown"
    try:
        import uuid

        class GUID(ctypes.Structure):
            _fields_ = [
                ("Data1", wintypes.DWORD),
                ("Data2", wintypes.WORD),
                ("Data3", wintypes.WORD),
                ("Data4", ctypes.c_ubyte * 8),
            ]

        action = GUID()
        parsed = uuid.UUID("00AAC56B-CD44-11d0-8CC2-00C04FC295EE")
        action.Data1 = parsed.time_low
        action.Data2 = parsed.time_mid
        action.Data3 = parsed.time_hi_version
        raw = parsed.bytes
        for index in range(8):
            action.Data4[index] = raw[8 + index]

        class WINTRUST_FILE_INFO(ctypes.Structure):
            _fields_ = [
                ("cbStruct", wintypes.DWORD),
                ("pcwszFilePath", wintypes.LPCWSTR),
                ("hFile", wintypes.HANDLE),
                ("pgKnownSubject", ctypes.c_void_p),
            ]

        class WINTRUST_DATA(ctypes.Structure):
            _fields_ = [
                ("cbStruct", wintypes.DWORD),
                ("pPolicyCallbackData", ctypes.c_void_p),
                ("pSIPClientData", ctypes.c_void_p),
                ("dwUIChoice", wintypes.DWORD),
                ("fdwRevocationChecks", wintypes.DWORD),
                ("dwUnionChoice", wintypes.DWORD),
                ("pFile", ctypes.c_void_p),
                ("dwStateAction", wintypes.DWORD),
                ("hWVTStateData", wintypes.HANDLE),
                ("pwszURLReference", wintypes.LPCWSTR),
                ("dwProvFlags", wintypes.DWORD),
                ("dwUIContext", wintypes.DWORD),
                ("pSignatureSettings", ctypes.c_void_p),
            ]

        file_info = WINTRUST_FILE_INFO()
        file_info.cbStruct = ctypes.sizeof(file_info)
        file_info.pcwszFilePath = str(path)
        data = WINTRUST_DATA()
        data.cbStruct = ctypes.sizeof(data)
        data.dwUIChoice = 2  # WTD_UI_NONE
        data.fdwRevocationChecks = 0  # WTD_REVOKE_NONE
        data.dwUnionChoice = 1  # WTD_CHOICE_FILE
        data.pFile = ctypes.cast(ctypes.byref(file_info), ctypes.c_void_p)
        data.dwProvFlags = 0
        wintrust = ctypes.WinDLL("wintrust", use_last_error=True)
        wintrust.WinVerifyTrust.argtypes = [
            wintypes.HWND, ctypes.POINTER(GUID), ctypes.c_void_p
        ]
        wintrust.WinVerifyTrust.restype = wintypes.LONG
        status = int(wintrust.WinVerifyTrust(None, ctypes.byref(action), ctypes.byref(data)))
        if status == 0:
            return "valid"
        if status == 0x800B0100:
            return "unsigned"
        if status in (0x800B010A, 0x800B0109):
            return "invalid"
        return "unknown"
    except Exception:
        return "unknown"


def _run_powershell(script: str, timeout: float = 3.0) -> str:
    if os.name != "nt":
        return ""
    try:
        completed = subprocess.run(
            [
                "powershell.exe",
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                "[Console]::OutputEncoding=[Text.Encoding]::UTF8; " + script,
            ],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=timeout,
            creationflags=0x08000000,  # CREATE_NO_WINDOW
        )
        return (completed.stdout or "").strip()
    except Exception:
        return ""


def file_identity(exe: str) -> dict[str, str]:
    """Publisher/product/signature metadata, cached by the caller."""
    key = str(exe or "").casefold()
    if key in _FILE_IDENTITY_CACHE:
        return dict(_FILE_IDENTITY_CACHE[key])
    strings = _file_version_strings(exe)
    status = _signature_status(exe)
    result = {
        "publisher": strings.get("CompanyName", ""),
        "product": strings.get("ProductName", ""),
        "description": strings.get("FileDescription", ""),
        "signature": status,
        "signer": "",
    }
    _FILE_IDENTITY_CACHE[key] = dict(result)
    return result


def _full_exe(pid: int) -> str:
    handle = kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid)
    if not handle:
        return ""
    try:
        size = wintypes.DWORD(MAX_PATH)
        buf = ctypes.create_unicode_buffer(size.value)
        if kernel32.QueryFullProcessImageNameW(handle, 0, buf, ctypes.byref(size)):
            return buf.value
        return ""
    finally:
        kernel32.CloseHandle(handle)


def _exe_from_snapshot(pid: int) -> str:
    """Fallback for elevated processes whose open handle is denied."""
    snapshot = kernel32.CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0)
    if snapshot == wintypes.HANDLE(-1).value:
        return ""
    try:
        entry = PROCESSENTRY32W()
        entry.dwSize = ctypes.sizeof(PROCESSENTRY32W)
        if not kernel32.Process32FirstW(snapshot, ctypes.byref(entry)):
            return ""
        while True:
            if entry.th32ProcessID == pid:
                return entry.szExeFile
            if not kernel32.Process32NextW(snapshot, ctypes.byref(entry)):
                return ""
    finally:
        kernel32.CloseHandle(snapshot)


def input_desktop_name() -> str:
    """Return the active input desktop name, e.g. Default or Winlogon."""
    if os.name != "nt":
        return ""
    handle = user32.OpenInputDesktop(0, False, 0x0001)  # DESKTOP_READOBJECTS
    if not handle:
        return ""
    try:
        buf = ctypes.create_unicode_buffer(256)
        needed = wintypes.DWORD()
        if user32.GetUserObjectInformationW(
            handle, 2, buf, ctypes.sizeof(buf), ctypes.byref(needed)
        ):
            return buf.value
        return ""
    finally:
        user32.CloseDesktop(handle)


def secure_desktop() -> bool:
    name = input_desktop_name().casefold()
    return bool(name) and name not in {"default", "disconnect"}


def _hosted_uwp_process(hwnd: int, frame_pid: int) -> tuple[int, str, str] | None:
    """Resolve the real app behind an ApplicationFrameHost window.

    Store and other UWP apps expose a top-level ApplicationFrameHost window
    while their content is a child Windows.UI.Core.CoreWindow owned by the
    actual application process.
    """
    found: list[tuple[int, str, str]] = []
    callback_type = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

    def visit(child: int, _lparam: int) -> bool:
        child_pid = wintypes.DWORD()
        user32.GetWindowThreadProcessId(child, ctypes.byref(child_pid))
        if not child_pid.value or child_pid.value == frame_pid:
            return True
        class_buf = ctypes.create_unicode_buffer(256)
        user32.GetClassNameW(child, class_buf, 256)
        if class_buf.value != "Windows.UI.Core.CoreWindow":
            return True
        child_exe = _full_exe(int(child_pid.value))
        if not child_exe:
            child_exe = _exe_from_snapshot(int(child_pid.value))
        if child_exe:
            found.append((int(child_pid.value), child_exe, class_buf.value))
            return False
        return True

    callback = callback_type(visit)
    user32.EnumChildWindows(hwnd, ctypes.cast(callback, ctypes.c_void_p), 0)
    return found[0] if found else None


def foreground() -> Foreground | None:
    if os.name != "nt":
        return None
    hwnd = user32.GetForegroundWindow()
    if not hwnd:
        return None
    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    if not pid.value:
        return None
    exe = _full_exe(pid.value)
    if not exe:
        exe = _exe_from_snapshot(pid.value)
    title = _window_text(hwnd)
    frame_exe = exe
    child_class = ""
    resolved = False
    if Path(exe).name.casefold() == "applicationframehost.exe":
        hosted = _hosted_uwp_process(hwnd, int(pid.value))
        if hosted:
            pid = wintypes.DWORD(hosted[0])
            exe = hosted[1]
            child_class = hosted[2]
            resolved = True
    aumid, package_family = _process_package_identity(int(pid.value))
    if not package_family:
        package_family = _package_family_from_path(exe)
    session_id = wintypes.DWORD(0)
    kernel32.ProcessIdToSessionId(int(pid.value), ctypes.byref(session_id))
    return Foreground(
        pid=int(pid.value),
        exe=exe,
        title=title,
        hwnd=int(hwnd),
        frame_exe=frame_exe,
        host_child_class=child_class,
        host_resolved=resolved,
        window_class=_window_class(int(hwnd)),
        aumid=aumid,
        package_family=package_family,
        session_id=int(session_id.value),
        remote_session=bool(user32.GetSystemMetrics(0x1000)),  # SM_REMOTESESSION
        elevated=_process_elevated(int(pid.value)),
        fullscreen=_is_fullscreen(int(hwnd)),
        virtual_machine=_virtual_machine_name(),
        dpi=int(user32.GetDpiForWindow(int(hwnd)) or 96),
        monitor_count=_monitor_count(),
    )


def idle_seconds() -> float:
    if os.name != "nt":
        return 0.0
    info = LASTINPUTINFO()
    info.cbSize = ctypes.sizeof(LASTINPUTINFO)
    if not user32.GetLastInputInfo(ctypes.byref(info)):
        return 0.0
    tick = int(kernel32.GetTickCount64()) & 0xFFFFFFFF
    elapsed_ms = (tick - int(info.dwTime)) & 0xFFFFFFFF
    return max(0.0, elapsed_ms / 1000.0)


def process_name(exe: str) -> str:
    return Path(exe).name if exe else ""
