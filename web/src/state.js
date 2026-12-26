// 由 web/app.js 自动拆分（原行区间：7-23,27-110）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { $, localISODate } from "./dom.js";

export const params = new URLSearchParams(window.location.search);
export const LOW_MEMORY_START = params.get("low_memory") === "1";
export const requestedDay = /^\d{4}-\d{2}-\d{2}$/.test(params.get("day") || "") ? params.get("day") : null;
export const requestedPeriod = params.get("period") === "week" ? "week" : params.get("period") === "today" ? "today" : null;
// Per-session API token handed over in the startup URL. Keep the legacy
// "1" fallback so a cached older panel can still talk to a pre-token
// backend during upgrades.
export const API_TOKEN = (() => {
  try {
    const stored = sessionStorage.getItem("timenook.token");
    if (stored) return stored;
  } catch (error) {}
  return params.get("token") || "1";
})();
if (API_TOKEN !== "1") {
  try { sessionStorage.setItem("timenook.token", API_TOKEN); } catch (error) {}
}

export const state = {
  period: requestedPeriod || (localStorage.getItem("timetrace.period") === "week" ? "week" : "today"),
  selectedDay: requestedDay || localISODate(new Date()),
  today: localISODate(new Date()),
  data: null,
  expandedRanking: false,
  loading: false,
  dead: false,
  modalOpen: false,
  liveBase: 0,
  liveAt: 0,
  timer: null,
  clockTimer: null,
  toastTimer: null,
  lastFocus: null,
  calendarYear: Number(params.get("year")) || new Date().getFullYear(),
  calendarData: null,
  calendarLoading: false,
  background: null,
  bootTimer: null,
  bootPreludeTimer: null,
  initialDataLoaded: false,
  appearanceTimer: null,
  themeColor: "#355f4d",
  themeMode: "light",
  themeGradient: "",
  fontScale: 100,
  fontScaleSmall: 100,
  fontScaleBody: 100,
  fontScaleLarge: 100,
  bootQuoteIndex: -1,
  settingsTab: "general",
  diagnosticsRange: 300,
  diagnosticsTimer: null,
  diagnosticsData: null,
  privacyShown: false,
  privacyReference: false,
  timelineZoom: 1,
  hoveredRankApp: null,
  hoveredRecentId: null,
  hoveredRecentApp: null,
  hoveredRecentDate: null,
  appColorTarget: null,
  trendData: null,
  trendLoaded: false,
  trendFailed: false,
  weekView: "bars",
  weekLineHidden: new Set(),
  weekLineInitialized: false,
  weekLineWeek: "",
  renameApp: "",
  renameAppId: "",
  identityTarget: null,
  tourActive: false,
  tourIndex: 0,
  tourSteps: [],
  expandedChart: null,
  chartPlaceholder: null,
  candleDays: 14,
  candleMetric: "intensity",
  candleMode: "intraday",
  intradayStyle: "line",
  intradayData: null,
  intradayDay: "",
  intradayLoading: false,
  intradayRequest: 0,
  candleData: null,
  candleSeries: null,
  candleDay: "",
  candleLoading: false,
  candleRequest: 0,
  pickerYear: null,
  pickerMonth: null,
  reviewPeriod: "week",
  reviewAnchor: null,
  reviewData: null,
  reviewLoading: false,
  rankPercentMode: "active",
  rankSearch: "",
  rankCategory: "all",
  shortcuts: {},
  shortcutCapture: null,
  undoToken: "",
  commandIndex: 0,
  goals: [],
  appUsageLoaded: false,
};