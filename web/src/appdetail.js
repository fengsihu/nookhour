// 由 web/app.js 自动拆分（原行区间：5484-5587,5661-5876）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { load, postJSON } from "./api.js";
import { loadCalendar } from "./calendar.js";
import { $, $$, colorFor, displayAppName, fmtClock, fmtClockPrecise, fmtDayLong, fmtDuration, setText, showToast } from "./dom.js";
import { appIconMarkup } from "./icons.js";
import { anyModalOpen, askConfirm } from "./modals.js";
import { loadReview } from "./review.js";
import { API_TOKEN, params, state } from "./state.js";
import { APP_PALETTE } from "./texts.js";

export function normalizeHexColor(value) {
  let text = String(value || "").trim();
  if (!text) return null;
  if (!text.startsWith("#")) text = `#${text}`;
  return /^#[0-9a-f]{6}$/i.test(text) ? text.toLowerCase() : null;
}

export function hexToRgb(hex) {
  const value = normalizeHexColor(hex) || "#4f7666";
  return {
    r: parseInt(value.slice(1, 3), 16),
    g: parseInt(value.slice(3, 5), 16),
    b: parseInt(value.slice(5, 7), 16),
  };
}

export function rgbToHex(r, g, b) {
  const part = (value) => Math.max(0, Math.min(255, Number(value) || 0)).toString(16).padStart(2, "0");
  return `#${part(r)}${part(g)}${part(b)}`.toLowerCase();
}

export function markSelectedSwatch(hex) {
  $$("#colorSwatches .color-swatch").forEach((swatch) => {
    swatch.classList.toggle("selected", swatch.dataset.color.toLowerCase() === hex.toLowerCase());
  });
}

export function setCustomColorValue(hex, updateHex = true) {
  const normalized = normalizeHexColor(hex);
  if (!normalized) return;
  const rgb = hexToRgb(normalized);
  $("#colorR").value = String(rgb.r);
  $("#colorG").value = String(rgb.g);
  $("#colorB").value = String(rgb.b);
  setText("colorRValue", rgb.r);
  setText("colorGValue", rgb.g);
  setText("colorBValue", rgb.b);
  $("#colorCustomPreview").style.background = normalized;
  if (updateHex) $("#colorHex").value = normalized;
  markSelectedSwatch(normalized);
}

export function customColorFromSliders() {
  const hex = rgbToHex($("#colorR").value, $("#colorG").value, $("#colorB").value);
  setCustomColorValue(hex);
  return hex;
}

export function applyCustomColor() {
  const app = state.appColorTarget;
  if (!app) return;
  const hex = normalizeHexColor($("#colorHex").value);
  if (!hex) {
    showToast("请输入 #RRGGBB 格式的颜色");
    return;
  }
  closeColorPopover();
  saveAppColor(app, hex);
}

export function closeColorPopover() {
  const popover = $("#colorPopover");
  if (!popover) return;
  popover.hidden = true;
  state.appColorTarget = null;
}

export function openAppColorPopover(app, anchor) {
  const popover = $("#colorPopover");
  if (!popover || !anchor) return;
  state.appColorTarget = app;
  setText("colorPopoverName", displayAppName(app));
  const icon = $("#colorPopoverIcon");
  const color = colorFor(app);
  icon.innerHTML = appIconMarkup(app);
  icon.style.setProperty("--app-color", color);
  syncColorIconStyle(app);
  const current = color.toLowerCase();
  $("#colorSwatches").innerHTML = APP_PALETTE.map(([hex, name]) => `
    <button class="color-swatch${hex.toLowerCase() === current ? " selected" : ""}"
      type="button" data-color="${hex}" style="--swatch:${hex}"
      title="${name}" aria-label="${name}"></button>`).join("");
  setCustomColorValue(current);
  popover.hidden = false;
  popover.style.visibility = "hidden";
  const rect = anchor.getBoundingClientRect();
  const size = popover.getBoundingClientRect();
  let left = rect.left - size.width - 12;
  let placement = "left";
  if (left < 8) {
    left = rect.right + 12;
    placement = "right";
  }
  left = Math.max(8, Math.min(window.innerWidth - size.width - 8, left));
  let top = rect.top + rect.height / 2 - size.height / 2;
  top = Math.max(8, Math.min(window.innerHeight - size.height - 8, top));
  popover.style.left = `${left}px`;
  popover.style.top = `${top}px`;
  popover.classList.toggle("placement-left", placement === "left");
  popover.classList.toggle("placement-right", placement === "right");
  const arrowTop = Math.max(14, Math.min(size.height - 14, rect.top + rect.height / 2 - top));
  $("#colorPopoverArrow").style.top = `${arrowTop}px`;
  popover.style.visibility = "visible";
}

