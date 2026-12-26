// 由 web/app.js 自动拆分（原行区间：5330-5351,5353-5482,5878-5936,5938-6054）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { describeError, load, postJSON, rememberUndo, setButtonBusy, undoLastEdit } from "./api.js";
import { loadCalendar } from "./calendar.js";
import { $, esc, fmtDayLong, fmtDuration, fmtRange, localISODate, pad, setText, showToast } from "./dom.js";
import { askConfirm } from "./modals.js";
import { renderLive, updateHeading, updateLiveChip } from "./render.js";
import { closeSettings } from "./settings.js";
import { params, state } from "./state.js";
import { applyTimelineDetailHighlight, applyWeekDetailHighlight } from "./timeline.js";

export async function clearAllData() {
  const confirmed = await askConfirm({
    title: "清除全部记录",
    message: "确定要删除全部使用记录吗？这会清空时间线、排行和日历数据，但会保留外观与隐私设置。此操作无法撤销。",
    confirmText: "清除记录",
  });
  if (!confirmed) return;
  const button = $("#clearDataBtn");
  setButtonBusy(button, true, "正在清除…");
  try {
    const result = await postJSON("/api/clear-data", { confirm: true });
    closeSettings({ force: true });
    state.expandedRanking = false;
    await load();
    await loadCalendar(state.calendarYear);
    showToast(`已清除全部记录（${result.removed} 段）`);
  } catch (error) {
    showToast(describeError(error, "清除失败，请稍后重试"));
  } finally {
    setButtonBusy(button, false);
  }
}

// ------------------------------------------------------------- data tools
export function fmtBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024 * 1024) return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
  if (n >= 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}

export function renderStorage(storage) {
  const node = $("#storageSummary");
  if (!node) return;
  if (!storage) {
    node.textContent = "自动备份正在准备…";
    return;
  }
  const last = storage.last_backup ? new Date(storage.last_backup * 1000).toLocaleString() : "尚未生成";
  const lastSaved = storage.last_saved_at ? new Date(storage.last_saved_at * 1000).toLocaleTimeString() : "—";
  const lang = window.I18N?.current?.() || "zh";
  const labels = lang === "en"
    ? { records: "Records", entries: "entries · database", backups: "Auto backups", copies: "copies", latest: "latest", schema: "schema v" }
    : lang === "ja"
    ? { records: "使用記録", entries: "件 · データベース", backups: "自動バックアップ", copies: "件", latest: "最新", schema: "スキーマ v" }
    : { records: "使用记录", entries: "段 · 数据库", backups: "自动备份", copies: "份", latest: "最近", schema: "结构 v" };
  node.innerHTML = `${labels.records} <b>${storage.segments}</b> ${labels.entries} <b>${fmtBytes(storage.db_bytes + storage.wal_bytes)}</b><br>${labels.backups} <b>${storage.backups}</b> ${labels.copies} / ${fmtBytes(storage.backup_bytes)} · ${labels.latest}：${esc(last)} · ${labels.schema}${storage.schema_version}`;

  setText("dataLastSaved", storage.last_saved_at ? `今天 ${lastSaved}` : "—");
  const dbOk = storage.db_ok !== false;
  setText("dataDbState", `${fmtBytes((storage.db_bytes || 0) + (storage.wal_bytes || 0))} · v${storage.schema_version} · ${dbOk ? "正常" : "异常"}`);
  setText("dataSegments", `${storage.segments} 段`);
  setText("dataBackupState", `${storage.backups} 份 / ${fmtBytes(storage.backup_bytes || 0)}`);
  setText("dataBackupLatest", last);
  const dbNode = $("#dataDbState");
  if (dbNode) dbNode.classList.toggle("bad", !dbOk);
  const backupNode = $("#dataBackupLatest");
  if (backupNode) backupNode.classList.toggle("warn", Boolean(storage.backup_stale));
  const badge = $("#dataHealthBadge");
  if (badge) {
    const bad = !dbOk;
    const warn = !bad && (storage.backup_stale || storage.backup_writable === false);
    badge.textContent = bad ? "需要检查" : warn ? "注意" : "正常";
    badge.classList.toggle("bad", bad);
    badge.classList.toggle("warn", warn);
  }
}

