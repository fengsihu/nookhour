// 由 web/app.js 自动拆分（原行区间：7087-7269）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { $ } from "./dom.js";
import { state } from "./state.js";

// ---------------------------------------------------------------- chart expand
export function chartExpandText() {
  const lang = window.I18N?.current?.() || "zh";
  if (lang === "en") return { expand: "Expand chart", close: "Collapse chart", shortExpand: "Expand", shortClose: "Collapse" };
  if (lang === "ja") return { expand: "グラフを拡大", close: "グラフを閉じる", shortExpand: "拡大", shortClose: "閉じる" };
  return { expand: "放大图表", close: "收起图表", shortExpand: "放大", shortClose: "收起" };
}

export function ensureChartBackdrop() {
  let backdrop = $("#chartExpandBackdrop");
  if (!backdrop) {
    backdrop = document.createElement("div");
    backdrop.id = "chartExpandBackdrop";
    backdrop.className = "chart-expand-backdrop";
    backdrop.hidden = true;
    backdrop.addEventListener("click", closeExpandedChart);
    document.body.appendChild(backdrop);
  }
  return backdrop;
}

export function chartStageBounds() {
  const content = document.querySelector(".bottom-grid") || document.querySelector(".main");
  const topbar = document.querySelector(".topbar");
  if (!content) return { left: 24, right: 24, top: 24, bottom: 24, height: window.innerHeight - 48 };
  const rect = content.getBoundingClientRect();
  const top = Math.max(0, topbar?.getBoundingClientRect().bottom || 0);
  const bottom = window.innerHeight;
  return {
    left: Math.max(8, rect.left),
    right: Math.max(8, window.innerWidth - rect.right),
    top,
    bottom: 0,
    height: Math.max(80, bottom - top),
  };
}

export function applyChartStageBounds() {
  const bounds = chartStageBounds();
  const root = document.documentElement;
  root.style.setProperty("--chart-stage-left", `${bounds.left}px`);
  root.style.setProperty("--chart-stage-right", `${bounds.right}px`);
  root.style.setProperty("--chart-stage-top", `${bounds.top}px`);
  root.style.setProperty("--chart-stage-bottom", `${bounds.bottom}px`);
  root.style.setProperty("--chart-stage-height", `${bounds.height}px`);
}

export function centerExpandedCard() {
  const card = state.expandedChart;
  if (!card) return;
  const bounds = chartStageBounds();
  const height = card.offsetHeight;
  const top = bounds.top + Math.max(0, (bounds.height - height) / 2);
  document.documentElement.style.setProperty("--chart-card-top", `${top}px`);
}

export function installChartExpandButtons() {
  const targets = ["#timeline", "#insights", "#weekly", ".trend-card", ".candle-card", "#calendar"];
  targets.forEach((selector) => {
    const card = document.querySelector(selector);
    if (!card || card.querySelector("[data-chart-expand]")) return;
    card.classList.add("has-chart-expand");
    const head = card.querySelector(".card-head, .calendar-head, .review-head");
    if (!head) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "chart-expand";
    button.dataset.chartExpand = selector;
    const copy = chartExpandText();
    button.title = copy.expand;
    button.setAttribute("aria-label", copy.expand);
    button.setAttribute("aria-expanded", "false");
    button.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 3.5H3.5V7.5M12.5 3.5h4v4M16.5 12.5v4h-4M7.5 16.5h-4v-4"/></svg>';
    button.addEventListener("click", () => {
      if (state.expandedChart === card) closeExpandedChart();
      else openExpandedChart(card, button);
    });
    const children = [...head.children];
    const actions = document.createElement("div");
    actions.className = "chart-head-actions";
    children.slice(1).forEach((child) => actions.appendChild(child));
    actions.appendChild(button);
    head.appendChild(actions);
  });
}

export function chartMotionAllowed() {
  if (document.body.classList.contains("low-memory")) return false;
  return !window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
}

export function animateChartOpen(card, firstRect) {
  if (!chartMotionAllowed() || !card.animate || !firstRect) return;
  const lastRect = card.getBoundingClientRect();
  if (!lastRect.width || !lastRect.height) return;
  const scaleX = firstRect.width / lastRect.width;
  const scaleY = firstRect.height / lastRect.height;
  const dx = firstRect.left - lastRect.left;
  const dy = firstRect.top - lastRect.top;
  card.animate(
    [
      {
        transform: `translate(${dx}px, ${dy}px) scale(${scaleX}, ${scaleY})`,
        opacity: 0.72,
      },
      { transform: "none", opacity: 1 },
    ],
    { duration: 650, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
  );
}

export function animateChartClose(card, expandedRect) {
  if (!chartMotionAllowed() || !card.animate || !expandedRect || !expandedRect.width) return;
  const targetRect = card.getBoundingClientRect();
  if (!targetRect.width || !targetRect.height) return;
  const scaleX = expandedRect.width / targetRect.width;
  const scaleY = expandedRect.height / targetRect.height;
  const dx = expandedRect.left - targetRect.left;
  const dy = expandedRect.top - targetRect.top;
  card.animate(
    [
      { transform: `translate(${dx}px, ${dy}px) scale(${scaleX}, ${scaleY})`, opacity: 1 },
      { transform: "none", opacity: 0.72 },
    ],
    { duration: 600, easing: "cubic-bezier(0.4, 0, 0.2, 1)" }
  );
}

export function openExpandedChart(card, button) {
  if (state.expandedChart === card) return;
  closeExpandedChart();
  const firstRect = card.getBoundingClientRect();
  const placeholder = document.createElement("div");
  placeholder.className = "chart-expanded-placeholder";
  placeholder.style.height = `${firstRect.height}px`;
  placeholder.setAttribute("aria-hidden", "true");
  card.parentNode.insertBefore(placeholder, card.nextSibling);
  state.chartPlaceholder = placeholder;
  applyChartStageBounds();
  const backdrop = ensureChartBackdrop();
  state.expandedChart = card;
  card.classList.add("chart-card-expanded");
  document.body.classList.add("chart-expanded-open");
  backdrop.hidden = false;
  const copy = chartExpandText();
  const expandButton = card.querySelector("[data-chart-expand]");
  if (expandButton) {
    expandButton.setAttribute("aria-expanded", "true");
    expandButton.title = copy.close;
    expandButton.setAttribute("aria-label", copy.close);
  }
  if (button) button.blur();
  requestAnimationFrame(() => {
    window.dispatchEvent(new Event("resize"));
    centerExpandedCard();
    animateChartOpen(card, firstRect);
    setTimeout(centerExpandedCard, 160);
    card.focus?.({ preventScroll: true });
  });
}

export function closeExpandedChart() {
  const card = state.expandedChart;
  if (!card) return;
  const expandedRect = card.getBoundingClientRect();
  card.classList.remove("chart-card-expanded");
  const placeholder = state.chartPlaceholder;
  state.chartPlaceholder = null;
  if (placeholder) placeholder.remove();
  state.expandedChart = null;
  document.body.classList.remove("chart-expanded-open");
  const backdrop = $("#chartExpandBackdrop");
  if (backdrop) backdrop.hidden = true;
  const copy = chartExpandText();
  const button = card.querySelector("[data-chart-expand]");
  if (button) {
    button.setAttribute("aria-expanded", "false");
    button.title = copy.expand;
    button.setAttribute("aria-label", copy.expand);
  }
  animateChartClose(card, expandedRect);
  window.dispatchEvent(new Event("resize"));
}
