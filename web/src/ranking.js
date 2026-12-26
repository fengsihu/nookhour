// 由 web/app.js 自动拆分（原行区间：2008-2253）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { describeError, postJSON, setButtonBusy } from "./api.js";
import { $, $$, appNameTitle, colorFor, displayAppName, esc, fmtDuration, pad, rankPercent, showToast } from "./dom.js";
import { appIconMarkup } from "./icons.js";
import { refreshSettingsDirty } from "./settings.js";
import { state } from "./state.js";
import { APP_CATEGORIES, CATEGORY_COLORS, CATEGORY_LABELS } from "./texts.js";
import { applyTimelineAppHighlight } from "./timeline.js";

export function renderRankCategories() {
  const box = $("#rankCategories");
  if (!box || box.children.length) return;
  const items = [{ key: "all", label: "全部" }, ...APP_CATEGORIES];
  box.innerHTML = items.map((item) =>
    `<button class="rank-category-chip${item.key === "all" ? " active" : ""}" type="button" data-rank-category="${item.key}">${item.label}</button>`
  ).join("");
}

export function normalizeGoals(value) {
  if (!Array.isArray(value)) return [];
  const rows = [];
  const seen = new Set();
  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue;
    const scope = raw.scope === "category" ? "category" : raw.scope === "app" ? "app" : "";
    const key = String(raw.key || "").trim().slice(0, 120);
    if (!scope || !key) continue;
    if (scope === "category" && !CATEGORY_LABELS[key]) continue;
    const minutes = Math.max(1, Math.min(1440, Math.round(Number(raw.minutes))));
    if (!Number.isFinite(minutes)) continue;
    const marker = `${scope}:${key}`;
    if (seen.has(marker)) continue;
    seen.add(marker);
    rows.push({ scope, key, minutes, enabled: raw.enabled !== false });
    if (rows.length >= 50) break;
  }
  return rows;
}

export function goalLabel(goal) {
  return goal.scope === "category"
    ? (CATEGORY_LABELS[goal.key] || "其他")
    : displayAppName(goal.key);
}

export function goalUsage(goal, apps = []) {
  return apps.reduce((total, app) => {
    const match = goal.scope === "category" ? (app.category || "other") === goal.key : app.name === goal.key;
    return match ? total + (Number(app.seconds) || 0) : total;
  }, 0);
}

export function renderGoalSummary(data) {
  const box = $("#goalSummary");
  if (!box) return;
  const goals = state.goals || [];
  if (!goals.length || data?.period !== "today") {
    box.hidden = true;
    box.innerHTML = "";
    return;
  }
  const apps = data?.apps || [];
  box.hidden = false;
  box.innerHTML = goals.map((goal) => {
    const limit = goal.minutes * 60;
    const used = goalUsage(goal, apps);
    const pct = limit > 0 ? (used / limit) * 100 : 0;
    const tone = pct >= 100 ? " over" : pct >= 80 ? " warn" : "";
    const label = `${goal.scope === "category" ? "分类" : "应用"} · ${goalLabel(goal)}`;
    return `<div class="goal-pill${tone}" title="${esc(label)} 每日上限 ${fmtDuration(limit, "compact")}">
      <b>${esc(goalLabel(goal))}</b>
      <span>${fmtDuration(used, "compact")} / ${fmtDuration(limit, "compact")}</span>
      <span class="goal-bar"><i style="--pct:${Math.min(100, pct).toFixed(1)}%"></i></span>
      <span>${Math.round(pct)}%</span>
    </div>`;
  }).join("");
}

export function goalTargetOptions(scope) {
  if (scope === "category") {
    return APP_CATEGORIES.map((category) => `<option value="${esc(category.key)}">${esc(category.label)}</option>`).join("");
  }
  const names = new Map();
  for (const app of state.data?.apps || []) {
    if (app.name) names.set(app.name, displayAppName(app.name));
  }
  for (const app of state.data?.app_catalog || []) {
    const name = app.name || app.app || "";
    if (name && !names.has(name)) names.set(name, displayAppName(name));
  }
  return [...names.entries()]
    .sort((a, b) => a[1].localeCompare(b[1], "zh"))
    .map(([name, label]) => `<option value="${esc(name)}">${esc(label)}</option>`)
    .join("");
}

