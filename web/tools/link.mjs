// 一次性链接工具：根据各模块实际引用的标识符，自动生成模块间 import。
// 用法：node tools/link.mjs   （幂等：会重写 src/*.js 的导入块）
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const srcDir = path.join(root, "src");
const files = readdirSync(srcDir).filter((name) => name.endsWith(".js"));

// 1) 收集每个模块导出的标识符
const exportsByModule = new Map();
for (const file of files) {
  const code = readFileSync(path.join(srcDir, file), "utf8");
  const names = new Set();
  const patterns = [
    /^export (?:async )?function (\w+)/gm,
    /^export const (\w+)/gm,
    /^export let (\w+)/gm,
  ];
  for (const pattern of patterns) {
    for (const match of code.matchAll(pattern)) names.add(match[1]);
  }
  exportsByModule.set(file, names);
}
const exportedNames = new Map(); // name -> module
for (const [file, names] of exportsByModule) {
  for (const name of names) {
    if (exportedNames.has(name)) {
      throw new Error(`标识符冲突：${name} 同时被 ${exportedNames.get(name)} 和 ${file} 导出`);
    }
    exportedNames.set(name, file);
  }
}
console.log(`collected ${exportedNames.size} exported identifiers from ${files.length} modules`);

// 2) 为每个模块扫描引用并生成导入
for (const file of files) {
  const code = readFileSync(path.join(srcDir, file), "utf8");
  const importBlock = /\/\/ 由 web\/app\.js 自动拆分[^\n]*\n[^\n]*\n/;
  const headerMatch = code.match(importBlock);
  const header = headerMatch ? headerMatch[0] : "";
  const body = header ? code.slice(header.length) : code;

  // 去掉已有 import（幂等重跑）
  const bodyWithoutImports = body.replace(/^import .* from "\.\/[^"]+";\n/gm, "");

  const needed = new Map(); // fromModule -> Set<name>
  const tokenPattern = /\b[A-Za-z_$][\w$]*\b/g;
  for (const match of bodyWithoutImports.matchAll(tokenPattern)) {
    const token = match[0];
    const from = exportedNames.get(token);
    if (!from || from === file) continue;
    if (!needed.has(from)) needed.set(from, new Set());
    needed.get(from).add(token);
  }
  // `$` / `$$` 是纯符号标识符，\b 无法匹配，单独扫描并归入 dom.js。
  const dollarHits = bodyWithoutImports.match(/\$\$?/g) || [];
  if (dollarHits.length && file !== "dom.js") {
    if (!needed.has("dom.js")) needed.set("dom.js", new Set());
    if (dollarHits.some((hit) => hit === "$$")) needed.get("dom.js").add("$$");
    if (dollarHits.some((hit) => hit === "$")) needed.get("dom.js").add("$");
  }
  const imports = [...needed.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([from, names]) => {
      const list = [...names].sort().join(", ");
      return `import { ${list} } from "./${from}";`;
    })
    .join("\n");
  const out = header + (imports ? imports + "\n\n" : "") + bodyWithoutImports.trimEnd() + "\n";
  writeFileSync(path.join(srcDir, file), out, "utf8");
  console.log(`linked ${file}: ${needed.size} imports`);
}
console.log("link done");
