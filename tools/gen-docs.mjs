/**
 * tools/gen-docs.mjs —— 构建期渲染 openapi.yaml → src/docs.generated.js（两张网页）
 *
 *   openapi.yaml（唯一真源，机器可读）
 *        │ node tools/gen-docs.mjs（npm run build 会先跑它）
 *        ▼
 *   GET /docs       开发文档总入口
 *   GET /docs/api   API 参考（逐端点：路径/参数/请求体/响应/鉴权/curl）
 *
 * 要点：
 *   1. 服务端渲染成静态 HTML 内联进函数 —— 页面不依赖任何外部 CDN/JS，抓取器与浏览器都能直读
 *   2. 内容由 openapi.yaml 派生，不允许第二份手抄文档
 *   3. 输出纯 ASCII（中文转 \uXXXX 由 JS 字符串转义完成），维持 build.mjs 的非 ASCII 自检
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { load as parseYaml } from "js-yaml";

const SRC = "openapi.yaml";
const raw = readFileSync(SRC, "utf8");
const spec = parseYaml(raw);
const HASH = createHash("sha256").update(raw).digest("hex").slice(0, 12);
const BASE = ((spec.servers || [{}])[0].url || "").replace(/\/+$/, "");
const METHODS = ["get", "put", "post", "delete", "head", "patch"];
const pathTitle = (p) => (p === "/" ? "root" : p === "/index.json" ? "index.json" : p === "/{store}/{key}" ? "/{store}/{key}（短别名）" : p);
const anchorOf = (m, p) => `${m}-${p === "/" ? "root" : p.replace(/^\//, "").replace(/\{([^}]+)\}/g, "$1").replace(/[^a-zA-Z0-9]+/g, "-").replace(/-+$/, "")}`;

const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/* ------------------------------------------------------------ 极简 Markdown 渲染 */
function inline(t) {
  return esc(t)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[\s(])\*([^*\n]+)\*/g, "$1<em>$2</em>")
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>')
    .replace(/~~([^~]+)~~/g, "<s>$1</s>");
}
function md(src) {
  const lines = String(src || "").split("\n");
  let out = "", i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (/^\s*```/.test(l)) {
      const buf = []; i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) buf.push(lines[i++]);
      i++;
      out += `<pre><code>${esc(buf.join("\n"))}</code></pre>`;
      continue;
    }
    const h = l.match(/^(#{1,4})\s+(.*)$/);
    if (h) { const n = h[1].length; out += `<h${n}>${inline(h[2])}</h${n}>`; i++; continue; }
    if (/^\s*\|/.test(l) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] || "")) {
      const head = cells(l); i += 2;
      const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(cells(lines[i++]));
      out += `<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${rows
        .map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`)
        .join("")}</tbody></table>`;
      continue;
    }
    if (/^\s*[-*]\s+/.test(l)) {
      const items = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*[-*]\s+/, ""));
      out += `<ul>${items.map((x) => `<li>${inline(x)}</li>`).join("")}</ul>`;
      continue;
    }
    if (/^\s*\d+\.\s+/.test(l)) {
      const items = [];
      while (i < lines.length && /^\s*(\d+\.|\s{2,}\S)/.test(lines[i])) {
        const m = lines[i].match(/^\s*(\d+)\.\s+(.*)$/);
        if (m) items.push(m[2]); else items.push(lines[i].trim());
        i++;
      }
      out += `<ol>${items.map((x) => `<li>${inline(x)}</li>`).join("")}</ol>`;
      continue;
    }
    if (!l.trim()) { i++; continue; }
    const p = [];
    while (i < lines.length && lines[i].trim() && !/^\s*(#|```|[-*]\s|\d+\.\s|\|)/.test(lines[i])) p.push(lines[i++]);
    out += `<p>${inline(p.join(" "))}</p>`;
  }
  return out;
  function cells(line) { return line.replace(/^\s*\|/, "").replace(/\|\s*$/, "").split("|").map((s) => s.trim()); }
}

