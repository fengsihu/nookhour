// 由 web/app.js 自动拆分（原行区间：112-119,1857-2006,3039-3178）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { $, appNameTitle, colorFor, displayAppName, esc, fmtDuration, fmtRange, pad, setText } from "./dom.js";
import { state } from "./state.js";

export const TIMELINE_ZOOM_LEVELS = [1, 1.5, 2, 3, 4];
export const TIMELINE_SCALES = {
  1: { grid: 180, labels: 180, text: "每 3 小时" },
  1.5: { grid: 60, labels: 60, text: "每 1 小时" },
  2: { grid: 30, labels: 60, text: "每 30 分钟" },
  3: { grid: 15, labels: 30, text: "每 30 分钟 · 细格 15 分钟" },
  4: { grid: 15, labels: 15, text: "每 15 分钟" },
};

export function renderTimeline(data) {
  const track = $("#timelineTrack");
  const container = $("#timelineSegments");
  container.innerHTML = "";
  const dayStart = data.focus.start;
  const daySeconds = 86400;
  const timeline = data.timeline || [];
  let activeSeconds = 0;
  const perApp = new Map();
  let idleSeconds = 0;

  for (const item of timeline) {
    const left = Math.max(0, Math.min(100, ((item.start - dayStart) / daySeconds) * 100));
    const width = Math.max(0, Math.min(100 - left, (item.duration / daySeconds) * 100));
    if (item.kind === "active") {
      activeSeconds += item.duration;
      perApp.set(item.app, (perApp.get(item.app) || 0) + item.duration);
    } else {
      idleSeconds += item.duration;
    }
    const node = document.createElement("div");
    node.className = `segment ${item.kind === "active" ? "active" : "idle"}${width < 0.5 ? " tiny" : ""}`;
    if (item.id != null) node.dataset.segmentId = String(item.id);
    if (item.kind === "active") node.dataset.app = item.app;
    node.style.left = `${left.toFixed(3)}%`;
    node.style.width = `${Math.max(width, 0.18).toFixed(3)}%`;
    if (item.kind === "active") {
      node.style.setProperty("--seg-color", colorFor(item.app));
      if (width > 5.5) node.textContent = displayAppName(item.app);
    }
    const label = item.kind === "active" ? displayAppName(item.app) : "离开";
    node.dataset.tipTitle = label;
    node.dataset.tipMeta = `${fmtRange(item.start, item.end)} · ${fmtDuration(item.duration)}`;
    node.dataset.tipDetail = item.kind === "active" ? (item.title || "") : (item.title || "没有键鼠活动");
    node.dataset.tipColor = item.kind === "active" ? colorFor(item.app) : "#c8c1b1";
    container.appendChild(node);
  }

  const activeApps = [...perApp.entries()].sort((a, b) => b[1] - a[1]);
  const hasActive = activeSeconds > 1;
  renderPhases(timeline, dayStart);
  renderHighlight(timeline, daySeconds);
  $("#timelineEmpty").hidden = hasActive;
  if (!hasActive && timeline.length === 0) {
    $("#timelineEmpty").querySelector("p").textContent = "这一天还没有使用记录";
  } else if (!hasActive) {
    $("#timelineEmpty").querySelector("p").textContent = "只有离开记录，没有应用使用";
  }

  const summaryParts = [];
  if (hasActive) summaryParts.push(`使用 ${fmtDuration(activeSeconds)}`);
  summaryParts.push(`共 ${activeApps.length} 个应用`);
  if (idleSeconds > 60) summaryParts.push(`离开 ${fmtDuration(idleSeconds)}`);
  setText("timelineSummary", summaryParts.join(" · "));

  const legend = $("#timelineLegend");
  legend.innerHTML = "";
  for (const [name, seconds] of activeApps.slice(0, 5)) {
    const item = document.createElement("span");
    item.className = "legend-item";
    item.style.setProperty("--legend-color", colorFor(name));
    item.innerHTML = `<i></i><b>${esc(name)}</b>${fmtDuration(seconds, "compact")}`;
    legend.appendChild(item);
  }
  if (activeApps.length > 5) {
    const more = document.createElement("span");
    more.className = "legend-more";
    more.textContent = `+${activeApps.length - 5}`;
    legend.appendChild(more);
  }
  if (!hasActive) {
    const none = document.createElement("span");
    none.className = "legend-item";
    none.style.setProperty("--legend-color", "#ded8ca");
    none.innerHTML = "<i></i>暂无应用记录";
    legend.appendChild(none);
  }

  const marker = $("#nowMarker");
  const now = data.now || Date.now() / 1000;
  if (data.focus.is_today && now >= dayStart && now < dayStart + daySeconds) {
    marker.hidden = false;
    marker.style.left = `${Math.max(0, Math.min(100, ((now - dayStart) / daySeconds) * 100)).toFixed(3)}%`;
  } else {
    marker.hidden = true;
  }

  renderTimelineScale();
  scheduleTimelineHScroll();
  applyTimelineAppHighlight(state.hoveredRankApp);
  applyTimelineDetailHighlight(state.hoveredRecentId);
  track.setAttribute("aria-label", `共 ${fmtDuration(activeSeconds)} 使用记录`);
}

