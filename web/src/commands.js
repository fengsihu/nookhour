// 由 web/app.js 自动拆分（原行区间：1017-1106）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { toggleTracking } from "./actions.js";
import { postJSON } from "./api.js";
import { goToday } from "./datepicker.js";
import { $, displayAppName, esc, fmtDuration, showToast } from "./dom.js";
import { backupNow } from "./editing.js";
import { anyModalOpen } from "./modals.js";
import { renderRanking } from "./ranking.js";
import { openSettings } from "./settings.js";
import { state } from "./state.js";

export const COMMAND_PAGES = [
  { label: "总览", nav: "overview", hint: "页面" },
  { label: "时间线", nav: "timeline", hint: "页面" },
  { label: "分类洞察", nav: "insights", hint: "页面" },
  { label: "一周节奏", nav: "weekly", hint: "页面" },
  { label: "时间日历", nav: "calendar", hint: "页面" },
  { label: "复盘", nav: "review", hint: "页面" },
];

export function commandItems() {
  const items = COMMAND_PAGES.map((page) => ({ ...page, kind: "page" }));
  items.push(
    { kind: "action", label: "回到今天", hint: "导航", run: () => goToday() },
    { kind: "action", label: "暂停 / 继续记录", hint: "记录", run: () => toggleTracking() },
    { kind: "action", label: "打开设置", hint: "设置", run: () => openSettings() },
    { kind: "action", label: "立即备份", hint: "数据", run: () => backupNow() },
    { kind: "action", label: "打开数据文件夹", hint: "数据", run: () => postJSON("/api/open-data", {}).then(() => showToast("已打开数据文件夹")).catch(() => showToast("无法打开文件夹")) },
  );
  for (const app of state.data?.apps || []) {
    items.push({
      kind: "app",
      label: displayAppName(app.name),
      raw: app.name,
      hint: fmtDuration(app.seconds, "compact"),
      run: () => {
        state.rankSearch = String(app.name);
        const input = $("#rankSearch");
        if (input) input.value = state.rankSearch;
        if (state.data) renderRanking(state.data);
        document.getElementById("ranking")?.scrollIntoView({ behavior: "smooth", block: "center" });
      },
    });
  }
  return items;
}

export function renderCommandResults(query = "") {
  const box = $("#commandResults");
  if (!box) return;
  const needle = query.trim().toLowerCase();
  const items = commandItems().filter((item) => {
    if (!needle) return true;
    return `${item.label} ${item.raw || ""} ${item.hint || ""}`.toLowerCase().includes(needle);
  });
  state.commandIndex = Math.min(state.commandIndex, Math.max(0, items.length - 1));
  if (!items.length) {
    box.innerHTML = `<div class="command-empty">没有匹配的应用、页面或操作</div>`;
    return;
  }
  box.innerHTML = items.map((item, index) =>
    `<button type="button" class="command-item${index === state.commandIndex ? " active" : ""}" data-command-index="${index}">
      <span class="command-icon">${item.kind === "app" ? "◷" : item.kind === "page" ? "↗" : "·"}</span>
      <span>${esc(item.label)}${item.raw && item.raw !== item.label ? `<span class="command-raw">${esc(item.raw)}</span>` : ""}</span>
      <small>${esc(item.hint || "")}</small>
    </button>`
  ).join("");
  box.querySelectorAll("[data-command-index]").forEach((button) => {
    button.addEventListener("click", () => runCommandItem(items[Number(button.dataset.commandIndex)]));
  });
  box._commandItems = items;
}

export function openCommandPalette() {
  const palette = $("#commandPalette");
  if (!palette) return;
  state.commandIndex = 0;
  palette.hidden = false;
  document.body.classList.add("modal-open");
  const input = $("#commandInput");
  input.value = "";
  renderCommandResults("");
  requestAnimationFrame(() => input.focus());
}

export function closeCommandPalette() {
  const palette = $("#commandPalette");
  if (!palette || palette.hidden) return;
  palette.hidden = true;
  if (!anyModalOpen()) document.body.classList.remove("modal-open");
}

export function runCommandItem(item) {
  if (!item) return;
  closeCommandPalette();
  if (item.kind === "page") {
    document.querySelector(`[data-nav="${item.nav}"]`)?.click();
    return;
  }
  if (typeof item.run === "function") item.run();
}
