// 由 web/app.js 自动拆分（原行区间：4226-4497,5589-5659）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { load, postJSON } from "./api.js";
import { $, showToast } from "./dom.js";
import { anyModalOpen } from "./modals.js";
import { API_TOKEN, state } from "./state.js";

export const DIAG_DECISION_LABELS = {
  active: { zh: "记录中", en: "Active", ja: "記録中" },
  idle: { zh: "空闲/系统", en: "Idle/system", ja: "アイドル/システム" },
  grace: { zh: "前台切换过渡", en: "Grace period", ja: "切り替え猶予" },
  paused: { zh: "已暂停", en: "Paused", ja: "一時停止" },
  gap: { zh: "采样中断", en: "Sampling gap", ja: "サンプリング中断" },
};
export const DIAG_REASON_LABELS = {
  active_ok: { zh: "前台窗口有效", en: "Foreground window valid", ja: "前面ウィンドウ有効" },
  title_masked: { zh: "标题已隐藏", en: "Title masked", ja: "タイトル非表示" },
  foreground_grace: { zh: "短暂无前台窗口，暂续", en: "Temporary no foreground", ja: "一時的に前面なし" },
  idle_no_foreground: { zh: "没有前台窗口", en: "No foreground window", ja: "前面ウィンドウなし" },
  idle_input: { zh: "鼠标键盘长时间无输入", en: "No input for a while", ja: "一定時間入力なし" },
  secure_desktop: { zh: "安全桌面（UAC/锁屏）", en: "Secure desktop", ja: "セキュアデスクトップ" },
  ignored_process: { zh: "系统界面，已忽略", en: "System UI ignored", ja: "システムUIを無視" },
  private_app: { zh: "已排除的私密应用", en: "Private app excluded", ja: "除外アプリ" },
  sensitive_title: { zh: "敏感标题，已忽略", en: "Sensitive title ignored", ja: "機密タイトルを無視" },
  paused: { zh: "记录已暂停", en: "Recording paused", ja: "記録一時停止" },
  sampling_gap: { zh: "采样中断（休眠/卡顿）", en: "Sampling gap", ja: "サンプリング中断" },
};
export const DIAG_DESKTOP_LABELS = {
  default: { zh: "默认桌面", en: "Default desktop", ja: "通常デスクトップ" },
  winlogon: { zh: "安全桌面", en: "Secure desktop", ja: "セキュアデスクトップ" },
  unknown: { zh: "未知", en: "Unknown", ja: "不明" },
};

export function diagnosticLanguage() {
  const language = state.data?.settings?.language || (window.I18N && I18N.current()) || "zh";
  return ["zh", "en", "ja"].includes(language) ? language : "zh";
}

export function diagnosticLabel(table, key, fallback = "") {
  const language = diagnosticLanguage();
  const entry = table[key];
  return entry ? entry[language] || entry.zh : fallback || key || "—";
}

export function escapeDiagnostic(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[character]));
}

