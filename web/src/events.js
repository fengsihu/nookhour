// 由 web/app.js 自动拆分（原行区间：6102-7026）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { changePeriod, pauseFor, toggleTracking } from "./actions.js";
import { load, postJSON, undoLastEdit } from "./api.js";
import { applyCustomColor, closeAppDayDetail, closeColorPopover, closeRenameApp, customColorFromSliders, deleteAppUsage, normalizeHexColor, openAppColorPopover, openAppDayDetail, openRenameApp, saveAppColor, saveAppIconStyle, saveAppName, setCustomColorValue, uploadCustomIcon } from "./appdetail.js";
import { previewAppearance, setSidebarCollapsed, setTheme } from "./appearance.js";
import { deleteSelectedApps, handleAppMergeChange, invalidateAppUsage, loadAppUsage, mergeSelectedApps, syncAppMergeSelection, toggleAppUsageExpanded } from "./appmerge.js";
import { applyChosenBackground, resetBackground } from "./background.js";
import { applyNightPanelTone, customBootInfo, customSoundInfo, playBootSequence, syncCustomBootControls } from "./boot.js";
import { loadCalendar, openCalendarDay } from "./calendar.js";
import { hideCandleTooltip, loadCandles, loadIntraday, renderCandles, renderIntraday, showCandleTooltip, showIntradayTooltip, updateCandleControls } from "./candles.js";
import { closeExpandedChart } from "./chartexpand.js";
import { closeCommandPalette, openCommandPalette, renderCommandResults, runCommandItem } from "./commands.js";
import { choosePickerDate, closeDatePicker, goToday, renderDatePicker, shiftDay, toggleDatePicker } from "./datepicker.js";
import { closeIdentityCorrection, copyDiagnosticReport, exportDiagnostics, exportIdentityMappings, loadDiagnostics, loadIdentityMappings, removeIdentityMapping, saveIdentityCorrection, syncIdentityValue } from "./diagnostics.js";
import { $, $$, applyFontGroupScales, applyFontScale, rankPercent, showToast } from "./dom.js";
import { backupNow, clearAllData, closeEditSegment, closeManualModal, downloadBackup, editSegmentAction, mergeBackupFile, openBackupFolder, openEditSegment, openManualModal, quitApp, repairData, restoreBackupFile, saveManualEntry } from "./editing.js";
import { loadFocusTrend, saveAppCategory, setTrendRange } from "./insights.js";
import { anyModalOpen, finishConfirm } from "./modals.js";
import { beginWindowDrag, beginWindowResize, reportNativeChromeMetrics, windowAction } from "./native.js";
import { acceptPrivacy, addPrivacyEntry, closePrivacyNotice, openPrivacyNotice, privacyRules, savePrivacySettings } from "./privacy.js";
import { addGoalFromForm, renderGoalSettings, renderGoalSummary, renderGoalTargets, renderRankCategories, renderRanking, testNotification } from "./ranking.js";
import { exportReviewAI, loadReview, reviewShift, saveReviewNotes } from "./review.js";
import { scheduleActiveNav, scheduleFloatingScrollbar } from "./scroll.js";
import { activateSettingsTab, applyChosenBootAnimation, applyChosenBootSound, closeChangelog, closeSettings, handleSettingsTabKeys, openChangelog, openSettings, openShortcutsHelp, refreshSettingsDirty, removeCustomBootAnimation, removeCustomBootSound, resetAppearance, restartApplication, saveSettings, toggleAutostart } from "./settings.js";
import { RESERVED_SHORTCUTS, SHORTCUT_ACTIONS, SHORTCUT_DEFAULTS, currentShortcut, normalizeShortcut, refreshShortcutSettings, renderShortcutSettings } from "./shortcuts.js";
import { state } from "./state.js";
import { applyTimelineAppHighlight, applyTimelineDetailHighlight, applyWeekDetailHighlight, resetTimelineZoom, scheduleTimelineHScroll, stepTimelineZoom } from "./timeline.js";
import { hideTooltip, positionTooltip, showTooltip, tipNode } from "./tooltips.js";
import { finishTour, positionTour, showTourStep, startTour } from "./tour.js";
import { highlightWeekLine, renderWeek, renderWeekLines } from "./weekly.js";

