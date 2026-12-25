/**
 * tools/build.mjs — 生成功能入口单文件 src/entry.js
 *   node tools/build.mjs     （等价 npm run build + 校验）
 * 为什么要它：GitHub 导入的「函数文件路径」要指向真正执行的文件；把多文件 ES Module
 * 先打成自包含单文件并提交进仓库，构建流程里就不需要云端 npm 安装/打包，抗环境差异。
 */
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

// 第一步永远是从 openapi.yaml 重渲染文档页，保证「函数里的文档」与源文件同步
execSync("node tools/gen-docs.mjs", { stdio: "inherit" });
const SPEC_HASH = readFileSync("src/docs.generated.js", "utf8").match(/SPEC_HASH = "([^"]+)"/)[1];

const CMD = "npx --yes esbuild@0.24.0 src/index.js --bundle --format=esm --target=es2022 " +
  "--external:node:crypto --legal-comments=none --minify --outfile=src/entry.js";

execSync(CMD, { stdio: "inherit" });

const code = readFileSync("src/entry.js", "utf8");
const nonAscii = [...code].filter((c) => c.codePointAt(0) > 127).length;
const bareImports = (code.match(/^\s*import[\s{"]/gm) || []).length;
console.log(`\nsrc/entry.js  ${(code.length / 1024).toFixed(1)} KB`);
console.log(`  非 ASCII 字符 ${nonAscii} 个${nonAscii ? " ← 加 --legal-comments=none --minify" : " ✓"}`);
console.log(`  顶层裸 import ${bareImports} 处${bareImports ? " ← 需 --bundle" : " ✓ 自包含"}`);
console.log(`  含 EdgeKV 构造：${code.includes("EdgeKV") ? "✓" : "✗ 检查 src/store.js"}`);
// 守卫：entry.js 必须内联了当前 openapi.yaml 的构建指纹，否则说明文档改了却没重新构建
console.log(`  文档指纹内联：${code.includes(SPEC_HASH) ? "✓ " + SPEC_HASH : "✗ entry.js 里没有 " + SPEC_HASH + " —— 重跑 npm run build"}`);
if (!code.includes(SPEC_HASH)) process.exit(1);