export function openRenameApp(app, appId = "") {
  const original = String(app || "").trim();
  if (!original) return;
  state.renameApp = original;
  state.renameAppId = String(appId || "");
  const existing =
    state.data?.settings?.app_display_names?.[state.renameAppId] ||
    state.data?.settings?.app_names?.[original] ||
    "";
  const input = $("#renameInput");
  input.value = existing;
  input.placeholder = original;
  $("#renameOriginal").textContent = `原始识别名：${original}`;
  $("#renameModal").hidden = false;
  document.body.classList.add("modal-open");
  requestAnimationFrame(() => {
    input.focus();
    input.select();
  });
}

export function closeRenameApp() {
  const modal = $("#renameModal");
  if (modal) modal.hidden = true;
  state.renameApp = "";
  if (!anyModalOpen()) document.body.classList.remove("modal-open");
}

export async function saveAppName() {
  const app = state.renameApp;
  if (!app) return;
  const input = $("#renameInput");
  const name = input.value.trim().slice(0, 60);
  const button = $("#renameSave");
  button.disabled = true;
  try {
    const result = await postJSON("/api/app-name", {
      app,
      app_id: state.renameAppId || "",
      name,
    });
    if (state.data?.settings) {
      state.data.settings.app_names = result.app_names || {};
      if (result.app_display_names) {
        state.data.settings.app_display_names = result.app_display_names;
      }
    }
    state.appUsageLoaded = false;
    closeRenameApp();
    await load({ silent: true });
    showToast(name ? `已重命名为「${displayAppName(app)}」` : "已恢复原始名称");
  } catch (error) {
    console.error("rename app failed", error);
    showToast("名称保存失败");
  } finally {
    button.disabled = false;
  }
}

export let appDayRequest = 0;

export function closeAppDayDetail() {
  appDayRequest += 1;
  $("#appDayModal").hidden = true;
  document.body.classList.remove("modal-open");
}

