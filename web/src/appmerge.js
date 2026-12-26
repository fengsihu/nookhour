// 应用时长与手动合并：展示每个应用的总/今年/本月/本周时长，
// 支持把因改过识别方式而裂开的多个名字合并成一条，或批量删除某些应用的全部记录。
import { $, displayAppName, esc, showToast } from "./dom.js";
import { API_TOKEN, state } from "./state.js";
import { askConfirm } from "./modals.js";
import { load, postJSON } from "./api.js";
import { loadCalendar } from "./calendar.js";
import { loadReview } from "./review.js";

let usageRows = [];
// 勾选状态独立保存：展开/收起会重渲染表格，但用户的选择不能被清空。
const selected = new Set();
// 默认只展示按总时长排序的前若干个应用，点「展开全部」再显示完整列表。
// 展开状态写进 localStorage：刷新或重启后保持一致，不会自己收回去。
const PAGE_SIZE = 8;
const EXPAND_KEY = "timenook.appUsageExpanded";

function isExpanded() {
  try {
    return localStorage.getItem(EXPAND_KEY) === "1";
  } catch (error) {
    return false;
  }
}

function setExpanded(value) {
  try {
    localStorage.setItem(EXPAND_KEY, value ? "1" : "0");
  } catch (error) {
    /* 无法写入时按一次性状态处理 */
  }
}

function fmtUsage(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  if (s >= 3600) return `${(s / 3600).toFixed(1)}h`;
  if (s >= 60) return `${Math.round(s / 60)}m`;
  return s > 0 ? `${s}s` : "—";
}

function checkedApps() {
  return Array.from(selected).filter((name) => rowFor(name));
}

/** 勾选/取消勾选：状态存在 selected 里，不依赖 DOM（折叠行也能保持选中）。 */
export function handleAppMergeChange(event) {
  const target = event.target;
  if (!target?.matches?.("input[data-app]")) return;
  if (target.checked) selected.add(target.dataset.app);
  else selected.delete(target.dataset.app);
  syncAppMergeSelection();
}

function applySelection() {
  document.querySelectorAll("#appMergeBody input[data-app]").forEach((node) => {
    node.checked = selected.has(node.dataset.app);
  });
}

function rowFor(app) {
  return usageRows.find((row) => row.app === app);
}

/** 显示名由服务端按 app_names 算好；缺失时回退到前端映射。 */
function labelOf(app) {
  return rowFor(app)?.display || displayAppName(app);
}

function fileName(path) {
  return String(path || "").split(/[\\/]/).pop() || "";
}

/** 改名 / 纠正识别 / 编辑记录后调用，让表格下次进入时重新拉取。 */
export function invalidateAppUsage() {
  state.appUsageLoaded = false;
}

export function syncAppMergeSelection() {
  const checked = checkedApps();
  const select = $("#appMergeTarget");
  const mergeButton = $("#appMergeBtn");
  const deleteButton = $("#appMergeDelete");
  const hint = $("#appMergeHint");
  const custom = $("#appMergeCustom");
  if (select) {
    select.innerHTML = checked.length
      ? checked
          .map((name) => `<option value="${esc(name)}">${esc(labelOf(name))}</option>`)
          .join("")
      : '<option value="">—</option>';
  }
  const target = (custom?.value || "").trim() || select?.value || "";
  if (mergeButton) mergeButton.disabled = !checked.length || !target;
  if (deleteButton) deleteButton.disabled = !checked.length;
  if (hint) {
    const visibleApps = new Set(
      Array.from(document.querySelectorAll("#appMergeBody input[data-app]")).map(
        (node) => node.dataset.app
      )
    );
    const folded = checked.filter((name) => !visibleApps.has(name)).length;
    if (!checked.length) hint.textContent = "先勾选要合并或删除的应用";
    else if (checked.length === 1) hint.textContent = `把「${labelOf(checked[0])}」改名为「${target || "…"}」`;
    else hint.textContent = `把 ${checked.length} 个应用合并为「${target || "…"}」`;
    if (folded > 0) hint.textContent += `（含 ${folded} 个折叠行）`;
  }
}

function rowHtml(row) {
  const shown = row.display || labelOf(row.app);
  const renamed = shown !== row.app;
  return `
      <tr>
        <td><input type="checkbox" data-app="${esc(row.app)}" aria-label="${esc(row.app)}"></td>
        <td class="appmerge-name">${esc(shown)}${
    renamed ? `<small class="appmerge-raw">原始：${esc(row.app)}</small>` : ""
  }</td>
        <td>${fmtUsage(row.total_seconds)}</td>
        <td>${fmtUsage(row.year_seconds)}</td>
        <td>${fmtUsage(row.month_seconds)}</td>
        <td>${fmtUsage(row.week_seconds)}</td>
        <td>${Number(row.segments) || 0}</td>
        <td class="appmerge-exe" title="${esc(row.exe || "")}">${esc(fileName(row.exe) || "—")}</td>
      </tr>`;
}

