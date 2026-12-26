// 由 web/app.js 自动拆分（原行区间：2255-2272,2776-2914）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { $, $$, colorFor, displayAppName, esc, fmtDay, fmtDayLong, fmtDuration, setText } from "./dom.js";
import { state } from "./state.js";
import { applyWeekDetailHighlight } from "./timeline.js";

export function renderWeek(data) {
  const view = state.weekView === "lines" ? "lines" : "bars";
  const weekKey = data.range?.start_day || "";
  if (state.weekLineWeek !== weekKey) {
    state.weekLineWeek = weekKey;
    state.weekLineHidden = new Set();
    state.weekLineInitialized = false;
  }
  $$("[data-week-view]").forEach((button) => {
    button.classList.toggle("active", button.dataset.weekView === view);
  });
  $("#weekBarsView").hidden = view !== "bars";
  $("#weekLinesView").hidden = view !== "lines";
  $("#weekly").classList.toggle("lines", view === "lines");
  if (view === "lines") renderWeekLines(data);
  else renderWeekBars(data);
  setText("weekTotal", fmtDuration(data.week_active_seconds || 0, "compact"));
}

export function renderWeekBars(data) {
  const chart = $("#weekChart");
  const days = data.daily || [];
  const values = days.map((d) => d.active_seconds || 0);
  const rawMax = Math.max(...values, 0);
  const maxHours = Math.max(1, Math.ceil(rawMax / 3600));
  const axisMax = maxHours * 3600;
  const heightPx = 145;

  const axis = $("#weekAxis");
  axis.innerHTML = "";
  for (let i = 4; i >= 0; i--) {
    const span = document.createElement("span");
    const seconds = (axisMax * i) / 4;
    const h = seconds / 3600;
    span.textContent = h >= 1 ? `${Number(h.toFixed(h % 1 ? 1 : 0))}h` : `${Math.round(seconds / 60)}m`;
    axis.appendChild(span);
  }

  chart.innerHTML = "";
  for (const day of days) {
    const active = day.active_seconds || 0;
    const barHeight = active > 0 ? Math.max(3, (active / axisMax) * heightPx) : 2;
    const parts = [];
    let accounted = 0;
    const dayApps = Array.isArray(day.apps) ? day.apps : [];
    if (dayApps.length) {
      for (const app of dayApps) {
        const sec = Math.max(0, app.seconds || 0);
        accounted += sec;
        if (sec > 0) {
          parts.push(`<i class="bar-part" data-app="${esc(app.name)}" data-date="${day.date}"
            title="查看 ${esc(displayAppName(app.name))} 在 ${esc(fmtDay(day.date))} 的使用时段"
            style="height:${(sec / Math.max(1, active)) * 100}%;--bar-color:${colorFor(app.name)}"></i>`);
        }
      }
    }
    const col = document.createElement("button");
    col.type = "button";
    col.className = `week-col${day.date === state.selectedDay ? " selected" : ""}${day.is_today ? " today" : ""}`;
    col.dataset.date = day.date;
    col.setAttribute("aria-label", `${fmtDayLong(day.date)}，使用 ${fmtDuration(active)}`);
    col.dataset.tipTitle = fmtDayLong(day.date);
    col.dataset.tipMeta = `使用 ${fmtDuration(active)}`;
    col.dataset.tipDetail = day.top_app ? `最常用：${displayAppName(day.top_app)}` : "暂无记录";
    col.dataset.tipColor = day.top_app ? colorFor(day.top_app) : "#d8d1c0";
    col.title = `查看 ${fmtDayLong(day.date)} 的时间线`;
    col.innerHTML = `<span class="bar-area"><span class="week-bar${active ? "" : " empty"}" style="height:${barHeight.toFixed(1)}px">${parts.join("")}</span></span>
      <span class="week-day">${day.weekday}</span>
      <span class="week-date">${day.day}</span>`;
    chart.appendChild(col);
  }
  setText("weekTotal", fmtDuration(data.week_active_seconds || 0, "compact"));
  const selectedDayInfo = days.find((d) => d.date === state.selectedDay);
  const note = $("#weekNote");
  if (note) note.textContent = "点击应用色段查看时段，点击柱底切换当天";
  applyWeekDetailHighlight(state.hoveredRecentApp, state.hoveredRecentDate);
}

