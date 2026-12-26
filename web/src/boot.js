// 由 web/app.js 自动拆分（原行区间：1158-1527）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { load } from "./api.js";
import { loadCalendar } from "./calendar.js";
import { $, $$, setText } from "./dom.js";
import { loadReview } from "./review.js";
import { LOW_MEMORY_START, params, state } from "./state.js";
import { BOOT_QUOTES } from "./texts.js";

// ------------------------------------------------------------ boot sequence
export const MOTION_QUERY = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;

export function motionAllowed(kind) {
  if (LOW_MEMORY_START || state.data?.settings?.low_memory_mode) return false;
  const settings = state.data?.settings || {};
  const followSystem = settings.motion_follow_system !== false;
  if (followSystem && MOTION_QUERY?.matches) return false;
  if (kind === "entrance" && settings.motion_entrance === false) return false;
  if (kind === "boot" && settings.motion_boot === false) return false;
  if (kind === "charts" && settings.motion_charts === false) return false;
  return true;
}

export function applyMotionPreferences() {
  const settings = state.data?.settings || {};
  const systemReduce = Boolean(settings.motion_follow_system !== false && MOTION_QUERY?.matches);
  document.body.classList.toggle("motion-reduced", systemReduce);
  document.body.classList.toggle("motion-no-entrance", systemReduce || settings.motion_entrance === false);
  document.body.classList.toggle("motion-no-boot", systemReduce || settings.motion_boot === false);
  document.body.classList.toggle("motion-no-charts", systemReduce || settings.motion_charts === false);
}

export function applyLowMemoryMode(enabled) {
  document.body.classList.toggle("low-memory", LOW_MEMORY_START || Boolean(enabled));
}

export function applyNightPanelTone(value) {
  const parsed = Number(value);
  const tone = Number.isFinite(parsed) ? Math.max(0, Math.min(100, Math.round(parsed))) : 50;
  const panel = 22 + Math.round(tone * 0.32);
  const soft = Math.min(84, panel + 16);
  const deep = Math.max(12, panel - 10);
  const track = Math.min(76, panel + 10);
  const alpha = Math.pow(tone / 100, 0.6);
  const root = document.documentElement;
  root.style.setProperty("--night-panel-rgb", `${panel}, ${panel}, ${panel}`);
  root.style.setProperty("--night-panel-soft-rgb", `${soft}, ${soft}, ${soft}`);
  root.style.setProperty("--night-panel-deep-rgb", `${deep}, ${deep}, ${deep}`);
  root.style.setProperty("--night-panel-track-rgb", `${track}, ${track}, ${track}`);
  root.style.setProperty("--night-panel-alpha", alpha.toFixed(3));
  document.body.classList.toggle("night-panel-clear", tone === 0);
  const output = $("#nightPanelToneValue");
  if (output) output.textContent = String(tone);
}

export let entranceTimer = null;

export function playEntrance() {
  const body = document.body;
  clearTimeout(entranceTimer);
  body.classList.remove("ui-enter");
  if (!motionAllowed("entrance")) {
    body.classList.remove("ui-booting");
    return;
  }
  const side = $$(".sidebar .brand, .side-nav .nav-item, .sidebar .side-rule, .sidebar .sidebar-foot");
  const main = $$(".main .hero-card, .main .now-card, .main .card");
  side.forEach((node, index) => node.style.setProperty("--enter-i", index));
  main.forEach((node, index) => node.style.setProperty("--enter-i", index));
  // Restart the CSS animations even when the boot screen is replayed.
  void body.offsetWidth;
  body.classList.add("ui-enter");
  body.classList.remove("ui-booting");
  entranceTimer = setTimeout(() => body.classList.remove("ui-enter"), 2800);
}
window.playEntrance = playEntrance;

export async function finishBootSequence() {
  const screen = $("#bootScreen");
  if (!screen || !screen.classList.contains("is-visible")) {
    document.body.classList.remove("ui-booting");
    return;
  }
  if (screen.dataset.finishing === "1") return;
  screen.dataset.finishing = "1";
  clearTimeout(state.bootTimer);
  clearTimeout(state.bootPreludeTimer);
  document.documentElement.classList.remove("boot-pending");
  screen.classList.remove("boot-pre");
  clearHgTypewriter();
  const video = $("#bootCustomVideo");
  if (video) video.pause();
  if (!state.initialDataLoaded) {
    state.initialDataLoaded = true;
    try {
      await load();
    } catch (error) {
      // The boot screen still has to leave even if the first fetch fails.
    }
  }
  screen.classList.add("is-leaving");
  // Start the UI entrance at the same time as the fade-out. Waiting for the
  // fade made the dashboard pop in and then animate again.
  playEntrance();
  state.bootClearTimer = setTimeout(() => {
    screen.classList.remove("is-visible", "is-leaving");
    document.body.classList.remove("boot-lock", "ui-booting");
    screen.dataset.finishing = "0";
    // Drop the heavy SVG/CSS boot tree after it is hidden. It is restored
    // from this template only when the user replays the preview.
    if (state.bootTemplate) screen.innerHTML = "";
    const secondary = () => {
      loadReview();
      loadCalendar(state.calendarYear);
    };
    if (window.requestIdleCallback) {
      window.requestIdleCallback(secondary, { timeout: 1800 });
    } else {
      setTimeout(secondary, 220);
    }
  }, 620);
}

