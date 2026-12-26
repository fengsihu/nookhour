// 启动冒烟测试：在 jsdom 中加载真实的 index.html + i18n.js + 打包后的 app.js，
// stub 掉 fetch 返回最小合法载荷，断言应用能无异常启动并渲染首屏。
// 这是拆分重构的回归防线：任何缺失的 import（会变成全局引用）都会在这里
// 以 ReferenceError 暴露出来。
import assert from "node:assert";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM, VirtualConsole } from "jsdom";

const webRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const html = readFileSync(path.join(webRoot, "index.html"), "utf8");
const i18nSource = readFileSync(path.join(webRoot, "i18n.js"), "utf8");
const bundle = readFileSync(path.join(webRoot, "app.js"), "utf8");

function isoDate(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function makePayloads() {
  const now = new Date();
  const today = isoDate(now);
  const anchor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const monday = new Date(anchor);
  monday.setDate(anchor.getDate() - ((anchor.getDay() + 6) % 7));
  const nextMonday = new Date(monday);
  nextMonday.setDate(monday.getDate() + 7);

  const APP = "TestApp";
  const SEG_START = 36000; // 当天 10:00（相对 dayStart=0）
  const SEG_END = 36600; // 10:10

  const dashboard = {
    period: "today",
    anchor: today,
    today,
    is_current_period: true,
    range: { start: 0, end: 0, start_day: today, end_day: today, label: `${now.getMonth() + 1}月${now.getDate()}日` },
    focus: { date: today, start: 0, end: 0, is_today: true },
    summary: {
      active_seconds: 600, idle_seconds: 0, recorded_seconds: 600, focus_ratio: 100,
      app_count: 1, switches: 0, longest_seconds: 600, delta_percent: null, previous_seconds: 0,
    },
    categories: [
      { key: "work", label: "工作", color: "#4F7666", seconds: 600, percent: 100 },
      { key: "communication", label: "沟通", color: "#6C8EBF", seconds: 0, percent: 0 },
      { key: "learning", label: "学习", color: "#C4A24F", seconds: 0, percent: 0 },
      { key: "entertainment", label: "娱乐", color: "#C77972", seconds: 0, percent: 0 },
      { key: "other", label: "其他", color: "#7B858A", seconds: 0, percent: 0 },
    ],
    category_focus: { ratio: 100 },
    apps: [
      { name: APP, seconds: 600, percent: 100, category: "work", sessions: 1, last_ts: Date.now() / 1000, top_title: "项目窗口" },
    ],
    daily: Array.from({ length: 7 }, (_, index) => {
      const day = new Date(monday);
      day.setDate(monday.getDate() + index);
      return {
        date: isoDate(day),
        weekday: "一二三四五六日"[index],
        day: day.getDate(),
        active_seconds: index === 0 ? 600 : 0,
        idle_seconds: 0,
        top_app: index === 0 ? APP : "",
        top_seconds: index === 0 ? 600 : 0,
        apps: index === 0 ? [{ name: APP, seconds: 600 }] : [],
        is_today: isoDate(day) === today,
        is_future: isoDate(day) > today,
      };
    }),
    week_apps: [{ name: APP, total: 600, seconds: [600, 0, 0, 0, 0, 0, 0] }],
    week_active_seconds: 600,
    timeline: [
      { id: 1, start: SEG_START, end: SEG_END, duration: 600, kind: "active", app: APP, title: "项目窗口", source: "auto", note: "" },
    ],
    recent: [
      { start: SEG_START, end: SEG_END, duration: 600, kind: "active", app: APP, title: "项目窗口", id: 1, source: "auto", note: "" },
    ],
    live: { status: "waiting", app: "", title: "", start_ts: null, elapsed: 0 },
    settings: { app_names: { "旧名B": "新名B" } },
    now: Date.now() / 1000,
    demo: false,
    version: "1.5",
    autostart: {},
    background: { url: null, low_url: null, updated: 0 },
    boot_media: { url: null, kind: null, ext: "", name: "" },
    boot_sound_media: { url: null, name: "" },
    app_catalog: [{ app: APP, exe: "C:\\Apps\\testapp.exe", last_ts: Date.now() / 1000 }],
    data_dir: "C:\\test-data",
    storage: null,
    notify_supported: false,
    desktop_shell: false,
  };

  const summary = {
    key: `week:${isoDate(monday)}`,
    period: "week",
    anchor: today,
    start_day: isoDate(monday),
    end_day: isoDate(nextMonday),
    is_current: true,
    today,
    elapsed_days: 1,
    summary: {
      active_seconds: 600, idle_seconds: 0, recorded_seconds: 600, app_count: 1,
      active_days: 1, switches: 0, longest_seconds: 600, daily_average_seconds: 600,
      focus_ratio: 100, total_delta_percent: null, previous_active_seconds: 0,
      peak_day: today, peak_day_seconds: 600, peak_hour: 10, night_seconds: 0, weekend_seconds: 0,
    },
    comparison: {
      previous_active_seconds: 0, previous_idle_seconds: 0, previous_switches: 0,
      previous_longest_seconds: 0, previous_focus_ratio: 0,
    },
    categories: [
      { key: "work", label: "工作", color: "#4F7666", seconds: 600, percent: 100, previous_percent: 0, delta_percent: 100 },
      { key: "communication", label: "沟通", color: "#6C8EBF", seconds: 0, percent: 0, previous_percent: 0, delta_percent: 0 },
      { key: "learning", label: "学习", color: "#C4A24F", seconds: 0, percent: 0, previous_percent: 0, delta_percent: 0 },
      { key: "entertainment", label: "娱乐", color: "#C77972", seconds: 0, percent: 0, previous_percent: 0, delta_percent: 0 },
      { key: "other", label: "其他", color: "#7B858A", seconds: 0, percent: 0, previous_percent: 0, delta_percent: 0 },
    ],
    apps: [
      { name: APP, seconds: 600, percent: 100, category: "work", previous_seconds: 0, delta_percent: null, is_new: true },
    ],
    top_apps: [
      { name: APP, seconds: 600, percent: 100, category: "work", previous_seconds: 0, delta_percent: null, is_new: true },
    ],
    new_apps: [{ name: APP, seconds: 600, percent: 100, category: "work" }],
    daily: [
      {
        date: today, weekday: 1, day: now.getDate(), active_seconds: 600, idle_seconds: 0,
        top_app: APP, top_seconds: 600, is_today: true, is_future: false,
      },
    ],
    previous_range: { start_day: isoDate(monday), end_day: isoDate(monday) },
    current_range: { start_day: isoDate(monday), end_day: isoDate(nextMonday) },
    top_app: { name: APP, seconds: 600, percent: 100, category: "work" },
    top_app_seconds: 600,
    goal_review: [],
    notes: {},
  };

  const calendar = {
    year: now.getFullYear(),
    today,
    max_seconds: 0,
    days: [],
    summary: { active_seconds: 0, active_days: 0, average_seconds: 0, top_app: "" },
    now: Date.now() / 1000,
  };

  return { dashboard, summary, calendar };
}

async function bootPanel() {
  const { dashboard, summary, calendar } = makePayloads();
  const errors = [];
  const calls = [];
  const scrollCalls = [];
  let trendCalls = 0;
  const virtualConsole = new VirtualConsole();
  virtualConsole.on("jsdomError", (error) => errors.push(`jsdomError: ${error}`));
  virtualConsole.on("error", (...args) => errors.push(`console.error: ${args.join(" ")}`));

  const dom = new JSDOM(html, {
    url: "http://127.0.0.1:8765/?boot=off&token=test-token",
    runScripts: "outside-only",
    pretendToBeVisual: true,
    virtualConsole,
  });
  const { window } = dom;
  const { document } = window;

  // jsdom 缺失的浏览器 API
  window.Element.prototype.scrollIntoView = function scrollIntoView() {
    scrollCalls.push(this.id || this.className || this.tagName);
  };
  window.Element.prototype.getAnimations = function getAnimations() { return []; };
  window.HTMLMediaElement.prototype.pause = function pause() {};
  window.HTMLMediaElement.prototype.load = function load() {};
  window.HTMLMediaElement.prototype.play = function play() { return Promise.resolve(); };
  window.fetch = async (url, init = {}) => {
    const target = String(url);
    const method = String(init.method || "GET").toUpperCase();
    calls.push({ url: target, method, body: typeof init.body === "string" ? JSON.parse(init.body) : null });
    const json = (data) => ({ ok: true, status: 200, json: async () => data });
    if (method === "POST") {
      // 交互测试会触发 track/settings/segment/undo/merge 等写入，统一给成功响应。
      return json({
        ok: true,
        segments: 0,
        identities: 0,
        apps: 0,
        live: { status: "paused", paused_until: null },
        settings: {},
        segment: {},
        undo_token: "token-1",
        undo_count: 1,
        next_token: "",
        remaining: 0,
        path: "C:\\out\\file",
        boot_media: { url: null, kind: null, ext: "", name: "" },
        boot_sound_media: { url: null, name: "" },
        app_colors: {},
        app_categories: {},
        app_names: {},
        app_icon_styles: {},
        autostart: {},
        storage: null,
        mappings: [],
      });
    }
    if (target.includes("/api/dashboard")) return json(dashboard);
    if (target.includes("/api/summary")) return json({ ok: true, summary });
    if (target.includes("/api/calendar")) return json({ ok: true, calendar });
    if (target.includes("/api/usage-intraday")) return json({ ok: true, candles: [] });
    if (target.includes("/api/usage-candles")) return json({ ok: true, candles: [] });
    if (target.includes("/api/focus-trend")) {
      trendCalls += 1;
      if (trendCalls === 1) {
        // 第一次故意失败：验证「失败 → 点击重试 → 恢复」
        return { ok: false, status: 500, json: async () => ({ ok: false }) };
      }
      const range = new URL(target, "http://127.0.0.1").searchParams.get("range") || "6m";
      const counts = { "15d": 15, "1m": 30, "3m": 13, "6m": 6 };
      const total = counts[range] || 6;
      const buckets = Array.from({ length: total }, (_, index) => ({
        key: `b${index}`,
        label: `${index + 1}`,
        active_seconds: 600 * (index + 1),
        focus_ratio: 40 + (index % 5),
        categories: [
          { key: "work", label: "工作", color: "#4F7666", seconds: 300, percent: 50 },
          { key: "other", label: "其他", color: "#7B858A", seconds: 300, percent: 50 },
        ],
      }));
      return json({
        ok: true,
        range,
        granularity: range === "15d" || range === "1m" ? "day" : range === "3m" ? "week" : "month",
        buckets,
        summary: { focus_ratio: 41.5, previous_focus_ratio: 33.5 },
      });
    }
    if (target.includes("/api/app-day")) return json({ ok: true, total_seconds: 600, raw_segments: 1, periods: [{ start: SEG_START, end: SEG_END, seconds: 600 }] });
    if (target.includes("/api/app-usage")) {
      const rows = [
        { app: "旧名A", display: "旧名A", total_seconds: 3600, year_seconds: 3600, month_seconds: 600, week_seconds: 600, segments: 3, last_ts: Date.now() / 1000, exe: "C:\\Apps\\a.exe" },
        { app: "旧名B", display: "新名B", total_seconds: 1800, year_seconds: 1800, month_seconds: 300, week_seconds: 0, segments: 2, last_ts: Date.now() / 1000, exe: "C:\\Apps\\b.exe" },
      ];
      for (let index = 3; index <= 10; index += 1) {
        rows.push({
          app: `应用${index}`,
          display: `应用${index}`,
          total_seconds: 1000 - index * 10,
          year_seconds: 900,
          month_seconds: 500,
          week_seconds: 100,
          segments: index,
          last_ts: Date.now() / 1000,
          exe: `C:\\Apps\\app${index}.exe`,
        });
      }
      return json({ ok: true, rows });
    }
    return { ok: false, status: 404, json: async () => ({ ok: false }) };
  };

  // 先加载 i18n.js（定义 window.I18N），再加载打包后的 app.js。
  window.eval(i18nSource);
  try {
    window.eval(bundle);
  } catch (error) {
    errors.push(`sync eval: ${error}`);
  }
  // 等待异步 fetch 链（load/loadReview/loadCalendar 等）settle，
  // 并覆盖 900ms 后自动弹出的新手引导（maybeStartTour → renderTourStep/positionTour）。
  await new Promise((resolve) => setTimeout(resolve, 1200));

  // 交互路径 1：打开/关闭设置面板（fillSettings 会触达几乎所有子面板渲染）。
  document.querySelector("#settingsBtn").click();
  assert.strictEqual(document.querySelector("#settingsModal").hidden, false, "设置面板未打开");
  document.querySelector("#settingsClose").click();
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.strictEqual(document.querySelector("#settingsModal").hidden, true, "设置面板未关闭");

  // 交互路径 2：手动触发一次启动动画（覆盖 boot.js 主流程与降级分支）。
  window.playBootSequence();

  // 交互路径 3：切换到"本周"，再翻到前一天。
  document.querySelector('[data-period="week"]').click();
  await new Promise((resolve) => setTimeout(resolve, 120));
  assert.ok(document.querySelector("#totalTime").textContent.trim().length > 0, "周视图未渲染");
  document.querySelector("#prevDay").click();
  await new Promise((resolve) => setTimeout(resolve, 120));
  assert.ok(document.querySelector("#timelineDate").textContent.trim().length > 0, "切换日期后时间线标题为空");

  // 交互路径 4：一周节奏在柱状图/折线图之间切换。
  document.querySelector('[data-week-view="lines"]').click();
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.strictEqual(document.querySelector("#weekLinesView").hidden, false, "折线视图未显示");
  assert.strictEqual(document.querySelector("#weekBarsView").hidden, true, "柱状视图未隐藏");
  document.querySelector('[data-week-view="bars"]').click();
  await new Promise((resolve) => setTimeout(resolve, 80));

  // 交互路径 5：昼夜主题切换（applyTheme 会写根节点 data-theme）。
  const beforeTheme = document.documentElement.dataset.theme;
  document.querySelector("#modeBtn").click();
  const afterTheme = document.documentElement.dataset.theme;
  assert.notStrictEqual(afterTheme, beforeTheme, "主题没有切换");
  document.querySelector("#modeBtn").click();

  // 交互路径 6：快速暂停（POST /api/track）。
  const pauseBtn = document.querySelector('#quickPause [data-pause-minutes="15"]');
  pauseBtn.click();
  await new Promise((resolve) => setTimeout(resolve, 120));

  // 交互路径 7：排行按分类筛选。
  document.querySelector('[data-rank-category="work"]').click();
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.ok(document.querySelectorAll("#rankList .rank-item").length >= 1, "分类筛选后排行被清空");

  // 交互路径 8：点击时间线段打开编辑弹窗，再关闭。
  const segment = document.querySelector("#timelineSegments .segment[data-segment-id]");
  assert.ok(segment, "时间线没有渲染出可点击的时间段");
  segment.click();
  assert.strictEqual(document.querySelector("#editModal").hidden, false, "编辑弹窗未打开");
  document.querySelector("#editClose").click();
  assert.strictEqual(document.querySelector("#editModal").hidden, true, "编辑弹窗未关闭");

  // 交互路径 9：Ctrl+K 命令面板，Esc 关闭。
  document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true }));
  assert.strictEqual(document.querySelector("#commandPalette").hidden, false, "命令面板未打开");
  document.querySelector("#commandInput").dispatchEvent(
    new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true })
  );
  assert.strictEqual(document.querySelector("#commandPalette").hidden, true, "命令面板未关闭");

  // 交互路径 10：应用时长表 + 手动合并流程。
  document.querySelector('[data-nav="appmerge"]').click();
  await new Promise((resolve) => setTimeout(resolve, 150));
  // 从总览点进来时，要等内容渲染完再滚到对应区域（之前会被空表格夹住）。
  assert.ok(scrollCalls.includes("appmerge"), "点「应用时长」后没有滚动到该区域");
  // 默认折叠：只显示前 8 个，并提供「展开全部」。
  assert.strictEqual(
    document.querySelectorAll("#appMergeBody tr").length,
    8,
    "默认未折叠到前 8 个应用"
  );
  const toggle = document.querySelector("#appMergeToggle");
  assert.strictEqual(toggle.hidden, false, "应用多于 8 个时未显示展开按钮");
  assert.ok(
    document.querySelector("#appMergeCount").textContent.includes("10"),
    "未显示应用总数"
  );
  toggle.click();
  assert.strictEqual(
    document.querySelectorAll("#appMergeBody tr").length,
    10,
    "展开后未显示全部应用"
  );
  assert.strictEqual(toggle.textContent.trim(), "收起", "展开后按钮文案未变");
  // 背景刷新（切回窗口会触发一次静默 load）不应把表格收回折叠状态
  document.dispatchEvent(new window.Event("visibilitychange"));
  await new Promise((resolve) => setTimeout(resolve, 250));
  assert.strictEqual(
    document.querySelectorAll("#appMergeBody tr").length,
    10,
    "背景刷新后表格被收起"
  );
  assert.strictEqual(window.localStorage.getItem("timenook.appUsageExpanded"), "1", "展开状态未持久化");
  // 勾选状态在收起/展开后必须保持，否则用户会觉得「一展开就乱变」。
  const keepBox = document.querySelector("#appMergeBody input[data-app]");
  const keepApp = keepBox.dataset.app;
  keepBox.checked = true;
  keepBox.dispatchEvent(new window.Event("change", { bubbles: true }));
  toggle.click();
  assert.strictEqual(
    document.querySelectorAll("#appMergeBody tr").length,
    8,
    "收起后未回到折叠状态"
  );
  let restoredBox = document.querySelector(`#appMergeBody input[data-app="${keepApp}"]`);
  assert.ok(restoredBox && restoredBox.checked, "收起后勾选状态丢失");
  toggle.click();
  assert.strictEqual(
    document.querySelectorAll("#appMergeBody tr").length,
    10,
    "再次展开后未显示全部应用"
  );
  restoredBox = document.querySelector(`#appMergeBody input[data-app="${keepApp}"]`);
  assert.ok(restoredBox && restoredBox.checked, "展开后勾选状态丢失");
  toggle.click();
  assert.strictEqual(
    document.querySelectorAll("#appMergeBody tr").length,
    8,
    "收起后未回到折叠状态"
  );
  // 显示名：改名后的应用应显示新名称，并保留一行原始名提示。
  const nameCells = Array.from(document.querySelectorAll("#appMergeBody .appmerge-name"));
  assert.ok(
    nameCells.some((cell) => cell.textContent.includes("新名B")),
    "改名后的应用未显示新名称"
  );
  assert.ok(
    nameCells.some((cell) => cell.textContent.includes("原始：旧名B")),
    "改名后的应用未显示原始名提示"
  );
  const boxes = document.querySelectorAll("#appMergeBody input[data-app]");
  assert.strictEqual(boxes.length, 8, "折叠状态下勾选框数量不对");
  boxes[0].checked = true;
  boxes[0].dispatchEvent(new window.Event("change", { bubbles: true }));
  const mergeButton = document.querySelector("#appMergeBtn");
  assert.strictEqual(mergeButton.disabled, false, "勾选 1 项后合并按钮仍禁用");
  boxes[1].checked = true;
  boxes[1].dispatchEvent(new window.Event("change", { bubbles: true }));
  assert.ok(
    document.querySelector("#appMergeHint").textContent.includes("2"),
    "合并提示未反映所选数量"
  );
  mergeButton.click();
  assert.strictEqual(document.querySelector("#confirmModal").hidden, false, "合并确认框未弹出");
  document.querySelector("#confirmOk").click();
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.strictEqual(document.querySelector("#confirmModal").hidden, true, "确认框未关闭");
  assert.ok(
    calls.some((call) => call.url.includes("/api/app-merge") && call.body?.confirm === true),
    "未发出带 confirm 的合并请求"
  );

  // 交互路径 11：批量删除记录。
  const deleteBox = document.querySelector("#appMergeBody input[data-app]");
  assert.ok(deleteBox, "删除流程缺少勾选框");
  deleteBox.checked = true;
  deleteBox.dispatchEvent(new window.Event("change", { bubbles: true }));
  const deleteButton = document.querySelector("#appMergeDelete");
  assert.strictEqual(deleteButton.disabled, false, "勾选后删除按钮仍禁用");
  deleteButton.click();
  assert.strictEqual(document.querySelector("#confirmModal").hidden, false, "删除确认框未弹出");
  document.querySelector("#confirmOk").click();
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.strictEqual(document.querySelector("#confirmModal").hidden, true, "删除确认框未关闭");
  assert.ok(
    calls.some(
      (call) => call.url.includes("/api/app-delete-records") && call.body?.confirm === true
    ),
    "未发出带 confirm 的删除请求"
  );

  // 交互路径 12：月度趋势失败后点击重试能恢复
  const trendBox = document.querySelector("#monthlyTrend");
  assert.ok(
    trendBox.textContent.includes("重试"),
    "趋势加载失败后没有提供重试入口"
  );
  trendBox.querySelector(".trend-retry").click();
  await new Promise((resolve) => setTimeout(resolve, 250));
  assert.strictEqual(
    document.querySelectorAll("#monthlyTrend .trend-col").length,
    6,
    "点击重试后趋势图未恢复（默认 6 个月应有 6 根柱子）"
  );
  assert.ok(
    document.querySelector("#trendCompare").textContent.includes("近 6 个月"),
    "趋势说明未标明当前时间范围"
  );
  assert.ok(
    document.querySelector("#trendCompare").textContent.includes("较上一段"),
    "趋势没有给出与上一段的对比"
  );

  // 交互路径 13：切换时间范围（15 天 / 1 个月 / 3 个月 / 6 个月）
  const rangeButtons = Array.from(document.querySelectorAll("[data-trend-range]"));
  assert.strictEqual(rangeButtons.length, 4, "时间范围按钮数量不对");
  const before = calls.filter((call) => call.url.includes("/api/focus-trend")).length;
  document.querySelector('[data-trend-range="3m"]').click();
  await new Promise((resolve) => setTimeout(resolve, 250));
  assert.strictEqual(
    document.querySelectorAll("#monthlyTrend .trend-col").length,
    13,
    "切到 3 个月后柱子数量不对"
  );
  assert.ok(
    calls.length > before &&
      calls.some((call) => call.url.includes("/api/focus-trend") && call.url.includes("range=3m")),
    "切换范围没有带 range=3m 重新请求"
  );
  assert.strictEqual(
    window.localStorage.getItem("timenook.trendRange"),
    "3m",
    "范围选择没有持久化"
  );
  assert.ok(
    document.querySelector('[data-trend-range="3m"]').classList.contains("active"),
    "选中按钮没有高亮"
  );

  return { dom, calls, scrollCalls, errors, window, document };
}