export function renderPhases(timeline, dayStart) {
  const phases = [
    { name: "凌晨", range: "00–06", start: 0, end: 6 },
    { name: "上午", range: "06–12", start: 6, end: 12 },
    { name: "下午", range: "12–18", start: 12, end: 18 },
    { name: "晚上", range: "18–24", start: 18, end: 24 },
  ];
  const stats = phases.map((phase) => {
    const start = dayStart + phase.start * 3600;
    const end = dayStart + phase.end * 3600;
    let seconds = 0;
    const apps = new Map();
    for (const item of timeline) {
      if (item.kind !== "active") continue;
      const overlap = Math.max(0, Math.min(item.end, end) - Math.max(item.start, start));
      if (overlap <= 0) continue;
      seconds += overlap;
      apps.set(item.app, (apps.get(item.app) || 0) + overlap);
    }
    const top = [...apps.entries()].sort((a, b) => b[1] - a[1])[0];
    return { ...phase, seconds, topApp: top ? top[0] : "", ratio: Math.min(100, (seconds / (6 * 3600)) * 100) };
  });
  const strip = $("#phaseStrip");
  strip.innerHTML = stats.map((phase) => {
    const color = phase.topApp ? colorFor(phase.topApp) : "#d8d1c0";
    return `<div class="phase-item" data-tip data-tip-title="${esc(phase.name)} · ${phase.range} 点"
      data-tip-meta="使用 ${esc(fmtDuration(phase.seconds))} · 占该时段 ${Math.round(phase.ratio)}%"
      data-tip-detail="${phase.topApp ? `最常用：${esc(displayAppName(phase.topApp))}` : "这个时段没有使用记录"}"
      data-tip-color="${color}">
      <div class="phase-head"><span class="phase-name">${phase.name}<small>${phase.range}</small></span><span class="phase-value">${fmtDuration(phase.seconds, "compact")}</span></div>
      <div class="phase-meter"><i style="width:${Math.max(phase.seconds > 0 ? 2 : 0, phase.ratio).toFixed(1)}%;--phase-color:${color}"></i></div>
      <div class="phase-app" style="--phase-color:${color}"><i></i>${phase.topApp ? esc(displayAppName(phase.topApp)) : "没有记录"}</div>
    </div>`;
  }).join("");
}

