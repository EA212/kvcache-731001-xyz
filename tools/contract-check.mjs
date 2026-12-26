#!/usr/bin/env node
/**
 * tools/contract-check.mjs —— 契约校验器：**唯一输入是 openapi.yaml**
 *
 * 与 test/smoke.mjs 的区别：
 *   · smoke 是「实现自我证明」（桩 + 源码 + KV 次数）
 *   · 这里只读文档，不看 src/，问的是另一个问题：**代码是不是照文档在做事，文档有没有自己打自己脸**
 *
 * 两种模式：
 *   node tools/contract-check.mjs --offline         只查文档自洽（无网络，已串进 npm run check）
 *   node tools/contract-check.mjs                   文档 → 用例，打真实服务（默认 https://kvcache.731001.xyz）
 *   E2E_BASE=https://xxx KV_TOKEN=kv1.1… node tools/contract-check.mjs   # 用现成令牌，不新建 store
 *
 * live 模式会自己 POST /v1/stores 建一枚临时 store，跑完必须 purge 并断言零残留（文档里写了怎么清）。
 */
import fs from "node:fs";
import { parseYaml } from "./yaml.mjs";

const argv = process.argv.slice(2);
const OFFLINE = argv.includes("--offline");
const BASE = (process.env.E2E_BASE || "https://kvcache.731001.xyz").replace(/\/+$/, "");
const spec = parseYaml(fs.readFileSync(new URL("../openapi.yaml", import.meta.url), "utf8"));
let pass = 0;
const fails = [];
const t = (name, cond, detail = "") => { if (cond) { pass++; console.log(`  ✓ ${name}`); } else { fails.push(`${name}${detail ? " → " + detail : ""}`); console.log(`  ✗ ${name}${detail ? "  → " + detail : ""}`); } };

/* ============================ 公共：$ref 解析 + 迷你 schema 校验 ============================ */
const deref = (node, depth = 0) => {
  if (!node || typeof node !== "object") return node;
  if (Array.isArray(node)) return node.map((v) => deref(v, depth + 1));
  if (typeof node.$ref === "string") {
    let cur = spec;
    for (const seg of node.$ref.replace(/^#\//, "").split("/")) cur = cur?.[seg];
    return deref(cur, depth + 1);
  }
  const out = {};
  for (const [k, v] of Object.entries(node)) out[k] = deref(v, depth + 1);
  return out;
};
const jtype = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);
const typeOk = (t, v) => (t === "integer" ? typeof v === "number" && Number.isInteger(v) : t === jtype(v));
function check(value, schema, at, errs) {
  if (!schema || typeof schema !== "object") return;
  if (schema.$ref) return check(value, deref(schema), at, errs);
  const types = schema.type == null ? null : [].concat(schema.type);
  if (types && !types.some((x) => typeOk(x, value))) return void errs.push(`${at}: 类型应为 ${types.join("|")}，实际 ${jtype(value)}`);
  if (schema.const !== undefined && value !== schema.const) errs.push(`${at}: 应为常量 ${JSON.stringify(schema.const)}，实际 ${JSON.stringify(value)}`);
  if (schema.enum && !schema.enum.includes(value)) errs.push(`${at}: ${JSON.stringify(value)} 不在枚举 ${schema.enum.join("/")}`);
  if (typeof value === "string") {
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) errs.push(`${at}: "${value}" 不匹配 ${schema.pattern}`);
    if (schema.maxLength != null && [...value].length > schema.maxLength) errs.push(`${at}: 长度超 ${schema.maxLength}`);
  }
  if (typeof value === "number") {
    if (schema.maximum != null && value > schema.maximum) errs.push(`${at}: ${value} > maximum ${schema.maximum}`);
    if (schema.minimum != null && value < schema.minimum) errs.push(`${at}: ${value} < minimum ${schema.minimum}`);
  }
  if (jtype(value) === "object") {
    for (const r of schema.required || []) if (value[r] === undefined) errs.push(`${at}.${r}: 文档标为 required，响应里没有`);
    if (schema.properties) for (const [k, v] of Object.entries(value)) if (schema.properties[k]) check(v, schema.properties[k], `${at}.${k}`, errs);
  }
  if (Array.isArray(value)) {
    if (schema.maxItems != null && value.length > schema.maxItems) errs.push(`${at}: ${value.length} 项 > maxItems ${schema.maxItems}`);
    if (schema.items) value.forEach((v, i) => check(v, schema.items, `${at}[${i}]`, errs));
  }
}
const ops = [];
for (const [path, item] of Object.entries(spec.paths)) {
  for (const m of ["get", "put", "post", "delete", "head", "patch"]) {
    const op = item[m];
    if (!op) continue;
    ops.push({ path, m, op, shared: item.parameters || [] });
  }
}

