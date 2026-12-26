// 时隅前端构建：把 web/src/ 下的 ES 模块打包成单个 app.js，
// 并把 web/src-css/ 下的样式片段按序拼接成 styles.css。
// 运行：npm run build（或 node build.mjs）
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { readFileSync, writeFileSync, readdirSync } from "node:fs";

const root = path.dirname(fileURLToPath(import.meta.url));

await build({
  entryPoints: [path.join(root, "src", "main.js")],
  bundle: true,
  format: "iife",
  platform: "browser",
  target: ["chrome100"],
  outfile: path.join(root, "app.js"),
  legalComments: "none",
  logLevel: "info",
});
console.log("[build] web/app.js 已生成");

// --- 样式：按序拼接（顺序敏感，故不使用 esbuild 重排） ---
const cssDir = path.join(root, "src-css");
const cssParts = readdirSync(cssDir).filter((name) => name.endsWith(".css")).sort();
if (!cssParts.length) {
  console.error("[build] src-css/ 下没有样式片段");
  process.exit(1);
}
const cssText = cssParts
  .map((name) => {
    const raw = readFileSync(path.join(cssDir, name), "utf8");
    // 去掉自动生成的头部注释，保持产物干净
    return raw.replace(/^\/\* 时隅样式 · [^\n]*\n[^\n]*\*\/\n/, "");
  })
  .join("");
writeFileSync(path.join(root, "styles.css"), cssText, "utf8");
console.log(`[build] web/styles.css <- ${cssParts.length} 个片段`);
