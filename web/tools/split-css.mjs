// 一次性拆分工具：把 web/styles.css 按行区间切成 web/src-css/ 下的多个片段。
// 保证：所有片段（去掉自动生成的头部注释后）按顺序拼接 === 原文件字节。
// 用法：node tools/split-css.mjs
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const srcFile = path.join(root, "styles.css");
const outDir = path.join(root, "src-css");

// 顺序敏感的切片清单：[文件名, 起始行, 结束行]（1-based，闭区间）
const PARTS = [
  ["01-tokens.css", 1, 25],
  ["02-base.css", 26, 183],
  ["03-layout.css", 184, 407],
  ["04-hero.css", 408, 701],
  ["05-timeline.css", 702, 927],
  ["06-rank.css", 928, 1048],
  ["07-week.css", 1049, 1133],
  ["08-details.css", 1134, 1169],
  ["09-components.css", 1170, 1438],
  ["10-responsive.css", 1439, 1546],
  ["11-boot.css", 1547, 2501],
  ["12-calendar.css", 2502, 2655],
  ["13-appearance.css", 2656, 2953],
  ["14-dark.css", 2954, 3229],
  ["15-privacy.css", 3230, 3396],
  ["16-scrollbars.css", 3397, 3518],
  ["17-timeline-zoom.css", 3519, 3661],
  ["18-app-colors.css", 3662, 4018],
  ["19-categories.css", 4019, 4421],
  ["20-review.css", 4422, 4938],
  ["21-diagnostics.css", 4939, 5209],
  ["22-overrides.css", 5210, 5820],
];

const text = readFileSync(srcFile, "utf8");
const lines = text.split("\n");
// lines 可能是 5821 项（末尾换行），行数取非空尾
const lineCount = lines[lines.length - 1] === "" ? lines.length - 1 : lines.length;
console.log(`read styles.css: ${lineCount} lines`);

// 校验切片完整覆盖 1..lineCount，且边界处是空行或行首注释（避免切断规则）
const offsets = [];
{
  let offset = 0;
  for (const line of lines) {
    offsets.push(offset);
    offset += line.length + 1;
  }
  offsets.push(text.length);
}
function lineText(n) {
  return lines[n - 1] ?? "";
}
let cursor = 1;
for (const [name, start, end] of PARTS) {
  if (start !== cursor) {
    console.error(`${name}: 起点 ${start} 与上一段结束 ${cursor} 不连续`);
    process.exit(1);
  }
  if (end < start) {
    console.error(`${name}: 非法区间 ${start}-${end}`);
    process.exit(1);
  }
  const head = lineText(start).trim();
  // 首段从文件第 1 行开始，无需检查；其余段必须是空行或注释开头。
  const safe = start === 1 || head === "" || head.startsWith("/*");
  if (!safe) {
    console.error(`${name}: 起点 ${start} 不是空行/注释（"${lineText(start)}"），会切断规则`);
    process.exit(1);
  }
  cursor = end + 1;
}
if (cursor !== lineCount + 1) {
  console.error(`切片未覆盖到文件末尾：最后结束于 ${cursor - 1}，实际 ${lineCount} 行`);
  process.exit(1);
}

if (existsSync(outDir)) rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const bodies = [];
for (const [name, start, end] of PARTS) {
  const body = text.slice(offsets[start - 1], offsets[end]);
  bodies.push(body);
  const header = `/* 时隅样式 · ${name} —— 由 styles.css 自动拆分（原 ${start}-${end} 行），\n   顺序敏感：请勿在文件间调换顺序，构建脚本按文件名序号拼接。 */\n`;
  writeFileSync(path.join(outDir, name), header + body, "utf8");
  console.log(`wrote src-css/${name} (${start}-${end})`);
}

// 关键断言：去掉头部注释后拼接必须与原文件字节完全一致
const rebuilt = bodies.join("");
if (rebuilt !== text) {
  console.error("拼接结果与原 styles.css 不一致（拆分有误）");
  process.exit(1);
}
console.log("split-css ok: 拼接结果与原文件字节一致");