export function setBootQuote() {
  const lang = window.I18N?.current?.() === "en" ? "en" : window.I18N?.current?.() === "ja" ? "ja" : "zh";
  const pool = BOOT_QUOTES[lang] || BOOT_QUOTES.zh;
  if (!pool.length) return;
  let index = Math.floor(Math.random() * pool.length);
  if (pool.length > 1 && index === state.bootQuoteIndex) index = (index + 1) % pool.length;
  state.bootQuoteIndex = index;
  const quote = pool[index];
  setText("bootQuoteText", quote.text);
  setText("bootQuoteAuthor", `— ${quote.author}`);
}

export function clearHgTypewriter() {
  if (state.hgTypeTimers) {
    state.hgTypeTimers.forEach((timer) => clearTimeout(timer));
  }
  state.hgTypeTimers = [];
  if (state.hgTypeStart) {
    clearTimeout(state.hgTypeStart);
    state.hgTypeStart = null;
  }
  $$("#hgTerminal .hg-terminal-line").forEach((line) => line.classList.remove("is-active"));
}

export function startHgTypewriter() {
  const box = $("#hgTerminal");
  if (!box) return;
  const lines = [...box.querySelectorAll(".hg-terminal-line")];
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  state.hgTypeTimers = [];
  let at = 0;
  lines.forEach((line) => {
    const span = line.querySelector("span");
    const text = line.dataset.text || "";
    if (span) span.textContent = "";
    line.classList.remove("is-active", "is-done");
    if (reduced) {
      if (span) span.textContent = text;
      line.classList.add("is-done");
      return;
    }
    const start = at;
    state.hgTypeTimers.push(setTimeout(() => line.classList.add("is-active"), start));
    [...text].forEach((char, index) => {
      state.hgTypeTimers.push(setTimeout(() => {
        if (span) span.textContent += char;
      }, start + index * 9));
    });
    const end = start + text.length * 9;
    state.hgTypeTimers.push(setTimeout(() => {
      line.classList.remove("is-active");
      line.classList.add("is-done");
    }, end + 40));
    at = end + 60;
  });
}

export function bootStylePref(override) {
  const valid = ["classic", "hypergryph", "custom"];
  if (valid.includes(override)) return override;
  const url = params.get("boot_style");
  if (valid.includes(url)) return url;
  try {
    const saved = localStorage.getItem("timenook.boot_style");
    return valid.includes(saved) ? saved : "classic";
  } catch (error) {
    return "classic";
  }
}

export function customBootInfo() {
  const media = state.data?.boot_media;
  if (media && media.url) return media;
  if (params.get("boot_media") === "1") {
    const version = params.get("boot_media_ver") || "";
    return {
      url: `/api/boot-media${version ? `?v=${version}` : ""}`,
      kind: params.get("boot_kind") === "video" ? "video" : "image",
      name: "",
    };
  }
  try {
    const url = localStorage.getItem("timenook.boot_custom_url");
    if (url) {
      return {
        url,
        kind: localStorage.getItem("timenook.boot_custom_kind") || "image",
        name: localStorage.getItem("timenook.boot_custom_name") || "",
      };
    }
  } catch (error) {}
  return { url: null, kind: null, name: "" };
}

export function rememberCustomBoot(media) {
  try {
    if (media && media.url) {
      localStorage.setItem("timenook.boot_custom_url", media.url);
      localStorage.setItem("timenook.boot_custom_kind", media.kind || "image");
      localStorage.setItem("timenook.boot_custom_name", media.name || "");
    } else {
      localStorage.removeItem("timenook.boot_custom_url");
      localStorage.removeItem("timenook.boot_custom_kind");
      localStorage.removeItem("timenook.boot_custom_name");
    }
  } catch (error) {}
}

export function rememberCustomSound(media) {
  try {
    if (media && media.url) {
      localStorage.setItem("timenook.boot_sound_url", media.url);
      localStorage.setItem("timenook.boot_sound_name", media.name || "");
    } else {
      localStorage.removeItem("timenook.boot_sound_url");
      localStorage.removeItem("timenook.boot_sound_name");
    }
  } catch (error) {}
}

export function customSoundInfo() {
  const media = state.data?.boot_sound_media;
  if (media && media.url) return media;
  try {
    const url = localStorage.getItem("timenook.boot_sound_url");
    if (url) {
      return { url, name: localStorage.getItem("timenook.boot_sound_name") || "" };
    }
  } catch (error) {}
  return { url: null, name: "" };
}

