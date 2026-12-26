using System;
using System.Runtime.InteropServices;

namespace Timenook
{
    /// <summary>
    /// Small native window layer used by the Python/WebView2 shell.
    /// The HTML remains responsible for pixels; this class owns hit-testing,
    /// native dragging/resizing, Snap Layouts and caption-button hover.
    /// </summary>
    public static class NativeChrome
    {
        private const int GWL_STYLE = -16;
        private const int GWLP_WNDPROC = -4;

        private const int WS_THICKFRAME = 0x00040000;
        private const int WS_MINIMIZEBOX = 0x00020000;
        private const int WS_MAXIMIZEBOX = 0x00010000;
        private const int WS_SYSMENU = 0x00080000;

        private const int WM_NCCALCSIZE = 0x0083;
        private const int WM_NCHITTEST = 0x0084;
        private const int WM_NCMOUSEMOVE = 0x00A0;
        private const int WM_NCLBUTTONDOWN = 0x00A1;
        private const int WM_NCMOUSELEAVE = 0x02A2;
        private const int WM_MOUSEMOVE = 0x0200;
        private const int WM_GETMINMAXINFO = 0x0024;
        private const int WM_DPICHANGED = 0x02E0;
        private const int WM_SYSCOMMAND = 0x0112;
        private const int WM_CLOSE = 0x0010;

        private const int HTCLIENT = 1;
        private const int HTCAPTION = 2;
        private const int HTMINBUTTON = 8;
        private const int HTMAXBUTTON = 9;
        private const int HTLEFT = 10;
        private const int HTRIGHT = 11;
        private const int HTTOP = 12;
        private const int HTTOPLEFT = 13;
        private const int HTTOPRIGHT = 14;
        private const int HTBOTTOM = 15;
        private const int HTBOTTOMLEFT = 16;
        private const int HTBOTTOMRIGHT = 17;
        private const int HTCLOSE = 20;

        private const int SC_MINIMIZE = 0xF020;
        private const int SC_MAXIMIZE = 0xF030;
        private const int SC_RESTORE = 0xF120;
        private const int SC_CLOSE = 0xF060;

        private const int SWP_NOSIZE = 0x0001;
        private const int SWP_NOMOVE = 0x0002;
        private const int SWP_NOZORDER = 0x0004;
        private const int SWP_NOACTIVATE = 0x0010;
        private const int SWP_FRAMECHANGED = 0x0020;

        private const uint MONITOR_DEFAULTTONEAREST = 2;

