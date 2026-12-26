// 由 web/app.js 自动拆分（原行区间：4144-4224,4499-4753,4755-4980）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { describeError, load, postJSON, setButtonBusy } from "./api.js";
import { appearanceFromFields, applyAppearance } from "./appearance.js";
import { applyBackground } from "./background.js";
import { applyLowMemoryMode, applyMotionPreferences, applyNightPanelTone, customBootInfo, rememberCustomBoot, rememberCustomSound, syncBootSoundControls, syncCustomBootControls } from "./boot.js";
import { loadIdentityMappings, stopDiagnosticsPolling, syncDiagnosticsPolling } from "./diagnostics.js";
import { $, $$, applyFontGroupScales, applyFontScale, esc, setText, showToast, syncFontScaleControl } from "./dom.js";
import { renderStorage } from "./editing.js";
import { askConfirm } from "./modals.js";
import { renderPrivacyUI } from "./privacy.js";
import { normalizeGoals, renderGoalSettings, renderGoalSummary, renderGoalTargets } from "./ranking.js";
import { SHORTCUT_ACTIONS, currentShortcut, loadShortcuts, renderShortcutSettings } from "./shortcuts.js";
import { state } from "./state.js";
import { APP_CHANGELOG } from "./texts.js";

// ------------------------------------------------------------------- modal
export function renderChangelog() {
  const current = state.data?.version || APP_CHANGELOG[0].version;
  setText("changelogVersion", `v${current}`);
  const changelogHtml = APP_CHANGELOG.map((entry, index) => `
    <details${index === 0 ? " open" : ""}>
      <summary>
        <span class="version-tag">v${esc(entry.version)}</span>
        <span>${esc(entry.title)}</span>
        <span class="version-date">${esc(entry.date)}</span>
      </summary>
      <ul>${entry.changes.map((change) => `<li>${esc(change)}</li>`).join("")}</ul>
    </details>`).join("");
  $("#changelogList").innerHTML = changelogHtml;
  const manualList = $("#manualChangelogList");
  if (manualList) manualList.innerHTML = changelogHtml;
}

