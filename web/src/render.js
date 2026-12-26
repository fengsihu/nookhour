// 由 web/app.js 自动拆分（原行区间：1149-1156,1650-1855）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { applyAppearance } from "./appearance.js";
import { applyBackground } from "./background.js";
import { syncCalendarSelection } from "./calendar.js";
import { loadCandles, loadIntraday } from "./candles.js";
import { updateTopDate } from "./datepicker.js";
import { $, $$, appNameTitle, colorFor, dateRelation, displayAppName, fmtClock, fmtDay, fmtDayLong, fmtDuration, fmtElapsed, greeting, pad, setText } from "./dom.js";
import { renderStorage } from "./editing.js";
import { appIconMarkup } from "./icons.js";
import { loadFocusTrend, renderInsights } from "./insights.js";
import { reportNativeChromeMetrics } from "./native.js";
import { showPrivacyWelcomeIfNeeded, updatePrivacyDatalist } from "./privacy.js";
import { renderGoalSummary, renderRanking } from "./ranking.js";
import { renderRecent } from "./recent.js";
import { scheduleActiveNav, scheduleFloatingScrollbar } from "./scroll.js";
import { state } from "./state.js";
import { renderTimeline } from "./timeline.js";
import { maybeStartTour } from "./tour.js";
import { renderWeek } from "./weekly.js";

export function updateClock() {
  const now = new Date();
  setText("nowClock", `${pad(now.getHours())}:${pad(now.getMinutes())}`);
  if (state.data && state.data.live && state.data.live.status === "active" && !state.dead) {
    const elapsed = state.liveBase + Math.max(0, (Date.now() - state.liveAt) / 1000);
    setText("nowElapsed", fmtElapsed(elapsed));
  }
}

// ------------------------------------------------------------------- render
export function render() {
  const data = state.data;
  if (!data) return;
  $("#demoBanner").hidden = !data.demo;
  applyAppearance(data.settings);
  applyBackground(data.background);
  reportNativeChromeMetrics();
  renderStorage(data.storage);
  setText("privacyDataPath", data.data_dir || "本机数据目录");
  showPrivacyWelcomeIfNeeded(data.settings);
  maybeStartTour();
  updatePrivacyDatalist(data.app_catalog || []);

  const summary = data.summary;
  const active = summary.active_seconds || 0;
  const top = data.apps && data.apps[0];

  // Period buttons and headings
  $$("[data-period]").forEach((button) => {
    button.classList.toggle("active", button.dataset.period === state.period);
    button.setAttribute("aria-pressed", button.dataset.period === state.period ? "true" : "false");
  });
  updateHeading();

  // Hero
  const hours = Math.floor(active / 3600);
  const minutes = Math.floor((active % 3600) / 60);
  $("#totalTime").innerHTML = active > 0 && active < 60
    ? `<span class="num">${Math.round(active)}</span><span class="unit">秒</span>`
    : `<span class="num">${hours}</span><span class="unit">小时</span><span class="num">${minutes}</span><span class="unit">分钟</span>`;
  $("#rangeLabel").textContent = data.period === "week"
    ? data.range.label
    : fmtDayLong(data.anchor);
  renderDelta(summary);
  setText("topAppName", top ? displayAppName(top.name) : "还没有记录");
  setText("topAppTime", top ? fmtDuration(top.seconds) : "—");
  setText("focusRatio", summary.recorded_seconds > 0 ? `${Math.round(summary.focus_ratio)}%` : "—");
  setText("switchCount", summary.recorded_seconds > 0 ? `${summary.switches} 次` : "—");
  setText("longestFocus", summary.longest_seconds > 0 ? `最长专注 ${fmtDuration(summary.longest_seconds, "compact")}` : "最长专注 —");
  setText("heroFootText", active > 0
    ? `已有 ${summary.app_count} 个应用被记录 · 数据只留在本机`
    : "每一段专注，都值得被看见");

  renderLive(data.live || {});
  renderTimeline(data);
  renderRanking(data);
  renderGoalSummary(data);
  renderWeek(data);
  renderRecent(data);
  renderInsights(data);
  if (state.candleMode === "intraday") {
    if (state.intradayDay !== state.selectedDay || !state.intradayData) loadIntraday();
  } else if (state.candleDay !== state.selectedDay || !state.candleData) {
    loadCandles();
  }
  if (!state.trendLoaded && !state.trendFailed) loadFocusTrend();

  setText("rankPeriod", data.period === "week" ? "本周" : "今天");
  $("#timelineDate").textContent = timelineLabel(data);
  $("#nextDay").disabled = state.selectedDay >= state.today;
  $("#prevDay").disabled = false;
  updateTopDate();
  updateLiveChip(data.live || {});
  syncCalendarSelection();
  scheduleActiveNav();
  scheduleFloatingScrollbar();

  $("#refreshBtn").classList.remove("spinning");
}

export function updateHeading() {
  setText("greeting", state.dead ? "记录已停止，" : greeting());
  if (state.dead) {
    setText("pageTitle", "时隅已退出");
    return;
  }
  const isToday = state.selectedDay === state.today;
  if (state.period === "week") {
    setText("pageTitle", isToday ? "这一周，时间去了哪里？" : "回看这一周");
  } else {
    setText("pageTitle", isToday ? "今天，时间去了哪里？" : "回看这一天");
  }
}