const { dom, calls, scrollCalls, errors, window, document } = await bootPanel();
try {
  // 趋势接口的第一次失败是刻意制造的（验证重试），日志本身不算异常。
  const unexpected = errors.filter((line) => !line.includes("focus trend failed"));
  assert.deepStrictEqual(unexpected, [], `启动过程出现未捕获异常:\n${unexpected.join("\n")}`);
  assert.strictEqual(typeof window.playBootSequence, "function", "window.playBootSequence 缺失");
  assert.strictEqual(typeof window.reportNativeChromeMetrics, "function", "window.reportNativeChromeMetrics 缺失");
  assert.strictEqual(typeof window.setNativeChromeHover, "function", "window.setNativeChromeHover 缺失");
  assert.strictEqual(document.querySelector("#errorBanner").hidden, true, "首次 load 失败，错误横幅被展示");
  const total = document.querySelector("#totalTime").textContent.trim();
  assert.ok(total.length > 0, "总时长未渲染");
  const heading = document.querySelector("#pageTitle").textContent.trim();
  assert.ok(heading.length > 0, "页面标题未渲染");
  assert.ok(document.querySelectorAll("#rankList .rank-item").length >= 1, "排行未渲染出应用");
  assert.ok(document.querySelectorAll("#timelineSegments .segment").length >= 1, "时间线未渲染出时间段");
  console.log(
    `[boot test] OK — 无异常；标题「${heading}」，总时长「${total}」，` +
      `排行 ${document.querySelectorAll("#rankList .rank-item").length} 项，` +
      `时间线 ${document.querySelectorAll("#timelineSegments .segment").length} 段`
  );
} finally {
  dom.window.close();
}
