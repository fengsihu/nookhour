// 由 web/app.js 自动拆分（原行区间：4982-5072,5273-5318）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { load, postJSON } from "./api.js";
import { $, esc, setText, showToast } from "./dom.js";
import { state } from "./state.js";

// ---------------------------------------------------------------- privacy
export const PRIVATE_APP_SUGGESTIONS = [
  { app: "KeePassXC", exe: "KeePassXC.exe" },
  { app: "KeePass", exe: "KeePass.exe" },
  { app: "Bitwarden", exe: "Bitwarden.exe" },
  { app: "1Password", exe: "1Password.exe" },
  { app: "LastPass", exe: "LastPass.exe" },
  { app: "Dashlane", exe: "Dashlane.exe" },
];

export function baseProcess(exe) {
  return String(exe || "").split(/[\\/]/).pop() || "";
}

export function privacyRules() {
  const settings = state.data?.settings || {};
  return {
    ignored_apps: Array.isArray(settings.ignored_apps) ? settings.ignored_apps : [],
    title_keywords: Array.isArray(settings.title_keywords) ? settings.title_keywords : [],
    title_filter_mode: settings.title_filter_mode === "ignore" ? "ignore" : "mask",
  };
}

export function updatePrivacyDatalist(catalog) {
  const datalist = $("#appSuggestions");
  if (!datalist) return;
  const seen = new Set();
  const entries = [...(catalog || []), ...PRIVATE_APP_SUGGESTIONS];
  datalist.innerHTML = "";
  for (const entry of entries) {
    const process = baseProcess(entry.exe) || entry.exe || entry.app;
    if (!process || seen.has(process.toLowerCase())) continue;
    seen.add(process.toLowerCase());
    const option = document.createElement("option");
    option.value = process;
    option.label = entry.app || process;
    datalist.appendChild(option);
  }
}

export function renderPrivacyUI() {
  if (!$("#excludeChips")) return;
  const rules = privacyRules();
  const exclude = $("#excludeChips");
  exclude.innerHTML = rules.ignored_apps.length
    ? rules.ignored_apps.map((name, index) => `<span class="chip"><span>${esc(name)}</span><button type="button" data-privacy-list="apps" data-index="${index}" aria-label="移除 ${esc(name)}">×</button></span>`).join("")
    : '<span class="chip-empty">还没有排除的应用</span>';
  const keywords = $("#keywordChips");
  keywords.innerHTML = rules.title_keywords.length
    ? rules.title_keywords.map((word, index) => `<span class="chip"><span>${esc(word)}</span><button type="button" data-privacy-list="keywords" data-index="${index}" aria-label="移除 ${esc(word)}">×</button></span>`).join("")
    : '<span class="chip-empty">还没有设置敏感关键词</span>';
  const mode = $("#titleFilterMode");
  if (mode) mode.value = rules.title_filter_mode;
}

export async function savePrivacySettings(nextRules) {
  try {
    const result = await postJSON("/api/settings", nextRules);
    if (state.data) state.data.settings = result.settings;
    renderPrivacyUI();
    showToast("隐私设置已生效");
  } catch (error) {
    showToast("隐私设置保存失败");
  }
}

export async function addPrivacyEntry(kind) {
  const rules = privacyRules();
  if (kind === "apps") {
    let value = $("#excludeInput").value.trim();
    if (!value) return;
    const catalog = [...(state.data?.app_catalog || []), ...PRIVATE_APP_SUGGESTIONS];
    const match = catalog.find((entry) => {
      const proc = baseProcess(entry.exe) || entry.exe;
      return value === entry.exe || value === proc || value.toLowerCase() === String(entry.app).toLowerCase() || value.toLowerCase() === String(proc).toLowerCase();
    });
    if (match) value = baseProcess(match.exe) || match.exe;
    if (!rules.ignored_apps.some((item) => item.toLowerCase() === value.toLowerCase())) {
      rules.ignored_apps.push(value);
    }
    $("#excludeInput").value = "";
  } else {
    const value = $("#keywordInput").value.trim();
    if (!value) return;
    if (!rules.title_keywords.some((item) => item.toLowerCase() === value.toLowerCase())) {
      rules.title_keywords.push(value);
    }
    $("#keywordInput").value = "";
  }
  await savePrivacySettings(rules);
}

export function showPrivacyWelcomeIfNeeded(settings) {
  if (!settings || settings.privacy_onboarded !== false) return;
  if (state.privacyShown) return;
  state.privacyShown = true;
  state.privacyReference = false;
  setText("privacyAccept", "我知道了，开始使用");
  const modal = $("#privacyModal");
  if (!modal) return;
  modal.hidden = false;
  document.body.classList.add("modal-open");
}

export function openPrivacyNotice() {
  state.privacyReference = true;
  setText("privacyAccept", "关闭");
  const modal = $("#privacyModal");
  if (!modal) return;
  modal.hidden = false;
  document.body.classList.add("modal-open");
  setTimeout(() => $("#privacyAccept").focus(), 20);
}

export function closePrivacyNotice() {
  const modal = $("#privacyModal");
  if (modal) modal.hidden = true;
  state.privacyReference = false;
  if (!state.modalOpen) document.body.classList.remove("modal-open");
}

export async function acceptPrivacy() {
  if (state.privacyReference) {
    closePrivacyNotice();
    return;
  }
  const modal = $("#privacyModal");
  try {
    await postJSON("/api/privacy/accept", {});
    if (state.data) state.data.settings.privacy_onboarded = true;
    modal.hidden = true;
    if (!state.modalOpen) document.body.classList.remove("modal-open");
    await load({ silent: true });
    showToast("隐私说明已确认，开始记录");
  } catch (error) {
    showToast("确认失败，请稍后再试");
  }
}