export function fillSettings() {
  const settings = state.data?.settings || {};
  const idle = String(settings.idle_seconds ?? 120);
  const sample = String(settings.sample_seconds ?? 5);
  const retention = String(settings.retention_days ?? 3650);
  $("#idleSelect").value = ["60", "120", "300", "600"].includes(idle) ? idle : "120";
  $("#fullscreenIdleExemptToggle").checked = settings.fullscreen_idle_exempt !== false;
  $("#sampleSelect").value = ["3", "5", "10", "15"].includes(sample) ? sample : "5";
  $("#retentionInput").value = retention;
  $("#autostartToggle").checked = Boolean(state.data?.autostart?.enabled);
  $("#lowMemoryToggle").checked = settings.low_memory_mode === true;
  $("#autostartToggle").disabled = false;
  syncAutostartHint();
  $("#closeBehaviorSelect").value = ["tray", "quit", "ask"].includes(settings.close_behavior) ? settings.close_behavior : "tray";
  $("#undoSteps").value = String(Math.max(3, Math.min(32, Math.round(Number(settings.undo_steps) || 10))));
  $("#motionFollowSystem").checked = settings.motion_follow_system !== false;
  $("#motionEntrance").checked = settings.motion_entrance !== false;
  $("#motionBoot").checked = settings.motion_boot !== false;
  $("#motionCharts").checked = settings.motion_charts !== false;
  const nightToneRaw = Number(settings.night_panel_tone);
  const nightTone = Number.isFinite(nightToneRaw) ? Math.max(0, Math.min(100, Math.round(nightToneRaw))) : 50;
  $("#nightPanelTone").value = String(nightTone);
  applyNightPanelTone(nightTone);
  $("#notifyDailyToggle").checked = Boolean(settings.notify_daily);
  $("#notifyDailyTime").value = /^\d{2}:\d{2}$/.test(settings.notify_daily_time || "") ? settings.notify_daily_time : "22:00";
  $("#notifyWeeklyToggle").checked = Boolean(settings.notify_weekly);
  $("#notifyWeeklyDay").value = String(Math.max(1, Math.min(7, Number(settings.notify_weekly_day) || 1)));
  $("#notifyWeeklyTime").value = /^\d{2}:\d{2}$/.test(settings.notify_weekly_time || "") ? settings.notify_weekly_time : "09:00";
  $("#notifyGoalsToggle").checked = settings.notify_goals !== false;
  $("#diagnosticsEnabledToggle").checked = settings.diagnostics_enabled !== false;
  $("#diagnosticsFullTitleToggle").checked = settings.diagnostics_full_title === true;
  state.goals = normalizeGoals(settings.goals);
  $("#notifySupport").textContent = state.data?.notify_supported ? "可选，默认关闭" : "当前运行方式不支持托盘通知";
  $("#bootAnimationToggle").checked = settings.boot_animation !== false;
  $("#bootSoundToggle").checked = settings.boot_sound !== false;
  $("#bootStyleSelect").value = ["classic", "hypergryph", "custom"].includes(settings.boot_style) ? settings.boot_style : "classic";
  syncCustomBootControls();
  syncBootSoundControls();
  $("#languageSelect").value = ["zh", "en", "ja"].includes(settings.language) ? settings.language : "zh";
  const fontScale = Math.max(90, Math.min(120, Math.round(Number(settings.font_scale) || 100)));
  $("#fontScaleRange").value = String(fontScale);
  syncFontScaleControl(fontScale);
  $("#appIconStyle").value = settings.app_icon_style === "native" ? "native" : "simple";
  applyAppearance(settings);
  applyFontGroupScales(settings);
  applyBackground(state.data?.background);
  renderPrivacyUI();
  renderStorage(state.data?.storage);
  loadShortcuts(settings);
  renderShortcutSettings();
  renderGoalSettings();
  renderGoalTargets();
}

export function openChangelog() {
  renderChangelog();
  $("#changelogModal").hidden = false;
  document.body.classList.add("modal-open");
}

export function closeChangelog() {
  $("#changelogModal").hidden = true;
  if (!state.modalOpen) document.body.classList.remove("modal-open");
}

