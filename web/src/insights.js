// 由 web/app.js 自动拆分（原行区间：2940-3037）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { load, postJSON } from "./api.js";
import { $, displayAppName, esc, fmtDay, fmtDuration, setText, showToast } from "./dom.js";
import { API_TOKEN, state } from "./state.js";
import { APP_CATEGORIES, CATEGORY_COLORS, CATEGORY_LABELS } from "./texts.js";

// ---------------------------------------------------------------- insights
export function renderInsights(data) {
  const categories = Array.isArray(data.categories) && data.categories.length
    ? data.categories
    : APP_CATEGORIES.map((category) => ({ ...category, seconds: 0, percent: 0 }));
  const total = categories.reduce((sum, category) => sum + Number(category.seconds || 0), 0);
  const donut = $("#categoryDonut");
  let cursor = 0;
  const segments = [];
  for (const category of categories) {
    const seconds = Number(category.seconds || 0);
    if (seconds <= 0) continue;
    const start = (cursor / Math.max(1, total)) * 100;
    cursor += seconds;
    const end = (cursor / Math.max(1, total)) * 100;
    segments.push(`${category.color || CATEGORY_COLORS[category.key]} ${start.toFixed(3)}% ${end.toFixed(3)}%`);
  }
  donut.style.background = segments.length
    ? `conic-gradient(from -90deg, ${segments.join(", ")})`
    : "conic-gradient(var(--surface-soft) 0 100%)";
  setText("categoryTotal", fmtDuration(total, "compact"));
  setText(
    "categoryPeriod",
    data.period === "week" ? "本周" : (data.focus && data.focus.is_today ? "今天" : fmtDay(data.focus?.date || state.selectedDay))
  );
  $("#categoryLegend").innerHTML = categories.map((category) => `
    <div class="category-row" style="--cat-color:${category.color || CATEGORY_COLORS[category.key]}">
      <i class="category-dot"></i>
      <b>${esc(category.label || CATEGORY_LABELS[category.key] || "其他")}</b>
      <span class="cat-time">${fmtDuration(category.seconds || 0, "compact")}</span>
      <span class="cat-percent">${Math.round(category.percent || 0)}%</span>
    </div>`).join("");
  setText("focusScore", `${Math.round(Number(data.category_focus?.ratio) || 0)}%`);
  const delta = data.summary?.delta_percent;
  setText(
    "periodCompare",
    delta === null || delta === undefined
      ? "暂无上期使用数据可对比"
      : `总使用较上期 ${delta >= 0 ? "+" : ""}${Number(delta).toFixed(1)}%`
  );
}

// 「专注与趋势」的时间范围：15 天 / 1 个月 / 3 个月 / 6 个月
const TREND_RANGE_KEY = "timenook.trendRange";
const TREND_RANGES = ["15d", "1m", "3m", "6m"];
const TREND_RANGE_LABELS = {
  "15d": "近 15 天",
  "1m": "近 1 个月",
  "3m": "近 3 个月",
  "6m": "近 6 个月",
};

export function currentTrendRange() {
  let saved = "";
  try {
    saved = localStorage.getItem(TREND_RANGE_KEY) || "";
  } catch (error) {
    saved = "";
  }
  return TREND_RANGES.includes(saved) ? saved : "6m";
}

export function syncTrendRangeButtons(range = currentTrendRange()) {
  document.querySelectorAll("[data-trend-range]").forEach((button) => {
    const active = button.dataset.trendRange === range;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", active ? "true" : "false");
  });
}