// ------------------------------------------------------------------- wiring
export function bindEvents() {
  $$("[data-period]").forEach((button) => {
    button.addEventListener("click", () => changePeriod(button.dataset.period));
  });
  $("#pauseBtn").addEventListener("click", toggleTracking);
  $("#refreshBtn").addEventListener("click", () => load());
  $("#prevDay").addEventListener("click", () => shiftDay(-1));
  $("#nextDay").addEventListener("click", () => shiftDay(1));
  $("#topPrevDay").addEventListener("click", () => shiftDay(-1));
  $("#topNextDay").addEventListener("click", () => shiftDay(1));
  $("#topDateToday").addEventListener("click", toggleDatePicker);
  $("#datePickerPrevMonth").addEventListener("click", () => {
    const current = new Date(state.pickerYear, state.pickerMonth - 1, 1);
    state.pickerYear = current.getFullYear();
    state.pickerMonth = current.getMonth();
    renderDatePicker();
  });
  $("#datePickerNextMonth").addEventListener("click", () => {
    const current = new Date(state.pickerYear, state.pickerMonth + 1, 1);
    state.pickerYear = current.getFullYear();
    state.pickerMonth = current.getMonth();
    renderDatePicker();
  });
  $("#datePickerToday").addEventListener("click", goToday);
  $("#datePickerGrid").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-date]");
    if (button) choosePickerDate(button.dataset.date);
  });
  document.addEventListener("pointerdown", (event) => {
    if ($("#datePicker").hidden) return;
    if ($("#datePicker").contains(event.target) || $("#topDateToday").contains(event.target)) return;
    closeDatePicker();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !$("#datePicker").hidden) closeDatePicker();
  });
  $("#todayJump").addEventListener("click", goToday);
  $("#settingsBtn").addEventListener("click", openSettings);
  $("#settingsBtnMobile").addEventListener("click", openSettings);
  $$("[data-settings-tab]").forEach((button) => {
    button.addEventListener("click", () => activateSettingsTab(button.dataset.settingsTab));
  });
  $$("[data-diagnostics-range]").forEach((button) => {
    button.addEventListener("click", () => {
      const range = Number(button.dataset.diagnosticsRange) || 300;
      state.diagnosticsRange = range;
      $$("[data-diagnostics-range]").forEach((item) => item.classList.toggle("active", item === button));
      loadDiagnostics();
    });
  });
  $("#diagnosticsRefresh")?.addEventListener("click", loadDiagnostics);
  $("#diagnosticsCopy")?.addEventListener("click", copyDiagnosticReport);
  $("#diagnosticsExport")?.addEventListener("click", exportDiagnostics);
  $("#timelineZoomOut").addEventListener("click", () => stepTimelineZoom(-1));
  $("#timelineZoomIn").addEventListener("click", () => stepTimelineZoom(1));
  $("#timelineZoomReset").addEventListener("click", resetTimelineZoom);
  $("#rankList").addEventListener("pointerover", (event) => {
    const item = event.target.closest(".rank-item");
    if (!item || !event.currentTarget.contains(item)) return;
    const app = item.dataset.app || "";
    if (state.hoveredRankApp === app) return;
    state.hoveredRankApp = app;
    applyTimelineAppHighlight(app);
  });
  $("#rankList").addEventListener("pointerleave", () => {
    state.hoveredRankApp = null;
    applyTimelineAppHighlight("");
  });
  $("#rankList").addEventListener("change", (event) => {
    const select = event.target.closest(".rank-category");
    if (!select) return;
    saveAppCategory(select.dataset.app || "", select.value);
  });
  $("#recentList").addEventListener("pointerover", (event) => {
    const item = event.target.closest(".recent-item");
    if (!item || !event.currentTarget.contains(item)) return;
    const id = item.dataset.segmentId;
    if (!id || state.hoveredRecentId === id) return;
    state.hoveredRecentId = id;
    state.hoveredRecentApp = item.dataset.app || "";
    state.hoveredRecentDate = item.dataset.date || "";
    applyTimelineDetailHighlight(id);
    applyWeekDetailHighlight(state.hoveredRecentApp, state.hoveredRecentDate);
  });
  $("#recentList").addEventListener("pointerleave", () => {
    state.hoveredRecentId = null;
    state.hoveredRecentApp = null;
    state.hoveredRecentDate = null;
    applyTimelineDetailHighlight("");
    applyWeekDetailHighlight("", "");
  });
  $("#rankList").addEventListener("click", (event) => {
    const renameButton = event.target.closest("[data-rename-app]");
    if (renameButton) {
      event.preventDefault();
      event.stopPropagation();
      openRenameApp(
        renameButton.dataset.renameApp || "",
        renameButton.dataset.renameAppId || ""
      );
      return;
    }
    const deleteButton = event.target.closest(".rank-delete");
    if (deleteButton) {
      event.preventDefault();
      event.stopPropagation();
      deleteAppUsage(deleteButton.dataset.deleteApp || "");
      return;
    }
    const button = event.target.closest(".rank-color-button");
    if (!button) return;
    const app = button.dataset.colorApp || "";
    if (!app) return;
    if (event.shiftKey) {
      closeColorPopover();
      saveAppColor(app, null);
      return;
    }
    openAppColorPopover(app, button);
  });
  $("#rankList").addEventListener("keydown", (event) => {
    if (event.key !== "Delete" && event.key !== "Backspace") return;
    const button = event.target.closest(".rank-color-button");
    if (!button) return;
    event.preventDefault();
    closeColorPopover();
    saveAppColor(button.dataset.colorApp || "", null);
  });
  $("#colorIconStyle").addEventListener("click", (event) => {
    const button = event.target.closest("[data-icon-style]");
    const app = state.appColorTarget;
    if (!button || !app) return;
    if (button.dataset.iconStyle === "custom") {
      $("#colorCustomIconInput").value = "";
      $("#colorCustomIconInput").click();
      return;
    }
    saveAppIconStyle(app, button.dataset.iconStyle || "auto");
  });
  $("#colorCustomIconInput").addEventListener("change", (event) => {
    const file = event.target.files?.[0];
    const app = state.appColorTarget;
    event.target.value = "";
    if (file && app) uploadCustomIcon(app, file);
  });
  $("#colorPopoverClose").addEventListener("click", closeColorPopover);
  $("#renameClose").addEventListener("click", closeRenameApp);
  $("#renameCancel").addEventListener("click", closeRenameApp);
  $("#renameSave").addEventListener("click", saveAppName);
  $("#identityClose").addEventListener("click", closeIdentityCorrection);
  $("#identityCancel").addEventListener("click", closeIdentityCorrection);
  $("#identitySave").addEventListener("click", saveIdentityCorrection);
  $("#identityKind").addEventListener("change", syncIdentityValue);
  $("#identityModal").addEventListener("click", (event) => {
    if (event.target === $("#identityModal")) closeIdentityCorrection();
  });
  $("#renameModal").addEventListener("click", (event) => {
    if (event.target === $("#renameModal")) closeRenameApp();
  });
  $("#renameInput").addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      saveAppName();
    }
  });
  $("#appDayClose").addEventListener("click", closeAppDayDetail);
  $("#appDayDone").addEventListener("click", closeAppDayDetail);
  $("#appDayModal").addEventListener("click", (event) => {
    if (event.target === $("#appDayModal")) closeAppDayDetail();
  });
  $("#colorSwatches").addEventListener("click", (event) => {
    const swatch = event.target.closest(".color-swatch");
    if (!swatch) return;
    const app = state.appColorTarget;
    if (!app) return;
    closeColorPopover();
    saveAppColor(app, swatch.dataset.color || "");
  });
  $("#colorReset").addEventListener("click", () => {
    const app = state.appColorTarget;
    if (!app) return;
    closeColorPopover();
    saveAppColor(app, null);
  });
  ["colorR", "colorG", "colorB"].forEach((id) => {
    $(`#${id}`).addEventListener("input", customColorFromSliders);
  });
  $("#colorHex").addEventListener("input", () => {
    const normalized = normalizeHexColor($("#colorHex").value);
    if (normalized) setCustomColorValue(normalized, false);
  });
  $("#colorHex").addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      applyCustomColor();
    }
  });
  $("#colorApply").addEventListener("click", applyCustomColor);
  document.addEventListener("pointerdown", (event) => {
    const popover = $("#colorPopover");
    if (popover.hidden) return;
    if (popover.contains(event.target) || event.target.closest(".rank-color-button")) return;
    closeColorPopover();
  });
  window.addEventListener("scroll", () => {
    if (!$("#colorPopover").hidden) closeColorPopover();
  }, { passive: true });
  window.addEventListener("resize", () => {
    if (!$("#colorPopover").hidden) closeColorPopover();
    reportNativeChromeMetrics();
  }, { passive: true });
  $("#timelineViewport").addEventListener("scroll", scheduleTimelineHScroll, { passive: true });
  window.addEventListener("resize", scheduleTimelineHScroll, { passive: true });
  let timelineDrag = null;
  let timelineDragFrame = 0;
  let timelinePendingScroll = null;
  const endTimelineDrag = () => {
    if (!timelineDrag) return;
    timelineDrag = null;
    document.documentElement.classList.remove("timeline-scroll-dragging");
    timelinePendingScroll = null;
    if (timelineDragFrame) {
      cancelAnimationFrame(timelineDragFrame);
      timelineDragFrame = 0;
    }
  };
  $("#timelineHScrollThumb").addEventListener("pointerdown", (event) => {
    const viewport = $("#timelineViewport");
    const thumb = $("#timelineHScrollThumb");
    timelineDrag = {
      startX: event.clientX,
      startScroll: viewport.scrollLeft,
      maxScroll: Math.max(1, viewport.scrollWidth - viewport.clientWidth),
      maxLeft: Math.max(1, viewport.clientWidth - thumb.getBoundingClientRect().width),
    };
    document.documentElement.classList.add("timeline-scroll-dragging");
    thumb.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  window.addEventListener("pointermove", (event) => {
    if (!timelineDrag) return;
    if (event.buttons === 0) {
      endTimelineDrag();
      return;
    }
    const delta = event.clientX - timelineDrag.startX;
    const next = timelineDrag.startScroll + (delta / timelineDrag.maxLeft) * timelineDrag.maxScroll;
    timelinePendingScroll = Math.max(0, Math.min(timelineDrag.maxScroll, next));
    if (timelineDragFrame) return;
    timelineDragFrame = requestAnimationFrame(() => {
      timelineDragFrame = 0;
      if (!timelineDrag || timelinePendingScroll === null) return;
      $("#timelineViewport").scrollLeft = timelinePendingScroll;
      timelinePendingScroll = null;
    });
  });
  window.addEventListener("pointerup", endTimelineDrag);
  window.addEventListener("pointercancel", endTimelineDrag);
  window.addEventListener("blur", endTimelineDrag);
  $("#timelineViewport").addEventListener("wheel", (event) => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    const viewport = $("#timelineViewport");
    const rect = viewport.getBoundingClientRect();
    const ratio = (event.clientX - rect.left + viewport.scrollLeft) / Math.max(1, viewport.scrollWidth);
    stepTimelineZoom(event.deltaY < 0 ? 1 : -1, ratio);
  }, { passive: false });
  $("#manualAddBtn").addEventListener("click", openManualModal);
  $("#manualClose").addEventListener("click", closeManualModal);
  $("#manualCancel").addEventListener("click", closeManualModal);
  $("#manualSave").addEventListener("click", saveManualEntry);
  $("#manualModal").addEventListener("click", (event) => {
    if (event.target === $("#manualModal")) closeManualModal();
  });
  $("#editClose").addEventListener("click", closeEditSegment);
  $("#editModal").addEventListener("click", (event) => {
    if (event.target === $("#editModal")) closeEditSegment();
  });
  $("#splitBtn").addEventListener("click", () => {
    const value = $("#splitAt").value;
    if (!value) return showToast("请选择拆分时间");
    editSegmentAction("split", { at: new Date(value).getTime() / 1000 });
  });
  $("#editAwayBtn").addEventListener("click", () => editSegmentAction("away"));
  $("#editMergePrevBtn").addEventListener("click", () => editSegmentAction("merge", { direction: "prev" }));
  $("#editMergeNextBtn").addEventListener("click", () => editSegmentAction("merge", { direction: "next" }));
  $("#editDeleteBtn").addEventListener("click", () => editSegmentAction("delete"));
  $("#timelineSegments").addEventListener("click", (event) => {
    const segment = event.target.closest(".segment[data-segment-id]");
    if (segment) openEditSegment(segment.dataset.segmentId);
  });
  $("#recentList").addEventListener("click", (event) => {
    const item = event.target.closest(".recent-item[data-segment-id]");
    if (item) openEditSegment(item.dataset.segmentId);
  });
  $("#backupJsonBtn").addEventListener("click", () => downloadBackup("json", $("#backupJsonBtn")));
  $("#backupSqliteBtn").addEventListener("click", () => downloadBackup("sqlite", $("#backupSqliteBtn")));
  $("#backupNowBtn").addEventListener("click", backupNow);
  $("#openBackupDirBtn").addEventListener("click", openBackupFolder);
  $("#restoreBtn").addEventListener("click", () => $("#restoreFileInput").click());
  $("#restoreFileInput").addEventListener("change", (event) => {
    const file = event.target.files && event.target.files[0];
    if (file) restoreBackupFile(file);
  });
  $("#mergeBackupBtn").addEventListener("click", () => $("#mergeFileInput").click());
  $("#mergeFileInput").addEventListener("change", (event) => {
    const file = event.target.files && event.target.files[0];
    if (file) mergeBackupFile(file);
  });
  $("#repairDataBtn").addEventListener("click", repairData);
  $("#settingsClose").addEventListener("click", () => closeSettings());
  $("#settingsCancel").addEventListener("click", () => closeSettings());
  $("#settingsSave").addEventListener("click", saveSettings);
  $(".settings-tabs")?.addEventListener("keydown", handleSettingsTabKeys);
  $("#identityMappingsRefresh").addEventListener("click", loadIdentityMappings);
  $("#tourNext").addEventListener("click", () => showTourStep(1));
  $("#tourPrev").addEventListener("click", () => showTourStep(-1));
  $("#tourSkip").addEventListener("click", () => finishTour(false));
  $("#tourClose").addEventListener("click", () => finishTour(false));
  $("#startTourBtn").addEventListener("click", async () => {
    await closeSettings({ force: true });
    setTimeout(() => startTour(), 80);
  });
  window.addEventListener("resize", positionTour, { passive: true });
  document.addEventListener("scroll", positionTour, { capture: true, passive: true });
  $("#identityExport").addEventListener("click", exportIdentityMappings);
  $("#identityMappings").addEventListener("click", (event) => {
    const button = event.target.closest("[data-identity-remove]");
    if (button) removeIdentityMapping(button.dataset.kind, button.dataset.value);
  });
  $("#restartAppBtn")?.addEventListener("click", restartApplication);
  $("#settingsModal").addEventListener("input", refreshSettingsDirty);
  $("#settingsModal").addEventListener("change", refreshSettingsDirty);
  $("#nightPanelTone").addEventListener("input", (event) => applyNightPanelTone(event.target.value));
  $$("[data-window-action]").forEach((button) => {
    button.addEventListener("click", () => windowAction(button.dataset.windowAction));
  });
  $$("[data-resize]").forEach((handle) => {
    handle.addEventListener("mousedown", beginWindowResize);
  });
  $("#windowChromeDrag").addEventListener("mousedown", beginWindowDrag);
  $("#windowChromeDrag").addEventListener("contextmenu", (event) => {
    event.preventDefault();
    windowAction("menu");
  });
  $("#windowChromeDrag").addEventListener("dblclick", () => windowAction("maximize"));
  $("#settingsModal").addEventListener("click", () => requestAnimationFrame(refreshSettingsDirty));
  $("#shortcutsSettings").addEventListener("click", (event) => {
    const capture = event.target.closest("[data-shortcut-capture]");
    if (capture) {
      state.shortcutCapture = capture.dataset.shortcutCapture;
      renderShortcutSettings();
      return;
    }
    const reset = event.target.closest("[data-shortcut-reset]");
    if (reset) {
      const action = reset.dataset.shortcutReset;
      state.shortcuts[action] = SHORTCUT_DEFAULTS[action];
      state.shortcutCapture = null;
      refreshShortcutSettings();
    }
  });
  $("#shortcutResetAll").addEventListener("click", () => {
    state.shortcuts = { ...SHORTCUT_DEFAULTS };
    state.shortcutCapture = null;
    refreshShortcutSettings();
  });
  $("#notifyTestBtn").addEventListener("click", testNotification);
  $("#goalScope").addEventListener("change", renderGoalTargets);
  $("#addGoalBtn").addEventListener("click", addGoalFromForm);
  $("#goalList").addEventListener("change", (event) => {
    const toggle = event.target.closest("[data-goal-toggle]");
    if (!toggle) return;
    const index = Number(toggle.dataset.goalToggle);
    if (state.goals[index]) {
      state.goals[index].enabled = toggle.checked;
      renderGoalSummary(state.data);
      refreshSettingsDirty();
    }
  });
  $("#goalList").addEventListener("click", (event) => {
    const remove = event.target.closest("[data-goal-delete]");
    if (!remove) return;
    state.goals.splice(Number(remove.dataset.goalDelete), 1);
    renderGoalSettings();
    renderGoalSummary(state.data);
    refreshSettingsDirty();
  });
  const commandInput = $("#commandInput");
  commandInput.addEventListener("input", () => {
    state.commandIndex = 0;
    renderCommandResults(commandInput.value);
  });
  commandInput.addEventListener("keydown", (event) => {
    const items = $("#commandResults")._commandItems || [];
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!items.length) return;
      const delta = event.key === "ArrowDown" ? 1 : -1;
      state.commandIndex = (state.commandIndex + delta + items.length) % items.length;
      renderCommandResults(commandInput.value);
      $("#commandResults")?.querySelector(".command-item.active")?.scrollIntoView({ block: "nearest" });
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      runCommandItem(items[state.commandIndex]);
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeCommandPalette();
    }
  });
  $("#commandPalette").addEventListener("click", (event) => {
    if (event.target === $("#commandPalette")) closeCommandPalette();
  });
  document.addEventListener("keydown", (event) => {
    if (!state.shortcutCapture) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Escape") {
      state.shortcutCapture = null;
      renderShortcutSettings();
      return;
    }
    const binding = normalizeShortcut(event);
    if (!binding) return;
    if (RESERVED_SHORTCUTS.has(binding)) {
      showToast("这个组合被系统或浏览器占用，请换一个");
      return;
    }
    const action = state.shortcutCapture;
    const conflict = SHORTCUT_ACTIONS.find((item) => item.key !== action && currentShortcut(item.key) === binding);
    if (conflict) {
      showToast(`该快捷键已被「${conflict.label}」使用`);
      return;
    }
    state.shortcuts[action] = binding;
    state.shortcutCapture = null;
    refreshShortcutSettings();
  }, true);
  $("#autostartToggle").addEventListener("change", toggleAutostart);
  $("#resetAppearanceBtn").addEventListener("click", resetAppearance);
  $("#bootPreviewBtn").addEventListener("click", () => {
    const style = $("#bootStyleSelect").value;
    if (style === "custom" && !customBootInfo().url) {
      showToast("请先选择自定义动画文件");
      return;
    }
    const audio = $("#bootPreviewAudio");
    const customSound = customSoundInfo();
    let soundUrl = customSound.url;
    if (!soundUrl && style !== "custom") {
      soundUrl = style === "hypergryph" ? "/boot-hg.wav" : "/boot.wav";
    }
    if (audio && soundUrl) {
      audio.src = soundUrl;
      try {
        audio.currentTime = 0;
        audio.volume = 0.85;
        const promise = audio.play();
        if (promise && promise.catch) promise.catch(() => {});
      } catch (error) {}
    }
    playBootSequence(style);
  });
  $("#bootStyleSelect").addEventListener("change", syncCustomBootControls);
  $("#bootCustomChoose").addEventListener("click", () => $("#bootCustomInput").click());
  $("#bootCustomInput").addEventListener("change", (event) => {
    const file = event.target.files && event.target.files[0];
    if (file) applyChosenBootAnimation(file);
  });
  $("#bootCustomRemove").addEventListener("click", removeCustomBootAnimation);
  $("#bootCustomSoundChoose").addEventListener("click", () => $("#bootCustomSoundInput").click());
  $("#bootCustomSoundInput").addEventListener("change", (event) => {
    const file = event.target.files && event.target.files[0];
    if (file) applyChosenBootSound(file);
  });
  $("#bootCustomSoundRemove").addEventListener("click", removeCustomBootSound);
  $("#fontScaleRange").addEventListener("input", (event) => {
    applyFontScale(Number(event.target.value));
  });
  $$("[data-font-scale]").forEach((button) => {
    button.addEventListener("click", () => {
      $("#fontScaleRange").value = button.dataset.fontScale;
      applyFontScale(Number(button.dataset.fontScale));
    });
  });
  [["Small", "small"], ["Body", "body"], ["Large", "large"]].forEach(([suffix, key]) => {
    $(`#fontScale${suffix}`).addEventListener("input", (event) => {
      applyFontGroupScales({
        ...{ small: state.fontScaleSmall, body: state.fontScaleBody, large: state.fontScaleLarge },
        [key]: Number(event.target.value),
      });
    });
  });
  $("#changelogBtn").addEventListener("click", openChangelog);
  $("#changelogClose").addEventListener("click", closeChangelog);
  $("#changelogModal").addEventListener("click", (event) => {
    if (event.target === $("#changelogModal")) closeChangelog();
  });
  $("#privacyAccept").addEventListener("click", acceptPrivacy);
  $("#openPrivacyNotice").addEventListener("click", openPrivacyNotice);
  $("#confirmCancel").addEventListener("click", () => finishConfirm(false));
  $("#confirmOk").addEventListener("click", () => finishConfirm(true));
  $("#confirmModal").addEventListener("click", (event) => {
    if (event.target === $("#confirmModal")) finishConfirm(false);
  });
  $("#excludeAdd").addEventListener("click", () => addPrivacyEntry("apps"));
  $("#keywordAdd").addEventListener("click", () => addPrivacyEntry("keywords"));
  $("#excludeInput").addEventListener("keydown", (event) => {
    if (event.key === "Enter") { event.preventDefault(); addPrivacyEntry("apps"); }
  });
  $("#keywordInput").addEventListener("keydown", (event) => {
    if (event.key === "Enter") { event.preventDefault(); addPrivacyEntry("keywords"); }
  });
  ["excludeChips", "keywordChips"].forEach((id) => {
    document.getElementById(id).addEventListener("click", (event) => {
      const button = event.target.closest("button[data-privacy-list]");
      if (!button) return;
      const rules = privacyRules();
      const list = button.dataset.privacyList === "apps" ? rules.ignored_apps : rules.title_keywords;
      const index = Number(button.dataset.index);
      if (Number.isInteger(index)) {
        list.splice(index, 1);
        savePrivacySettings(rules);
      }
    });
  });
  $("#titleFilterMode").addEventListener("change", () => {
    const rules = privacyRules();
    rules.title_filter_mode = $("#titleFilterMode").value;
    savePrivacySettings(rules);
  });
  $("#clearDataBtn").addEventListener("click", clearAllData);
  $$("#quickPause button").forEach((button) => {
    button.addEventListener("click", () => pauseFor(Number(button.dataset.pauseMinutes)));
  });
  $("#sidebarCollapse").addEventListener("click", () => {
    setSidebarCollapsed(!document.body.classList.contains("sidebar-collapsed"));
  });
  $("#modeBtn").addEventListener("click", () => {
    setTheme(state.themeColor, state.themeMode === "dark" ? "light" : "dark", state.themeGradient);
  });
  $$("#modeSwitch button").forEach((button) => {
    button.addEventListener("click", () => setTheme(state.themeColor, button.dataset.mode, state.themeGradient));
  });
  $("#themePicker").addEventListener("click", (event) => {
    const swatch = event.target.closest(".theme-swatch");
    if (!swatch) return;
    setTheme(swatch.dataset.color, state.themeMode, "");
  });
  $("#themeColor").addEventListener("input", (event) => {
    setTheme(event.target.value, state.themeMode, "");
  });
  $("#gradientPicker").addEventListener("click", (event) => {
    const swatch = event.target.closest(".gradient-swatch");
    if (!swatch) return;
    const start = swatch.dataset.gradStart;
    const end = swatch.dataset.gradEnd;
    setTheme(start, state.themeMode, `${start},${end}`);
  });
  $("#gradientClear").addEventListener("click", () => {
    setTheme(state.themeColor, state.themeMode, "");
  });
  $("#gradientApply").addEventListener("click", () => {
    const start = $("#gradientStart").value;
    const end = $("#gradientEnd").value;
    setTheme(start, state.themeMode, `${start},${end}`);
  });
  $("#calendarYear").addEventListener("change", () => loadCalendar(Number($("#calendarYear").value)));
  $("#calendarPrev").addEventListener("click", () => loadCalendar(state.calendarYear - 1));
  $("#calendarNext").addEventListener("click", () => loadCalendar(state.calendarYear + 1));
  $("#calendarThisYear").addEventListener("click", () => loadCalendar(new Date().getFullYear()));
  $("#yearGrid").addEventListener("click", (event) => {
    const cell = event.target.closest(".day-cell[data-date]");
    if (!cell || cell.disabled) return;
    openCalendarDay(cell.dataset.date);
  });
  $("#chooseBgBtn").addEventListener("click", () => $("#bgFileInput").click());
  $("#bgFileInput").addEventListener("change", (event) => {
    const file = event.target.files && event.target.files[0];
    if (file) applyChosenBackground(file);
  });
  $("#resetBgBtn").addEventListener("click", resetBackground);
  ["panelOpacity", "chromeOpacity", "veilOpacity", "panelBlur"].forEach((id) => {
    document.getElementById(id)?.addEventListener("input", previewAppearance);
  });
  $("#settingsModal").addEventListener("click", (event) => {
    if (event.target === $("#settingsModal")) closeSettings();
  });
  $("#openDataBtn").addEventListener("click", async () => {
    try {
      await postJSON("/api/open-data", {});
      showToast("已打开数据文件夹");
    } catch (error) {
      showToast("无法打开文件夹");
    }
  });
  $("#exportBtn").addEventListener("click", () => downloadBackup("csv", $("#exportBtn")));
  $("#quitBtn").addEventListener("click", quitApp);
  $("#retryBtn").addEventListener("click", () => load());
  renderRankCategories();
  const rankSearch = $("#rankSearch");
  let rankSearchTimer = null;
  rankSearch.addEventListener("input", () => {
    clearTimeout(rankSearchTimer);
    rankSearchTimer = setTimeout(() => {
      state.rankSearch = rankSearch.value;
      if (state.data) renderRanking(state.data);
    }, 90);
  });
  $("#rankSearchClear").addEventListener("click", () => {
    rankSearch.value = "";
    state.rankSearch = "";
    if (state.data) renderRanking(state.data);
    rankSearch.focus();
  });
  $("#rankCategories").addEventListener("click", (event) => {
    const button = event.target.closest("[data-rank-category]");
    if (!button) return;
    state.rankCategory = button.dataset.rankCategory || "all";
    if (state.data) renderRanking(state.data);
  });
  $("#showAllBtn").addEventListener("click", () => {
    state.expandedRanking = !state.expandedRanking;
    if (state.data) renderRanking(state.data);
  });
  $$("[data-rank-percent]").forEach((button) => {
    button.addEventListener("click", () => {
      const mode = button.dataset.rankPercent === "day" ? "day" : "active";
      if (state.rankPercentMode === mode) return;
      state.rankPercentMode = mode;
      try { localStorage.setItem("timenook.rank_percent", mode); } catch (error) {}
      if (state.data) renderRanking(state.data);
    });
  });
  $$("[data-week-view]").forEach((button) => {
    button.addEventListener("click", () => {
      state.weekView = button.dataset.weekView === "lines" ? "lines" : "bars";
      renderWeek(state.data);
    });
  });
  $("#weekLineLegend").addEventListener("click", (event) => {
    const button = event.target.closest("[data-week-line-toggle]");
    if (!button) return;
    const name = button.dataset.weekLineToggle;
    if (state.weekLineHidden.has(name)) state.weekLineHidden.delete(name);
    else state.weekLineHidden.add(name);
    renderWeekLines(state.data);
  });
  $("#weekLineLegend").addEventListener("mouseover", (event) => {
    const button = event.target.closest("[data-week-line-toggle]");
    if (!button || button.classList.contains("off")) {
      highlightWeekLine(null);
      return;
    }
    highlightWeekLine(button.dataset.weekLineToggle);
  });
  $("#weekLineLegend").addEventListener("mouseout", (event) => {
    const button = event.target.closest("[data-week-line-toggle]");
    if (!button) return;
    if (event.relatedTarget && button.contains(event.relatedTarget)) return;
    highlightWeekLine(null);
  });
  $("#weekLineLegend").addEventListener("mouseleave", () => highlightWeekLine(null));
  $$("[data-candle-style]").forEach((button) => {
    button.addEventListener("click", () => {
      state.intradayStyle = button.dataset.candleStyle === "candle" ? "candle" : "line";
      $$("[data-candle-style]").forEach((node) => node.classList.toggle("active", node === button));
      hideCandleTooltip();
      if (state.intradayData) renderIntraday(state.intradayData);
    });
  });
  $$("[data-candle-mode]").forEach((button) => {
    button.addEventListener("click", () => {
      state.candleMode = button.dataset.candleMode === "multi" ? "multi" : "intraday";
      $$("[data-candle-mode]").forEach((node) => node.classList.toggle("active", node === button));
      hideCandleTooltip();
      updateCandleControls();
      if (state.candleMode === "intraday") {
        if (state.intradayDay === state.selectedDay && state.intradayData) renderIntraday(state.intradayData);
        else loadIntraday();
      } else if (state.candleDay === state.selectedDay && state.candleData) {
        renderCandles(state.candleData);
      } else {
        loadCandles();
      }
    });
  });
  $$("[data-candle-metric]").forEach((button) => {
    button.addEventListener("click", () => {
      state.candleMetric = button.dataset.candleMetric === "total" ? "total" : "intensity";
      $$("[data-candle-metric]").forEach((node) => node.classList.toggle("active", node === button));
      hideCandleTooltip();
      if (state.candleData) renderCandles(state.candleData);
    });
  });
  $$("[data-candle-days]").forEach((button) => {
    button.addEventListener("click", () => {
      state.candleDays = Number(button.dataset.candleDays) || 14;
      $$("[data-candle-days]").forEach((node) => node.classList.toggle("active", node === button));
      hideCandleTooltip();
      loadCandles();
    });
  });
  $("#candleChart").addEventListener("pointermove", (event) => {
    const group = event.target.closest(".candle-group");
    if (!group) {
      hideCandleTooltip();
      return;
    }
    if (state.candleMode === "intraday") showIntradayTooltip(Number(group.dataset.index), event);
    else showCandleTooltip(Number(group.dataset.index), event);
  });
  $("#candleChart").addEventListener("pointerleave", hideCandleTooltip);
  $("#weekChart").addEventListener("click", async (event) => {
    const part = event.target.closest(".bar-part[data-app]");
    if (part) {
      event.preventDefault();
      openAppDayDetail(part.dataset.date, part.dataset.app);
      return;
    }
    const col = event.target.closest(".week-col");
    if (!col) return;
    state.selectedDay = col.dataset.date;
    await load();
    const timeline = document.getElementById("timeline");
    if (timeline) timeline.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  $("#liveChip").addEventListener("click", () => {
    const card = $(".now-card");
    card.scrollIntoView({ behavior: "smooth", block: "center" });
  });
  $("#timelineSegments").addEventListener("scroll", hideTooltip, { passive: true });
  window.addEventListener("scroll", hideTooltip, { passive: true });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !$("#confirmModal").hidden) {
      event.preventDefault();
      finishConfirm(false);
      return;
    }
    if (event.key === "Escape" && document.activeElement?.id === "rankSearch") {
      const input = $("#rankSearch");
      if (input.value) {
        input.value = "";
        state.rankSearch = "";
        if (state.data) renderRanking(state.data);
        event.preventDefault();
        return;
      }
    }
    if (event.key === "Escape") {
      if (state.expandedChart) {
        event.preventDefault();
        closeExpandedChart();
        return;
      }
      if (state.tourActive) {
        event.preventDefault();
        finishTour(false);
        return;
      }
      const privacyRefOpen = state.privacyReference && !$("#privacyModal").hidden;
      if (state.modalOpen && !privacyRefOpen) closeSettings();
      if (!$("#editModal").hidden) closeEditSegment();
      if (!$("#manualModal").hidden) closeManualModal();
      if (!$("#appDayModal").hidden) closeAppDayDetail();
      if (!$("#renameModal").hidden) closeRenameApp();
      if (!$("#identityModal").hidden) closeIdentityCorrection();
      if (!$("#changelogModal").hidden) closeChangelog();
      if (!$("#colorPopover").hidden) closeColorPopover();
      hideTooltip();
    }
    if (event.key === "Escape" && !$("#privacyModal").hidden) {
      if (state.privacyReference) closePrivacyNotice();
      event.preventDefault();
    }
    const target = event.target;
    const typing = target instanceof HTMLElement &&
      (target.matches("input, textarea, select") || target.isContentEditable);
    const modalOpen = anyModalOpen() || !$("#confirmModal").hidden || !$("#datePicker").hidden;
    if (!modalOpen && !typing) {
      if (normalizeShortcut(event) === currentShortcut("undo")) {
        event.preventDefault();
        undoLastEdit();
        return;
      }
      if (normalizeShortcut(event) === currentShortcut("command_palette")) {
        event.preventDefault();
        openCommandPalette();
        return;
      }
      if (normalizeShortcut(event) === currentShortcut("toggle_tracking")) {
        event.preventDefault();
        toggleTracking();
        return;
      }
      if (normalizeShortcut(event) === currentShortcut("today")) {
        event.preventDefault();
        goToday();
        return;
      }
      if (normalizeShortcut(event) === currentShortcut("focus_search")) {
        event.preventDefault();
        $("#rankSearch").focus();
        return;
      }
      if (normalizeShortcut(event) === currentShortcut("help")) {
        event.preventDefault();
        openShortcutsHelp();
        return;
      }
      if (normalizeShortcut(event) === currentShortcut("prev_day")) {
        event.preventDefault();
        shiftDay(-1);
        return;
      }
      if (normalizeShortcut(event) === currentShortcut("next_day")) {
        event.preventDefault();
        shiftDay(1);
      }
    }
  });
  document.addEventListener("pointerover", (event) => {
    const target = event.target.closest?.("[data-tip]");
    if (target && target !== tipNode) showTooltip(target, event);
  });
  document.addEventListener("pointermove", (event) => {
    if (tipNode) positionTooltip(event);
  });
  document.addEventListener("pointerout", (event) => {
    const target = event.target.closest?.("[data-tip]");
    if (target && tipNode && !target.contains(event.relatedTarget)) hideTooltip();
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && !state.dead) load({ silent: true });
  });
  $$(".nav-item").forEach((item) => {
    item.addEventListener("click", (event) => {
      $$(".nav-item").forEach((nav) => nav.classList.remove("active"));
      item.classList.add("active");
      if (item.dataset.nav === "review") {
        event.preventDefault();
        state.reviewAnchor = state.selectedDay;
        const target = document.getElementById("review");
        // Wait for the review content to expand before scrolling, otherwise the
        // short loading state clamps the scroll position above the section.
        loadReview().finally(() => {
          requestAnimationFrame(() => {
            target?.scrollIntoView({ behavior: "smooth", block: "start" });
          });
        });
      }
      if (item.dataset.nav === "appmerge") {
        // 表格是异步加载的：先立刻滚过去给出反馈，等内容撑开后再校正一次，
        // 否则锚点跳转会被很短的初始高度夹住，停在总览附近。
        // 与「复盘」的处理方式一致。
        event.preventDefault();
        invalidateAppUsage();
        const target = document.getElementById("appmerge");
        const scrollToSection = () => {
          requestAnimationFrame(() => {
            target?.scrollIntoView({ behavior: "smooth", block: "start" });
            scheduleActiveNav();
          });
        };
        scrollToSection();
        loadAppUsage().finally(scrollToSection);
        return;
      }
      scheduleActiveNav();
    });
  });
  $("#appMergeRefresh")?.addEventListener("click", () => loadAppUsage());
  $("#appMergeBtn")?.addEventListener("click", mergeSelectedApps);
  $("#appMergeDelete")?.addEventListener("click", deleteSelectedApps);
  $("#appMergeToggle")?.addEventListener("click", toggleAppUsageExpanded);
  $("#monthlyTrend")?.addEventListener("click", (event) => {
    if (event.target.closest?.(".trend-retry")) loadFocusTrend({ force: true });
  });
  $("#trendRange")?.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-trend-range]");
    if (button) setTrendRange(button.dataset.trendRange);
  });
  $("#appMergeBody")?.addEventListener("change", (event) => {
    if (event.target.matches?.("input[data-app]")) handleAppMergeChange(event);
  });
  $("#appMergeTarget")?.addEventListener("change", syncAppMergeSelection);
  $("#appMergeCustom")?.addEventListener("input", syncAppMergeSelection);
  $$("[data-review-period]").forEach((button) => {
    button.addEventListener("click", () => {
      state.reviewPeriod = button.dataset.reviewPeriod === "month" ? "month" : "week";
      loadReview();
    });
  });
  $("#reviewPrev").addEventListener("click", () => reviewShift(-1));
  $("#reviewNext").addEventListener("click", () => reviewShift(1));
  $("#reviewToday").addEventListener("click", () => {
    state.reviewAnchor = state.today;
    loadReview();
  });
  $("#reviewSave").addEventListener("click", saveReviewNotes);
  $("#reviewExportAI").addEventListener("click", exportReviewAI);
  window.addEventListener("scroll", scheduleActiveNav, { passive: true });
  window.addEventListener("resize", scheduleActiveNav, { passive: true });
  window.addEventListener("scroll", scheduleFloatingScrollbar, { passive: true });
  window.addEventListener("resize", scheduleFloatingScrollbar, { passive: true });
  let draggingScrollbar = null;
  let dragFrame = 0;
  let pendingScroll = null;
  const endScrollbarDrag = () => {
    if (!draggingScrollbar) return;
    draggingScrollbar = null;
    document.documentElement.classList.remove("scrollbar-dragging");
    pendingScroll = null;
    if (dragFrame) {
      cancelAnimationFrame(dragFrame);
      dragFrame = 0;
    }
  };
  $("#floatingScrollbarThumb").addEventListener("pointerdown", (event) => {
    const thumb = $("#floatingScrollbarThumb");
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const maxTop = Math.max(1, window.innerHeight - thumb.getBoundingClientRect().height);
    draggingScrollbar = {
      startY: event.clientY,
      startScroll: window.scrollY,
      maxScroll,
      maxTop,
    };
    document.documentElement.classList.add("scrollbar-dragging");
    thumb.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  window.addEventListener("pointermove", (event) => {
    if (!draggingScrollbar) return;
    if (event.buttons === 0) {
      endScrollbarDrag();
      return;
    }
    const delta = event.clientY - draggingScrollbar.startY;
    const next = draggingScrollbar.startScroll + (delta / draggingScrollbar.maxTop) * draggingScrollbar.maxScroll;
    pendingScroll = Math.max(0, Math.min(draggingScrollbar.maxScroll, next));
    if (dragFrame) return;
    dragFrame = requestAnimationFrame(() => {
      dragFrame = 0;
      if (!draggingScrollbar || pendingScroll === null) return;
      window.scrollTo(0, pendingScroll);
      pendingScroll = null;
    });
  });
  window.addEventListener("pointerup", endScrollbarDrag);
  window.addEventListener("pointercancel", endScrollbarDrag);
  window.addEventListener("blur", endScrollbarDrag);
  scheduleActiveNav();
  scheduleFloatingScrollbar();
}
