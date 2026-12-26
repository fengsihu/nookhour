// 由 web/app.js 自动拆分（原行区间：5074-5271）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { $ } from "./dom.js";
import { activateSettingsTab, closeSettings, openSettings } from "./settings.js";
import { state } from "./state.js";

export const TOUR_STEPS = [
  {
    title: { zh: "欢迎来到时隅", en: "Welcome to Nookhour", ja: "Nookhour へようこそ" },
    body: {
      zh: "时隅在本机记录应用使用时长。这个精简导航会用 8 步介绍主要页面、设置和数据安全；之后可随时从设置重新打开。",
      en: "Nookhour records app usage locally. This short eight-step tour covers the main pages, settings, and data safety; replay it anytime from Settings.",
      ja: "Nookhour はアプリの使用時間をローカルに記録します。この8ステップで主要画面・設定・データ保護を紹介します。設定からいつでも再表示できます。",
    },
  },
  {
    target: "#overview",
    title: { zh: "总览与时间线", en: "Overview and timeline", ja: "概要とタイムライン" },
    body: {
      zh: "总览显示今日总时长、活跃占比、应用切换和最常用应用。下面的时间线可以查看每一段记录，点击时间块可拆分、合并、删除、改成离开或补录离线时间；这里也能搜索和筛选应用。",
      en: "Overview shows today's total usage, active ratio, switches, and top apps. Below it, the timeline shows each interval; click a block to split, merge, delete, mark it away, or add offline time. Search and filters are here too.",
      ja: "概要では今日の合計時間、アクティブ率、切り替え回数、よく使うアプリを表示します。下のタイムラインでは各区間を確認し、クリックで分割・結合・削除・離席・オフライン追加ができます。検索と絞り込みもここです。",
    },
  },
  {
    target: "#ranking",
    title: { zh: "应用排行与筛选", en: "App ranking and filters", ja: "アプリランキングと絞り込み" },
    body: {
      zh: "应用排行展示每段时长的占比。可以按应用名或原始进程名搜索、按分类筛选，还能给应用改名、设置分类、颜色、图标，或删除单个应用的数据。",
      en: "The ranking shows each app's share of time. Search by display or raw process name, filter by category, rename apps, set category, color, icon, or delete one app's data.",
      ja: "ランキングはアプリごとの時間割合を表示します。表示名や元のプロセス名で検索し、カテゴリで絞り込み、名前・カテゴリ・色・アイコンの変更やアプリ単位のデータ削除ができます。",
    },
  },
  {
    target: "#recentList",
    title: { zh: "实时状态与最近明细", en: "Live status and recent details", ja: "リアルタイム状態と最近の明細" },
    body: {
      zh: "顶部的实时状态显示当前是否在记录，点开可以暂停或查看追踪诊断。最近明细按时间列出刚才的应用切换，方便快速核对记录。",
      en: "The live chip shows whether recording is active; open it to pause or view diagnostics. Recent details list recent app switches for a quick check.",
      ja: "上部のライブ状態は記録中かどうかを示し、開くと一時停止や診断を選べます。最近の明細では直近のアプリ切り替えを確認できます。",
    },
  },
  {
    target: "#insights",
    title: { zh: "趋势与复盘", en: "Trends and review", ja: "傾向と振り返り" },
    body: {
      zh: "分类洞察查看时间构成；一周节奏观察每天波动；时间日历回看长期强度；复盘汇总阶段指标、备注和可导出的 AI 数据。",
      en: "Insights breaks down time by category, Weekly rhythm shows day-to-day patterns, Calendar shows long-term intensity, and Review summarizes metrics, notes, and exportable AI data.",
      ja: "カテゴリ分析で時間構成、週のリズムで日ごとの変化、カレンダーで長期的な使用量、振り返りで指標・メモ・AI 用データを確認できます。",
    },
  },
  {
    target: "#lowMemoryToggle",
    tab: "general",
    title: { zh: "按你的习惯设置", en: "Make it yours", ja: "自分好みに設定" },
    body: {
      zh: "设置里可以调整语言、离开判定、记录频率、开机自启、关闭行为和低内存模式；隐私标签可排除应用、隐藏敏感标题；目标与提醒、快捷键和追踪诊断也都在这里。",
      en: "Settings covers language, idle detection, sampling, autostart, close behavior, and low-memory mode. Privacy excludes apps and hides sensitive titles; goals, shortcuts, and diagnostics live here too.",
      ja: "設定では言語、離席判定、記録頻度、自動起動、終了時の動作、低メモリモードを変更できます。プライバシーでアプリ除外や機密タイトル非表示、目標・ショートカット・診断も設定できます。",
    },
  },
  {
    target: "#backupJsonBtn",
    tab: "data",
    title: { zh: "数据与隐私", en: "Data and privacy", ja: "データとプライバシー" },
    body: {
      zh: "数据页支持完整备份、SQLite 下载、合并备份、恢复和检查修复。所有记录只保存在本机；关闭窗口后会继续从托盘记录。",
      en: "The Data tab supports full backups, SQLite download, merging, restore, and repair. Everything stays on this device; closing the window keeps recording from the tray.",
      ja: "データタブでは完全バックアップ、SQLite ダウンロード、統合、復元、確認と修復ができます。記録はすべてこの PC に保存され、ウィンドウを閉じてもトレイで継続します。",
    },
  },
  {
    title: { zh: "可以开始了", en: "You're ready", ja: "準備完了" },
    body: {
      zh: "导航结束。数据只在本机，关闭窗口后仍会继续记录。需要再看时，打开设置 → 常规 → 新手导航。",
      en: "That's it. Data stays local and recording continues after closing the window. To revisit, open Settings → General → Feature tour.",
      ja: "以上です。データはローカルに保存され、ウィンドウを閉じても記録は続きます。設定 → 一般 → 機能ツアーから再表示できます。",
    },
  },
];