export function renderWeekLines(data) {
  const svg = $("#weekLineChart");
  const legend = $("#weekLineLegend");
  const days = data.daily || [];
  const allSeries = Array.isArray(data.week_apps) ? data.week_apps : [];
  if (!state.weekLineInitialized && allSeries.length) {
    allSeries.slice(8).forEach((item) => state.weekLineHidden.add(item.name));
    state.weekLineInitialized = true;
  }
  const series = allSeries.filter((item) => !state.weekLineHidden.has(item.name));
  if (!allSeries.length) {
    svg.innerHTML = `<text x="360" y="106" text-anchor="middle" class="week-line-empty">暂无应用数据</text>`;
    legend.innerHTML = "";
    setText("weekLineNote", "默认显示前 8 个应用，点击图例显示更多");
    return;
  }

  const width = 720;
  const height = 220;
  const left = 38;
  const right = 12;
  const top = 12;
  const bottom = 28;
  const plotW = width - left - right;
  const plotH = height - top - bottom;
  const maxValue = Math.max(1, ...allSeries.flatMap((item) => item.seconds || []));
  const step = maxValue > 4 * 3600 ? 3600 : maxValue > 2 * 3600 ? 1800 : 900;
  const axisMax = Math.max(step * 2, Math.ceil(maxValue / step) * step);
  const x = (index) => left + (index / Math.max(1, days.length - 1)) * plotW;
  const y = (value) => top + plotH - (Math.max(0, value) / axisMax) * plotH;
  const parts = [];

  for (let i = 0; i <= 4; i++) {
    const value = (axisMax * (4 - i)) / 4;
    const yy = top + (plotH * i) / 4;
    parts.push(`<line x1="${left}" x2="${width - right}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}" class="week-line-grid"/>`);
    parts.push(`<text x="${left - 7}" y="${(yy + 2.5).toFixed(1)}" text-anchor="end" class="week-line-axis-text">${esc(fmtDuration(value, "compact"))}</text>`);
  }

  const selectedIndex = days.findIndex((day) => day.date === state.selectedDay);
  if (selectedIndex >= 0) {
    parts.push(`<line x1="${x(selectedIndex).toFixed(1)}" x2="${x(selectedIndex).toFixed(1)}" y1="${top}" y2="${top + plotH}" class="week-line-selected"/>`);
  }

  days.forEach((day, index) => {
    parts.push(`<text x="${x(index).toFixed(1)}" y="${height - 8}" text-anchor="middle" class="week-line-day">${esc(day.weekday)}</text>`);
    parts.push(`<text x="${x(index).toFixed(1)}" y="${height - 20}" text-anchor="middle" class="week-line-date">${esc(day.day)}</text>`);
  });

  for (const item of series) {
    const values = days.map((_, index) => Number(item.seconds?.[index] || 0));
    const color = colorFor(item.name);
    const path = values.map((value, index) => `${index ? "L" : "M"} ${x(index).toFixed(1)} ${y(value).toFixed(1)}`).join(" ");
    parts.push(`<path d="${path}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="week-line-path" data-week-line="${esc(item.name)}"/>`);
    values.forEach((value, index) => {
      if (value <= 0) return;
      parts.push(`<circle cx="${x(index).toFixed(1)}" cy="${y(value).toFixed(1)}" r="2.6" fill="${color}" class="week-line-point" data-week-line="${esc(item.name)}"><title>${esc(item.name)} · ${esc(fmtDayLong(days[index].date))} · ${esc(fmtDuration(value))}</title></circle>`);
    });
  }
  svg.innerHTML = parts.join("");
  legend.innerHTML = allSeries.map((item) => {
    const hidden = state.weekLineHidden.has(item.name);
    return `<button type="button" class="week-line-leg${hidden ? " off" : ""}" data-week-line-toggle="${esc(item.name)}" title="${esc(item.name)} · ${esc(fmtDuration(item.total, "compact"))}">
      <i style="--line-color:${colorFor(item.name)}"></i><span>${esc(item.name)}</span><b>${fmtDuration(item.total, "compact")}</b>
    </button>`;
  }).join("");
  setText("weekLineNote", "默认显示前 8 个应用，点击图例显示更多");
}

export function highlightWeekLine(name) {
  const svg = $("#weekLineChart");
  if (!svg) return;
  const active = Boolean(name);
  svg.classList.toggle("week-line-hover", active);
  svg.querySelectorAll("[data-week-line]").forEach((node) => {
    const match = active && node.dataset.weekLine === name;
    node.classList.toggle("week-line-match", match);
    node.classList.toggle("week-line-dim", active && !match);
  });
}