/* ------------------------------------------------------------ 收集端点 */
function resolveRef(ref) {
  if (!ref.startsWith("#/")) return undefined;
  let n = spec;
  for (const seg of ref.slice(2).split("/")) {
    if (n && Object.prototype.hasOwnProperty.call(n, seg)) n = n[seg];
    else return undefined;
  }
  return n;
}
function deref(node, depth = 0) {
  if (!node || typeof node !== "object" || depth > 6) return node;
  if (typeof node.$ref === "string") return deref(resolveRef(node.$ref), depth + 1);
  if (Array.isArray(node)) return node.map((v) => deref(v, depth + 1));
  const o = {}; for (const [k, v] of Object.entries(node)) o[k] = deref(v, depth + 1);
  return o;
}
const ops = [];
for (const [path, item] of Object.entries(spec.paths)) {
  for (const m of METHODS) {
    const op = item[m];
    if (!op || typeof op !== "object" || !op.operationId) continue;
    ops.push({
      m: m.toUpperCase(),
      path,
      op,
      tag: (op.tags || ["其他"])[0],
      anchor: `${m}-${path === "/" ? "root" : path.replace(/^\//, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/-$/, "")}`,
      params: [].concat(item.parameters || [], op.parameters || []).map((p) => deref(p)).filter((p) => p && p.name),
      body: op.requestBody ? { ...op.requestBody, schema: deref((op.requestBody.content || {})["application/json"]?.schema) } : null,
      responses: Object.fromEntries(Object.entries(op.responses || {}).map(([c, r]) => [c, { ...r, schema: deref((r.content || {})["application/json"]?.schema), ref: (r.$ref || "") }])),
      security: op.security,
    });
  }
}
const tagOrder = (spec.tags || []).map((t) => t.name);
const groups = tagOrder.concat([...new Set(ops.map((o) => o.tag))].filter((t) => !tagOrder.includes(t)));