export function renderHighlight(timeline, daySeconds) {
  const node = $("#timelineHighlight");
  const totals = new Map();
  for (const item of timeline) {
    if (item.kind !== "active") continue;
    const app = item.app || "未知应用";
    totals.set(app, (totals.get(app) || 0) + item.duration);
  }
  const top = [...totals.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  if (!top || top[1] < 600) {
    node.hidden = true;
    node.innerHTML = "";
    return;
  }
  const share = daySeconds > 0 ? Math.min(100, Math.round((top[1] / daySeconds) * 100)) : 0;
  node.hidden = false;
  node.innerHTML = `<span class="highlight-icon"><svg viewBox="0 0 18 18" aria-hidden="true"><path d="M10.2 1.8 4.3 10h4l-1 6.2L13.9 8h-4l.3-6.2Z"/></svg></span>
    <strong>当天使用最多 ${fmtDuration(top[1])}</strong>
    <span class="highlight-meta" title="${esc(appNameTitle(top[0]))}">${esc(displayAppName(top[0]))} · 占全天 ${share}%</span>`;
}

// ------------------------------------------------------------- timeline zoom
export function timelineZoomRatio() {
  const viewport = $("#timelineViewport");
  if (!viewport) return 0.5;
  const width = Math.max(1, viewport.scrollWidth);
  return (viewport.scrollLeft + viewport.clientWidth / 2) / width;
}

export function renderTimelineScale() {
  const config = TIMELINE_SCALES[state.timelineZoom] || TIMELINE_SCALES[1];
  const scale = $("#hourScale");
  if (scale) {
    scale.innerHTML = "";
    for (let minutes = 0; minutes <= 1440; minutes += config.labels) {
      const span = document.createElement("span");
      span.textContent = `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
      scale.appendChild(span);
    }
  }
  const grid = $("#timelineTrack .track-grid");
  if (grid) grid.style.backgroundSize = `${((config.grid / 1440) * 100).toFixed(4)}% 100%`;
  setText("timelineZoomGranularity", config.text);
}

export function applyTimelineAppHighlight(app) {
  const container = $("#timelineSegments");
  if (!container) return;
  const target = String(app || "");
  let matches = 0;
  for (const node of container.querySelectorAll(".segment")) {
    const match = Boolean(target) && node.dataset.app === target;
    node.classList.toggle("app-match", match);
    if (match) matches += 1;
  }
  container.classList.toggle("app-focus", Boolean(target) && matches > 0);
}

export function applyTimelineDetailHighlight(segmentId) {
  const container = $("#timelineSegments");
  if (!container) return;
  const target = segmentId == null ? "" : String(segmentId);
  let matches = 0;
  for (const node of container.querySelectorAll(".segment")) {
    const match = Boolean(target) && node.dataset.segmentId === target;
    node.classList.toggle("detail-match", match);
    if (match) matches += 1;
  }
  container.classList.toggle("detail-focus", Boolean(target) && matches > 0);
}

export function applyWeekDetailHighlight(app, date) {
  const chart = $("#weekChart");
  if (!chart) return;
  const targetApp = String(app || "");
  const targetDate = String(date || "");
  const parts = [...chart.querySelectorAll(".bar-part[data-app]")];
  const match = parts.find(
    (part) => part.dataset.app === targetApp && part.dataset.date === targetDate
  );
  chart.classList.toggle("has-detail-focus", Boolean(match));
  chart.querySelectorAll(".week-col").forEach((col) => {
    col.classList.toggle("has-detail-focus", Boolean(match) && col.dataset.date === targetDate);
  });
  parts.forEach((part) => {
    part.classList.toggle("week-part-match", part === match);
  });
}

export function updateTimelineHScroll() {
  const viewport = $("#timelineViewport");
  const bar = $("#timelineHScroll");
  const thumb = $("#timelineHScrollThumb");
  if (!viewport || !bar || !thumb) return;
  const maxScroll = viewport.scrollWidth - viewport.clientWidth;
  if (maxScroll <= 1 || state.timelineZoom <= 1) {
    bar.hidden = true;
    return;
  }
  bar.hidden = false;
  const width = Math.max(5, (viewport.clientWidth / viewport.scrollWidth) * 100);
  const left = Math.min(100 - width, (viewport.scrollLeft / viewport.scrollWidth) * 100);
  thumb.style.width = `${width.toFixed(3)}%`;
  thumb.style.left = `${Math.max(0, left).toFixed(3)}%`;
}

export let timelineHScrollFrame = 0;
export function scheduleTimelineHScroll() {
  if (timelineHScrollFrame) return;
  timelineHScrollFrame = requestAnimationFrame(() => {
    timelineHScrollFrame = 0;
    updateTimelineHScroll();
  });
}

export function updateTimelineZoomControls() {
  const index = TIMELINE_ZOOM_LEVELS.indexOf(state.timelineZoom);
  const level = TIMELINE_ZOOM_LEVELS.includes(state.timelineZoom) ? index : 0;
  setText("timelineZoomReset", `${Math.round(state.timelineZoom * 100)}%`);
  const out = $("#timelineZoomOut");
  const inBtn = $("#timelineZoomIn");
  if (out) out.disabled = level <= 0;
  if (inBtn) inBtn.disabled = level >= TIMELINE_ZOOM_LEVELS.length - 1;
}

export function applyTimelineZoom(zoom, anchorRatio = null, persist = true) {
  const viewport = $("#timelineViewport");
  const canvas = $("#timelineCanvas");
  if (!viewport || !canvas) return;
  const currentRatio = anchorRatio === null ? timelineZoomRatio() : anchorRatio;
  const target = TIMELINE_ZOOM_LEVELS.includes(Number(zoom)) ? Number(zoom) : 1;
  state.timelineZoom = target;
  canvas.style.width = `${target * 100}%`;
  updateTimelineZoomControls();
  renderTimelineScale();
  if (persist) {
    try { localStorage.setItem("timetrace.timelineZoom", String(target)); } catch (error) {}
  }
  requestAnimationFrame(() => {
    const maxScroll = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
    if (target <= 1) {
      viewport.scrollLeft = 0;
    } else {
      const center = currentRatio * viewport.scrollWidth - viewport.clientWidth / 2;
      viewport.scrollLeft = Math.max(0, Math.min(maxScroll, center));
    }
    updateTimelineHScroll();
  });
}

export function stepTimelineZoom(direction, anchorRatio = null) {
  const current = TIMELINE_ZOOM_LEVELS.indexOf(state.timelineZoom);
  const base = current >= 0 ? current : 0;
  const next = Math.max(0, Math.min(TIMELINE_ZOOM_LEVELS.length - 1, base + direction));
  if (next === base) return;
  applyTimelineZoom(TIMELINE_ZOOM_LEVELS[next], anchorRatio);
}

export function resetTimelineZoom() {
  applyTimelineZoom(1, 0.5);
}
