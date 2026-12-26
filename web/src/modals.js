// 由 web/app.js 自动拆分（原行区间：24-25,1108-1147）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { $, setText } from "./dom.js";

export let confirmResolve = null;
export let confirmFocus = null;

export function anyModalOpen() {
  return ["settingsModal", "editModal", "manualModal", "appDayModal", "renameModal", "identityModal", "privacyModal", "commandPalette"].some((id) => {
    const node = document.getElementById(id);
    return node && !node.hidden;
  });
}

export function finishConfirm(result) {
  const resolve = confirmResolve;
  if (!resolve) return;
  confirmResolve = null;
  const modal = $("#confirmModal");
  if (modal) modal.hidden = true;
  if (!anyModalOpen()) document.body.classList.remove("modal-open");
  const focus = confirmFocus;
  confirmFocus = null;
  resolve(Boolean(result));
  if (focus && focus.focus) focus.focus();
}

export function askConfirm(options = {}) {
  if (confirmResolve) finishConfirm(false);
  const title = options.title || "请确认";
  const message = options.message || "";
  const confirmText = options.confirmText || "确定";
  const cancelText = options.cancelText || "取消";
  const danger = options.danger !== false;
  return new Promise((resolve) => {
    confirmResolve = resolve;
    confirmFocus = document.activeElement;
    setText("confirmTitle", window.I18N?.translate?.(title) || title);
    setText("confirmMessage", window.I18N?.translate?.(message) || message);
    setText("confirmOk", window.I18N?.translate?.(confirmText) || confirmText);
    setText("confirmCancel", window.I18N?.translate?.(cancelText) || cancelText);
    $("#confirmOk").classList.toggle("danger-button", danger);
    $("#confirmModal").hidden = false;
    document.body.classList.add("modal-open");
    setTimeout(() => $("#confirmCancel").focus(), 20);
  });
}