export function handleSettingsTabKeys(event) {
  const tab = event.target.closest("[data-settings-tab]");
  if (!tab) return;
  const tabs = $$("[data-settings-tab]");
  const index = tabs.indexOf(tab);
  if (index < 0) return;
  let next = index;
  if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
  else if (event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
  else if (event.key === "Home") next = 0;
  else if (event.key === "End") next = tabs.length - 1;
  else return;
  event.preventDefault();
  const target = tabs[next];
  activateSettingsTab(target.dataset.settingsTab);
  target.focus();
}

export function activateSettingsTab(name) {
  const valid = ["general", "privacy", "appearance", "data", "shortcuts", "goals", "diagnostics", "manual"];
  const tab = valid.includes(name) ? name : "general";
  state.settingsTab = tab;
  $$("[data-settings-tab]").forEach((button) => {
    const active = button.dataset.settingsTab === tab;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", active ? "true" : "false");
  });
  $$("[data-settings-panel]").forEach((panel) => {
    panel.classList.toggle("active", panel.dataset.settingsPanel === tab);
  });
  const body = $("#settingsModal .modal-body");
  if (body) body.scrollTop = 0;
  syncDiagnosticsPolling();
  if (tab === "diagnostics") loadIdentityMappings();
  if (tab === "manual") renderChangelog();
}

export function settingsFormSnapshot() {
  const value = (id) => document.getElementById(id)?.value ?? "";
  return JSON.stringify({
    language: value("languageSelect"),
    font_scale: Number(value("fontScaleRange")),
    font_scale_small: Number(value("fontScaleSmall")),
    font_scale_body: Number(value("fontScaleBody")),
    font_scale_large: Number(value("fontScaleLarge")),
    app_icon_style: value("appIconStyle"),
    idle_seconds: Number(value("idleSelect")),
    fullscreen_idle_exempt: Boolean($("#fullscreenIdleExemptToggle")?.checked),
    sample_seconds: Number(value("sampleSelect")),
    retention_days: Number(value("retentionInput")),
    boot_animation: Boolean($("#bootAnimationToggle")?.checked),
    boot_style: value("bootStyleSelect"),
    boot_sound: Boolean($("#bootSoundToggle")?.checked),
    close_behavior: value("closeBehaviorSelect"),
    undo_steps: Number(value("undoSteps")),
    motion_follow_system: Boolean($("#motionFollowSystem")?.checked),
    motion_entrance: Boolean($("#motionEntrance")?.checked),
    motion_boot: Boolean($("#motionBoot")?.checked),
    motion_charts: Boolean($("#motionCharts")?.checked),
    night_panel_tone: Number(value("nightPanelTone")),
    notify_daily: Boolean($("#notifyDailyToggle")?.checked),
    notify_daily_time: value("notifyDailyTime"),
    notify_weekly: Boolean($("#notifyWeeklyToggle")?.checked),
    notify_weekly_day: Number(value("notifyWeeklyDay")),
    notify_weekly_time: value("notifyWeeklyTime"),
    notify_goals: Boolean($("#notifyGoalsToggle")?.checked),
    low_memory_mode: Boolean($("#lowMemoryToggle")?.checked),
    diagnostics_enabled: Boolean($("#diagnosticsEnabledToggle")?.checked),
    diagnostics_full_title: Boolean($("#diagnosticsFullTitleToggle")?.checked),
    goals: state.goals,
    shortcuts: Object.fromEntries(SHORTCUT_ACTIONS.map((action) => [action.key, currentShortcut(action.key)])),
    ...appearanceFromFields(),
  });
}

export function refreshSettingsDirty() {
  const dirty = Boolean(state.settingsBaseline) && settingsFormSnapshot() !== state.settingsBaseline;
  state.settingsDirty = dirty;
  const badge = $("#settingsUnsaved");
  if (badge) badge.hidden = !dirty;
  const save = $("#settingsSave");
  if (save) save.classList.toggle("has-unsaved", dirty);
  return dirty;
}

export function openSettings() {
  state.lastFocus = document.activeElement;
  fillSettings();
  state.settingsBaseline = settingsFormSnapshot();
  refreshSettingsDirty();
  activateSettingsTab(state.settingsTab);
  $("#settingsModal").hidden = false;
  state.modalOpen = true;
  document.body.classList.add("modal-open");
  syncDiagnosticsPolling();
}

export function openShortcutsHelp() {
  openSettings();
  activateSettingsTab("shortcuts");
}

export async function closeSettings({ force = false } = {}) {
  if (state.settingsClosing) return;
  if (!force && refreshSettingsDirty()) {
    state.settingsClosing = true;
    const discard = await askConfirm({
      title: "放弃未保存的修改？",
      message: "设置还没有保存，关闭后本次修改会丢失。",
      confirmText: "放弃修改",
      cancelText: "继续编辑",
    });
    state.settingsClosing = false;
    if (!discard) return;
  }
  $("#settingsModal").hidden = true;
  state.modalOpen = false;
  stopDiagnosticsPolling();
  state.shortcutCapture = null;
  loadShortcuts(state.data?.settings);
  renderShortcutSettings();
  state.goals = normalizeGoals(state.data?.settings?.goals);
  renderGoalSummary(state.data);
  state.settingsBaseline = null;
  state.settingsDirty = false;
  refreshSettingsDirty();
  document.body.classList.remove("modal-open");
  const savedFontScale = state.data?.settings?.font_scale;
  if (savedFontScale !== undefined) applyFontScale(savedFontScale);
  applyNightPanelTone(state.data?.settings?.night_panel_tone);
  if (state.data?.settings) applyFontGroupScales(state.data.settings);
  if (state.lastFocus && state.lastFocus.focus) state.lastFocus.focus();
}

export async function restartApplication() {
  const dirty = refreshSettingsDirty();
  const confirmed = await askConfirm({
    title: "重启应用",
    message: dirty
      ? "当前有未保存的修改，重启会丢失这些修改。仍然重启吗？"
      : "重启会关闭当前窗口并重新启动，确定现在重启吗？",
    confirmText: "重启",
    cancelText: "取消",
  });
  if (!confirmed) return;
  showToast("正在重启时隅…");
  try {
    const result = await postJSON("/api/restart", {});
    if (!result.ok) throw new Error("restart rejected");
  } catch (error) {
    showToast("重启失败，请稍后手动重启时隅");
  }
}

export async function saveSettings() {
  const button = $("#settingsSave");
  const nextBootStyle = $("#bootStyleSelect").value;
  if (nextBootStyle === "custom" && !customBootInfo().url) {
    showToast("请先选择自定义动画文件");
    return;
  }
  button.disabled = true;
  setButtonBusy(button, true, "保存中…");
  const previousLanguage = state.data?.settings?.language || "zh";
  const previousLowMemory = state.data?.settings?.low_memory_mode === true;
  const nextLanguage = $("#languageSelect").value;
  const payload = {
    language: nextLanguage,
    font_scale: Number($("#fontScaleRange").value),
    font_scale_small: Number($("#fontScaleSmall").value),
    font_scale_body: Number($("#fontScaleBody").value),
    font_scale_large: Number($("#fontScaleLarge").value),
    app_icon_style: $("#appIconStyle").value,
    idle_seconds: Number($("#idleSelect").value),
    fullscreen_idle_exempt: $("#fullscreenIdleExemptToggle").checked,
    sample_seconds: Number($("#sampleSelect").value),
    retention_days: Number($("#retentionInput").value),
    boot_animation: $("#bootAnimationToggle").checked,
    boot_style: nextBootStyle,
    boot_sound: $("#bootSoundToggle").checked,
    close_behavior: $("#closeBehaviorSelect").value,
    undo_steps: Number($("#undoSteps").value),
    motion_follow_system: $("#motionFollowSystem").checked,
    motion_entrance: $("#motionEntrance").checked,
    motion_boot: $("#motionBoot").checked,
    motion_charts: $("#motionCharts").checked,
    night_panel_tone: Number($("#nightPanelTone").value),
    notify_daily: $("#notifyDailyToggle").checked,
    notify_daily_time: $("#notifyDailyTime").value,
    notify_weekly: $("#notifyWeeklyToggle").checked,
    notify_weekly_day: Number($("#notifyWeeklyDay").value),
    notify_weekly_time: $("#notifyWeeklyTime").value,
    notify_goals: $("#notifyGoalsToggle").checked,
    low_memory_mode: $("#lowMemoryToggle").checked,
    diagnostics_enabled: $("#diagnosticsEnabledToggle").checked,
    diagnostics_full_title: $("#diagnosticsFullTitleToggle").checked,
    goals: state.goals,
    shortcuts: Object.fromEntries(SHORTCUT_ACTIONS.map((action) => [action.key, currentShortcut(action.key)])),
    ...appearanceFromFields(),
  };
  try {
    const result = await postJSON("/api/settings", payload);
    if (state.data) state.data.settings = result.settings;
    try {
      localStorage.setItem("timenook.boot_style", ["classic", "hypergryph", "custom"].includes(payload.boot_style) ? payload.boot_style : "classic");
    } catch (error) {}
    applyFontScale(result.settings?.font_scale ?? payload.font_scale);
    applyFontGroupScales(result.settings || payload);
    applyMotionPreferences();
    applyLowMemoryMode(result.settings?.low_memory_mode === true);
    applyBackground(state.data?.background);
    applyNightPanelTone(result.settings?.night_panel_tone ?? payload.night_panel_tone);
    state.goals = normalizeGoals(result.settings?.goals);
    loadShortcuts(result.settings || payload);
    renderShortcutSettings();
    state.undoToken = "";
    state.settingsBaseline = settingsFormSnapshot();
    state.settingsDirty = false;
    refreshSettingsDirty();
    if (nextLanguage !== previousLanguage) {
      localStorage.setItem("timenook.lang", nextLanguage);
      closeSettings({ force: true });
      location.reload();
      return;
    }
    closeSettings({ force: true });
    const lowMemoryNow = Boolean(payload.low_memory_mode);
    if (!previousLowMemory && lowMemoryNow) {
      const restartNow = await askConfirm({
        title: "低内存模式已保存",
        message: "需要重启时隅才能真正关闭硬件加速、动画和启动音效。现在立即重启吗？",
        confirmText: "立即重启",
        cancelText: "稍后",
      });
      if (restartNow) {
        showToast("正在重启时隅…");
        try {
          const result = await postJSON("/api/restart", {});
          if (!result.ok) throw new Error("restart rejected");
        } catch (error) {
          showToast("重启失败，请稍后手动重启时隅");
        }
        return;
      }
      showToast("低内存模式已保存，稍后重启时隅后生效");
    } else if (previousLowMemory && !lowMemoryNow) {
      showToast("低内存模式已关闭，重启时隅后恢复硬件加速");
    } else {
      showToast("设置已保存");
    }
    await load({ silent: true });
  } catch (error) {
    showToast(describeError(error, "保存失败，请检查数值后重试"));
  } finally {
    setButtonBusy(button, false);
  }
}

export function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("read failed"));
    reader.readAsDataURL(file);
  });
}

