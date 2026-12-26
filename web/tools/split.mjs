// 一次性拆分工具：把 web/app.js（巨型 IIFE）按行区间切成 web/src/ 下的 ES 模块。
// 用法：node tools/split.mjs   （幂等：重复运行会覆盖 src/*.js）
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const srcFile = path.join(root, "app.js");
const outDir = path.join(root, "src");

// 模块名 -> 原始文件中的行区间（1-based，闭区间）
const MODULES = {
  "state.js": [[7, 23], [27, 110]],
  "dom.js": [[4, 5], [283, 306], [663, 848]],
  "texts.js": [[122, 281], [490, 555], [557, 659]],
  "icons.js": [[391, 489]],
  "shortcuts.js": [[308, 390]],
  "modals.js": [[24, 25], [1108, 1147]],
  "native.js": [[871, 897], [899, 1015]],
  "commands.js": [[1017, 1106]],
  "boot.js": [[1158, 1527]],
  "api.js": [[660, 660], [850, 869], [1529, 1648]],
  "render.js": [[1149, 1156], [1650, 1855]],
  "timeline.js": [[112, 119], [1857, 2006], [3039, 3178]],
  "ranking.js": [[2008, 2253]],
  "weekly.js": [[2255, 2272], [2776, 2914]],
  "candles.js": [[2274, 2774]],
  "recent.js": [[2916, 2938]],
  "insights.js": [[2940, 3037]],
  "datepicker.js": [[3204, 3294]],
  "review.js": [[3296, 3705]],
  "calendar.js": [[3707, 3865]],
  "appearance.js": [[3867, 4048]],
  "background.js": [[4050, 4142]],
  "settings.js": [[4144, 4224], [4499, 4753], [4755, 4980]],
  "privacy.js": [[4982, 5072], [5273, 5318]],
  "tour.js": [[5074, 5271]],
  "diagnostics.js": [[4226, 4497], [5589, 5659]],
  "editing.js": [[5330, 5351], [5353, 5482], [5878, 5936], [5938, 6054]],
  "actions.js": [[3180, 3202], [5320, 5328]],
  "appdetail.js": [[5484, 5587], [5661, 5876]],
  "tooltips.js": [[6056, 6100]],
  "events.js": [[6102, 7026]],
  "scroll.js": [[7028, 7085]],
  "chartexpand.js": [[7087, 7269]],
  "main.js": [[7271, 7355]],
};

const lines = readFileSync(srcFile, "utf8").split("\n");
const total = lines.length;
// 防呆：app.js 现在是构建产物，源文件已被拆进 src/。此工具只能作用于
// 原始的 IIFE 单文件版本（第 2 行是 "use strict";），误跑会按错位的行号
// 切出垃圾代码。
if (lines[0].trim() !== "(() => {" || lines[1].trim() !== '"use strict";') {
  console.error(
    "app.js 不是原始的 IIFE 单文件（它现在是构建产物）。" +
    "src/ 才是源码，请直接编辑 src/ 后运行 npm run build；" +
    "本拆分工具是一次性工具，不应再次运行。"
  );
  process.exit(1);
}
console.log(`read app.js: ${total} lines`);

// 覆盖校验
const claimed = new Array(total + 1).fill(null);
const owners = {};
for (const [name, ranges] of Object.entries(MODULES)) {
  owners[name] = ranges.map(([a, b]) => `${a}-${b}`).join(",");
  for (const [a, b] of ranges) {
    for (let i = a; i <= b; i++) {
      if (i < 1 || i > total) throw new Error(`${name}: 行 ${i} 越界`);
      if (claimed[i] !== null) {
        throw new Error(`${name}: 行 ${i} 已被 ${claimed[i]} 认领`);
      }
      claimed[i] = name;
    }
  }
}
const unclaimed = [];
// 1-3 行是 IIFE 包裹，7356 行是 `})();`——ES 模块不再需要它们。
for (let i = 4; i <= total - 2; i++) {
  if (claimed[i] === null) {
    const text = lines[i - 1].trim();
    const trivial = text === "" || text.startsWith("//");
    unclaimed.push({ line: i, text, trivial });
  }
}
const realGaps = unclaimed.filter((item) => !item.trivial);
if (realGaps.length) {
  console.error("未认领的非空行（拆分清单有误）：");
  for (const gap of realGaps) console.error(`  ${gap.line}: ${gap.text}`);
  process.exit(1);
}
console.log(`coverage ok: 未认领行 ${unclaimed.length}（全部为空白/注释）`);

// 写模块
if (existsSync(outDir)) rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

function dedent(line) {
  return line.startsWith("  ") ? line.slice(2) : line;
}
function toExport(line) {
  // 顶层函数/const/let 声明转导出（多行声明只改第一行）。
  // 用 ^ 锚定：原文件嵌套 4+ 空格的行去缩进后仍有前导空格，不会命中。
  const m = line.match(/^(async function|function|const|let) ([A-Za-z_$][\w$]*)/);
  if (!m) return line;
  return `export ${line}`;
}

for (const [name, ranges] of Object.entries(MODULES)) {
  const chunks = ranges.map(([a, b]) => {
    const body = lines.slice(a - 1, b).map((raw) => toExport(dedent(raw)));
    return body.join("\n");
  });
  const header =
    `// 由 web/app.js 自动拆分（原行区间：${owners[name]}）。\n` +
    `// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。\n`;
  writeFileSync(path.join(outDir, name), header + chunks.join("\n\n") + "\n", "utf8");
  console.log(`wrote src/${name}`);
}
console.log("split done");
