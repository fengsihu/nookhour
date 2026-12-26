// 由 web/app.js 自动拆分（原行区间：2916-2938）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { $, colorFor, displayAppName, esc, fmtDay, fmtDuration, fmtRange, localISODate } from "./dom.js";
import { state } from "./state.js";
import { applyTimelineDetailHighlight } from "./timeline.js";

export function renderRecent(data) {
  const list = $("#recentList");
  const recent = (data.recent || []).slice(0, 12);
  list.innerHTML = recent.map((item) => {
    const idle = item.kind !== "active";
    const app = idle ? "离开" : item.app;
    const title = idle ? (item.title || "离开电脑") : (item.title || "");
    return `<div class="recent-item"${item.id != null ? ` data-segment-id="${item.id}"` : ""}
      data-app="${esc(item.kind === "active" ? item.app : "")}"
      data-date="${localISODate(new Date(item.start * 1000))}">
      <span class="recent-time">${fmtRange(item.start, item.end)}</span>
      <span class="recent-dot${idle ? " idle" : ""}" style="--app-color:${idle ? "#c8c1b1" : colorFor(app)}"></span>
      <div class="recent-main"><div class="recent-app">${esc(app === "离开" ? app : displayAppName(app))}</div><div class="recent-title">${esc(title)}</div></div>
      <span class="recent-duration">${fmtDuration(item.duration, "compact")}</span>
    </div>`;
  }).join("");
  const empty = $("#recentEmpty");
  empty.hidden = recent.length > 0;
  list.hidden = recent.length === 0;
  const label = $(".detail-card .soft-label");
  if (label) label.textContent = data.focus.is_today ? "最近记录" : fmtDay(data.focus.date);
  applyTimelineDetailHighlight(state.hoveredRecentId);
}
