// 由 web/app.js 自动拆分（原行区间：3707-3865）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { load } from "./api.js";
import { $, $$, appNameTitle, colorFor, displayAppName, esc, fmtDayLong, fmtDuration, localISODate, pad, setText } from "./dom.js";
import { scheduleActiveNav, scheduleFloatingScrollbar } from "./scroll.js";
import { API_TOKEN, state } from "./state.js";

// ----------------------------------------------------------------- calendar
export const MIN_CALENDAR_YEAR = 2010;

export function calendarYearBounds() {
  const current = Number((state.today || localISODate(new Date())).slice(0, 4));
  return { min: Math.min(MIN_CALENDAR_YEAR, current), max: current };
}

export function populateCalendarYears() {
  const select = $("#calendarYear");
  const { min, max } = calendarYearBounds();
  const selected = Math.min(max, Math.max(min, Number(state.calendarYear) || max));
  select.innerHTML = "";
  for (let year = max; year >= min; year--) {
    const option = document.createElement("option");
    option.value = String(year);
    option.textContent = `${year} 年`;
    select.appendChild(option);
  }
  select.value = String(selected);
  state.calendarYear = selected;
}

export async function loadCalendar(year) {
  const { min, max } = calendarYearBounds();
  year = Math.min(max, Math.max(min, Number(year)));
  state.calendarYear = year;
  state.calendarLoading = true;
  $("#calendarYear").value = String(year);
  $("#calendarPrev").disabled = year <= min;
  $("#calendarNext").disabled = year >= max;
  $("#yearGrid").innerHTML = "";
  $("#yearLoading").hidden = false;
  $("#yearLoading").textContent = "正在整理这一年的时间…";
  try {
    const response = await fetch(`/api/calendar?year=${year}`, { cache: "no-store", headers: { "X-Timenook": API_TOKEN } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    state.calendarData = payload.calendar;
    renderCalendar(state.calendarData);
    scheduleActiveNav();
    scheduleFloatingScrollbar();
  } catch (error) {
    $("#yearLoading").textContent = "这一年暂时读取失败，稍后再试";
  } finally {
    state.calendarLoading = false;
  }
}

export function heatStyle(seconds, maxSeconds) {
  if (!seconds) return "";
  const ratio = Math.min(1, seconds / Math.max(1, maxSeconds));
  const alpha = 0.1 + Math.sqrt(ratio) * 0.82;
  const percent = Math.round(alpha * 100);
  return `--heat: color-mix(in srgb, var(--green) ${percent}%, transparent);${alpha > 0.46 ? "--day-ink:#f7f5ea;" : ""}`;
}

export function renderCalendar(calendar) {
  if (!calendar) return;
  state.calendarNamesSignature = JSON.stringify(state.data?.settings?.app_names || {});
  const loading = $("#yearLoading");
  loading.hidden = true;
  const grid = $("#yearGrid");
  const months = ["一月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "十一月", "十二月"];
  const weekdays = ["一", "二", "三", "四", "五", "六", "日"];
  const dayMap = new Map((calendar.days || []).map((day) => [day.date, day]));
  const maxSeconds = Math.max(1, calendar.max_seconds || 0);

  setText("yearTotal", fmtDuration(calendar.summary.active_seconds));
  setText("yearActiveDays", calendar.summary.active_days);
  setText("yearAverage", fmtDuration(calendar.summary.average_seconds, "compact"));
  setText("yearTopApp", calendar.summary.top_app ? displayAppName(calendar.summary.top_app) : "—");
  const yearTopNode = $("#yearTopApp");
  if (yearTopNode) yearTopNode.title = calendar.summary.top_app ? appNameTitle(calendar.summary.top_app) : "";

  const monthly = Array(12).fill(0);
  for (const day of calendar.days || []) {
    if (day.active_seconds) monthly[day.month - 1] += day.active_seconds;
  }
  const maxMonth = Math.max(1, ...monthly);
  const todayMonth = calendar.today ? Number(calendar.today.slice(5, 7)) : 0;
  const monthlyGrid = $("#monthlyGrid");
  if (monthlyGrid) {
    monthlyGrid.innerHTML = monthly.map((seconds, index) => {
      const month = index + 1;
      const height = seconds ? Math.max(4, (seconds / maxMonth) * 100) : 0;
      return `<div class="month-item${todayMonth === month ? " current" : ""}"
        data-tip data-tip-title="${calendar.year} 年 ${month} 月"
        data-tip-meta="${seconds ? `使用 ${esc(fmtDuration(seconds))}` : "没有使用记录"}"
        data-tip-detail="${seconds ? "本月每日用量汇总" : "这个月还没有数据"}"
        data-tip-color="${seconds ? "#6C8FA5" : "#d8d1c0"}">
        <span class="month-bar-area"><i class="month-bar" style="height:${height.toFixed(1)}%"></i></span>
        <span class="month-label">${month}月</span>
        <span class="month-value">${seconds ? fmtDuration(seconds, "compact") : "—"}</span>
      </div>`;
    }).join("");
  }

  let html = "";
  for (let month = 1; month <= 12; month++) {
    const first = new Date(calendar.year, month - 1, 1);
    const daysInMonth = new Date(calendar.year, month, 0).getDate();
    const lead = (first.getDay() + 6) % 7;
    let monthSeconds = 0;
    let cells = "";
    for (let i = 0; i < lead; i++) cells += '<span class="day-cell blank"></span>';
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${calendar.year}-${pad(month)}-${pad(day)}`;
      const info = dayMap.get(iso) || { active_seconds: 0, top_app: "", is_today: false, is_future: false };
      const seconds = info.active_seconds || 0;
      monthSeconds += seconds;
      const classes = ["day-cell"];
      if (seconds > 0) classes.push("has-data");
      if (info.is_today) classes.push("today");
      if (info.is_future) classes.push("is-future");
      if (iso === state.selectedDay) classes.push("selected");
      const top = info.top_app ? `最常用：${displayAppName(info.top_app)}` : "没有使用记录";
      cells += `<button type="button" class="${classes.join(" ")}" data-date="${iso}"
        ${info.is_future ? "disabled" : ""}
        style="${heatStyle(seconds, maxSeconds)}"
        aria-label="${esc(fmtDayLong(iso))}，${seconds ? esc(fmtDuration(seconds)) : "无记录"}"
        data-tip data-tip-title="${esc(fmtDayLong(iso))}"
        data-tip-meta="${seconds ? esc(fmtDuration(seconds)) : "没有使用记录"}"
        data-tip-detail="${esc(top)}"
        data-tip-color="${info.top_app ? colorFor(info.top_app) : "#d8d1c0"}">
        ${day}${seconds ? '<i class="day-pin"></i>' : ""}
      </button>`;
    }
    html += `<div class="year-month">
      <div class="year-month-head">
        <span class="year-month-name">${months[month - 1]}</span>
        <span class="year-month-total">${monthSeconds ? fmtDuration(monthSeconds, "compact") : "—"}</span>
      </div>
      <div class="mini-weekdays">${weekdays.map((d) => `<span>${d}</span>`).join("")}</div>
      <div class="mini-days">${cells}</div>
    </div>`;
  }
  grid.innerHTML = html;
}

export function syncCalendarSelection() {
  if (!state.selectedDay) return;
  $$(".day-cell[data-date]").forEach((cell) => {
    cell.classList.toggle("selected", cell.dataset.date === state.selectedDay);
  });
}

export async function openCalendarDay(date) {
  if (!date || date > state.today) return;
  state.selectedDay = date;
  state.period = "today";
  localStorage.setItem("timetrace.period", "today");
  await load();
  $$(".day-cell[data-date]").forEach((cell) => {
    cell.classList.toggle("selected", cell.dataset.date === date);
  });
  const timeline = $("#timeline");
  if (timeline) timeline.scrollIntoView({ behavior: "smooth", block: "start" });
}