export async function openAppDayDetail(date, app) {
  const request = ++appDayRequest;
  const modal = $("#appDayModal");
  const periods = $("#appDayPeriods");
  setText("appDayTitle", displayAppName(app));
  setText("appDayMeta", `${fmtDayLong(date)} · 正在读取…`);
  const icon = $("#appDayIcon");
  icon.innerHTML = appIconMarkup(app);
  icon.style.setProperty("--app-color", colorFor(app));
  periods.innerHTML = '<div class="app-day-loading">正在整理这一天的使用时段…</div>';
  modal.hidden = false;
  document.body.classList.add("modal-open");
  try {
    const params = new URLSearchParams({ date, app });
    const response = await fetch(`/api/app-day?${params}`, { cache: "no-store", headers: { "X-Timenook": API_TOKEN } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (request !== appDayRequest) return;
    setText("appDayMeta", `${fmtDayLong(date)} · 共 ${fmtDuration(data.total_seconds)} · ${data.periods.length} 个时段`);
    const rows = (data.periods || []).map((period) => {
      const precise = Number(period.seconds) < 120;
      const range = precise
        ? `${fmtClockPrecise(period.start)} – ${fmtClockPrecise(period.end)}`
        : `${fmtClock(period.start)} – ${fmtClock(period.end)}`;
      return `<div class="app-day-period">
        <span class="app-day-range">${range}</span>
        <span class="app-day-duration">${fmtDuration(period.seconds, "compact")}</span>
      </div>`;
    }).join("");
    const hint = data.raw_segments > (data.periods || []).length
      ? '<p class="app-day-hint">相邻片段已合并展示，时长为实际使用累计。</p>'
      : "";
    periods.innerHTML = rows ? `${hint}<div class="app-day-periods-wrap">${rows}</div>` : '<div class="app-day-empty">这一天没有找到该应用的使用记录</div>';
  } catch (error) {
    if (request !== appDayRequest) return;
    periods.innerHTML = '<div class="app-day-empty">读取失败，请稍后再试</div>';
    setText("appDayMeta", fmtDayLong(date));
  }
}

export const DELETE_APP_COPY = {
  zh: {
    week: "本周",
    day: "今天",
    title: "删除应用记录",
    action: "删除",
    confirm: "确定删除「{app}」在{scope}的全部使用记录吗？此操作无法撤销。",
    done: "已删除「{app}」在{scope}的记录",
    failed: "删除失败，请稍后再试",
  },
  en: {
    week: "this week",
    day: "today",
    title: "Delete app records",
    action: "Delete",
    confirm: "Delete all usage records for \"{app}\" {scope}? This can't be undone.",
    done: "Deleted {app} records for {scope}",
    failed: "Couldn't delete the records. Please try again.",
  },
  ja: {
    week: "今週",
    day: "今日",
    title: "アプリ記録を削除",
    action: "削除",
    confirm: "「{app}」の{scope}の使用記録をすべて削除しますか？元に戻せません。",
    done: "「{app}」の{scope}の記録を削除しました",
    failed: "削除できませんでした。もう一度お試しください。",
  },
};

export async function deleteAppUsage(app) {
  if (!app) return;
  const lang = window.I18N?.current?.() === "en" ? "en" : window.I18N?.current?.() === "ja" ? "ja" : "zh";
  const copy = DELETE_APP_COPY[lang];
  const scope = state.period === "week" ? copy.week : copy.day;
  const message = copy.confirm.replace("{app}", displayAppName(app)).replace("{scope}", scope);
  const confirmed = await askConfirm({
    title: copy.title,
    message,
    confirmText: copy.action,
  });
  if (!confirmed) return;
  try {
    const result = await postJSON("/api/delete-app-usage", {
      app,
      period: state.period,
      day: state.selectedDay,
    });
    showToast(copy.done.replace("{app}", displayAppName(app)).replace("{scope}", scope));
    state.monthlyLoaded = false;
    await load({ silent: true });
    loadCalendar(state.calendarYear);
    loadReview();
  } catch (error) {
    showToast(copy.failed);
  }
}

export function syncColorIconStyle(app) {
  const override = state.data?.settings?.app_icon_styles?.[app];
  const active = override === "simple" || override === "native" || override === "custom" ? override : "auto";
  $$("#colorIconStyle [data-icon-style]").forEach((button) => {
    button.classList.toggle("active", button.dataset.iconStyle === active);
  });
}

export async function saveAppIconStyle(app, style) {
  try {
    const result = await postJSON("/api/app-icon-style", {
      app,
      style: style === "auto" ? "" : style,
    });
    if (state.data) {
      state.data.settings.app_icon_styles = result.app_icon_styles || {};
    }
    syncColorIconStyle(app);
    refreshAppIconSurfaces(app);
  } catch (error) {
    showToast("图标样式保存失败");
  }
}

export function refreshAppIconSurfaces(app) {
  const header = $("#colorPopoverIcon");
  if (header) header.innerHTML = appIconMarkup(app);
  $$(".rank-color-button").forEach((button) => {
    if (button.dataset.colorApp === app) button.innerHTML = appIconMarkup(app);
  });
}

export async function uploadCustomIcon(app, file) {
  if (!app || !file) return;
  if (file.size > 5 * 1024 * 1024) {
    showToast("图片太大了，请选择 5MB 以内的图片");
    return;
  }
  try {
    const image = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(reader.error || new Error("read failed"));
      reader.readAsDataURL(file);
    });
    const result = await postJSON("/api/app-custom-icon", { app, image });
    if (state.data) state.data.settings.app_icon_styles = result.app_icon_styles || {};
    syncColorIconStyle(app);
    refreshAppIconSurfaces(app);
    showToast("自定义图标已更新");
  } catch (error) {
    showToast("自定义图标保存失败");
  }
}

export async function saveAppColor(app, color) {
  try {
    const result = await postJSON("/api/app-color", { app, color });
    if (state.data) state.data.settings.app_colors = result.app_colors;
    await load({ silent: true });
    showToast(color ? `已更新「${displayAppName(app)}」的颜色` : `已恢复「${displayAppName(app)}」的默认颜色`);
  } catch (error) {
    showToast("应用颜色保存失败");
  }
}