export function renderFocusTrend() {
  const container = $("#monthlyTrend");
  if (!container) return;
  const data = state.trendData || {};
  const buckets = Array.isArray(data.buckets) ? data.buckets : [];
  syncTrendRangeButtons(data.range || currentTrendRange());
  if (!buckets.length) {
    container.innerHTML = '<span class="trend-empty">暂无趋势数据</span>';
    return;
  }
  const maxSeconds = Math.max(1, ...buckets.map((bucket) => Number(bucket.active_seconds) || 0));
  // 桶多的时候（30 天）只显示一半标签，避免文字挤在一起
  container.classList.toggle("trend-dense", buckets.length > 20);
  container.style.gridTemplateColumns = `repeat(${buckets.length}, minmax(0, 1fr))`;
  container.innerHTML = buckets
    .map((bucket) => {
      const active = Number(bucket.active_seconds) || 0;
      const height = active > 0 ? Math.max(4, (active / maxSeconds) * 112) : 2;
      const parts = (bucket.categories || [])
        .filter((category) => Number(category.seconds) > 0)
        .map(
          (category) =>
            `<i style="height:${(Number(category.seconds) / Math.max(1, active)) * 100}%;--cat-color:${category.color || CATEGORY_COLORS[category.key]}"></i>`
        )
        .join("");
      const title = `${bucket.label} · 使用 ${fmtDuration(active, "compact")} · 专注 ${Math.round(Number(bucket.focus_ratio) || 0)}%`;
      return `<div class="trend-col" title="${esc(title)}">
      <span class="trend-bar-area"><span class="trend-bar" style="height:${height.toFixed(1)}px">${parts}</span></span>
      <span class="trend-label">${esc(bucket.label)}</span>
      <span class="trend-focus">${Math.round(Number(bucket.focus_ratio) || 0)}%</span>
    </div>`;
    })
    .join("");
  const summary = data.summary || {};
  const current = Number(summary.focus_ratio) || 0;
  const previous = Number(summary.previous_focus_ratio) || 0;
  const label = TREND_RANGE_LABELS[data.range] || "近 6 个月";
  setText(
    "trendCompare",
    previous > 0
      ? `${label}专注占比 ${Math.round(current)}%，较上一段 ${current - previous >= 0 ? "+" : ""}${(current - previous).toFixed(1)}%`
      : `${label}专注占比 ${Math.round(current)}%`
  );
  $("#trendLegend").innerHTML = APP_CATEGORIES.map((category) => `
    <span><i style="--cat-color:${category.color}"></i>${category.label}</span>`).join("");
}

export async function loadFocusTrend({ force = false } = {}) {
  const container = $("#monthlyTrend");
  if (!force && (state.trendLoaded || state.trendFailed)) return;
  // 只有成功才标记已加载；失败标记为「稍后重试」，避免每次渲染都重复请求。
  state.trendLoaded = false;
  state.trendFailed = false;
  const range = currentTrendRange();
  try {
    const response = await fetch(`/api/focus-trend?range=${range}`, {
      cache: "no-store",
      headers: { "X-Timenook": API_TOKEN },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    state.trendData = await response.json();
    state.trendLoaded = true;
    renderFocusTrend();
  } catch (error) {
    console.error("focus trend failed", error);
    state.trendFailed = true;
    if (container) {
      container.innerHTML =
        '<button class="trend-empty trend-retry" type="button">趋势数据读取失败，点击重试</button>';
    }
  }
}

export async function setTrendRange(range) {
  if (!TREND_RANGES.includes(range)) return;
  try {
    localStorage.setItem(TREND_RANGE_KEY, range);
  } catch (error) {
    /* 无法写入时只影响下次启动的默认值 */
  }
  syncTrendRangeButtons(range);
  const container = $("#monthlyTrend");
  if (container) container.innerHTML = '<span class="trend-empty">正在统计…</span>';
  await loadFocusTrend({ force: true });
}

export async function saveAppCategory(app, category) {
  try {
    const result = await postJSON("/api/app-category", { app, category });
    if (state.data) state.data.settings.app_categories = result.app_categories;
    state.trendLoaded = false;
    state.trendFailed = false;
    await load({ silent: true });
    showToast(`已将「${displayAppName(app)}」归为${CATEGORY_LABELS[category] || "其他"}`);
  } catch (error) {
    showToast("分类保存失败");
  }
}
