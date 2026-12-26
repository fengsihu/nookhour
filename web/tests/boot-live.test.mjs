// 实时端到端冒烟测试：让 jsdom 中的打包产物直连一个真实运行的时隅服务
// （默认 http://127.0.0.1:8878，可用环境变量覆盖），用真实 API 载荷渲染。
// 用法：NOOKHOUR_LIVE_URL=http://127.0.0.1:8878 NOOKHOUR_LIVE_TOKEN=xxx node tests/boot-live.test.mjs
// 服务不在线时跳过（exit 0）。
import assert from "node:assert";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM, VirtualConsole } from "jsdom";

const webRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const html = readFileSync(path.join(webRoot, "index.html"), "utf8");
const i18nSource = readFileSync(path.join(webRoot, "i18n.js"), "utf8");
const bundle = readFileSync(path.join(webRoot, "app.js"), "utf8");

const base = process.env.NOOKHOUR_LIVE_URL || "http://127.0.0.1:8878";
const token = process.env.NOOKHOUR_LIVE_TOKEN || "";

try {
  const health = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(2000) });
  if (!health.ok) throw new Error(`health ${health.status}`);
} catch (error) {
  console.log(`[boot-live] skip：服务不可用（${base}）— ${error.message}`);
  process.exit(0);
}

const errors = [];
const virtualConsole = new VirtualConsole();
virtualConsole.on("jsdomError", (error) => errors.push(`jsdomError: ${error}`));
virtualConsole.on("error", (...args) => errors.push(`console.error: ${args.join(" ")}`));

// 挑一个有数据的日期，让时间线/排行/明细走真实数据渲染路径。
let bootDay = "";
try {
  const year = new Date().getFullYear();
  const headers = token ? { "X-Timenook": token } : {};
  const calendarResponse = await fetch(`${base}/api/calendar?year=${year}`, { headers });
  const payload = await calendarResponse.json();
  const days = (payload.calendar?.days || []).filter((day) => day.active_seconds > 0);
  bootDay = days.length ? days[days.length - 1].date : "";
} catch (error) {
  console.log(`[boot-live] 无法读取日历以挑选日期，回退到今天：${error.message}`);
}

const dom = new JSDOM(html, {
  url: `${base}/?boot=off${bootDay ? `&day=${bootDay}` : ""}`,
  runScripts: "outside-only",
  pretendToBeVisual: true,
  virtualConsole,
});
const { window } = dom;
const { document } = window;

window.Element.prototype.scrollIntoView = function scrollIntoView() {};
window.Element.prototype.getAnimations = function getAnimations() { return []; };
window.HTMLMediaElement.prototype.pause = function pause() {};
window.HTMLMediaElement.prototype.load = function load() {};
window.HTMLMediaElement.prototype.play = function play() { return Promise.resolve(); };

// 真实请求：Node 的 fetch 没有浏览器同源限制；注入真实令牌，转发到真实服务。
window.fetch = (url, init = {}) => {
  const headers = new Headers(init.headers || {});
  if (token) headers.set("X-Timenook", token);
  return fetch(new URL(String(url), base), { ...init, headers });
};

window.eval(i18nSource);
try {
  window.eval(bundle);
} catch (error) {
  errors.push(`sync eval: ${error}`);
}
await new Promise((resolve) => setTimeout(resolve, 2500));

try {
  assert.deepStrictEqual(errors, [], `真实载荷启动出现未捕获异常:\n${errors.join("\n")}`);
  assert.strictEqual(document.querySelector("#errorBanner").hidden, true, "真实载荷下首次 load 失败");
  assert.ok(document.querySelector("#pageTitle").textContent.trim().length > 0, "标题未渲染");
  const appRows = document.querySelectorAll(".rank-item").length;
  const timelineNodes = document.querySelectorAll("#timelineSegments .segment").length;
  const calendarDays = document.querySelectorAll("#yearGrid .day-cell").length;
  if (bootDay) {
    assert.ok(timelineNodes > 0, `有数据日期 ${bootDay} 的时间线应为非空`);
    assert.ok(appRows > 0, `有数据日期 ${bootDay} 的排行应为非空`);
  }
  // 应用时长表：真实数据下应当有行，且四列齐全。
  document.querySelector('[data-nav="appmerge"]').click();
  await new Promise((resolve) => setTimeout(resolve, 600));
  const usageRows = document.querySelectorAll("#appMergeBody tr");
  assert.ok(usageRows.length > 0, "应用时长表在真实数据下为空");
  const firstCells = usageRows[0].querySelectorAll("td");
  assert.ok(firstCells.length >= 8, "应用时长表列数不足");
  console.log(
    `[boot-live] OK — 无异常；日期 ${bootDay || "今天"}；排行 ${appRows} 项，时间线 ${timelineNodes} 段，` +
      `日历 ${calendarDays} 格，应用时长 ${usageRows.length} 行`
  );
} finally {
  dom.window.close();
}