export function syncBootSoundControls() {
  const media = customSoundInfo();
  const name = $("#bootCustomSoundName");
  if (name) name.textContent = media.name ? `当前音效：${media.name}` : "尚未选择音效";
  const remove = $("#bootCustomSoundRemove");
  if (remove) remove.hidden = !media.url;
}

export function resetCustomBoot() {
  const image = $("#bootCustomImage");
  const video = $("#bootCustomVideo");
  if (image) {
    image.hidden = true;
    image.removeAttribute("src");
  }
  if (video) {
    video.hidden = true;
    video.pause();
    video.removeAttribute("src");
    video.load();
  }
}

export function hydrateCustomBoot(media) {
  const image = $("#bootCustomImage");
  const video = $("#bootCustomVideo");
  if (!image || !video || !media?.url) return;
  if (media.kind === "video") {
    image.hidden = true;
    image.removeAttribute("src");
    video.hidden = false;
    video.src = media.url;
    video.currentTime = 0;
    const promise = video.play();
    if (promise && promise.catch) promise.catch(() => {});
  } else {
    video.hidden = true;
    video.pause();
    video.removeAttribute("src");
    video.load();
    image.hidden = false;
    image.src = media.url;
  }
}

export function syncCustomBootControls() {
  const row = $("#bootCustomRow");
  if (!row) return;
  const style = $("#bootStyleSelect")?.value;
  row.hidden = style !== "custom";
  const media = customBootInfo();
  const name = $("#bootCustomName");
  if (name) name.textContent = media.name ? `当前文件：${media.name}` : "尚未选择文件";
  const remove = $("#bootCustomRemove");
  if (remove) remove.hidden = !media.url;
}

export function slowBootAnimations(screen) {
  requestAnimationFrame(() => {
    try {
      screen.getAnimations({ subtree: true }).forEach((animation) => {
        animation.updatePlaybackRate(0.78);
      });
    } catch (error) {
      // Older WebView2 builds simply keep the original speed.
    }
  });
}

export function playBootSequence(style) {
  const screen = $("#bootScreen");
  if (!screen) return;
  if (LOW_MEMORY_START || state.data?.settings?.low_memory_mode) {
    clearTimeout(state.bootTimer);
    clearTimeout(state.bootPreludeTimer);
    clearTimeout(state.bootClearTimer);
    screen.classList.remove("is-visible", "is-leaving", "boot-pre");
    document.documentElement.classList.remove("boot-pending");
    document.body.classList.remove("ui-booting");
    return;
  }
  if (!state.bootTemplate) state.bootTemplate = screen.innerHTML;
  if (!screen.querySelector(".boot-core")) screen.innerHTML = state.bootTemplate;
  clearTimeout(state.bootTimer);
  clearTimeout(state.bootPreludeTimer);
  clearTimeout(state.bootClearTimer);
  screen.dataset.finishing = "0";
  screen.classList.remove("is-visible", "is-leaving", "boot-pre");
  let chosen = bootStylePref(style);
  const custom = customBootInfo();
  if (chosen === "custom" && !custom.url) chosen = "classic";
  screen.classList.toggle("mode-hg", chosen === "hypergryph");
  screen.classList.toggle("mode-custom", chosen === "custom");
  if (chosen === "custom") hydrateCustomBoot(custom);
  else resetCustomBoot();
  clearHgTypewriter();
  if (chosen === "hypergryph") {
    state.hgTypeStart = setTimeout(startHgTypewriter, 700);
  }
  // Force the CSS animations to restart when the window is reopened.
  void screen.offsetWidth;
  screen.classList.add("is-visible", "boot-pre");
  document.documentElement.classList.remove("boot-pending");
  document.body.classList.add("boot-lock", "ui-booting");
  const reduced = !motionAllowed("boot");
  const duration = reduced ? 1100 : chosen === "custom" ? 7000 : 4200;
  setBootQuote();
  document.documentElement.classList.remove("boot-pending");
  if (!reduced) slowBootAnimations(screen);
  // Let the neutral gray sit for a moment, then dissolve it while the boot
  // animation is already running underneath. This avoids a hard stop/start.
  state.bootPreludeTimer = setTimeout(() => screen.classList.remove("boot-pre"), 220);
  state.bootTimer = setTimeout(finishBootSequence, duration);
  if (!screen.dataset.bound) {
    screen.dataset.bound = "1";
    screen.addEventListener("click", finishBootSequence);
    document.addEventListener("keydown", (event) => {
      if (screen.classList.contains("is-visible")) {
        if (!["Tab", "Shift", "Control", "Alt", "Meta"].includes(event.key)) finishBootSequence();
      }
    });
  }
}
window.playBootSequence = playBootSequence;