export function encodeWav(audioBuffer) {
  const channels = Math.min(2, audioBuffer.numberOfChannels) || 1;
  const sampleRate = audioBuffer.sampleRate;
  const frames = audioBuffer.length;
  const dataSize = frames * channels * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeText = (offset, text) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };
  writeText(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeText(8, "WAVE");
  writeText(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  writeText(36, "data");
  view.setUint32(40, dataSize, true);
  const source = [];
  for (let ch = 0; ch < channels; ch += 1) source.push(audioBuffer.getChannelData(ch));
  let offset = 44;
  for (let i = 0; i < frames; i += 1) {
    for (let ch = 0; ch < channels; ch += 1) {
      const sample = Math.max(-1, Math.min(1, source[ch][i] || 0));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([view], { type: "audio/wav" });
}

export function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("read failed"));
    reader.readAsDataURL(blob);
  });
}

export async function applyChosenBootSound(file) {
  if (!file) return;
  if (file.size > 25 * 1024 * 1024) {
    showToast("音频文件太大，请选择 25MB 以内的文件");
    return;
  }
  const button = $("#bootCustomSoundChoose");
  button.disabled = true;
  const oldText = button.textContent;
  button.textContent = "处理中…";
  let context = null;
  try {
    context = new (window.AudioContext || window.webkitAudioContext)();
    const decoded = await context.decodeAudioData(await file.arrayBuffer());
    if (!Number.isFinite(decoded.duration) || decoded.duration > 12.5) {
      showToast("音效太长了，请选择 12 秒以内的音频");
      return;
    }
    const wav = encodeWav(decoded);
    const dataUrl = await blobToDataURL(wav);
    const result = await postJSON("/api/boot-sound", { data: dataUrl, type: "audio/wav", name: file.name });
    if (state.data) {
      state.data.boot_sound_media = result.boot_sound_media;
      state.data.settings = result.settings || state.data.settings;
    }
    rememberCustomSound(result.boot_sound_media);
    syncBootSoundControls();
    showToast("自定义启动音效已更新");
  } catch (error) {
    showToast("无法读取这个音频文件");
  } finally {
    if (context) {
      try { context.close(); } catch (error) {}
    }
    button.disabled = false;
    button.textContent = oldText;
    $("#bootCustomSoundInput").value = "";
  }
}

