// 构建样式：按序号拼接 web/src-css/*.css -> web/styles.css。
// 之所以用拼接而不是 esbuild：样式顺序极其敏感（多处 :root 覆盖、暗色补丁瀑布），
// 逐字节拼接能保证拆分前后视觉行为完全一致。
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const srcDir = path.join(root, "src-css");
const outFile = path.join(root, "styles.css");

const files = readdirSync(srcDir)
  .filter((name) => name.endsWith(".css"))
  .sort();

if (!files.length) {
  console.error("src-css/ 下没有样式片段");
  process.exit(1);
}

const parts = files.map((name) => {
  const raw = readFileSync(path.join(srcDir, name), "utf8");
  // 去掉自动生成的头部注释（/* 时隅样式 · ... */），保持产物干净
  return raw.replace(/^\/\* 时隅样式 · [^\n]*\n[^\n]*\*\/\n/, "");
});

writeFileSync(outFile, parts.join(""), "utf8");
console.log(`[build-css] styles.css <- ${files.length} 个片段`);