/* ------------------------------------------------------------ 样式（自包含） */
const CSS = `
:root{--bd:#e5e7eb;--mu:#6b7280;--ac:#2563eb;--sf:#f6f8fa;--hd:#111827}
*{box-sizing:border-box}html{scroll-behavior:smooth}
body{margin:0;font:15px/1.65 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue","PingFang SC","Microsoft YaHei",Arial,sans-serif;color:#1f2328;background:#fff}
a{color:var(--ac);text-decoration:none}a:hover{text-decoration:underline}
.top{position:sticky;top:0;z-index:9;background:#fff;border-bottom:1px solid var(--bd);padding:12px 22px;display:flex;gap:16px;align-items:center;flex-wrap:wrap}
.top b{font-size:15px}.top .v{color:var(--mu);font-size:12px}
.top nav{margin-left:auto;font-size:13.5px}.top nav a{margin-left:16px}.top nav a.on{font-weight:700;text-decoration:underline}
.wrap{max-width:1200px;margin:0 auto;padding:26px 22px 60px}
.cols{display:grid;grid-template-columns:270px minmax(0,1fr);gap:34px}
aside{position:sticky;top:66px;align-self:start;max-height:calc(100vh - 90px);overflow:auto;font-size:13px;border-left:1px solid var(--bd);padding-left:14px}
aside h4{font-size:11px;letter-spacing:.07em;text-transform:uppercase;color:var(--mu);margin:15px 0 5px}
aside a{display:block;padding:2px 0;color:#374151}
h1{font-size:25px;margin:0 0 8px}h2{font-size:21px;margin:34px 0 10px;padding-top:16px;border-top:1px solid var(--bd)}
h3{font-size:16.5px;margin:24px 0 8px}h4{font-size:14px;margin:18px 0 6px}
p{margin:0 0 12px}ul,ol{margin:0 0 14px;padding-left:22px}li{margin:4px 0}
code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.8px;background:var(--sf);border:1px solid var(--bd);border-radius:5px;padding:1px 5px}
pre{background:#0d1117;color:#e6edf3;padding:13px 15px;border-radius:9px;overflow:auto;font-size:12.8px;line-height:1.6}
pre code{background:none;border:0;color:inherit;padding:0}
table{border-collapse:collapse;width:100%;margin:6px 0 16px;font-size:13.4px}
th,td{border-bottom:1px solid var(--bd);padding:8px 10px;text-align:left;vertical-align:top}
th{background:var(--sf);font-size:11.5px;text-transform:uppercase;letter-spacing:.05em;color:#4b5563}
.m{display:inline-block;font:700 11px/1 ui-monospace,Menlo,monospace;padding:4px 7px;border-radius:5px;color:#fff;letter-spacing:.04em}
.GET{background:#1d6fd1}.PUT{background:#1a7f37}.POST{background:#7c4ddb}.DELETE{background:#cb2434}.HEAD{background:#6b7280}.PATCH{background:#b26a00}
article{border:1px solid var(--bd);border-radius:11px;margin:0 0 22px;overflow:hidden;background:#fff}
.ah{display:flex;gap:10px;align-items:center;padding:13px 16px;background:#fbfcfd;border-bottom:1px solid var(--bd);flex-wrap:wrap}
.ah .p{font:600 14px ui-monospace,Menlo,monospace}
.ah .s{color:var(--mu);font-size:13px}
.ab{padding:14px 16px}
.kv{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:6px 18px;font-size:13px;margin:0 0 12px}
.kv b{color:var(--mu);font-weight:600;display:block;font-size:11px;text-transform:uppercase;letter-spacing:.05em}
.pill{display:inline-block;font:600 11.5px ui-monospace,Menlo,monospace;padding:2px 8px;border-radius:20px;border:1px solid var(--bd);background:var(--sf)}
.s2{color:#1a7f37;border-color:#bfe8cd;background:#f2fbf5}.s3{color:#8a5a00;border-color:#f0dcb4;background:#fff9ec}
.s4{color:#b42318;border-color:#f5cfc9;background:#fff5f4}.s5{color:#5b21b6;border-color:#ddd3f7;background:#f8f5ff}
.req{color:#cb2434;font-size:11px}.loc{color:var(--mu);font-size:11.5px}
.note{border-left:3px solid var(--ac);background:#f5f8ff;padding:10px 14px;border-radius:0 8px 8px 0;margin:0 0 16px;font-size:13.6px}
footer{border-top:1px solid var(--bd);color:var(--mu);font-size:12.5px;padding:20px 22px;text-align:center}
@media(max-width:940px){.cols{grid-template-columns:1fr}aside{position:static;max-height:none;border-left:0;padding-left:0}}`;

/* ------------------------------------------------------------ 页面骨架 */
function page(title, active, bodyHTML) {
  const nav = [["/docs", "开发文档"], ["/docs/api", "API 参考"]]
    .map(([u, n]) => `<a href="${u}"${active === u ? ' class="on"' : ""}>${n}</a>`)
    .join("");
  return `<!DOCTYPE html><html lang="zh-Hans"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · ${esc(spec.info.title)}</title>
<meta name="description" content="${esc(spec.info.summary)}">
<style>${CSS}</style></head><body>
<div class="top"><b>${esc(spec.info.title)}</b>
<span class="v">v${esc(spec.info.version)} · OpenAPI ${esc(spec.openapi)} · 构建 <code>${HASH}</code></span>
<nav>${nav}<a href="${BASE}/meta">运行时契约</a><a href="${BASE}/healthz">探活</a></nav></div>
<div class="wrap">${bodyHTML}</div>
<footer>本页由 openapi.yaml 在构建期渲染（源文件 sha256 前 12 位 = ${HASH}），随函数一起发布；接口变更必须先改 openapi.yaml，不接受第二份手抄文档。</footer>
</body></html>`;
}
const secLabel = (o) => (o.security === undefined ? "继承全局（Bearer）" : !o.security.length ? "匿名可访问" : o.security.map((s) => Object.keys(s)[0]).join(" / "));

