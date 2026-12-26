// 由 web/app.js 自动拆分（原行区间：7028-7085）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { $, $$ } from "./dom.js";

export let floatingFrame = 0;
export function scheduleFloatingScrollbar() {
  if (floatingFrame) return;
  floatingFrame = requestAnimationFrame(() => {
    floatingFrame = 0;
    updateFloatingScrollbar();
  });
}

export function updateFloatingScrollbar() {
  const bar = $("#floatingScrollbar");
  const thumb = $("#floatingScrollbarThumb");
  if (!bar || !thumb) return;
  const viewport = window.innerHeight;
  const total = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
  const maxScroll = total - viewport;
  const blocked = document.body.classList.contains("modal-open") || document.body.classList.contains("boot-lock");
  if (maxScroll <= 2 || blocked) {
    bar.classList.remove("visible");
    return;
  }
  const thumbHeight = Math.max(46, Math.round((viewport * viewport) / total));
  const maxTop = Math.max(0, viewport - thumbHeight);
  const top = Math.min(maxTop, Math.max(0, (window.scrollY / maxScroll) * maxTop));
  thumb.style.height = `${thumbHeight}px`;
  thumb.style.transform = `translateY(${top}px)`;
  bar.classList.add("visible");
}

export let navFrame = 0;
export function scheduleActiveNav() {
  if (navFrame) return;
  navFrame = requestAnimationFrame(() => {
    navFrame = 0;
    updateActiveNav();
  });
}

export function updateActiveNav() {
  const items = $$(".nav-item");
  const targets = items
    .map((item) => document.getElementById(item.dataset.nav))
    .filter(Boolean);
  if (!targets.length) return;
  const marker = window.innerHeight * 0.34;
  let activeId = targets[0].id;
  for (const section of targets) {
    if (section.getBoundingClientRect().top <= marker) activeId = section.id;
  }
  const atBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4;
  if (atBottom) activeId = targets[targets.length - 1].id;
  items.forEach((item) => {
    const active = item.dataset.nav === activeId;
    item.classList.toggle("active", active);
    if (active) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  });
}