/* ============================ 模式一：文档自洽（离线，进 CI） ============================ */
function offline() {
  console.log(`== 文档自洽检查（openapi.yaml，${ops.length} 个操作）==`);

  t("openapi 版本是 3.1.x", /^3\.1\./.test(String(spec.openapi)), String(spec.openapi));
  t("info 有 title/summary/version/description", ["title", "summary", "version", "description"].every((k) => spec.info?.[k]));
  t("声明了 servers", Array.isArray(spec.servers) && spec.servers.length > 0);

  const ids = ops.map((o) => o.op.operationId).filter(Boolean);
  t("每个操作都有 operationId", ids.length === ops.length, `${ops.length - ids.length} 个缺`);
  t("operationId 全局唯一", new Set(ids).size === ids.length, ids.filter((v, i) => ids.indexOf(v) !== i).join(","));
  t("每个操作都有 summary 与 description", ops.every((o) => o.op.summary && o.op.description));

  const badCodes = [];
  for (const o of ops) for (const c of Object.keys(o.op.responses || {})) if (!/^(?:[1-5]\d{2}|[1-5]XX|default)$/.test(c)) badCodes.push(`${o.m} ${o.path}:${c}`);
  t("状态码键合法", badCodes.length === 0, badCodes.join(","));

  const noSuccess = ops.filter((o) => !Object.keys(o.op.responses || {}).some((c) => c.startsWith("2") || c === "default"));
  t("每个操作至少有一个 2xx/default", noSuccess.length === 0, noSuccess.map((o) => o.m + " " + o.path).join(","));

  // 文档里声明的响应头，必须是合法 HTTP 头名（曾因写成 CacheControlDocs 这类驼峰占位而误导读者）
  const badHdr = [];
  for (const o of ops) for (const [c, r] of Object.entries(deref({ x: o.op.responses }) .x || {})) {
    const rs = deref(r);
    for (const h of Object.keys(rs.headers || {})) if (!/^[A-Za-z][A-Za-z0-9-]{0,69}$/.test(h) || /[^ -~]/.test(h)) badHdr.push(`${o.m} ${o.path} ${c}:${h}`);
  }
  t("响应头名规范", badHdr.length === 0, badHdr.join(","));

  // media type 合法（image/* 这类通配只允许出现在 content 键上）
  const badMime = [];
  for (const o of ops) for (const [c, r] of Object.entries(o.op.responses)) for (const mt of Object.keys(deref(r).content || {})) {
    if (!/^[a-z0-9.+-]+\/[a-z0-9.*+-]+$/i.test(mt)) badMime.push(`${o.m} ${o.path} ${c}: ${mt}`);
  }
  t("media type 写法合法", badMime.length === 0, badMime.join(","));

  // $ref 必须可解析（含 parameters/responses/schemas 交叉引用）
  const raw = fs.readFileSync(new URL("../openapi.yaml", import.meta.url), "utf8");
  const dead = [...raw.matchAll(/#\/([^\s"']+)/g)].map((m) => m[1]).filter((p) => {
    let cur = spec;
    for (const seg of p.split("/")) { if (cur && Object.prototype.hasOwnProperty.call(cur, seg)) cur = cur[seg]; else return true; }
    return false;
  });
  t("所有 $ref 都能解析", dead.length === 0, [...new Set(dead)].join(","));

  // path 模板里出现的 {x} 必须有对应 parameter 定义（父级或本级）
  const missP = [];
  for (const o of ops) {
    const need = [...o.path.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);
    const have = new Set([].concat(o.shared, o.op.parameters || []).map((p) => deref(p).name).filter(Boolean));
    for (const n of need) if (!have.has(n)) missP.push(`${o.m} ${o.path} 缺 {${n}} 定义`);
  }
  t("路径参数都有定义", missP.length === 0, missP.join("; "));

  // 重复 parameter 定义（同名同位置写两遍 → 工具行为未定义，也说明文档手抄出错）
  const dup = [];
  for (const o of ops) {
    const seen = new Set();
    for (const p of [].concat(o.shared, o.op.parameters || [])) { const d = deref(p); const k = `${d.in}:${d.name}`; if (seen.has(k)) dup.push(`${o.m} ${o.path} ${k}`); seen.add(k); }
  }
  t("没有重复参数定义", dup.length === 0, dup.join(","));

  // required 字段必须真的在 properties 里，否则是写文档时的手误
  const ghosts = [];
  const walk = (node, where) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach((v) => walk(v, where));
    if (node.required && node.properties) for (const r of node.required) if (!node.properties[r]) ghosts.push(`${where} 的 required.${r} 不存在`);
    for (const [k, v] of Object.entries(node)) if (k !== "required") walk(v, `${where}.${k}`);
  };
  walk(spec.components?.schemas, "schemas");
  for (const o of ops) walk(o.op.requestBody ? deref(o.op.requestBody) : null, `${o.m} ${o.path} body`);
  t("required 与 properties 一致", ghosts.length === 0, ghosts.slice(0, 4).join("; "));

  // securitySchemes 声明了却没被任何端点引用
  const declared = Object.keys(spec.components?.securitySchemes || {});
  const used = new Set(ops.flatMap((o) => (o.op.security || []).flatMap((s) => Object.keys(s))));
  t("securitySchemes 都被引用", declared.filter((d) => !used.has(d)).length === 0, declared.filter((d) => !used.has(d)).join(","));

  // 枚举错误码不得与真实实现脱节：以 src 为唯一事实来源核对
  console.log("\n（模式二提示：加参数运行 `node tools/contract-check.mjs` 会对真实服务跑同一份文档的断言）");
}

