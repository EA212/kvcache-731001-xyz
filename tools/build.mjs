/**
 * tools/build.mjs — 生成功能入口单文件 src/entry.js（零依赖：只用 Node 内置模块）
 *   node tools/build.mjs     （等价 npm run build + 校验）
 * 为什么要它：GitHub 导入的「函数文件路径」要指向真正执行的文件；把 src/ 下的多文件 ES Module
 * 拼成自包含单文件并提交进仓库，构建流程里就不需要云端 npm 安装/打包，抗环境差异。
 */
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

// 第一步永远是从 openapi.yaml 重渲染文档页，保证「函数里的文档」与源文件同步
execSync("node tools/gen-docs.mjs", { stdio: "inherit" });
const SPEC_HASH = readFileSync("src/docs.generated.js", "utf8").match(/SPEC_HASH = "([^"]+)"/)[1];

/* ------------------------------------------------------------ 极简打包
 * 只处理 src/ 内部用到的 ESM 写法：具名 import（相对路径）、具名 export、export default。
 * 每个模块包进独立函数作用域（__defs["x.js"]() → 导出对象），彼此用 __req() 取用；
 * 不做压缩，只把非 ASCII 字符转成 \uXXXX，保证产物纯 ASCII。
 */
const SRC_DIR = resolve("src");
const modules = new Map(); // "store.js" → { code, names, hasDefault }

function load(id) {
  if (modules.has(id)) return;
  const mod = { code: readFileSync(resolve(SRC_DIR, id), "utf8").replace(/\r\n/g, "\n"), names: [], hasDefault: false };
  modules.set(id, mod);

  // import { a, b as c } from "./x.js";  →  const { a, b: c } = __req("x.js");
  mod.code = mod.code.replace(/^import\s*\{([^}]*)\}\s*from\s*"\.\/([^"]+)";[ \t]*$/gm, (_, names, dep) => {
    load(dep);
    const bind = names.split(",").map((s) => s.trim()).filter(Boolean).map((s) => s.replace(/\s+as\s+/, ": ")).join(", ");
    return `const { ${bind} } = __req(${JSON.stringify(dep)});`;
  });
  // export const/function/class NAME …  → 去掉 export 关键字，模块末尾统一挂到 __exp
  mod.code = mod.code.replace(/^export\s+(const|let|var|class|async function|function)\s+([A-Za-z_$][\w$]*)/gm, (_, kw, name) => {
    mod.names.push(name);
    return `${kw} ${name}`;
  });
  // export default …  →  const __default = …
  mod.code = mod.code.replace(/^export default[ \t]+/m, () => { mod.hasDefault = true; return "const __default = "; });

  const left = mod.code.match(/^(?:import|export)\s.*$/m);
  if (left) throw new Error(`src/${id}: 不支持的 ESM 写法，请改写 tools/build.mjs 的极简打包：${left[0].slice(0, 80)}`);
}

load("index.js");

const out = [`// 自动生成，请勿手改 —— tools/build.mjs 从 src/*.js 打包（openapi.yaml 指纹 ${SPEC_HASH}）`, "const __defs = {};"];
for (const [id, m] of modules) {
  const tail = m.names.map((n) => `  __exp.${n} = ${n};`).concat(m.hasDefault ? ["  __exp.default = __default;"] : []).join("\n");
  out.push(`__defs[${JSON.stringify(id)}] = () => {\n  const __exp = {};\n${m.code}\n${tail}\n  return __exp;\n};`);
}
out.push(`const __cache = {};\nfunction __req(id) { return (__cache[id] ||= __defs[id]()); }\nexport default __req("index.js").default;`);
// 纯 ASCII：字符串/模板里的非 ASCII 转成 \uXXXX 语义不变；注释里只是变成转义文本
const entry = out.join("\n").replace(/[^\x00-\x7f]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
writeFileSync("src/entry.js", entry);

const code = readFileSync("src/entry.js", "utf8");
const nonAscii = [...code].filter((c) => c.codePointAt(0) > 127).length;
const bareImports = (code.match(/^\s*import[\s{"]/gm) || []).length;
console.log(`\nsrc/entry.js  ${(code.length / 1024).toFixed(1)} KB`);
console.log(`  非 ASCII 字符 ${nonAscii} 个${nonAscii ? " ← 需转成 \\uXXXX" : " ✓"}`);
console.log(`  顶层裸 import ${bareImports} 处${bareImports ? " ← 需打包" : " ✓ 自包含"}`);
console.log(`  含 EdgeKV 构造：${code.includes("EdgeKV") ? "✓" : "✗ 检查 src/store.js"}`);
// 守卫：entry.js 必须内联了当前 openapi.yaml 的构建指纹，否则说明文档改了却没重新构建
console.log(`  文档指纹内联：${code.includes(SPEC_HASH) ? "✓ " + SPEC_HASH : "✗ entry.js 里没有 " + SPEC_HASH + " —— 重跑 npm run build"}`);
if (!code.includes(SPEC_HASH)) process.exit(1);