/* ------------------------------------------------------------ /docs 总入口 */
const overview = groups.map((tg) => {
  const list = ops.filter((o) => o.tag === tg);
  if (!list.length) return "";
  const t = (spec.tags || []).find((x) => x.name === tg);
  return `<h3>${esc(tg)}</h3>${t && t.description ? `<p>${md(t.description)}</p>` : ""}
<table><tr><th>方法</th><th>路径</th><th>说明</th><th>鉴权</th></tr>
${list.map((o) => `<tr><td><span class="m ${o.m}">${o.m}</span></td><td><code>${esc(o.path)}</code></td><td>${esc(o.op.summary || "")}</td><td>${esc(secLabel(o))}</td></tr>`).join("")}
</table>`;
}).join("\n");

const schemeTable = Object.entries(spec.components?.securitySchemes || {}).map(([k, v]) =>
  `<tr><td><code>${k}</code></td><td>${esc(v.type)}${v.scheme ? "/" + esc(v.scheme) : ""}</td><td>${md(v.description || "")}</td></tr>`).join("");

const homeBody = `<h1>${esc(spec.info.title)}</h1>
<p class="note">${esc(spec.info.summary)}</p>
<div class="kv"><div><b>Base URL</b><code>${esc(BASE || "（本域名）")}</code></div>
<div><b>接口参考</b><a href="/docs/api">/docs/api（${ops.length} 个端点）</a></div>
<div><b>运行时快照</b><a href="${BASE}/meta">${BASE}/meta</a></div>
<div><b>机器可读契约</b>由服务端实现与 openapi.yaml 同源生成</div></div>
${md(spec.info.description || "")}
<h2>鉴权与令牌</h2>
<table><tr><th>方案</th><th>类型</th><th>说明</th></tr>${schemeTable}</table>
<h2>端点总览</h2>
${overview}`;

