// 标识符保真检查：src/ 模块导出的每一个标识符都必须出现在打包产物 app.js 中。
// 用法：node tools/verify-bundle.mjs
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const srcDir = path.join(root, "src");
const bundle = readFileSync(path.join(root, "app.js"), "utf8");

const names = new Set();
for (const file of readdirSync(srcDir).filter((name) => name.endsWith(".js"))) {
  const code = readFileSync(path.join(srcDir, file), "utf8");
  for (const pattern of [/^export (?:async )?function (\w+)/gm, /^export const (\w+)/gm, /^export let (\w+)/gm]) {
    for (const match of code.matchAll(pattern)) names.add(match[1]);
  }
}

const missing = [...names].filter((name) => !bundle.includes(name));
if (missing.length) {
  console.error(`bundle 中缺失的标识符（${missing.length} 个）：`);
  console.error(missing.join(", "));
  process.exit(1);
}
console.log(`verify ok: ${names.size} 个导出标识符全部出现在 app.js 中`);
