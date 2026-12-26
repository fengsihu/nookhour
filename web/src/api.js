// 由 web/app.js 自动拆分（原行区间：660-660,850-869,1529-1648）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { applyLowMemoryMode, applyMotionPreferences, applyNightPanelTone, rememberCustomBoot, rememberCustomSound } from "./boot.js";
import { loadCalendar, renderCalendar } from "./calendar.js";
import { $, applyFontGroupScales, applyFontScale, showToast } from "./dom.js";
import { normalizeGoals } from "./ranking.js";
import { render } from "./render.js";
import { refreshReviewNames } from "./review.js";
import { repairAutostart } from "./settings.js";
import { API_TOKEN, params, state } from "./state.js";

export const POST_HEADERS = { "Content-Type": "application/json", "X-Timenook": API_TOKEN };

export async function undoLastEdit() {
  const token = state.undoToken;
  state.undoToken = "";
  try {
    const result = await postJSON("/api/undo", token ? { token } : {});
    state.undoToken = result.next_token || "";
    await load();
    await loadCalendar(state.calendarYear);
    const suffix = result.remaining ? `，还可撤销 ${result.remaining} 步` : "";
    showToast(`已撤销上一次编辑${suffix}`);
  } catch (error) {
    showToast(describeError(error, "撤销失败，没有可撤销的操作"));
  }
}

export function rememberUndo(token) {
  if (!token) return "";
  state.undoToken = token;
  return token;
}

// -------------------------------------------------------------------- fetch
export async function load({ silent = false } = {}) {
  if (state.loading || state.dead) return;
  state.loading = true;
  if (!silent) {
    $("#refreshBtn").classList.add("spinning");
  }
  const scrolls = {
    rank: $("#rankList").scrollTop,
    recent: $("#recentList").scrollTop,
  };
  try {
    const params = new URLSearchParams({ period: state.period, day: state.selectedDay });
    const response = await fetch(`/api/dashboard?${params}`, { cache: "no-store", headers: { "X-Timenook": API_TOKEN } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (!data || !data.summary) throw new Error("bad payload");
    const serverLanguage = data.settings?.language || "zh";
    if (window.I18N && I18N.current() !== serverLanguage) {
      localStorage.setItem("timenook.lang", serverLanguage);
      location.reload();
      return;
    }
    state.data = data;
    state.today = data.today || state.today;
    document.documentElement.classList.toggle("desktop-shell", Boolean(data.desktop_shell));
    if (!$("#settingsModal") || $("#settingsModal").hidden) {
      state.goals = normalizeGoals(data.settings?.goals);
    }
    if (["classic", "hypergryph", "custom"].includes(data.settings?.boot_style)) {
      try { localStorage.setItem("timenook.boot_style", data.settings.boot_style); } catch (error) {}
    }
    rememberCustomBoot(data.boot_media);
    rememberCustomSound(data.boot_sound_media);
    applyMotionPreferences();
    applyLowMemoryMode(data.settings?.low_memory_mode === true);
    applyNightPanelTone(data.settings?.night_panel_tone);
    if (data.autostart?.stale) repairAutostart();
    const appNamesSignature = JSON.stringify(data.settings?.app_names || {});
    if (state.calendarData && appNamesSignature !== state.calendarNamesSignature) {
      renderCalendar(state.calendarData);
    }
    refreshReviewNames();
    applyFontScale(data.settings?.font_scale ?? 100);
    applyFontGroupScales(data.settings || {});
    if (!$("#timelineDate").dataset.touched) {
      // Keep the selected day unless the user navigated.
    }
    render();
    if (window.I18N) I18N.apply();
    $("#errorBanner").hidden = true;
    requestAnimationFrame(() => {
      $("#rankList").scrollTop = scrolls.rank;
      $("#recentList").scrollTop = scrolls.recent;
    });
  } catch (error) {
    if (!silent) {
      $("#errorBanner").hidden = false;
    }
  } finally {
    state.loading = false;
    $("#refreshBtn").classList.remove("spinning");
  }
}

export async function postJSON(url, payload) {
  const response = await fetch(url, {
    method: "POST",
    headers: POST_HEADERS,
    body: JSON.stringify(payload || {}),
  });
  if (!response.ok) {
    let detail = null;
    try { detail = await response.json(); } catch (error) {}
    const failure = new Error(detail?.error || `HTTP ${response.status}`);
    failure.status = response.status;
    failure.code = detail?.code || "";
    throw failure;
  }
  return response.json();
}

export const ERROR_TEXT = {
  file_too_large: "文件太大，请选择更小的文件",
  invalid_format: "文件格式不正确，请检查后重试",
  permission_denied: "没有写入权限，请换一个保存位置",
  disk_full: "磁盘空间不足，请清理后重试",
  not_found: "找不到文件或目录",
};

export function describeError(error, fallback) {
  if (error?.code && ERROR_TEXT[error.code]) return ERROR_TEXT[error.code];
  if (error?.status === 413) return "文件太大，请选择更小的文件";
  if (error?.status === 403) return "没有权限执行这个操作";
  if (error?.status === 410) return "没有可撤销的操作";
  if (error?.message && !/^HTTP \d+$/.test(error.message) && error.message.length < 120) {
    return error.message;
  }
  return fallback;
}

export function setButtonBusy(button, busy, label = "处理中…") {
  if (!button) return;
  if (busy) {
    if (button.dataset.busy === "1") return;
    button.dataset.busy = "1";
    button.dataset.idleHtml = button.innerHTML;
    button.disabled = true;
    button.classList.add("is-busy");
    button.textContent = label;
  } else {
    delete button.dataset.busy;
    button.disabled = false;
    button.classList.remove("is-busy");
    if (button.dataset.idleHtml) {
      button.innerHTML = button.dataset.idleHtml;
      delete button.dataset.idleHtml;
    }
  }
}
