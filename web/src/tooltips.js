// 由 web/app.js 自动拆分（原行区间：6056-6100）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { $, pad } from "./dom.js";

// ---------------------------------------------------------------- tooltips
export let tipNode = null;
export function showTooltip(el, event) {
  const tip = $("#tooltip");
  tip.innerHTML = "";
  const head = document.createElement("div");
  head.className = "tip-head";
  const square = document.createElement("i");
  square.className = "tip-square";
  square.style.setProperty("--tip-color", el.dataset.tipColor || "var(--lime)");
  const title = document.createElement("span");
  title.textContent = el.dataset.tipTitle || "";
  head.append(square, title);
  const meta = document.createElement("div");
  meta.className = "tip-time";
  meta.textContent = el.dataset.tipMeta || "";
  tip.append(head, meta);
  if (el.dataset.tipDetail) {
    const detail = document.createElement("div");
    detail.className = "tip-title";
    detail.textContent = el.dataset.tipDetail;
    tip.appendChild(detail);
  }
  tip.hidden = false;
  tipNode = el;
  positionTooltip(event);
}

export function positionTooltip(event) {
  const tip = $("#tooltip");
  if (tip.hidden) return;
  const pad = 12;
  const rect = tip.getBoundingClientRect();
  let x = (event.clientX || 0) + 14;
  let y = (event.clientY || 0) + 16;
  if (x + rect.width > window.innerWidth - pad) x = (event.clientX || 0) - rect.width - 12;
  if (y + rect.height > window.innerHeight - pad) y = (event.clientY || 0) - rect.height - 12;
  tip.style.left = `${Math.max(pad, x)}px`;
  tip.style.top = `${Math.max(pad, y)}px`;
}

export function hideTooltip() {
  $("#tooltip").hidden = true;
  tipNode = null;
}