export function renderGoalTargets() {
  const select = $("#goalTarget");
  if (!select) return;
  const previous = select.value;
  const scope = $("#goalScope")?.value || "app";
  select.innerHTML = goalTargetOptions(scope);
  if ([...select.options].some((option) => option.value === previous)) select.value = previous;
}

export function renderGoalSettings() {
  const box = $("#goalList");
  if (!box) return;
  if (!state.goals.length) {
    box.innerHTML = `<div class="goal-empty">还没有目标。可以从下方添加一个应用或分类的每日上限。</div>`;
    return;
  }
  box.innerHTML = state.goals.map((goal, index) => `
    <div class="goal-row" data-goal-index="${index}">
      <div>
        <b>${esc(goalLabel(goal))}</b>
        <small>${goal.scope === "category" ? "分类" : "应用"} · 每日上限 ${fmtDuration(goal.minutes * 60, "compact")}</small>
      </div>
      <label class="switch" title="启用这个目标">
        <input type="checkbox" data-goal-toggle="${index}"${goal.enabled ? " checked" : ""}>
        <span class="switch-track" aria-hidden="true"></span>
      </label>
      <button class="goal-delete" type="button" data-goal-delete="${index}">删除</button>
    </div>
  `).join("");
}

export function addGoalFromForm() {
  const scope = $("#goalScope").value === "category" ? "category" : "app";
  const key = $("#goalTarget").value;
  const minutes = Math.max(1, Math.min(1440, Math.round(Number($("#goalMinutes").value) || 0)));
  if (!key) {
    showToast("请选择一个应用或分类");
    return;
  }
  if (!Number.isFinite(minutes) || minutes < 1) {
    showToast("请输入 1–1440 之间的分钟数");
    return;
  }
  if (state.goals.some((goal) => goal.scope === scope && goal.key === key)) {
    showToast("这个目标已经存在");
    return;
  }
  state.goals.push({ scope, key, minutes, enabled: true });
  renderGoalSettings();
  renderGoalSummary(state.data);
  refreshSettingsDirty();
}

export async function testNotification() {
  const button = $("#notifyTestBtn");
  if (!button) return;
  setButtonBusy(button, true, "发送中…");
  try {
    const result = await postJSON("/api/notify-test", {});
    if (result.supported === false) showToast("当前运行方式不支持托盘通知");
    else if (result.ok) showToast("测试通知已发送");
    else showToast("通知没有发出，请检查系统通知设置");
  } catch (error) {
    showToast(describeError(error, "测试通知发送失败"));
  } finally {
    setButtonBusy(button, false);
  }
}