export async function removeCustomBootSound() {
  try {
    const result = await postJSON("/api/boot-sound", { action: "remove" });
    if (state.data) {
      state.data.boot_sound_media = result.boot_sound_media;
      state.data.settings = result.settings || state.data.settings;
    }
    rememberCustomSound(null);
    syncBootSoundControls();
    showToast("自定义启动音效已移除");
  } catch (error) {
    showToast("移除自定义音效失败");
  }
}

export async function applyChosenBootAnimation(file) {
  if (!file) return;
  const allowed = ["image/gif", "image/webp", "image/png", "image/jpeg", "video/mp4", "video/webm"];
  if (!allowed.includes(file.type)) {
    showToast("不支持这种文件格式");
    return;
  }
  if (file.size > 25 * 1024 * 1024) {
    showToast("文件太大，请选择 25MB 以内的文件");
    return;
  }
  const button = $("#bootCustomChoose");
  button.disabled = true;
  const oldText = button.textContent;
  button.textContent = "处理中…";
  try {
    const dataUrl = await readFileAsDataURL(file);
    const result = await postJSON("/api/boot-animation", { data: dataUrl, type: file.type, name: file.name });
    if (state.data) {
      state.data.boot_media = result.boot_media;
      state.data.settings = result.settings || state.data.settings;
    }
    rememberCustomBoot(result.boot_media);
    $("#bootStyleSelect").value = "custom";
    syncCustomBootControls();
    showToast("自定义启动动画已更新");
  } catch (error) {
    showToast("自定义动画上传失败");
  } finally {
    button.disabled = false;
    button.textContent = oldText;
    $("#bootCustomInput").value = "";
  }
}