export function localInputValue(epoch) {
  const d = new Date(epoch * 1000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function findSegment(id) {
  return [...(state.data?.timeline || []), ...(state.data?.recent || [])].find((item) => String(item.id) === String(id));
}

export function openEditSegment(id) {
  const item = findSegment(id);
  if (!item) return;
  state.hoveredRecentId = null;
  state.hoveredRecentApp = null;
  state.hoveredRecentDate = null;
  applyTimelineDetailHighlight("");
  applyWeekDetailHighlight("", "");
  state.editingSegment = item;
  const app = item.kind === "active" ? item.app : "离开";
  setText("editMeta", `${fmtDayLong(localISODate(new Date(item.start * 1000)))} · ${fmtRange(item.start, item.end)} · ${fmtDuration(item.duration)}${app ? `\n${app}${item.title ? ` · ${item.title}` : ""}` : ""}`);
  $("#editMeta").style.whiteSpace = "pre-line";
  $("#splitAt").value = localInputValue((item.start + item.end) / 2);
  $("#editModal").hidden = false;
  document.body.classList.add("modal-open");
}

export function closeEditSegment() {
  $("#editModal").hidden = true;
  document.body.classList.remove("modal-open");
  state.editingSegment = null;
}

export async function editSegmentAction(action, extra = {}) {
  const item = state.editingSegment;
  if (!item) return;
  if (action === "delete") {
    const confirmed = await askConfirm({
      title: "删除这段记录",
      message: "确定删除这段记录吗？删除后仍可在操作历史中撤销（最近 10 步）。",
      confirmText: "删除",
    });
    if (!confirmed) return;
  }
  if (action === "merge") {
    const confirmed = await askConfirm({
      title: "合并记录",
      message: "合并后两段之间的间隔也会被算进当前应用，继续吗？合并后仍可撤销（最近 10 步）。",
      confirmText: "合并",
      danger: false,
    });
    if (!confirmed) return;
  }
  const payload = { id: item.id, action, ...extra };
  try {
    const result = await postJSON("/api/segment", payload);
    closeEditSegment();
    await load();
    await loadCalendar(state.calendarYear);
    const message = action === "split" ? "已拆分" : action === "merge" ? "已合并" : action === "away" ? "已改成离开" : "已删除";
    if (result.undo_token) {
      rememberUndo(result.undo_token);
      showToast(message, { actionLabel: "撤销", duration: 5000, onAction: undoLastEdit });
    } else {
      showToast(message);
    }
  } catch (error) {
    showToast(describeError(error, "编辑失败，请先刷新后重试"));
  }
}

export function openManualModal() {
  const end = Date.now() / 1000;
  $("#manualStart").value = localInputValue(end - 1800);
  $("#manualEnd").value = localInputValue(end);
  $("#manualApp").value = "";
  $("#manualNote").value = "";
  $("#manualModal").hidden = false;
  document.body.classList.add("modal-open");
}

export function closeManualModal() {
  $("#manualModal").hidden = true;
  document.body.classList.remove("modal-open");
}

export async function saveManualEntry() {
  const start = $("#manualStart").value;
  const end = $("#manualEnd").value;
  if (!start || !end) {
    showToast("请填写开始和结束时间");
    return;
  }
  const button = $("#manualSave");
  button.disabled = true;
  try {
    await postJSON("/api/manual", {
      start,
      end,
      app: $("#manualApp").value.trim() || "手动记录",
      note: $("#manualNote").value.trim(),
    });
    closeManualModal();
    await load();
    await loadCalendar(state.calendarYear);
    showToast("离线时间已补录");
  } catch (error) {
    showToast(error.message || "补录失败，请检查时间是否与已有记录重叠");
  } finally {
    button.disabled = false;
  }
}

export async function downloadBackup(kind, button = null) {
  const labels = {
    json: "完整备份 JSON",
    sqlite: "SQLite 数据库",
    csv: "CSV 表格",
  };
  const params = kind === "csv" ? `&period=${encodeURIComponent(state.period)}&day=${encodeURIComponent(state.selectedDay)}` : "";
  setButtonBusy(button, true, "正在准备…");
  let result = null;
  try {
    result = await postJSON(`/api/save-backup?kind=${kind}${params}`, { kind });
  } catch (error) {
    showToast(describeError(error, `保存${labels[kind]}失败，请稍后重试`));
    setButtonBusy(button, false);
    return;
  }
  setButtonBusy(button, false);
  if (result && result.ok) {
    showToast(`已保存${labels[kind]}到：${result.path}`);
    return;
  }
  if (result && result.canceled) return;
  if (result && result.fallback === false) {
    showToast(`保存${labels[kind]}失败，请稍后重试`);
    return;
  }
  // Only reach the browser download when the native dialog is unavailable.
  if (kind === "json") window.location.assign("/api/backup.json");
  else if (kind === "sqlite") window.location.assign("/api/backup.sqlite");
  else window.location.assign(`/api/export.csv?period=${encodeURIComponent(state.period)}&day=${encodeURIComponent(state.selectedDay)}`);
  showToast(`正在下载${labels[kind]}`);
}

export async function backupNow() {
  const button = $("#backupNowBtn");
  setButtonBusy(button, true, "正在备份…");
  try {
    const result = await postJSON("/api/backup-now", {});
    if (state.data) state.data.storage = result.storage;
    renderStorage(result.storage);
    showToast(`已创建备份：${result.path}`);
  } catch (error) {
    showToast(describeError(error, "备份失败，请稍后重试"));
  } finally {
    setButtonBusy(button, false);
  }
}

export async function openBackupFolder() {
  try {
    await postJSON("/api/open-backups", {});
    showToast("已打开备份文件夹");
  } catch (error) {
    showToast(describeError(error, "无法打开备份文件夹"));
  }
}

export async function mergeBackupFile(file) {
  if (!file) return;
  const button = $("#mergeBackupBtn");
  try {
    const doc = JSON.parse(await file.text());
    const confirmed = await askConfirm({
      title: "合并备份",
      message: "只会追加备份中尚不存在的记录，不会删除当前数据。继续吗？",
      confirmText: "合并",
    });
    if (!confirmed) return;
    setButtonBusy(button, true, "正在合并…");
    const result = await postJSON("/api/merge", { backup: doc });
    await load({ silent: true });
    await loadCalendar(state.calendarYear);
    showToast(`已合并 ${result.inserted ?? 0} 条记录`);
  } catch (error) {
    showToast(describeError(error, "合并失败：不是有效的时隅备份文件"));
  } finally {
    setButtonBusy(button, false);
    $("#mergeFileInput").value = "";
  }
}

export async function repairData() {
  const button = $("#repairDataBtn");
  const confirmed = await askConfirm({
    title: "检查并修复数据",
    message: "会检查数据库完整性、整理索引并回收空闲页。当前数据不会删除。",
    confirmText: "开始检查",
  });
  if (!confirmed) return;
  setButtonBusy(button, true, "检查中…");
  try {
    const result = await postJSON("/api/repair", {});
    showToast(result.ok ? "数据库检查通过，已完成整理" : `检查发现问题：${result.check || "未知"}`);
    await load({ silent: true });
  } catch (error) {
    showToast(describeError(error, "数据修复失败"));
  } finally {
    setButtonBusy(button, false);
  }
}

export async function restoreBackupFile(file) {
  if (!file) return;
  const restoreButton = $("#restoreBtn");
  let busy = false;
  try {
    const text = await file.text();
    const doc = JSON.parse(text);
    const confirmed = await askConfirm({
      title: "恢复备份",
      message: "恢复备份会覆盖当前全部使用记录和设置。确定继续吗？当前数据会先自动备份。",
      confirmText: "恢复",
    });
    if (!confirmed) return;
    busy = true;
    setButtonBusy(restoreButton, true, "正在恢复…");
    const result = await postJSON("/api/restore", { confirm: true, backup: doc });
    closeSettings({ force: true });
    await load();
    await loadCalendar(state.calendarYear);
    showToast(`已恢复 ${result.imported} 段记录`);
  } catch (error) {
    showToast(describeError(error, "恢复失败：不是有效的时隅备份文件"));
  } finally {
    if (busy) setButtonBusy(restoreButton, false);
    $("#restoreFileInput").value = "";
  }
}

export async function quitApp() {
  const confirmed = await askConfirm({
    title: "退出时隅",
    message: "确定要退出时隅吗？退出后会停止记录，但已经保存的数据不会丢失。",
    confirmText: "退出程序",
  });
  if (!confirmed) return;
  try {
    await postJSON("/api/quit", {});
  } catch (error) {
    // The server may close the socket before the response is readable.
  }
  state.dead = true;
  clearInterval(state.timer);
  closeSettings({ force: true });
  updateHeading();
  renderLive({ status: "paused" });
  updateLiveChip({ status: "paused" });
  $("#errorBanner").hidden = true;
  showToast("时隅已退出，可以关闭这个页面了");
}