export function tourLanguage() {
  return window.I18N?.current?.() === "en" ? "en" : window.I18N?.current?.() === "ja" ? "ja" : "zh";
}

export function tourText(value) {
  return value?.[tourLanguage()] || value?.zh || "";
}

export function maybeStartTour() {
  if (state.tourActive || !state.data?.settings) return;
  if (state.data.settings.privacy_onboarded === false) return;
  try {
    if (localStorage.getItem("timenook.tour_v1_done") === "1") return;
  } catch (error) {}
  setTimeout(() => startTour(), 900);
}

export function positionTour() {
  if (!state.tourActive) return;
  const step = state.tourSteps[state.tourIndex];
  const target = step?.target ? $(step.target) : null;
  const spotlight = $("#tourSpotlight");
  const card = $("#tourCard");
  const centered = !target || Boolean(step?.tab);
  $("#tourOverlay").classList.toggle("tour-centered", centered);
  if (centered) {
    if (spotlight) spotlight.hidden = true;
    if (card) {
      card.style.left = "50%";
      card.style.top = "50%";
      card.style.transform = "translate(-50%, -50%)";
    }
    return;
  }
  const rect = target.getBoundingClientRect();
  spotlight.hidden = false;
  spotlight.style.left = `${Math.max(4, rect.left - 6)}px`;
  spotlight.style.top = `${Math.max(4, rect.top - 6)}px`;
  spotlight.style.width = `${Math.max(20, rect.width + 12)}px`;
  spotlight.style.height = `${Math.max(20, rect.height + 12)}px`;
  card.style.transform = "none";
  const cardRect = card.getBoundingClientRect();
  const cardWidth = cardRect.width || 370;
  const cardHeight = cardRect.height || 220;
  let left = Math.min(Math.max(16, rect.left), window.innerWidth - cardWidth - 16);
  let top = rect.bottom + 16;
  if (top + cardHeight > window.innerHeight - 16) top = rect.top - cardHeight - 16;
  top = Math.max(16, Math.min(top, window.innerHeight - cardHeight - 16));
  card.style.left = `${left}px`;
  card.style.top = `${top}px`;
}

export function renderTourStep() {
  const step = state.tourSteps[state.tourIndex];
  if (!step) {
    finishTour(true);
    return;
  }
  const prepare = () => {
    if (step.tab) {
      if ($("#settingsModal").hidden) openSettings();
      activateSettingsTab(step.tab);
    } else if (!$("#settingsModal").hidden) {
      closeSettings({ force: true });
    }
    const target = step.target ? $(step.target) : null;
    if (step.tab) {
      // Never scrollIntoView a control inside the settings modal: it can
      // horizontally scroll the page and leave the centered modal clipped.
      document.documentElement.scrollLeft = 0;
      document.body.scrollLeft = 0;
      const panel = document.querySelector(".settings-modal .modal-body");
      if (panel) panel.scrollLeft = 0;
    } else if (target) {
      target.scrollIntoView({ block: "center", inline: "nearest" });
    }
    requestAnimationFrame(() => {
      positionTour();
      setTimeout(positionTour, 120);
    });
  };
  $("#tourTitle").textContent = tourText(step.title);
  $("#tourBody").textContent = tourText(step.body);
  $("#tourProgress").textContent = `${state.tourIndex + 1} / ${state.tourSteps.length}`;
  $("#tourPrev").disabled = state.tourIndex === 0;
  $("#tourNext").textContent = state.tourIndex === state.tourSteps.length - 1
    ? (window.I18N?.translate?.("完成") || "完成")
    : (window.I18N?.translate?.("下一步") || "下一步");
  $("#tourOverlay").hidden = false;
  state.tourActive = true;
  document.body.classList.add("tour-open");
  requestAnimationFrame(() => $("#tourCard").focus());
  prepare();
}

export function startTour() {
  state.tourSteps = TOUR_STEPS;
  state.tourIndex = 0;
  state.tourActive = true;
  renderTourStep();
}

export function finishTour(completed = false) {
  state.tourActive = false;
  $("#tourOverlay").hidden = true;
  $("#tourSpotlight").hidden = true;
  document.body.classList.remove("tour-open");
  try {
    localStorage.setItem("timenook.tour_v1_done", "1");
  } catch (error) {}
  if (!$("#settingsModal").hidden) closeSettings({ force: true });
}

export function showTourStep(delta) {
  const next = state.tourIndex + delta;
  if (next < 0) return;
  if (next >= state.tourSteps.length) {
    finishTour(true);
    return;
  }
  state.tourIndex = next;
  renderTourStep();
}