export async function removeCustomBootAnimation() {
  try {
    const result = await postJSON("/api/boot-animation", { action: "remove" });
    if (state.data) {
      state.data.boot_media = result.boot_media;
      state.data.settings = result.settings || state.data.settings;
    }
    rememberCustomBoot(null);
    if ($("#bootStyleSelect").value === "custom") $("#bootStyleSelect").value = "classic";
    syncCustomBootControls();
    showToast("自定义动画已移除");
  } catch (error) {
    showToast("移除自定义动画失败");
  }
}

export async function resetAppearance() {
  const button = $("#resetAppearanceBtn");
  button.disabled = true;
  try {
    const result = await postJSON("/api/settings", {
      panel_opacity: 88,
      chrome_opacity: 82,
      background_veil: 62,
      panel_blur: 16,
      theme_color: "#355f4d",
      theme_mode: "light",
      font_scale: 100,
      font_scale_small: 100,
      font_scale_body: 100,
      font_scale_large: 100,
      app_icon_style: "simple",
    });
    if (state.data) state.data.settings = result.settings;
    applyAppearance(result.settings);
    applyFontScale(100);
    applyFontGroupScales(result.settings);
    fillSettings();
    showToast("外观已恢复默认");
  } catch (error) {
    showToast("恢复默认外观失败");
  } finally {
    button.disabled = false;
  }
}

export function syncAutostartHint() {
  const hint = $("#autostartHint");
  if (!hint) return;
  const info = state.data?.autostart || {};
  hint.textContent = info.stale
    ? "自启记录指向的旧安装位置已不存在，已自动更新为当前位置；如仍无效请关闭再打开一次开关。"
    : "登录 Windows 后自动在系统托盘开始记录。";
  hint.classList.toggle("is-warning", Boolean(info.stale));
}

export async function toggleAutostart() {
  const input = $("#autostartToggle");
  input.disabled = true;
  try {
    const result = await postJSON("/api/autostart", { enabled: input.checked });
    if (state.data) state.data.autostart = result.autostart;
    syncAutostartHint();
    showToast(result.autostart.enabled ? "已设置开机自启" : "已关闭开机自启");
  } catch (error) {
    input.checked = !input.checked;
    showToast("开机自启设置失败，请稍后重试");
  } finally {
    input.disabled = false;
  }
}

export async function repairAutostart() {
  try {
    const result = await postJSON("/api/autostart-repair", {});
    if (state.data) state.data.autostart = result.autostart;
    syncAutostartHint();
    return Boolean(result.changed);
  } catch (error) {
    return false;
  }
}
