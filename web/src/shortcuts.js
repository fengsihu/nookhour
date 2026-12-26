// 由 web/app.js 自动拆分（原行区间：308-390）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { $, esc } from "./dom.js";
import { refreshSettingsDirty } from "./settings.js";
import { state } from "./state.js";

export const SHORTCUT_ACTIONS = [
  { key: "prev_day", label: "前一天", hint: "切换到前一天", fallback: "ArrowLeft" },
  { key: "next_day", label: "后一天", hint: "切换到后一天", fallback: "ArrowRight" },
  { key: "today", label: "回到今天", hint: "跳回今天的时间线", fallback: "T" },
  { key: "toggle_tracking", label: "暂停 / 继续记录", hint: "暂停或恢复记录", fallback: "Ctrl+P" },
  { key: "focus_search", label: "聚焦应用搜索", hint: "聚焦应用用时搜索框", fallback: "/" },
  { key: "help", label: "查看快捷键提示", hint: "打开设置中的快捷键页", fallback: "?" },
  { key: "command_palette", label: "命令面板", hint: "搜索应用、页面和操作", fallback: "Ctrl+K" },
  { key: "undo", label: "撤销上一步", hint: "回退最近一次时间线编辑", fallback: "Ctrl+Z" },
];
export const SHORTCUT_DEFAULTS = Object.fromEntries(SHORTCUT_ACTIONS.map((item) => [item.key, item.fallback]));
export const RESERVED_SHORTCUTS = new Set([
  "Escape", "Tab", "Enter", "Backspace", "Delete",
  "Ctrl+W", "Ctrl+R", "Ctrl+T", "Ctrl+Shift+I", "Ctrl+Shift+J", "Ctrl+Shift+C",
  "Alt+F4", "F5", "Ctrl+Shift+Esc",
]);
export const SHORTCUT_KEY_LABELS = {
  ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓",
  Space: "Space", PageUp: "PageUp", PageDown: "PageDown",
};

export function normalizeShortcut(event) {
  const key = String(event.key || "");
  if (["Control", "Alt", "Shift", "Meta"].includes(key)) return "";
  const parts = [];
  if (event.ctrlKey || event.metaKey) parts.push("Ctrl");
  if (event.altKey) parts.push("Alt");
  if (event.shiftKey && key !== "?") parts.push("Shift");
  let name = key === " " ? "Space" : key;
  if (name === "Esc") name = "Escape";
  if (name.length === 1) name = name.toUpperCase();
  parts.push(name);
  return parts.join("+");
}

export function shortcutLabel(binding) {
  return String(binding || "")
    .split("+")
    .map((part) => SHORTCUT_KEY_LABELS[part] || part)
    .join(" + ");
}

export function currentShortcut(action) {
  return state.shortcuts[action] || SHORTCUT_DEFAULTS[action] || "";
}

export function loadShortcuts(settings = null) {
  const saved = settings?.shortcuts;
  const next = { ...SHORTCUT_DEFAULTS };
  if (saved && typeof saved === "object") {
    for (const action of SHORTCUT_ACTIONS) {
      const value = saved[action.key];
      if (typeof value === "string" && value.trim()) next[action.key] = value.trim();
    }
  }
  state.shortcuts = next;
}

export function renderShortcutSettings() {
  const box = $("#shortcutsSettings");
  if (!box) return;
  box.innerHTML = SHORTCUT_ACTIONS.map((action) => {
    const binding = currentShortcut(action.key);
    const capturing = state.shortcutCapture === action.key;
    const label = capturing ? "按下新快捷键…" : shortcutLabel(binding);
    const isDefault = binding === action.fallback;
    return `<div class="shortcut-row" data-shortcut-row="${action.key}">
      <div><b>${esc(action.label)}</b><small>${esc(action.hint)}</small></div>
      <button class="shortcut-key${capturing ? " capturing" : ""}" type="button"
        data-shortcut-capture="${action.key}" aria-label="修改${esc(action.label)}快捷键">${esc(label)}</button>
      <button class="shortcut-reset" type="button" data-shortcut-reset="${action.key}" ${isDefault ? "hidden" : ""}>恢复默认</button>
    </div>`;
  }).join("") + `<div class="shortcut-row">
      <div><b>关闭弹窗 / 清空搜索</b><small>固定键，避免误改后无法关闭弹窗</small></div>
      <button class="shortcut-key fixed" type="button" disabled>Esc</button>
      <span></span>
    </div>`;
}

export function refreshShortcutSettings() {
  renderShortcutSettings();
  refreshSettingsDirty();
}