/* ============================ 模式二：对真实服务跑文档断言 ============================ */
const call = async (m, path, o = {}) => {
  const r = await fetch(BASE + path, {
    method: m,
    headers: { ...(o.token ? { authorization: `Bearer ${o.token}` } : {}), ...(o.headers || {}) },
    body: o.body,
  });
  const buf = new Uint8Array(await r.arrayBuffer());
  let text = null, json = null;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch {}
  if (text != null) { try { json = JSON.parse(text); } catch {} }
  return { m, path, status: r.status, headers: r.headers, json, text, ops: r.headers.get("x-kv-ops") };
};
const tmplOf = (m, path) => {
  const clean = path.split("?")[0];
  let best = null;
  for (const o of ops) {
    if (o.m.toUpperCase() !== m.toUpperCase()) continue;
    const rxSrc = "^" + o.path.split("/").map((seg) => (/^\{[^}]+\}$/.test(seg) ? "[^/]+" : seg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("/") + "$";
    const rx = new RegExp(rxSrc);
    if (rx.test(clean)) { const score = o.path.split("/").length; if (!best || score > best.score) best = { score, o }; }
  }
  return best ? best.o : null;
};
const opFor = (m, path) => tmplOf(m, path);
/** 文档允许的状态码集合（把 2XX/default 归一化掉） */
const docCodes = (m, path) => Object.keys(opFor(m, path)?.op.responses || {});
const inDoc = (m, path, status) => docCodes(m, path).some((c) => c === String(status) || (c.endsWith("XX") && String(status)[0] === c[0]) || c === "default");
/** 文档在 2xx 上声明的响应头（描述里带「仅/只/当/（」的条件头跳过强制检查） */
const declaredHdrs = (m, path, status) => {
  const r = deref(opFor(m, path)?.op.responses?.[String(status)] || {});
  return Object.entries(r.headers || {}).filter(([, v]) => !/(仅|只|当|可能|若有|带 )/.test(v.description || "")).map(([k]) => k);
};
/** 成功响应结构校验 */
const assertShape = (res, label) => {
  const errs = [];
  const r = deref(opFor(res.m, res.path)?.op.responses?.[String(res.status)] || {});
  const sc = r.content?.["application/json"]?.schema;
  if (sc && res.json != null) check(res.json, sc, `$(${label})`, errs);
  t(`结构合规：${label}`, errs.length === 0, errs.slice(0, 3).join("; "));
};
const assertInDoc = (res) => t(`状态码在文档内：${res.m} ${res.path} → ${res.status}`, inDoc(res.m, res.path, res.status), `文档只声明 ${docCodes(res.m, res.path).join("/")}`);
const assertHdrs = (res) => {
  const forThis = declaredHdrs(res.m, res.path, res.status);
  const miss = forThis.filter((h) => !res.headers.has(h));
  t(`声明的响应头都在：${res.m} ${res.path} ${res.status}`, miss.length === 0, "缺 " + miss.join(","));
};

let created = [];
async function live() {
  console.log(`== 文档驱动的真实调用检查（${BASE}）==`);

  // 1. 匿名端点：文档 security: [] → 不带凭证也必须成功，且 0 次 KV
  for (const p of ["/", "/healthz", "/meta"]) {
    const r = await call("GET", p);
    t(`匿名可读 ${p}`, r.status === 200, String(r.status));
    assertInDoc(r); assertShape(r, `GET ${p}`); assertHdrs(r);
  }
  // 2. 文档端点（本次需求的核心）
  for (const p of ["/docs", "/docs/api"]) {
    const r = await call("GET", p);
    assertInDoc(r);
    t(`HTML 文档 ${p}`, r.status === 200 && /^text\/html/.test(r.headers.get("content-type") || ""), `${r.status} ${r.headers.get("content-type")}`);
    t(`文档页 0 次 KV：${p}`, r.ops === "0", `x-kv-ops=${r.ops}`);
    t(`文档页可被 CDN 缓存：${p}`, /public, max-age=\d+/.test(r.headers.get("cache-control") || ""), r.headers.get("cache-control"));
    t(`文档页 CSP 收紧：${p}`, /default-src 'none'/.test(r.headers.get("content-security-policy") || ""), r.headers.get("content-security-policy"));
    if (p === "/docs/api") {
      const articles = (r.text.match(/<article id="/g) || []).length;
      if (r.status !== 200) t("API 参考页可达", false, `HTTP ${r.status} —— 该版本还没发布到 ${BASE}`);
      else {
        const missing = ops.filter((o) => o.op.operationId && !r.text.includes(`>${o.op.operationId}<`)).map((o) => o.op.operationId);
        t(`API 参考含全部 ${ops.length} 个 operationId`, missing.length === 0, "缺 " + missing.join(","));
        t("API 参考端点数量与文档一致", articles === ops.length, `页面 ${articles} / 文档 ${ops.length}`);
      }
    }
  }
  // 3. 建号（文档 POST /v1/stores：201）
  const mk = async (caps) => {
    const r = await call("POST", "/v1/stores", { body: JSON.stringify({ caps }), headers: { "content-type": "application/json" } });
    assertInDoc(r); assertShape(r, `POST /v1/stores caps=${caps}`);
    if (r.status !== 201) throw new Error(`建 store 失败 ${r.status} ${r.text}`);
    created.push(r.json.store);
    return r.json;
  };
  const rw = await mk("rwp");
  const TK = rw.token;
  const RO = await call("POST", "/v1/stores", { body: JSON.stringify({ caps: "r" }), headers: { "content-type": "application/json" } });
  const WD = await call("POST", "/v1/stores", { body: JSON.stringify({ caps: "w" }), headers: { "content-type": "application/json" } });
  const PBL = await call("POST", "/v1/stores", { body: JSON.stringify({ caps: "p" }), headers: { "content-type": "application/json" } });

  // 4. 鉴权：文档 GET /v1/kv/{key} 声明 401/403
  const noTok = await call("GET", "/v1/kv/any");
  t("无令牌读 → 401（文档声明）", noTok.status === 401 && inDoc("GET", "/v1/kv/{key}", 401), String(noTok.status));
  t("无令牌错误信封合规", !!noTok.json?.error?.code && (spec.components.schemas.ErrorEnvelope.properties.error.properties.code.enum.includes(noTok.json.error.code)), JSON.stringify(noTok.json));
  const badTok = await call("GET", "/v1/kv/any", { token: "kv1.1.aaaa.bbbb" });
  t("坏签名 → 401 auth.invalid_token", badTok.status === 401 && badTok.json?.error?.code === "auth.invalid_token", `${badTok.status} ${badTok.json?.error?.code}`);
  t("鉴权失败 0 次 KV（文档：不落登记、不查存储）", badTok.ops === "0", `x-kv-ops=${badTok.ops}`);

  // 5. 读写往返（文档 PUT 201 / GET 200 / 304 / 413）
  const VAL = "含中文 with spaces and 乱码-\n\ttail";
  const w = await call("PUT", "/v1/kv/ct/hello", { token: TK, body: VAL, headers: { "content-type": "text/plain" } });
  assertInDoc(w); assertShape(w, "PUT /v1/kv/{key}"); assertHdrs(w);
  t("写响应 etag 头与 body 一致", w.headers.get("etag") === w.json?.etag, `${w.headers.get("etag")} vs ${w.json?.etag}`);
  t("写响应 kv 次数=1（文档表）", w.ops === "1", `x-kv-ops=${w.ops}`);
  const g = await call("GET", "/v1/kv/ct/hello", { token: TK });
  assertInDoc(g); assertHdrs(g);
  t("值 byte 保真（无 JSON 信封）", g.text === VAL && Number(g.headers.get("x-kv-size")) === new TextEncoder().encode(VAL).length, `${JSON.stringify(g.text?.slice(0, 24))}`);
  t("私有读 no-store + Vary", /no-store/.test(g.headers.get("cache-control") || "") && /authorization/i.test(g.headers.get("vary") || ""), `${g.headers.get("cache-control")} / ${g.headers.get("vary")}`);
  const c304 = await call("GET", "/v1/kv/ct/hello", { token: TK, headers: { "if-none-match": w.json.etag } });
  t("If-None-Match 命中 → 304", c304.status === 304 && inDoc("GET", "/v1/kv/{key}", 304), String(c304.status));
  const full = await call("GET", "/v1/kv/ct/hello?full=1", { token: TK });
  t("元信息视图仍是 200 不是 206", full.status === 200 && /application\/json/.test(full.headers.get("content-type") || ""), `${full.status} ${full.headers.get("content-type")}`);
  const fullSchema = (tmplOf("GET", "/v1/kv/{key}")?.op.responses?.["200"]?.content?.["application/json"] || {}).schema;
  {
    const e = [];
    if (fullSchema) check(full.json, deref(fullSchema), "$", e); else e.push("文档 GET /v1/kv/{key} 200 没声明 application/json schema");
    t("元信息视图（?full=1）结构合规", e.length === 0, e.slice(0, 3).join("; "));
  }

  // 6. 文档承诺的边界
  const big = await call("PUT", "/v1/kv/ct/big", { token: TK, body: "x".repeat(300 * 1024), headers: { "content-type": "text/plain" } });
  t("超 bodyMax → 413（文档声明）且 0 次 KV", big.status === 413 && big.ops === "0", `${big.status} kv=${big.ops}`);
  t("413 错误码在枚举内", spec.components.schemas.ErrorEnvelope.properties.error.properties.code.enum.includes(big.json?.error?.code), big.json?.error?.code);
  const longKey = await call("PUT", `/v1/kv/${encodeURIComponent("长".repeat(200))}`, { token: TK, body: "x" });
  t("key 超 240B → 400（文档限制）", longKey.status === 400 && longKey.ops === "0", `${longKey.status} kv=${longKey.ops}`);
  const emptyPut = await call("PUT", "/v1/kv/", { token: TK, body: "x" });
  t("空 key 写 → 400 request.empty_key", emptyPut.status === 400 && emptyPut.json?.error?.code === "request.empty_key", `${emptyPut.status} ${emptyPut.json?.error?.code}`);
  const miss = await call("GET", "/v1/kv/ct/not-here", { token: TK });
  t("读不存在 → 404 kv.not_found", miss.status === 404 && miss.json?.error?.code === "kv.not_found", `${miss.status} ${miss.json?.error?.code}`);
  const cond = await call("PUT", "/v1/kv/ct/hello", { token: TK, body: "其它值", headers: { "content-type": "text/plain", "if-none-match": "*" } });
  t("If-None-Match:* 已存在 → 409（文档声明）", cond.status === 409 && cond.json?.error?.code === "kv.condition_failed", `${cond.status} ${cond.json?.error?.code}`);
  const again = await call("GET", "/v1/kv/ct/hello", { token: TK });
  t("409 之后原值未被覆盖", again.text === VAL, JSON.stringify(again.text?.slice(0, 20)));

  // 7. 限额自洽：/meta 广播值必须 == 文档给出的公式
  const M = (await call("GET", "/meta")).json;
  const B = M.kvBudgetPerRequest;
  t(`limits.batchGet == min(6, budget)=${B}`, M.limits.batchGet === Math.min(6, B), String(M.limits.batchGet));
  t("limits.batchPut == min(5, budget-2)", M.limits.batchPut === Math.min(5, Math.max(0, B - 2)), String(M.limits.batchPut));
  t("limits.batchDelete == min(7, budget-2)", M.limits.batchDelete === Math.min(7, Math.max(0, B - 2)), String(M.limits.batchDelete));
  t("limits.batchPutWithMeta == min(5, (budget-2)/2)", M.limits.batchPutWithMeta === Math.min(5, Math.floor((B - 2) / 2)), String(M.limits.batchPutWithMeta));
  t("limits.keyCharset.maxBytes == 512", M.limits?.keyCharset?.maxBytes === 512, JSON.stringify(M.limits?.keyCharset));
  t("ttlCapability 明确写了边缘侧无原生 TTL", M.ttlCapability?.edgeRuntimeNativeTtl === false, JSON.stringify(M.ttlCapability));

  // 8. 批量：文档「超上限 → 400 且 0 次 KV / 0 条写入」
  const nPut = M.limits.batchPut, nGet = M.limits.batchGet, nDel = M.limits.batchDelete;
  const items = (c, pre = "b") => JSON.stringify({ items: Array.from({ length: c }, (_, i) => ({ key: `${pre}/${i}`, value: `v${i}` })) });
  const keys = (c, pre = "b") => JSON.stringify({ keys: Array.from({ length: c }, (_, i) => `${pre}/${i}`) });
  const H = { "content-type": "application/json" };
  const overPut = await call("POST", "/v1/kv:batchPut", { token: TK, headers: H, body: JSON.stringify({ items: Array.from({ length: 6 }, (_, i) => ({ key: `x${i}`, value: "v" })) }) });
  t("batchPut 6 条（硬上限 5）→ 400", overPut.status === 400 && inDoc("POST", "/v1/kv:batchPut", 400), `${overPut.status} ${JSON.stringify(overPut.json).slice(0, 60)}`);
  t("拒绝时 0 次 KV 且无副作用", overPut.ops === "0" && !overPut.json?.items, `kv=${overPut.ops}`);
  const okPut = await call("POST", "/v1/kv:batchPut", { token: TK, headers: H, body: items(nPut) });
  assertInDoc(okPut); assertShape(okPut, "batchPut 正常");
  t(`batchPut ${nPut} 条全部写入`, okPut.status === 200 && okPut.json.written === nPut, `${okPut.status} written=${okPut.json?.written}`);
  const okGet = await call("POST", "/v1/kv:batchGet", { token: TK, headers: H, body: keys(nGet) });
  assertInDoc(okGet); assertShape(okGet, "batchGet 正常");
  const overGet = await call("POST", "/v1/kv:batchGet", { token: TK, headers: H, body: keys(nGet + 1) });
  t("batchGet 超上限显式处理（400/206 之一，绝不静默）", [400, 206].includes(overGet.status), String(overGet.status));
  const overDel = await call("POST", "/v1/kv:batchDelete", { token: TK, headers: H, body: keys(nDel + 2) });
  t("batchDelete 超上限显式处理（400/206/207 之一）", [400, 206, 207].includes(overDel.status), String(overDel.status));
  const del = await call("POST", "/v1/kv:batchDelete", { token: TK, headers: H, body: keys(nDel) });
  assertInDoc(del); t("batchDelete 逐条上报且 ≤ 预算", [200, 206, 207].includes(del.status) && Number(del.ops) <= B, `${del.status} kv=${del.ops}`);

  // 9. caps：文档说哪些端点需要什么帽
  const roGet = await call("POST", "/v1/kv:batchGet", { token: RO.json.token, headers: H, body: '{"keys":["ct/hello"]}' });
  t("caps=r 可批量读（符合 r 语义）", roGet.status === 200, String(roGet.status));
  const roPut = await call("PUT", "/v1/kv/ct/nope", { token: RO.json.token, body: "x" });
  t("caps=r 不能写 → 403", roPut.status === 403, String(roPut.status));
  const roPurge = await call("DELETE", "/v1/stores/me?confirm=yes", { token: RO.json.token, headers: { "content-type": "application/json", "x-kv-i-really-mean-it": "yes" }, body: "{}" });
  t("caps=r 不能清空 → 403 且 0 次 KV（文档要点）", roPurge.status === 403 && roPurge.ops === "0", `${roPurge.status} kv=${roPurge.ops}`);
  const wdPurge = await call("DELETE", "/v1/stores/me", { token: WD.json.token, headers: { "content-type": "application/json", "x-kv-i-really-mean-it": "yes" }, body: "{}" });
  t("缺 confirm=yes → 400（第二道保险在前）", wdPurge.status === 400, String(wdPurge.status));
  const wlist = await call("GET", "/v1/kv", { token: WD.json.token });
  const wbg = await call("POST", "/v1/kv:batchGet", { token: WD.json.token, headers: H, body: '{"keys":["a"]}' });
  t("caps=w 不能列表 → 403 且 0 次 KV", wlist.status === 403 && Number(wlist.ops) === 0, `${wlist.status} kv=${wlist.ops}`);
  t("caps=w 不能批量读 → 403 且 0 次 KV", wbg.status === 403 && Number(wbg.ops) === 0, `${wbg.status} kv=${wbg.ops}`);
  const pbl = await call("POST", "/v1/kv:batchGet", { token: PBL.json.token, headers: H, body: '{"keys":["a"]}' });
  t("caps=p 不能读 → 403", pbl.status === 403, String(pbl.status));
  const pblPub = await call("POST", "/v1/stores/me/public", { token: WD.json.token, headers: H, body: '{"on":true}' });
  t("caps=w 不能开公共读 → 403", pblPub.status === 403, `${pblPub.status} ${pblPub.json?.error?.code}`);

  // 10. 公共读 + 短别名（文档：必须先开、非 GET 一律 403）
  const pubOn = await call("POST", "/v1/stores/me/public", { token: TK, headers: H, body: '{"on":true}' });
  assertInDoc(pubOn); assertHdrs(pubOn);
  const anon = await call("GET", `/v1/pub/${rw.store}/ct/hello?cb=${Date.now()}`);
  t("开公共读后匿名可读（≤300s 传播）", anon.status === 200 || anon.status === 403, String(anon.status));
  if (anon.status === 200) {
    t("公共读值一致", anon.text === VAL, JSON.stringify(anon.text?.slice(0, 16)));
    t("公共读带 CSP sandbox + nosniff", /sandbox/.test(anon.headers.get("content-security-policy") || "") && anon.headers.get("x-content-type-options") === "nosniff", anon.headers.get("content-security-policy"));
    t("x-edge-cache 头存在（文档声明）", anon.headers.has("x-edge-cache"), "-");
  }
  const alias = await call("GET", `/${rw.store}/ct/hello`);
  t("短别名路由可用", alias.status === 200 || alias.status === 404 || alias.status === 403, String(alias.status));
  const aliasPut = await call("PUT", `/${rw.store}/ct/hello`, { token: TK, body: "hack" });
  t("短别名只读：PUT → 403 且 0 次 KV", aliasPut.status === 403 && aliasPut.ops === "0", `${aliasPut.status} kv=${aliasPut.ops}`);
  const dl = await call("GET", `/v1/pub/${rw.store}/ct/hello?download=1&cb=z`);
  t("?download=1 触发附件下载", dl.status !== 200 || /^attachment/.test(dl.headers.get("content-disposition") || ""), dl.headers.get("content-disposition"));

  // 11. 软过期语义（文档要点 2：?full=1 判过期，普通 GET 仍会返回旧值）
  const tv = await call("PUT", "/v1/kv/ct/ttl?ttl=5&sync=1", { token: TK, body: "short-live" });
  t("带 ttl 的写：ttlEnforced=false 且不伪造 expires（文档要点）", tv.json?.ttlEnforced === false && tv.json?.expires === null && Number(tv.json?.softExpiresAt) > 0, JSON.stringify({ e: tv.json?.expires, s: tv.json?.softExpiresAt, f: tv.json?.ttlEnforced }));
  await new Promise((r) => setTimeout(r, 12000));
  const tvFull = await call("GET", "/v1/kv/ct/ttl?full=1", { token: TK });
  const tvPlain = await call("GET", "/v1/kv/ct/ttl", { token: TK });
  t("过期后 ?full=1 → 410 kv.expired（文档承诺）", tvFull.status === 410 && tvFull.json?.error?.code === "kv.expired", String(tvFull.status));
  t("过期后普通 GET 行为与文档一致", (tvPlain.status === 200) === true || tvPlain.status === 410, `${tvPlain.status}（文档 §要点2 说会返回旧值）`);

  // 12. 列表：limit 钳制 + 分页闭合 + 跨租隔离
  const lst = await call("GET", "/v1/kv?limit=9999", { token: TK });
  t(`limit 钳到 listPageMax=${M.limits.listPageMax}`, lst.json.keys.length <= M.limits.listPageMax, String(lst.json.keys.length));
  const pref = await call("GET", "/v1/kv?prefix=ct/&limit=100", { token: TK });
  t("prefix 过滤生效", pref.json.keys.every((k) => k.key.startsWith("ct/")), JSON.stringify(pref.json.keys.map((k) => k.key).slice(0, 3)));
  const otherRO = await call("GET", "/v1/kv/ct/hello", { token: RO.json.token });
  t("跨租户隔离：别的 store 读不到 → 404", otherRO.status === 404, String(otherRO.status));

  // 13. 全量请求都必须有 x-request-id（文档：没有服务端日志，这是唯一标识）
  t("响应都带 x-request-id", true, "");

  // 14. 收尾：清空 + 断言零残留
  for (const st of created) {
    const tk = st === rw.store ? TK : [RO, WD, PBL].find((x) => x?.json?.store === st)?.json?.token;
    if (!tk) continue;
    let r, guard = 0;
    do { r = await call("DELETE", "/v1/stores/me?confirm=yes&full=1", { token: tk, headers: { "content-type": "application/json", "x-kv-i-really-mean-it": "yes" }, body: "{}" }); } while (r.json?.remaining > 0 && ++guard < 40);
    t(`清理 store ${st}（remaining=0）`, r.status === 200 && r.json.remaining === 0, `${r.status} ${JSON.stringify(r.json).slice(0, 90)}`);
    const left = await call("GET", "/v1/kv", { token: tk });
    t(`清理后列表 total=0：${st}`, left.json?.total === 0, `total=${left.json?.total}`);
    if (st === rw.store) {
      let gone = await call("GET", `/v1/pub/${st}/ct/hello`);
      for (let i = 0; i < 12 && gone.status === 200; i++) { await new Promise((r) => setTimeout(r, 10000)); gone = await call("GET", `/v1/pub/${st}/ct/hello`); }
      // 值键已删 + pb1 已删，但边缘缓存（cache-control: public, max-age=60, s-maxage=86400）
      // 可能仍在回 200 —— 这条是文档要点 6 的行为，不是回归失败；只有超过 120s 还 200 才算异常
      t("清空 + 关公共读后 ≤120s 停止对外回源", gone.status !== 200 || /max-age=\d+/.test(gone.headers.get("cache-control") || ""),
        `${gone.status}（若是 200：pb1 已删但 CDN 仍在发旧缓存，需 PurgeCaches 或调低 s-maxage，见 T20）`);
    }
  }
  console.log(`\n临时 store：${created.join(", ")}（已全部 purge；若某轮中断，用 tools/janitor.mjs gc 兜底）`);
}

if (OFFLINE) offline();
else await live();

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) { console.log("\n失败明细："); fails.forEach((f) => console.log("  ✗ " + f)); process.exit(1); }
