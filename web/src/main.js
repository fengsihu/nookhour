// 由 web/app.js 自动拆分（原行区间：7271-7355）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { load } from "./api.js";
import { applyTheme, setSidebarCollapsed } from "./appearance.js";
import { MOTION_QUERY, applyLowMemoryMode, applyMotionPreferences, applyNightPanelTone, finishBootSequence, playBootSequence, playEntrance } from "./boot.js";
import { calendarYearBounds, loadCalendar, populateCalendarYears } from "./calendar.js";
import { applyChartStageBounds, centerExpandedCard, closeExpandedChart, installChartExpandButtons } from "./chartexpand.js";
import { $, applyFontGroupScales, applyFontScale } from "./dom.js";
import { bindEvents } from "./events.js";
import { updateClock } from "./render.js";
import { loadReview } from "./review.js";
import { LOW_MEMORY_START, params, state } from "./state.js";
import { TIMELINE_ZOOM_LEVELS, applyTimelineZoom } from "./timeline.js";

// --------------------------------------------------------------------- init
export function init() {
  let cachedThemeColor = "#355f4d";
  let cachedThemeMode = "light";
  let cachedThemeGradient = "";
  try {
    cachedThemeColor = localStorage.getItem("timetrace.themeColor") || cachedThemeColor;
    cachedThemeMode = localStorage.getItem("timetrace.themeMode") || cachedThemeMode;
    cachedThemeGradient = localStorage.getItem("timetrace.themeGradient") || "";
  } catch (error) {}
  applyTheme(cachedThemeColor, cachedThemeMode, cachedThemeGradient);
  try {
    applyFontScale(localStorage.getItem("timenook.fontScale") || 100);
    applyFontGroupScales({
      small: localStorage.getItem("timenook.fontScaleSmall") || 100,
      body: localStorage.getItem("timenook.fontScaleBody") || 100,
      large: localStorage.getItem("timenook.fontScaleLarge") || 100,
    });
  } catch (error) {
    applyFontScale(100);
    applyFontGroupScales({});
  }
  let collapsed = false;
  try {
    collapsed = localStorage.getItem("timetrace.sidebarCollapsed") === "1";
  } catch (error) {}
  if (params.get("sidebar") === "collapsed") collapsed = true;
  setSidebarCollapsed(collapsed);
  bindEvents();
  try {
    const savedZoom = Number(localStorage.getItem("timetrace.timelineZoom"));
    if (TIMELINE_ZOOM_LEVELS.includes(savedZoom)) state.timelineZoom = savedZoom;
    const savedPercent = localStorage.getItem("timenook.rank_percent");
    if (savedPercent === "day" || savedPercent === "active") state.rankPercentMode = savedPercent;
  } catch (error) {}
  applyTimelineZoom(state.timelineZoom, null, false);
  updateClock();
  const selectedYear = Number(state.selectedDay.slice(0, 4));
  const bounds = calendarYearBounds();
  if (selectedYear >= bounds.min && selectedYear <= bounds.max) {
    state.calendarYear = selectedYear;
  }
  populateCalendarYears();
  state.clockTimer = setInterval(updateClock, 1000);
  applyMotionPreferences();
  applyLowMemoryMode(LOW_MEMORY_START);
  applyNightPanelTone(50);
  installChartExpandButtons();
  document.addEventListener("click", (event) => {
    if (!state.expandedChart) return;
    if (event.target.closest("#settingsBtn, #settingsBtnMobile, .nav-item")) closeExpandedChart();
  }, true);
  window.addEventListener("resize", () => {
    if (state.expandedChart) {
      applyChartStageBounds();
      centerExpandedCard();
    }
  }, { passive: true });
  if (MOTION_QUERY?.addEventListener) {
    MOTION_QUERY.addEventListener("change", applyMotionPreferences);
  }
  if (params.get("boot") !== "deferred" && params.get("boot") !== "off") {
    if ($("#bootScreen")) {
      document.body.classList.add("ui-booting");
      playBootSequence();
    } else {
      playEntrance();
    }
  } else if (params.get("boot") === "off") {
    playEntrance();
  }
  if (params.get("boot") === "deferred" || params.get("boot") === "off") {
    state.initialDataLoaded = true;
    load();
    loadReview();
    loadCalendar(state.calendarYear);
  }
  // With a boot animation the first fetch is started by finishBootSequence,
  // after the animation, so chart rendering cannot stutter the opening.
  state.timer = setInterval(() => {
    if (!document.hidden && !state.modalOpen && !state.dead) load({ silent: true });
  }, 10000);
}

init();
