// 由 web/app.js 自动拆分（原行区间：3867-4048）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { postJSON } from "./api.js";
import { applyChartStageBounds, centerExpandedCard } from "./chartexpand.js";
import { $, $$, setText, showToast } from "./dom.js";
import { state } from "./state.js";

// --------------------------------------------------------------- appearance
export function appearanceFromFields() {
  const settings = state.data?.settings || {};
  const read = (id, key, fallback) => {
    const input = document.getElementById(id);
    const value = Number(input ? input.value : settings[key]);
    return Number.isFinite(value) ? value : fallback;
  };
  return {
    panel_opacity: Math.max(0, Math.min(100, read("panelOpacity", "panel_opacity", 88))),
    chrome_opacity: Math.max(0, Math.min(100, read("chromeOpacity", "chrome_opacity", 82))),
    background_veil: Math.max(0, Math.min(95, read("veilOpacity", "background_veil", 62))),
    panel_blur: Math.max(0, Math.min(30, read("panelBlur", "panel_blur", 16))),
    theme_color: state.themeColor || settings.theme_color || "#355f4d",
    theme_mode: state.themeMode || settings.theme_mode || "light",
    theme_gradient: state.themeGradient || "",
  };
}

export function normalizeThemeGradient(value) {
  const match = /^(#[0-9a-f]{6}),(#[0-9a-f]{6})$/i.exec(String(value || ""));
  if (!match) return "";
  return `${match[1].toLowerCase()},${match[2].toLowerCase()}`;
}

export function gradientParts(value) {
  const normalized = normalizeThemeGradient(value);
  return normalized ? normalized.split(",") : ["", ""];
}

export function updateThemeControls() {
  const gradient = normalizeThemeGradient(state.themeGradient);
  const [gradientStart, gradientEnd] = gradientParts(gradient);
  $$(".theme-swatch").forEach((button) => {
    button.classList.toggle("active", !gradient && button.dataset.color === state.themeColor);
  });
  $$(".gradient-swatch").forEach((button) => {
    const value = `${button.dataset.gradStart},${button.dataset.gradEnd}`.toLowerCase();
    button.classList.toggle("active", gradient === value);
  });
  $$("#modeSwitch button").forEach((button) => {
    button.classList.toggle("active", button.dataset.mode === state.themeMode);
  });
  const colorInput = $("#themeColor");
  if (colorInput) colorInput.value = state.themeColor;
  const startInput = $("#gradientStart");
  const endInput = $("#gradientEnd");
  if (startInput) startInput.value = gradientStart || state.themeColor;
  if (endInput) endInput.value = gradientEnd || state.themeColor;
  const modeBtn = $("#modeBtn");
  if (modeBtn) {
    const isDark = state.themeMode === "dark";
    modeBtn.classList.toggle("is-dark", isDark);
    modeBtn.setAttribute("aria-label", isDark ? "切换到白天模式" : "切换到夜晚模式");
    modeBtn.title = isDark ? "切换到白天模式" : "切换到夜晚模式";
  }
}

export function applyTheme(themeColor, themeMode, themeGradient = "") {
  const color = /^#[0-9a-f]{6}$/i.test(String(themeColor || "")) ? String(themeColor).toLowerCase() : "#355f4d";
  const gradient = normalizeThemeGradient(themeGradient);
  const [, gradientEnd] = gradientParts(gradient);
  const mode = themeMode === "dark" ? "dark" : "light";
  state.themeColor = color;
  state.themeMode = mode;
  state.themeGradient = gradient;
  const root = document.documentElement;
  root.style.setProperty("--theme-accent", color);
  root.style.setProperty("--theme-accent-2", gradientEnd || color);
  root.style.setProperty(
    "--theme-gradient",
    `linear-gradient(135deg, ${color}, ${gradientEnd || color})`
  );
  root.dataset.theme = mode;
  root.style.colorScheme = mode;
  try {
    localStorage.setItem("timetrace.themeColor", color);
    localStorage.setItem("timetrace.themeMode", mode);
    if (gradient) localStorage.setItem("timetrace.themeGradient", gradient);
    else localStorage.removeItem("timetrace.themeGradient");
  } catch (error) {
    // Storage may be unavailable; appearance still applies for this session.
  }
  updateThemeControls();
}

export function applyAppearance(settings) {
  const panel = Math.max(0, Math.min(100, Number(settings?.panel_opacity ?? 88)));
  const chrome = Math.max(0, Math.min(100, Number(settings?.chrome_opacity ?? 82)));
  const veil = Math.max(0, Math.min(95, Number(settings?.background_veil ?? 62)));
  const blur = Math.max(0, Math.min(30, Number(settings?.panel_blur ?? 16)));
  const root = document.documentElement;
  root.style.setProperty("--panel-alpha", (panel / 100).toFixed(3));
  root.style.setProperty("--chrome-alpha", (chrome / 100).toFixed(3));
  root.style.setProperty("--bg-veil", (veil / 100).toFixed(3));
  root.style.setProperty("--panel-blur", `${blur}px`);
  const panelInput = $("#panelOpacity");
  const chromeInput = $("#chromeOpacity");
  const veilInput = $("#veilOpacity");
  const blurInput = $("#panelBlur");
  if (panelInput) panelInput.value = String(panel);
  if (chromeInput) chromeInput.value = String(chrome);
  if (veilInput) veilInput.value = String(veil);
  if (blurInput) blurInput.value = String(blur);
  setText("panelOpacityValue", `${panel}%`);
  setText("chromeOpacityValue", `${chrome}%`);
  setText("veilOpacityValue", `${veil}%`);
  setText("panelBlurValue", `${blur}px`);
  if (settings && (settings.theme_color || settings.theme_mode)) {
    applyTheme(
      settings.theme_color || state.themeColor,
      settings.theme_mode || state.themeMode,
      settings.theme_gradient !== undefined ? settings.theme_gradient : state.themeGradient
    );
  }
  const warning = $("#appearanceWarning");
  if (warning) {
    const lowContrast = panel < 12 || chrome < 12 || veil < 8;
    warning.hidden = !lowContrast;
  }
}

export function previewAppearance() {
  const appearance = appearanceFromFields();
  applyAppearance(appearance);
  if (state.data) {
    state.data.settings = { ...(state.data.settings || {}), ...appearance };
  }
  updateThemeControls();
  clearTimeout(state.appearanceTimer);
  state.appearanceTimer = setTimeout(async () => {
    try {
      const result = await postJSON("/api/settings", appearance);
      if (state.data) state.data.settings = result.settings;
    } catch (error) {
      showToast("外观设置保存失败，请稍后重试");
    }
  }, 360);
}

export function setTheme(themeColor, themeMode, themeGradient = "") {
  applyTheme(themeColor, themeMode, themeGradient);
  updateThemeControls();
  previewAppearance();
}

export function setSidebarCollapsed(collapsed) {
  document.body.classList.toggle("sidebar-collapsed", Boolean(collapsed));
  try {
    localStorage.setItem("timetrace.sidebarCollapsed", collapsed ? "1" : "0");
  } catch (error) {}
  const button = $("#sidebarCollapse");
  if (button) {
    button.setAttribute("aria-expanded", collapsed ? "false" : "true");
    button.setAttribute("aria-label", collapsed ? "展开侧边栏" : "收起侧边栏");
    button.title = collapsed ? "展开侧边栏" : "收起侧边栏";
  }
  $$(".nav-item").forEach((item) => {
    const label = item.querySelector("span")?.textContent || "";
    item.title = collapsed ? label : "";
  });
  if (state.expandedChart) syncExpandedChartAfterLayout();
  setTimeout(() => {
    window.dispatchEvent(new Event("resize"));
    if (state.expandedChart) {
      applyChartStageBounds();
      centerExpandedCard();
    }
  }, 260);
}

export function syncExpandedChartAfterLayout() {
  if (!state.expandedChart) return;
  const deadline = performance.now() + 340;
  const tick = () => {
    if (!state.expandedChart) return;
    applyChartStageBounds();
    centerExpandedCard();
    if (performance.now() < deadline) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