export function renderDelta(summary) {
  const node = $("#heroDelta");
  if (summary.active_seconds === 0) {
    node.textContent = "这段时间还没有记录，去忙点喜欢的事吧";
    return;
  }
  if (summary.delta_percent === null || summary.delta_percent === undefined) {
    node.textContent = "上次同期没有记录，无法对比";
    return;
  }
  const value = summary.delta_percent;
  const compare = state.period === "week" ? "较上周同期" : "较昨日同期";
  const direction = value > 0 ? "up" : value < 0 ? "down" : "same";
  const arrow = direction === "up" ? "↑" : direction === "down" ? "↓" : "→";
  const label = value === 0 ? "持平" : `${arrow} ${Math.abs(value).toFixed(1)}%`;
  node.innerHTML = `<span class="delta-badge ${direction === "down" ? "down" : ""}">${label}</span><span>${compare}</span>`;
}

export function renderLive(live) {
  const data = state.data;
  const nowCard = $(".now-card");
  const icon = $("#nowIcon");
  const wave = $("#nowWave");
  const stateNode = $("#nowState");
  const pauseBtn = $("#pauseBtn");
  const status = live.status || "waiting";

  state.liveBase = live.elapsed || 0;
  state.liveAt = Date.now();
  icon.classList.remove("idle", "paused");
  wave.classList.remove("paused", "idle");
  stateNode.classList.remove("idle", "paused");
  pauseBtn.classList.remove("resume");

  if (status === "active") {
    setText("nowApp", live.app ? displayAppName(live.app) : "正在使用");
    const nowAppNode = $("#nowApp");
    if (nowAppNode) nowAppNode.title = live.app ? appNameTitle(live.app) : "";
    setText("nowTitle", live.title || (live.app ? displayAppName(live.app) : ""));
    setText("nowElapsed", fmtElapsed(live.elapsed || 0));
    setText("nowElapsedLabel", "连续使用");
    setText("nowState", "此刻");
    stateNode.querySelector("i")?.remove();
    stateNode.insertAdjacentHTML("afterbegin", "<i></i>");
    icon.innerHTML = appIconMarkup(live.app || "");
    icon.style.setProperty("--app-color", colorFor(live.app || ""));
    icon.style.background = "";
    icon.style.color = "";
    setText("pauseText", "暂停记录");
  } else if (status === "paused" || state.dead) {
    const pausedUntil = !state.dead && live.paused_until ? fmtClock(live.paused_until) : "";
    setText("nowApp", pausedUntil ? "定时暂停中" : "记录已暂停");
    setText("nowTitle", state.dead
      ? "服务已退出，可以关闭此页面"
      : pausedUntil
        ? `将在 ${pausedUntil} 自动恢复记录，也可以现在继续`
        : "已停止写入新的使用记录");
    setText("nowElapsed", "—");
    setText("nowElapsedLabel", pausedUntil ? `暂停至 ${pausedUntil}` : "暂停中");
    stateNode.className = "live-state paused";
    stateNode.innerHTML = "<i></i> 已暂停";
    icon.className = "now-app-icon paused";
    icon.textContent = "Ⅱ";
    wave.classList.add("paused");
    pauseBtn.classList.remove("resume");
    setText("pauseText", state.dead ? "已停止记录" : "继续记录");
    if (!state.dead) pauseBtn.classList.add("resume");
    else pauseBtn.disabled = true;
  } else if (status === "idle") {
    setText("nowApp", "暂时离开");
    setText("nowTitle", live.title || "最近没有键盘或鼠标活动");
    setText("nowElapsed", "—");
    setText("nowElapsedLabel", "不计入使用时长");
    stateNode.className = "live-state idle";
    stateNode.innerHTML = "<i></i> 暂时离开";
    icon.className = "now-app-icon idle";
    icon.textContent = "⌁";
    wave.classList.add("idle");
    setText("pauseText", "暂停记录");
  } else {
    setText("nowApp", "正在等待活动");
    setText("nowTitle", "打开一个应用，这里会实时显示");
    setText("nowElapsed", "—");
    setText("nowElapsedLabel", "等待前台窗口");
    stateNode.className = "live-state";
    stateNode.innerHTML = "<i></i> 此刻";
    icon.className = "now-app-icon idle";
    icon.textContent = "·";
    wave.classList.add("idle");
    setText("pauseText", "暂停记录");
  }
  nowCard.dataset.status = status;
  updateClock();
}

export function updateLiveChip(live) {
  const chip = $("#liveChip");
  const label = $("#liveLabel");
  chip.classList.remove("paused", "idle");
  if (state.dead) {
    chip.classList.add("paused");
    label.textContent = "已停止";
  } else if (live.status === "paused") {
    chip.classList.add("paused");
    label.textContent = "记录已暂停";
  } else if (live.status === "idle") {
    chip.classList.add("idle");
    label.textContent = "暂时离开";
  } else if (live.status === "waiting") {
    chip.classList.add("idle");
    label.textContent = "等待活动";
  } else {
    label.textContent = "正在记录";
  }
}

export function timelineLabel(data) {
  const relation = dateRelation(data.focus.date, state.today);
  if (relation) return `${relation} · ${fmtDay(data.focus.date)}`;
  return fmtDayLong(data.focus.date);
}