export function renderAppUsage(rows) {
  const body = $("#appMergeBody");
  if (!body) return;
  const loading = $("#appMergeLoading");
  if (loading) loading.hidden = true;
  usageRows = Array.isArray(rows) ? rows : [];
  const toggle = $("#appMergeToggle");
  const count = $("#appMergeCount");
  if (!usageRows.length) {
    body.innerHTML = '<tr><td colspan="8" class="appmerge-empty">还没有记录到应用使用时间。</td></tr>';
    if (toggle) toggle.hidden = true;
    if (count) count.textContent = "";
    syncAppMergeSelection();
    return;
  }
  const expanded = isExpanded();
  const visible = expanded ? usageRows : usageRows.slice(0, PAGE_SIZE);
  body.innerHTML = visible.map(rowHtml).join("");
  applySelection();
  if (toggle) {
    toggle.hidden = usageRows.length <= PAGE_SIZE;
    toggle.textContent = expanded ? "收起" : "展开全部";
    toggle.setAttribute("aria-expanded", expanded ? "true" : "false");
  }
  if (count) {
    count.textContent =
      usageRows.length > PAGE_SIZE && !expanded
        ? `共 ${usageRows.length} 个应用，按总时长排序，显示前 ${PAGE_SIZE} 个`
        : `共 ${usageRows.length} 个应用`;
  }
  syncAppMergeSelection();
}

/** 展开 / 收起完整列表；勾选状态会保留，不会被清空。 */
export function toggleAppUsageExpanded() {
  setExpanded(!isExpanded());
  renderAppUsage(usageRows);
}

export async function loadAppUsage() {
  const loading = $("#appMergeLoading");
  if (loading) loading.hidden = false;
  try {
    const response = await fetch("/api/app-usage", {
      cache: "no-store",
      headers: { "X-Timenook": API_TOKEN },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    renderAppUsage(data.rows);
    state.appUsageLoaded = true;
  } catch (error) {
    if (loading) loading.hidden = true;
    showToast("应用时长加载失败，请稍后重试");
  }
}

async function refreshAfterMutation(target, removed) {
  selected.clear();
  if ($("#appMergeCustom")) $("#appMergeCustom").value = "";
  await loadAppUsage();
  await load({ silent: true });
  await loadCalendar(state.calendarYear);
  loadReview();
  showToast(
    removed === undefined
      ? `已合并到「${target}」`
      : `已删除 ${removed} 条记录`
  );
}

export async function mergeSelectedApps() {
  const checked = checkedApps();
  if (!checked.length) return;
  const target = ((($("#appMergeCustom")?.value || "").trim()) || $("#appMergeTarget")?.value || "").trim();
  if (!target) {
    showToast("请填写合并后的名称");
    return;
  }
  const sources = checked.filter((name) => name !== target);
  if (!sources.length) {
    showToast("合并名称与所选应用相同");
    return;
  }
  const ok = await askConfirm({
    title: "合并应用记录",
    message:
      sources.length === 1
        ? `将把「${labelOf(sources[0])}」的历史记录合并到「${labelOf(target)}」，操作前会自动备份数据库。`
        : `将把「${sources.map(labelOf).join("、")}」的历史记录合并到「${labelOf(target)}」，操作前会自动备份数据库。`,
    confirmText: "合并",
  });
  if (!ok) return;
  const button = $("#appMergeBtn");
  if (button) button.disabled = true;
  try {
    // 带上 app_id：两个不同应用会被真正并成一条统计，而不只是改名字。
    const targetRow = rowFor(target);
    const payload = {
      confirm: true,
      target,
      sources,
      target_app_id: targetRow?.app_id || "",
      source_app_ids: checked
        .map((name) => rowFor(name)?.app_id || "")
        .filter((id) => id && id !== (targetRow?.app_id || "")),
    };
    const result = await postJSON("/api/app-merge", payload);
    await refreshAfterMutation(target, undefined);
    showToast(`已合并 ${result.segments} 条记录到「${labelOf(target)}」`);  } catch (error) {
    showToast(error?.message ? `合并失败：${error.message}` : "合并失败，请稍后重试");
  } finally {
    if (button) button.disabled = false;
    syncAppMergeSelection();
  }
}

export async function deleteSelectedApps() {
  const checked = checkedApps();
  if (!checked.length) return;
  const total = checked.reduce((sum, name) => sum + (Number(rowFor(name)?.segments) || 0), 0);
  const ok = await askConfirm({
    title: "删除应用记录",
    message:
      checked.length === 1
        ? `将永久删除「${labelOf(checked[0])}」的全部 ${total} 条使用记录。操作前会自动备份数据库，界面内无法撤销。`
        : `将永久删除所选 ${checked.length} 个应用（${checked.map(labelOf).join("、")}）的全部 ${total} 条使用记录。操作前会自动备份数据库，界面内无法撤销。`,
    confirmText: "删除",
  });
  if (!ok) return;
  const button = $("#appMergeDelete");
  if (button) button.disabled = true;
  try {
    const result = await postJSON("/api/app-delete-records", {
      confirm: true,
      apps: checked,
      app_ids: checked.map((name) => rowFor(name)?.app_id || "").filter(Boolean),
    });
    await refreshAfterMutation(undefined, result.removed);
  } catch (error) {
    showToast(error?.message ? `删除失败：${error.message}` : "删除失败，请稍后重试");
  } finally {
    if (button) button.disabled = false;
    syncAppMergeSelection();
  }
}
