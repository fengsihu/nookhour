// 由 web/app.js 自动拆分（原行区间：871-897,899-1015）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { postJSON } from "./api.js";
import { $, showToast } from "./dom.js";
import { API_TOKEN, state } from "./state.js";

export async function windowAction(action) {
  if (action === "close" || action === "drag" || action === "menu") {
    try {
      await fetch("/api/window-action", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Timenook": API_TOKEN },
        body: JSON.stringify({ action }),
        keepalive: true,
      });
    } catch (error) {}
    return;
  }
  try {
    const result = await postJSON("/api/window-action", { action });
    if (result.supported === false) showToast("当前运行方式不支持窗口控制");
  } catch (error) {
    showToast("窗口操作失败");
  }
}

export function setNativeChromeHover(zone) {
  document.querySelectorAll("[data-window-action]").forEach((button) => {
    button.classList.toggle("native-hover", Boolean(zone) && button.dataset.windowAction === zone);
  });
}
window.setNativeChromeHover = setNativeChromeHover;
window.reportNativeChromeMetrics = reportNativeChromeMetrics;

export function reportNativeChromeMetrics() {
  if (!document.documentElement.classList.contains("desktop-shell")) return;
  clearTimeout(state.nativeMetricsTimer);
  state.nativeMetricsTimer = setTimeout(() => {
    const rect = (element) => {
      if (!element) return [0, 0, 0, 0];
      const box = element.getBoundingClientRect();
      return [box.left, box.top, box.right, box.bottom];
    };
    const drag = rect($("#windowChromeDrag"));
    const min = rect($('[data-window-action="minimize"]'));
    const max = rect($('[data-window-action="maximize"]'));
    const close = rect($('[data-window-action="close"]'));
    const topbarElement = $(".topbar");
    const topActions = $(".top-actions");
    let drag2 = [0, 0, 0, 0];
    if (topbarElement && topActions) {
      const bar = topbarElement.getBoundingClientRect();
      const actions = topActions.getBoundingClientRect();
      const right = Math.min(bar.right, actions.left - 12);
      if (right > bar.left + 80 && bar.height > 24) {
        drag2 = [bar.left, bar.top, right, bar.bottom];
      }
    }
    const chrome = $("#windowChrome");
    const topbarHeight = chrome ? chrome.getBoundingClientRect().height : 42;
    const payload = {
      topbarHeight,
      // CSS pixels are converted to physical WebView2 client pixels.
      scale: window.devicePixelRatio || 1,
      drag,
      drag2,
      min,
      max,
      close,
    };
    const signature = JSON.stringify(payload);
    if (signature === state.nativeMetricsSignature) return;
    state.nativeMetricsSignature = signature;
    postJSON("/api/window-metrics", payload).catch(() => {});
  }, 80);
}

export function beginWindowDrag(event) {
  if (event.button !== 0) return;
  const dpr = window.devicePixelRatio || 1;
  const startX = event.screenX * dpr;
  const startY = event.screenY * dpr;
  let started = false;
  let frame = 0;
  let last = { x: startX, y: startY };
  const send = (phase, x, y) => fetch("/api/window-move", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Timenook": API_TOKEN },
    body: JSON.stringify({ phase, x: Math.round(x), y: Math.round(y) }),
    keepalive: true,
  }).catch(() => {});
  const cleanup = () => {
    window.removeEventListener("mousemove", onMove);
    window.removeEventListener("mouseup", onUp);
  };
  const onMove = (moveEvent) => {
    last = { x: moveEvent.screenX * dpr, y: moveEvent.screenY * dpr };
    if (!started) {
      if (Math.hypot(last.x - startX, last.y - startY) < 4) return;
      started = true;
      send("start", startX, startY);
    }
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      send("move", last.x, last.y);
    });
  };
  const onUp = () => {
    cleanup();
    if (frame) cancelAnimationFrame(frame);
    if (started) send("end", last.x, last.y);
  };
  window.addEventListener("mousemove", onMove);
  window.addEventListener("mouseup", onUp);
}

export function beginWindowResize(event) {
  const edge = event.currentTarget?.dataset.resize;
  if (!edge) return;
  event.preventDefault();
  event.stopPropagation();
  const dpr = window.devicePixelRatio || 1;
  const send = (phase, x, y) => fetch("/api/window-resize", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Timenook": API_TOKEN },
    body: JSON.stringify({ edge, phase, x: Math.round(x), y: Math.round(y) }),
    keepalive: true,
  }).catch(() => {});
  send("start", event.screenX * dpr, event.screenY * dpr);
  document.body.classList.add("window-resizing");
  let frame = 0;
  let last = { x: event.screenX * dpr, y: event.screenY * dpr };
  const onMove = (moveEvent) => {
    last = { x: moveEvent.screenX * dpr, y: moveEvent.screenY * dpr };
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      send("move", last.x, last.y);
    });
  };
  const onUp = () => {
    if (frame) cancelAnimationFrame(frame);
    window.removeEventListener("mousemove", onMove);
    window.removeEventListener("mouseup", onUp);
    document.body.classList.remove("window-resizing");
    send("end", last.x, last.y);
  };
  window.addEventListener("mousemove", onMove);
  window.addEventListener("mouseup", onUp);
}