        [StructLayout(LayoutKind.Sequential)]
        private struct POINT
        {
            public int X;
            public int Y;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct RECT
        {
            public int Left;
            public int Top;
            public int Right;
            public int Bottom;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct MARGINS
        {
            public int LeftWidth;
            public int RightWidth;
            public int TopHeight;
            public int BottomHeight;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct MINMAXINFO
        {
            public POINT ptReserved;
            public POINT ptMaxSize;
            public POINT ptMaxPosition;
            public POINT ptMinTrackSize;
            public POINT ptMaxTrackSize;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct MONITORINFO
        {
            public int cbSize;
            public RECT rcMonitor;
            public RECT rcWork;
            public int dwFlags;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct TRACKMOUSEEVENT
        {
            public int cbSize;
            public uint dwFlags;
            public IntPtr hwndTrack;
            public uint dwHoverTime;
        }

        private delegate IntPtr WndProcDelegate(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW", SetLastError = true)]
        private static extern IntPtr SetWindowLongPtr(IntPtr hWnd, int nIndex, IntPtr dwNewLong);

        [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW", SetLastError = true)]
        private static extern IntPtr GetWindowLongPtr(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll")]
        private static extern IntPtr CallWindowProc(IntPtr lpPrevWndFunc, IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll")]
        private static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int x, int y, int cx, int cy, uint flags);

        [DllImport("user32.dll")]
        private static extern bool ScreenToClient(IntPtr hWnd, ref POINT point);

        [DllImport("user32.dll")]
        private static extern bool GetClientRect(IntPtr hWnd, out RECT rect);

        [DllImport("user32.dll")]
        private static extern bool IsZoomed(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern IntPtr GetForegroundWindow();

        [DllImport("user32.dll")]
        private static extern int GetDpiForWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern IntPtr MonitorFromWindow(IntPtr hWnd, uint flags);

        [DllImport("user32.dll", EntryPoint = "GetMonitorInfoW")]
        private static extern bool GetMonitorInfo(IntPtr monitor, ref MONITORINFO info);

        [DllImport("user32.dll")]
        private static extern bool PostMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll")]
        private static extern bool GetCursorPos(out POINT point);

        [DllImport("user32.dll")]
        private static extern bool GetPhysicalCursorPos(out POINT point);

        [DllImport("user32.dll")]
        private static extern bool TrackMouseEvent(ref TRACKMOUSEEVENT tracking);

        [DllImport("dwmapi.dll")]
        private static extern int DwmExtendFrameIntoClientArea(IntPtr hWnd, ref MARGINS margins);

        private static IntPtr _hwnd;
        private static IntPtr _oldWndProc;
        private static WndProcDelegate _wndProc;
        private static bool _installed;
        private static volatile int _hoverZone;
        private static bool _trackingLeave;
        private const uint TME_LEAVE = 0x00000002;
        private const uint TME_NONCLIENT = 0x00000010;

        private static int _topbarHeight = 42;
        private static int _dragLeft = 0;
        private static int _dragTop = 0;
        private static int _dragRight = 0;
        private static int _dragBottom = 42;
        private static int _drag2Left = 0;
        private static int _drag2Top = 0;
        private static int _drag2Right = 0;
        private static int _drag2Bottom = 0;
        private static int _minLeft = 0;
        private static int _minTop = 0;
        private static int _minRight = 0;
        private static int _minBottom = 0;
        private static int _maxLeft = 0;
        private static int _maxTop = 0;
        private static int _maxRight = 0;
        private static int _maxBottom = 0;
        private static int _closeLeft = 0;
        private static int _closeTop = 0;
        private static int _closeRight = 0;
        private static int _closeBottom = 0;

        public static int HoverZone
        {
            get { return _hoverZone; }
        }

        public static int GetHoverZone()
        {
            return _hoverZone;
        }

        public static int CursorZone()
        {
            if (_hwnd == IntPtr.Zero)
            {
                return 0;
            }
            POINT pt;
            if (!GetPhysicalCursorPos(out pt) && !GetCursorPos(out pt))
            {
                return 0;
            }
            ScreenToClient(_hwnd, ref pt);            if (Contains(_minLeft, _minTop, _minRight, _minBottom, pt)) return HTMINBUTTON;
            if (Contains(_maxLeft, _maxTop, _maxRight, _maxBottom, pt)) return HTMAXBUTTON;
            if (Contains(_closeLeft, _closeTop, _closeRight, _closeBottom, pt)) return HTCLOSE;
            return 0;
        }

        public static string Describe()
        {
            return string.Format(
                "drag={0},{1},{2},{3}; drag2={4},{5},{6},{7}; min={8},{9},{10},{11}; max={12},{13},{14},{15}; close={16},{17},{18},{19}",
                _dragLeft, _dragTop, _dragRight, _dragBottom,
                _drag2Left, _drag2Top, _drag2Right, _drag2Bottom,
                _minLeft, _minTop, _minRight, _minBottom,
                _maxLeft, _maxTop, _maxRight, _maxBottom,
                _closeLeft, _closeTop, _closeRight, _closeBottom);
        }

        public static bool Install(IntPtr hwnd)
        {
            if (_installed || hwnd == IntPtr.Zero)
            {
                return _installed;
            }

            _hwnd = hwnd;
            _wndProc = WindowProc;
            IntPtr fn = Marshal.GetFunctionPointerForDelegate(_wndProc);
            _oldWndProc = SetWindowLongPtr(hwnd, GWLP_WNDPROC, fn);
            if (_oldWndProc == IntPtr.Zero)
            {
                _wndProc = null;
                return false;
            }

            long style = GetWindowLongPtr(hwnd, GWL_STYLE).ToInt64();
            style |= WS_THICKFRAME | WS_MINIMIZEBOX | WS_MAXIMIZEBOX | WS_SYSMENU;
            SetWindowLongPtr(hwnd, GWL_STYLE, new IntPtr(style));

            MARGINS margins;
            margins.LeftWidth = 1;
            margins.RightWidth = 1;
            margins.TopHeight = 1;
            margins.BottomHeight = 1;
            DwmExtendFrameIntoClientArea(hwnd, ref margins);

            SetWindowPos(hwnd, IntPtr.Zero, 0, 0, 0, 0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED);

            _installed = true;
            return true;
        }

        public static void Uninstall()
        {
            if (!_installed || _hwnd == IntPtr.Zero)
            {
                return;
            }
            SetWindowLongPtr(_hwnd, GWLP_WNDPROC, _oldWndProc);
            _installed = false;
            _oldWndProc = IntPtr.Zero;
            _hoverZone = 0;
        }

        /// <summary>
        /// Rectangles are in physical client pixels. The web layer sends them
        /// after every layout/DPI change so hit-testing matches the pixels.
        /// </summary>
        public static void SetMetrics(
            int topbarHeight,
            int dragLeft, int dragTop, int dragRight, int dragBottom,
            int drag2Left, int drag2Top, int drag2Right, int drag2Bottom,
            int minLeft, int minTop, int minRight, int minBottom,
            int maxLeft, int maxTop, int maxRight, int maxBottom,
            int closeLeft, int closeTop, int closeRight, int closeBottom)
        {
            _topbarHeight = topbarHeight;
            _dragLeft = dragLeft;
            _dragTop = dragTop;
            _dragRight = dragRight;
            _dragBottom = dragBottom;
            _drag2Left = drag2Left;
            _drag2Top = drag2Top;
            _drag2Right = drag2Right;
            _drag2Bottom = drag2Bottom;
            _minLeft = minLeft;
            _minTop = minTop;
            _minRight = minRight;
            _minBottom = minBottom;
            _maxLeft = maxLeft;
            _maxTop = maxTop;
            _maxRight = maxRight;
            _maxBottom = maxBottom;
            _closeLeft = closeLeft;
            _closeTop = closeTop;
            _closeRight = closeRight;
            _closeBottom = closeBottom;
        }

        private static bool Contains(int left, int top, int right, int bottom, POINT pt)
        {
            return right > left && bottom > top &&
                   pt.X >= left && pt.X < right && pt.Y >= top && pt.Y < bottom;
        }

        private static int HitTest(IntPtr lParam)
        {
            if (_hwnd == IntPtr.Zero)
            {
                return HTCLIENT;
            }

            int x = unchecked((short)(lParam.ToInt64() & 0xFFFF));
            int y = unchecked((short)((lParam.ToInt64() >> 16) & 0xFFFF));
            POINT pt;
            pt.X = x;
            pt.Y = y;
            ScreenToClient(_hwnd, ref pt);

            RECT client;
            if (!GetClientRect(_hwnd, out client))
            {
                return HTCLIENT;
            }

            if (!IsZoomed(_hwnd))
            {
                int dpi = GetDpiForWindow(_hwnd);
                if (dpi <= 0)
                {
                    dpi = 96;
                }
                int border = Math.Max(4, (int)Math.Round(6.0 * dpi / 96.0));
                bool left = pt.X >= 0 && pt.X < border;
                bool right = pt.X >= client.Right - border && pt.X < client.Right;
                bool top = pt.Y >= 0 && pt.Y < border;
                bool bottom = pt.Y >= client.Bottom - border && pt.Y < client.Bottom;

                if (left && top) return HTTOPLEFT;
                if (right && top) return HTTOPRIGHT;
                if (left && bottom) return HTBOTTOMLEFT;
                if (right && bottom) return HTBOTTOMRIGHT;
                if (left) return HTLEFT;
                if (right) return HTRIGHT;
                if (top) return HTTOP;
                if (bottom) return HTBOTTOM;
            }

            if (pt.Y < 0 || pt.Y >= client.Bottom)
            {
                return HTCLIENT;
            }

            if (Contains(_minLeft, _minTop, _minRight, _minBottom, pt)) return HTMINBUTTON;
            if (Contains(_maxLeft, _maxTop, _maxRight, _maxBottom, pt)) return HTMAXBUTTON;
            if (Contains(_closeLeft, _closeTop, _closeRight, _closeBottom, pt)) return HTCLOSE;
            if (Contains(_dragLeft, _dragTop, _dragRight, _dragBottom, pt)) return HTCAPTION;
            if (Contains(_drag2Left, _drag2Top, _drag2Right, _drag2Bottom, pt)) return HTCAPTION;
            return HTCLIENT;
        }

        private static void UpdateHover(IntPtr lParam)
        {
            int hit = HitTest(lParam);
            if (hit == HTMINBUTTON || hit == HTMAXBUTTON || hit == HTCLOSE)
            {
                _hoverZone = hit;
            }
            else
            {
                _hoverZone = 0;
            }
        }

        private static void ApplyMaximizeInfo(IntPtr lParam)
        {
            MINMAXINFO info = (MINMAXINFO)Marshal.PtrToStructure(lParam, typeof(MINMAXINFO));
            IntPtr monitor = MonitorFromWindow(_hwnd, MONITOR_DEFAULTTONEAREST);
            MONITORINFO monitorInfo = new MONITORINFO();
            monitorInfo.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
            if (monitor != IntPtr.Zero && GetMonitorInfo(monitor, ref monitorInfo))
            {
                RECT work = monitorInfo.rcWork;
                RECT screen = monitorInfo.rcMonitor;
                info.ptMaxPosition.X = work.Left - screen.Left;
                info.ptMaxPosition.Y = work.Top - screen.Top;
                info.ptMaxSize.X = work.Right - work.Left;
                info.ptMaxSize.Y = work.Bottom - work.Top;
                Marshal.StructureToPtr(info, lParam, false);
            }
        }

        private static IntPtr WindowProc(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam)
        {
            switch (msg)
            {
                case WM_NCCALCSIZE:
                    if (wParam != IntPtr.Zero)
                    {
                        return IntPtr.Zero;
                    }
                    break;
                case WM_NCHITTEST:
                    return new IntPtr(HitTest(lParam));
                case WM_NCMOUSEMOVE:
                    UpdateHover(lParam);
                    if (!_trackingLeave)
                    {
                        TRACKMOUSEEVENT tracking = new TRACKMOUSEEVENT();
                        tracking.cbSize = Marshal.SizeOf(typeof(TRACKMOUSEEVENT));
                        tracking.dwFlags = TME_LEAVE | TME_NONCLIENT;
                        tracking.hwndTrack = hwnd;
                        tracking.dwHoverTime = 0;
                        if (TrackMouseEvent(ref tracking))
                        {
                            _trackingLeave = true;
                        }
                    }
                    break;
                case WM_NCMOUSELEAVE:
                    _trackingLeave = false;
                    _hoverZone = 0;
                    break;
                case WM_MOUSEMOVE:
                    _hoverZone = 0;
                    break;
                case WM_NCLBUTTONDOWN:
                    int code = wParam.ToInt32();
                    if (code == HTMINBUTTON)
                    {
                        PostMessage(hwnd, WM_SYSCOMMAND, new IntPtr(SC_MINIMIZE), IntPtr.Zero);
                        return IntPtr.Zero;
                    }
                    if (code == HTMAXBUTTON)
                    {
                        PostMessage(hwnd, WM_SYSCOMMAND,
                            new IntPtr(IsZoomed(hwnd) ? SC_RESTORE : SC_MAXIMIZE), IntPtr.Zero);
                        return IntPtr.Zero;
                    }
                    if (code == HTCLOSE)
                    {
                        PostMessage(hwnd, WM_CLOSE, IntPtr.Zero, IntPtr.Zero);
                        return IntPtr.Zero;
                    }
                    break;
                case WM_GETMINMAXINFO:
                    ApplyMaximizeInfo(lParam);
                    break;
                case WM_DPICHANGED:
                    _hoverZone = 0;
                    break;
            }
            return CallWindowProc(_oldWndProc, hwnd, msg, wParam, lParam);
        }
    }
}