export function renderRanking(data) {
  const list = $("#rankList");
  const apps = data.apps || [];
  const query = state.rankSearch.trim().toLowerCase();
  const category = state.rankCategory || "all";
  const filtering = Boolean(query) || category !== "all";
  const filtered = filtering
    ? apps.filter((app) => {
        if (category !== "all" && (app.category || "other") !== category) return false;
        if (!query) return true;
        const display = displayAppName(app.name).toLowerCase();
        const raw = String(app.name || "").toLowerCase();
        const title = String(app.top_title || "").toLowerCase();
        return display.includes(query) || raw.includes(query) || title.includes(query);
      })
    : apps;
  const topSeconds = apps.length ? Math.max(1, apps[0].seconds) : 1;
  const visible = filtering ? filtered : state.expandedRanking ? apps : apps.slice(0, 5);
  const percentMode = state.rankPercentMode === "day" ? "day" : "active";
  $$("[data-rank-percent]").forEach((button) => {
    button.classList.toggle("active", button.dataset.rankPercent === percentMode);
  });
  $$("[data-rank-category]").forEach((button) => {
    button.classList.toggle("active", (button.dataset.rankCategory || "all") === category);
  });
  const clear = $("#rankSearchClear");
  if (clear) clear.hidden = !query;
  const count = $("#rankFilterCount");
  if (count) {
    count.hidden = !filtering;
    count.textContent = `找到 ${filtered.length} 个应用`;
  }
  list.innerHTML = visible.map((app, index) => {
    const color = colorFor(app.name);
    const label = displayAppName(app.name);
    const labelTitle = appNameTitle(app.name);
    const percent = rankPercent(app.seconds, data);
    const percentLabel = percentMode === "day" ? "占全天" : "占使用";
    const width = Math.max(2, Math.round((app.seconds / topSeconds) * 100));
    return `<div class="rank-item" title="${esc(labelTitle)}" data-app="${esc(app.name)}">
      <span class="rank-index">${pad(index + 1)}</span>
      <button class="rank-icon rank-color-button" type="button" data-color-app="${esc(app.name)}"
        style="--app-color:${color}" title="点击设置应用颜色；Shift+点击恢复默认"
        aria-label="设置 ${esc(label)} 的颜色">${appIconMarkup(app)}</button>
      <div class="rank-main">
        <div class="rank-name-row">
          <span class="rank-name" title="${esc(labelTitle)}">${esc(label)}</span>
          <button class="rank-rename" type="button" data-rename-app="${esc(app.name)}"
            data-rename-app-id="${esc(app.id || "")}"
            title="重命名应用" aria-label="重命名 ${esc(label)}">
            <svg viewBox="0 0 18 18" aria-hidden="true"><path d="m3.5 14.5 1-3.5 7.7-7.7a1.2 1.2 0 0 1 1.7 0l1.3 1.3a1.2 1.2 0 0 1 0 1.7l-7.7 7.7-3.5 1Z"/><path d="m10.8 4.5 2.7 2.7"/></svg>
          </button>
          <select class="rank-category" data-app="${esc(app.name)}" aria-label="${esc(label)} 的分类"
            style="--cat-color:${CATEGORY_COLORS[app.category] || CATEGORY_COLORS.other}">
            ${APP_CATEGORIES.map((category) => `<option value="${category.key}"${(app.category || "other") === category.key ? " selected" : ""}>${category.label}</option>`).join("")}
          </select>
        </div>
        <div class="rank-title">${esc(app.top_title || "")}</div>
        <div class="rank-bar"><i style="width:${width}%;--app-color:${color}"></i></div>
      </div>
      <div class="rank-side"><span class="rank-time">${fmtDuration(app.seconds, "compact")}</span><span class="rank-percent" title="${percentLabel} ${percent.toFixed(1)}%" aria-label="${percentLabel} ${Math.round(percent)}%">${Math.round(percent)}%</span></div>
      <button class="rank-delete" type="button" data-delete-app="${esc(app.name)}"
        title="删除 ${esc(label)} 的记录" aria-label="删除 ${esc(label)} 的记录">
        <svg viewBox="0 0 18 18" aria-hidden="true"><path d="M3.2 5h11.6M6.2 5V3.3h5.6V5M5 5l.7 10.2h6.6L13 5M7.5 8v4.5M10.5 8v4.5"/></svg>
      </button>
    </div>`;
  }).join("");
  const empty = $("#rankEmpty");
  empty.hidden = (filtering ? filtered.length : apps.length) > 0;
  const emptyTitle = empty.querySelector("p");
  const emptyHint = empty.querySelector("small");
  if (filtering) {
    if (emptyTitle) emptyTitle.textContent = "没有匹配的应用";
    if (emptyHint) emptyHint.textContent = "试试原始进程名，或清除搜索和分类筛选";
  } else {
    if (emptyTitle) emptyTitle.textContent = "还没有可以排名的应用";
    if (emptyHint) emptyHint.textContent = "使用一会儿电脑再回来看看";
  }
  list.hidden = (filtering ? filtered.length : apps.length) === 0;
  const showBtn = $("#showAllBtn");
  if (!filtering && apps.length > 5) {
    showBtn.hidden = false;
    showBtn.setAttribute("aria-expanded", state.expandedRanking ? "true" : "false");
    showBtn.innerHTML = `${state.expandedRanking ? "收起" : `查看全部 ${apps.length} 个应用`}
      <svg viewBox="0 0 18 18" aria-hidden="true" style="transform:rotate(${state.expandedRanking ? 180 : 0}deg)"><path d="M4 7.5 9 12l5-4.5"/></svg>`;
  } else {
    showBtn.hidden = true;
  }
  if (state.expandedRanking) list.style.maxHeight = "280px"; else list.style.maxHeight = "";
  applyTimelineAppHighlight(state.hoveredRankApp);
}
