// 由 web/app.js 自动拆分（原行区间：4-5,283-306,663-848）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { reportNativeChromeMetrics } from "./native.js";
import { state } from "./state.js";
import { APP_COLORS, COLORS, GLYPHS, WEEKDAYS } from "./texts.js";

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function displayAppName(app) {
  const names = state.data?.settings?.app_names || {};
  const original = String(app || "");
  return Object.prototype.hasOwnProperty.call(names, original) ? names[original] : original;
}

export function appNameTitle(app) {
  const original = String(app || "");
  const display = displayAppName(original);
  return display === original ? display : `${display} · 原始名：${original}`;
}

export function rankDenominator(data) {
  if (state.rankPercentMode === "day") return 86400;
  const active = Number(data?.summary?.active_seconds);
  if (Number.isFinite(active) && active > 0) return active;
  const total = (data?.apps || []).reduce((sum, app) => sum + Number(app.seconds || 0), 0);
  return Math.max(1, total);
}

export function rankPercent(seconds, data) {
  const denominator = rankDenominator(data);
  return Math.min(100, Math.max(0, (Number(seconds) || 0) / denominator * 100));
}

export function esc(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

export function pad(n) {
  return String(n).padStart(2, "0");
}

export function localISODate(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseLocalDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(iso, delta) {
  const d = parseLocalDate(iso);
  d.setDate(d.getDate() + delta);
  return localISODate(d);
}

export function fmtClock(seconds) {
  const d = new Date(seconds * 1000);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function syncFontScaleControl(value) {
  const numeric = Math.round(Number(value) || 100);
  const range = $("#fontScaleRange");
  if (range) range.value = String(numeric);
  setText("fontScaleValue", `${numeric}%`);
  $$("[data-font-scale]").forEach((button) => {
    button.classList.toggle("active", Number(button.dataset.fontScale) === numeric);
  });
}

export function applyFontScale(value) {
  const parsed = Math.round(Number(value) || 100);
  const scale = Math.min(120, Math.max(90, parsed));
  state.fontScale = scale;
  document.documentElement.style.setProperty("--font-scale", String(scale / 100));
  syncFontScaleControl(scale);
  try {
    localStorage.setItem("timenook.fontScale", String(scale));
  } catch (error) {}
  reportNativeChromeMetrics();
}

export function applyFontGroupScales(values = {}) {
  const clamp = (value) => Math.min(130, Math.max(80, Math.round(Number(value) || 100)));
  const groups = {
    small: clamp(values.font_scale_small ?? values.small ?? state.fontScaleSmall),
    body: clamp(values.font_scale_body ?? values.body ?? state.fontScaleBody),
    large: clamp(values.font_scale_large ?? values.large ?? state.fontScaleLarge),
  };
  state.fontScaleSmall = groups.small;
  state.fontScaleBody = groups.body;
  state.fontScaleLarge = groups.large;
  document.documentElement.style.setProperty("--font-scale-small", String(groups.small / 100));
  document.documentElement.style.setProperty("--font-scale-body", String(groups.body / 100));
  document.documentElement.style.setProperty("--font-scale-large", String(groups.large / 100));
  const ids = { small: "Small", body: "Body", large: "Large" };
  for (const [key, suffix] of Object.entries(ids)) {
    const input = $(`#fontScale${suffix}`);
    if (input) input.value = String(groups[key]);
    setText(`fontScale${suffix}Value`, `${groups[key]}%`);
    try {
      localStorage.setItem(`nookhour.fontScale${suffix}`, String(groups[key]));
    } catch (error) {}
  }
}

export function fmtDuration(seconds, style = "long") {
  const s = Math.max(0, Math.round(seconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (style === "compact") {
    const japanese = window.I18N?.current?.() === "ja";
    if (japanese) {
      if (h > 0) return m > 0 ? `${h}時間${m}分` : `${h}時間`;
      if (m > 0) return `${m}分`;
      return s > 0 ? `${s}秒` : "0分";
    }
    if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
    if (m > 0) return `${m}m`;
    return s > 0 ? `${s}s` : "0m";
  }
  if (h > 0) return m > 0 ? `${h} 小时 ${m} 分钟` : `${h} 小时`;
  if (m > 0) return `${m} 分钟`;
  return s > 0 ? `${s} 秒` : "0 分钟";
}

export function fmtElapsed(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}小时 ${pad(m)}分`;
  if (m > 0) return `${m}分 ${pad(s % 60)}秒`;
  return `${s}秒`;
}

export function fmtClockPrecise(value) {
  const d = new Date(Number(value) * 1000);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function fmtRange(start, end) {
  return `${fmtClock(start)} – ${fmtClock(end)}`;
}

export function fmtDay(iso) {
  const d = parseLocalDate(iso);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

export function fmtDayLong(iso) {
  const d = parseLocalDate(iso);
  return `${d.getMonth() + 1}月${d.getDate()}日 · ${WEEKDAYS[d.getDay()]}`;
}

export function dateRelation(iso, todayIso) {
  if (iso === todayIso) return "今天";
  if (iso === addDays(todayIso, -1)) return "昨天";
  return "";
}

export function greeting() {
  const h = new Date().getHours();
  if (h < 5) return "夜深了，";
  if (h < 9) return "早上好，";
  if (h < 12) return "上午好，";
  if (h < 14) return "中午好，";
  if (h < 18) return "下午好，";
  if (h < 23) return "晚上好，";
  return "夜深了，";
}

export function colorFor(name) {
  const custom = state.data?.settings?.app_colors?.[name];
  if (typeof custom === "string" && /^#[0-9a-f]{6}$/i.test(custom)) return custom;
  if (APP_COLORS[name]) return APP_COLORS[name];
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return COLORS[hash % COLORS.length];
}

export function glyphFor(name) {
  if (GLYPHS[name]) return GLYPHS[name];
  const clean = name.replace(/\s+/g, " ").trim();
  return clean ? clean.slice(0, 1).toUpperCase() : "·";
}

export function setText(id, value) {
  const node = document.getElementById(id);
  if (node) node.textContent = value;
}

export function showToast(message, options = {}) {
  const toast = $("#toast");
  toast.innerHTML = "";
  const text = document.createElement("span");
  text.textContent = message;
  toast.appendChild(text);
  if (options.actionLabel) {
    const action = document.createElement("button");
    action.type = "button";
    action.className = "toast-action";
    action.textContent = options.actionLabel;
    action.addEventListener("click", () => {
      toast.hidden = true;
      clearTimeout(state.toastTimer);
      if (typeof options.onAction === "function") options.onAction();
    });
    toast.appendChild(action);
  }
  toast.hidden = false;
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => { toast.hidden = true; }, options.duration || 2800);
}