export function diagnosticClock(timestamp) {
  const number = Number(timestamp);
  if (!Number.isFinite(number) || number <= 0) return "—";
  return new Date(number * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function diagnosticDesktop(value) {
  return diagnosticLabel(DIAG_DESKTOP_LABELS, String(value || "unknown").toLowerCase(), String(value || ""));
}

export function renderDiagnostics(data) {
  const currentBox = $("#diagnosticsCurrent");
  const listBox = $("#diagnosticsList");
  if (!currentBox || !listBox) return;
  const current = data?.current;
  const enabled = data?.enabled !== false;
  if (!enabled) {
    currentBox.innerHTML = '<span class="diagnostics-empty">诊断记录已关闭</span>';
    listBox.innerHTML = "";
    return;
  }
  if (!current) {
    currentBox.innerHTML = '<span class="diagnostics-empty">还没有采样记录，稍等几秒再刷新</span>';
    listBox.innerHTML = "";
    return;
  }
  const decision = String(current.decision || "idle");
  const statusClass = decision === "active" ? "" : decision === "grace" ? "warn" : "bad";
  const resolution = current.resolution || {};
  const resolutionText = resolution.resolved
    ? `UWP 解析：${resolution.frame_exe || "ApplicationFrameHost"} → ${current.exe || "—"}（${resolution.child_class || "CoreWindow"}）`
    : "普通 Win32 窗口，无需 UWP 解析";
  currentBox.innerHTML = `
    <div class="diagnostics-current-head">
      <strong>${escapeDiagnostic(current.app || "当前没有记录应用")}</strong>
      <span class="diagnostics-badge ${statusClass}">${escapeDiagnostic(diagnosticLabel(DIAG_DECISION_LABELS, decision, decision))}</span>
    </div>
    <div class="diagnostics-grid">
      <div><span>前台窗口</span><b title="${escapeDiagnostic(current.title || "")}">${escapeDiagnostic(current.title || "—")}</b></div>
      <div><span>进程</span><b title="${escapeDiagnostic(current.exe || "")}">${escapeDiagnostic(current.exe || "—")}</b></div>
      <div><span>发布者 / 签名</span><b title="${escapeDiagnostic(current.identity_evidence?.publisher || "")}">${escapeDiagnostic(current.identity_evidence?.publisher || "—")} · ${escapeDiagnostic(current.identity_evidence?.signature || "—")}</b></div>
      <div><span>签名主体</span><b title="${escapeDiagnostic(current.identity_evidence?.signer || "")}">${escapeDiagnostic(current.identity_evidence?.signer || "—")}</b></div>
      <div><span>识别来源</span><b>${escapeDiagnostic(current.identity_source || "—")} / ${escapeDiagnostic(current.identity_confidence ?? 0)}</b></div>
      <div><span>PID / HWND</span><b>${escapeDiagnostic(current.pid || "—")} / ${escapeDiagnostic(current.hwnd || "—")}</b></div>
      <div><span>判定原因</span><b>${escapeDiagnostic(diagnosticLabel(DIAG_REASON_LABELS, current.reason_code, current.reason_code || "—"))}</b></div>
      <div><span>输入桌面</span><b>${escapeDiagnostic(diagnosticDesktop(current.desktop))}</b></div>
      <div><span>会话 / 缩放</span><b>${current.remote_session ? "远程" : "本地"} · ${escapeDiagnostic(current.dpi || 96)} DPI</b></div>
      <div><span>权限 / 全屏</span><b>${current.elevated === true ? "管理员" : current.elevated === false ? "普通" : "未知"} · ${current.fullscreen ? "全屏" : "窗口"}</b></div>
      <div><span>空闲</span><b>${escapeDiagnostic(Math.round(Number(current.idle) || 0))} 秒</b></div>
      <div><span>最近采样</span><b>${escapeDiagnostic(diagnosticClock(current.ts))}</b></div>
      <div><span>诊断记录</span><b>${escapeDiagnostic(data.stats?.files ?? 0)} 个文件 · ${escapeDiagnostic(data.stats?.memory_samples ?? 0)} 条内存</b></div>
    </div>
    <div class="diagnostics-resolution">${escapeDiagnostic(resolutionText)}</div>
    <div class="diagnostics-identity-actions"><button class="setting-tool compact" id="diagnosticsIdentityFix" type="button">纠正识别</button></div>`;
  $("#diagnosticsIdentityFix")?.addEventListener("click", () => openIdentityCorrection(current));
  const samples = Array.isArray(data.samples) ? data.samples : [];
  if (!samples.length) {
    listBox.innerHTML = '<span class="diagnostics-empty">这个时间范围内没有采样</span>';
    return;
  }
  const rows = samples.slice(0, 120).map((row) => {
    const rowDecision = String(row.decision || "idle");
    return `<div class="diagnostics-row">
      <span>${escapeDiagnostic(diagnosticClock(row.ts))}</span>
      <span class="decision ${escapeDiagnostic(rowDecision)}">${escapeDiagnostic(diagnosticLabel(DIAG_DECISION_LABELS, rowDecision, rowDecision))}</span>
      <b title="${escapeDiagnostic(row.app || row.exe || "")}">${escapeDiagnostic(row.app || row.exe || "—")}</b>
      <span title="${escapeDiagnostic(row.reason_code || "")}">${escapeDiagnostic(diagnosticLabel(DIAG_REASON_LABELS, row.reason_code, row.reason_code || "—"))}</span>
      <span>${escapeDiagnostic(diagnosticDesktop(row.desktop))}</span>
      <span>${escapeDiagnostic(Math.round(Number(row.idle) || 0))}s</span>
    </div>`;
  }).join("");
  listBox.innerHTML = `<div class="diagnostics-row diagnostics-row-head">
    <span>时间</span><span>判定</span><span>应用</span><span>原因</span><span>桌面</span><span>空闲</span>
  </div>${rows}`;
}

export async function loadIdentityMappings() {
  const box = $("#identityMappings");
  if (!box) return;
  try {
    const response = await fetch("/api/app-identity", {
      cache: "no-store",
      headers: { "X-Timenook": API_TOKEN },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    renderIdentityMappings(Array.isArray(data.mappings) ? data.mappings : []);
  } catch (error) {
    box.innerHTML = '<span class="diagnostics-empty">纠正记录加载失败</span>';
  }
}

export function renderIdentityMappings(mappings) {
  const box = $("#identityMappings");
  if (!box) return;
  if (!mappings.length) {
    box.innerHTML = '<span class="diagnostics-empty">还没有纠正记录</span>';
    return;
  }
  box.innerHTML = mappings.map((mapping) => `
    <div class="identity-mapping-row">
      <div><b>${escapeDiagnostic(mapping.display_name || mapping.app_id || "—")}</b><span>${escapeDiagnostic(mapping.kind || "")} · ${escapeDiagnostic(mapping.value || "")}</span></div>
      <button class="setting-tool compact" type="button" data-identity-remove data-kind="${escapeDiagnostic(mapping.kind || "")}" data-value="${escapeDiagnostic(mapping.value || "")}">删除</button>
    </div>`).join("");
}

export async function exportIdentityMappings() {
  try {
    const response = await fetch("/api/app-identity/export", {
      cache: "no-store",
      headers: { "X-Timenook": API_TOKEN },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const blob = await response.blob();
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "nookhour-app-identity.json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    showToast("纠正记录已导出");
  } catch (error) {
    showToast("导出纠正记录失败");
  }
}

export async function removeIdentityMapping(kind, value) {
  if (!kind || !value) return;
  try {
    await postJSON("/api/app-identity", { action: "remove", kind, value });
    state.appUsageLoaded = false;
    await loadIdentityMappings();
    showToast("已删除纠正记录");
  } catch (error) {
    showToast("删除纠正记录失败");
  }
}

export async function loadDiagnostics() {
  if (state.settingsTab !== "diagnostics") return;
  try {
    const response = await fetch(`/api/diagnostics?range=${state.diagnosticsRange}&limit=120`, {
      cache: "no-store",
      headers: { "X-Timenook": API_TOKEN },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    state.diagnosticsData = data;
    renderDiagnostics(data);
  } catch (error) {
    state.diagnosticsData = null;
    renderDiagnostics({ current: null, enabled: true, samples: [] });
  }
}

export function stopDiagnosticsPolling() {
  if (state.diagnosticsTimer) {
    clearInterval(state.diagnosticsTimer);
    state.diagnosticsTimer = null;
  }
}

export function syncDiagnosticsPolling() {
  const open = state.modalOpen && !$("#settingsModal")?.hidden && state.settingsTab === "diagnostics";
  if (!open) {
    stopDiagnosticsPolling();
    return;
  }
  loadDiagnostics();
  if (!state.diagnosticsTimer) {
    state.diagnosticsTimer = setInterval(loadDiagnostics, 2000);
  }
}

export function diagnosticReportText() {
  const data = state.diagnosticsData;
  if (!data?.current) return "时隅诊断报告\n\n当前没有诊断数据。";
  const current = data.current;
  const lines = [
    "时隅诊断报告",
    `生成时间：${new Date().toLocaleString()}`,
    `当前判定：${diagnosticLabel(DIAG_DECISION_LABELS, current.decision, current.decision)}`,
    `原因：${diagnosticLabel(DIAG_REASON_LABELS, current.reason_code, current.reason_code)}`,
    `应用：${current.app || "—"}`,
    `进程：${current.exe || "—"}`,
    `窗口标题：${current.title || "—"}`,
    `PID/HWND：${current.pid || "—"} / ${current.hwnd || "—"}`,
    `输入桌面：${diagnosticDesktop(current.desktop)}`,
    `空闲：${Math.round(Number(current.idle) || 0)} 秒`,
    `最近采样：${diagnosticClock(current.ts)}`,
    `UWP 解析：${current.resolution?.resolved ? "是" : "否"}`,
    "",
    "最近采样：",
    ...(data.samples || []).slice(0, 60).map((row) => `${diagnosticClock(row.ts)}  ${diagnosticLabel(DIAG_DECISION_LABELS, row.decision, row.decision)}  ${row.app || "—"}  ${diagnosticLabel(DIAG_REASON_LABELS, row.reason_code, row.reason_code)}`),
  ];
  return lines.join("\n");
}

export async function copyDiagnosticReport() {
  const text = diagnosticReportText();
  try {
    await navigator.clipboard.writeText(text);
    showToast("诊断报告已复制");
  } catch (error) {
    showToast("复制失败，请检查剪贴板权限");
  }
}

export async function exportDiagnostics() {
  try {
    const response = await fetch("/api/diagnostics/export", { headers: { "X-Timenook": API_TOKEN } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const blob = await response.blob();
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `nookhour-diagnostics-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.zip`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
    showToast("诊断包已导出");
  } catch (error) {
    showToast("导出诊断包失败");
  }
}

export function openIdentityCorrection(current) {
  const evidence = current?.identity_evidence || {};
  const fileName = (value) => String(value || "").split(/[\\/]/).pop();
  const options = {
    exe: fileName(current?.exe) || evidence.exe || "",
    parent_exe: fileName(current?.resolution?.frame_exe) || evidence.parent_exe || "",
    window_class: evidence.window_class || current?.resolution?.child_class || "",
  };
  if (!options.exe && !options.parent_exe && !options.window_class) {
    showToast("当前没有可绑定的进程信息");
    return;
  }
  state.identityTarget = { options };
  $("#identityProcess").textContent = `当前进程：${current?.exe || "—"}`;
  $("#identityName").value = String(current?.app || "未知应用");
  $("#identityKind").value = "exe";
  $("#identityValue").value = options.exe || options.parent_exe || options.window_class;
  $("#identityModal").hidden = false;
  document.body.classList.add("modal-open");
  requestAnimationFrame(() => $("#identityName").focus());
}

export function closeIdentityCorrection() {
  const modal = $("#identityModal");
  if (modal) modal.hidden = true;
  state.identityTarget = null;
  if (!anyModalOpen()) document.body.classList.remove("modal-open");
}

export function syncIdentityValue() {
  const target = state.identityTarget;
  if (!target) return;
  const kind = $("#identityKind").value;
  $("#identityValue").value = target.options[kind] || "";
}

export async function saveIdentityCorrection() {
  const target = state.identityTarget;
  if (!target) return;
  const display = $("#identityName").value.trim().slice(0, 60);
  const kind = $("#identityKind").value;
  const value = $("#identityValue").value.trim().slice(0, 240);
  if (!display) {
    showToast("请填写应用名称");
    return;
  }
  if (!value) {
    showToast("请填写匹配值");
    return;
  }
  const button = $("#identitySave");
  button.disabled = true;
  try {
    const slug = value.toLocaleLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.+|\.+$/g, "");
    await postJSON("/api/app-identity", {
      kind,
      value,
      app_id: `user.${slug || "app"}`,
      display_name: display,
    });
    closeIdentityCorrection();
    state.appUsageLoaded = false;
    await load({ silent: true });
    await loadIdentityMappings();
    showToast(`已记住「${display}」`);
  } catch (error) {
    console.error("identity correction failed", error);
    showToast("应用识别保存失败");
  } finally {
    button.disabled = false;
  }
}