/* ------------------------------------------------------------ /docs/api 参考页 */
function typeOf(s) {
  if (!s) return "";
  if (typeof s.$ref === "string") return s.$ref.split("/").pop();
  const t = [].concat(s.type || []).filter((x) => x !== "null");
  return (t[0] || (s.enum ? "enum" : s.oneOf ? "oneOf" : "")) + ([].concat(s.type || []).includes("null") ? " | null" : "");
}
function propRows(s, depth = 0) {
  if (!s || depth > 3 || !s.properties) return "";
  return Object.entries(s.properties).map(([k, v]) => {
    const req = (s.required || []).includes(k) ? ' <span class="req">required</span>' : "";
    const d = v.description || "";
    return `<tr><td><code>${esc(k)}</code>${req}</td><td><code>${esc(typeOf(v) || "-")}</code></td><td>${md(d)}</td></tr>`;
  }).join("");
}
function opArticle(o) {
  const r = o.responses || {};
  const rows = Object.entries(r).map(([c, v]) => {
    const cls = "s" + c[0];
    const c2 = v.description || "";
    const hdrs = Object.keys(v.headers || {});
    return `<tr><td><span class="pill ${cls}">${c}</span></td><td>${md(c2)}${hdrs.length ? `<div class="loc">响应头：${hdrs.map((h) => `<code>${h}</code>`).join(" ")}</div>` : ""}${v.schema && v.schema.properties ? `<details><summary>结构 <code>${esc(typeOf(v.schema) || "object")}</code></summary><table><tr><th>字段</th><th>类型</th><th>说明</th></tr>${propRows(v.schema)}</table></details>` : ""}</td></tr>`;
  }).join("");
  const prow = o.params.map((p) => `<tr><td><code>${esc(p.name)}</code>${p.required ? ' <span class="req">required</span>' : ""}</td><td><span class="loc">${esc(p.in)}</span></td><td><code>${esc(typeOf(p.schema) || "-")}</code></td><td>${md(p.description || "")}</td></tr>`).join("");
  const bschema = o.body?.schema;
  const curlPath = o.path.replace(/\{([^}]+)\}/g, "<$1>");
  const needsAuth = secLabel(o).includes("storeToken") || secLabel(o).includes("adminToken") || secLabel(o).includes("继承");
  return `<article id="${o.anchor}">
<div class="ah"><span class="m ${o.m}">${o.m}</span><span class="p">${esc(o.path)}</span><span class="s">${esc(o.op.summary || "")}</span></div>
<div class="ab">
${md(o.op.description || "")}
<div class="kv"><div><b>operationId</b><code>${esc(o.op.operationId)}</code></div><div><b>分组</b>${esc(o.tag)}</div><div><b>鉴权</b>${esc(secLabel(o))}</div></div>
${prow ? `<h4>参数</h4><table><tr><th>名称</th><th>位置</th><th>类型</th><th>说明</th></tr>${prow}</table>` : ""}
${bschema ? `<h4>请求体</h4>${md((o.body.description || ""))}<table><tr><th>字段</th><th>类型</th><th>说明</th></tr>${propRows(bschema)}</table>` : ""}
<h4>响应</h4><table><tr><th>码 · 说明</th></tr>${rows}</table>
<h4>调用范例</h4><pre><code>${esc(`curl -s ${BASE}${curlPath}${needsAuth ? ' \\\n  -H "Authorization: Bearer $KV_TOKEN"' : ""}${bschema ? ' \\\n  -H "content-type: application/json" \\\n  -d ' + JSON.stringify(exampleOf(bschema)) : ""}${o.m === "PUT" || (o.m === "POST" && !bschema) ? ' \\\n  --data-binary "值原文"' : ""}`)}</code></pre>
</div></article>`;
}
function exampleOf(s) {
  if (s?.examples) return s.examples[Object.keys(s.examples)[0]]?.value ?? {};
  const o = {}; for (const [k, v] of Object.entries(s?.properties || {})) o[k] = v.const ?? v.default ?? (v.type === "integer" ? 1 : v.type === "boolean" ? true : "…");
  return o;
}
const navHTML = groups.map((tg) => {
  const list = ops.filter((o) => o.tag === tg);
  if (!list.length) return "";
  return `<h4>${esc(tg)}</h4>${list.map((o) => `<a href="#${o.anchor}"><span class="m ${o.m}" style="padding:2px 5px;font-size:10px">${o.m}</span> ${esc(pathTitle(o.path))}</a>`).join("")}`;
}).join("");
const apiBody = `<div class="cols"><aside>${navHTML}</aside><div>
<h1>API 参考</h1>
<p class="note">共 ${ops.length} 个端点，内容逐条来自 openapi.yaml；线上生效值请用 <a href="${BASE}/meta">GET /meta</a> 对账（限额、TTL 能力、边缘缓存都由它广播）。</p>
${ops.map(opArticle).join("\n")}
</div></div>`;

const DOCS_HOME = page("开发文档", "/docs", homeBody);
const DOCS_API = page("API 参考", "/docs/api", `<div>${apiBody}</div>`);

// JSON 字符串里的中文转 \uXXXX，保证生成物纯 ASCII（build.mjs 的非 ASCII 自检才过得去）
const asc = (v) => JSON.stringify(v).replace(/[\u0080-\uFFFF]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
writeFileSync(
  "src/docs.generated.js",
  `/**
 * ⚠️ 自动生成，请勿手改 —— 唯一真源是仓库根的 openapi.yaml
 * 重新生成：node tools/gen-docs.mjs（npm run build 会先跑它）
 * 源文件 sha256(前 12) = ${HASH}
 */
export const SPEC_HASH = ${JSON.stringify(HASH)};
/** "METHOD /path" 全清单，供回归用例断言「文档页里每条端点都渲染出来了」 */
export const SPEC_OPS = ${JSON.stringify(ops.map((o) => o.m + " " + o.path))};
export const DOCS_HOME = ${asc(DOCS_HOME)};
export const DOCS_API = ${asc(DOCS_API)};
`
);
console.log(`src/docs.generated.js ← openapi.yaml (hash=${HASH})`);
console.log(`  /docs ${(DOCS_HOME.length / 1024).toFixed(1)}KB ｜ /docs/api ${(DOCS_API.length / 1024).toFixed(1)}KB ｜ 端点 ${ops.length} 个`);
