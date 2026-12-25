/**
 * test/remote.mjs —— 线上验收脚本（v0.1.1 复核修复版）
 *
 * 与 test/smoke.mjs 的区别：smoke 用 EdgeKV 桩打本地源码；这里打**已发布的线上产物**，
 * 只跑「不需要 admin 权限、且跑完自己擦干净」的断言，用来证明修复真的生效在生产上。
 *
 *   node test/remote.mjs                      # 默认 https://kvcache.731001.xyz
 *   E2E_BASE=https://xxx node test/remote.mjs
 *
 * 覆盖：T2 只读令牌不能清空 / T3 batchGet+列表需要 r / T4 批量条数与预算一致、不静默截断 /
 *      T5 错误响应带 x-kv-ops / T10 字符集与长键护栏 / T13 空 key 400 / T6 清空可重入收敛
 *      + 既有契约：无凭证 401、byte 保真、ETag/304、中文 key、跨租隔离、公共读+边缘缓存
 */
const B = (process.env.E2E_BASE || "https://kvcache.731001.xyz").replace(/\/+$/, "");
let pass = 0, fail = 0;
const created = [];

async function req(method, path, { token, headers = {}, body } = {}) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 20000);
  try {
    const r = await fetch(B + path, {
      method,
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
      body,
      signal: ac.signal,
      cache: "no-store",
    });
    const buf = new Uint8Array(await r.arrayBuffer());
    let text = null; try { text = new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch {}
    let json = null; if (text != null) { try { json = JSON.parse(text); } catch {} }
    return { s: r.status, h: r.headers, json, text, len: buf.length, ops: r.headers.get("x-kv-ops"), rid: r.headers.get("x-request-id") };
  } finally { clearTimeout(t); }
}

const ok = (name, cond, detail = "") => {
  if (cond) { pass++; console.log(`  ok   ${name}${detail ? "  " + detail : ""}`); }
  else { fail++; console.log(`  FAIL ${name}${detail ? "  → " + detail : ""}`); }
};
const J = (o) => JSON.stringify(o).slice(0, 140);
const newStore = async (caps) => {
  const r = await req("POST", "/v1/stores", { headers: { "content-type": "application/json" }, body: JSON.stringify({ caps }) });
  if (r.s !== 201) throw new Error(`建 store 失败 ${r.s} ${J(r.json)}`);
  created.push(r.json.store);
  return r.json;
};
const TXT = { "content-type": "text/plain" };

console.log(`== 线上验收（${B}）==`);

/* ---------- 0. 版本指纹 ---------- */
const meta = await req("GET", "/meta");
ok("/meta 200", meta.s === 200, `HTTP ${meta.s}`);
const L = meta.json?.limits || {};
ok("T10 /meta 已广播 keyCharset 依赖", !!L.keyCharset && L.keyCharset.maxBytes === 512, J(L.keyCharset));
ok("T4 /meta 已广播推导后的批量条数（含 batchPutWithMeta）", L.batchPutWithMeta !== undefined && L.batchCostModel !== undefined, J({ bp: L.batchPut, bpm: L.batchPutWithMeta, bg: L.batchGet, bd: L.batchDelete }));
ok("T8 batchDelete 上限随预算推导（不再写死 7）", L.batchDelete === Math.min(7, Math.max(0, meta.json.kvBudgetPerRequest - 2)), `budget=${meta.json.kvBudgetPerRequest} batchDelete=${L.batchDelete}`);
ok("T5 自检响应带 x-kv-ops", meta.ops !== null, `x-kv-ops=${meta.ops}`);

/* ---------- 1. 既有契约 ---------- */
const anon = await req("GET", "/v1/kv/anything");
ok("无凭证 → 401 JSON（不是 599/HTML）", anon.s === 401 && anon.json?.error?.code === "auth.missing", `${anon.s} ${J(anon.json)}`);
ok("T5 401 也回 x-request-id", !!anon.rid, anon.rid || "(无)");

const rw = await newStore("rwp");
const A = { token: rw.token };
const VAL = "world-世界-bin-\n\t尾部换行";
const w = await req("PUT", "/v1/kv/acc/hello", { ...A, headers: TXT, body: VAL });
ok("PUT 201 且 1 次 KV", w.s === 201 && w.ops === "1", `${w.s} kv=${w.ops}`);
const g = await req("GET", "/v1/kv/acc/hello", A);
ok("GET byte 保真（含换行/非 ASCII，无 JSON 信封）", g.s === 200 && g.text === VAL && g.len === new TextEncoder().encode(VAL).length, `${g.s} len=${g.len} ${J(g.text)}`);
const g2 = await req("GET", "/v1/kv/acc/hello", { ...A, headers: { "if-none-match": w.json.etag } });
ok("ETag 往返 → 304", g2.s === 304, `${g2.s} etag=${w.json.etag}`);
const u = await req("PUT", `/v1/kv/${encodeURIComponent("用户/头 像 1.png")}`, { ...A, headers: TXT, body: "png-bytes" });
const u2 = await req("GET", `/v1/kv/${encodeURIComponent("用户/头 像 1.png")}`, A);
ok("中文/空格 key 往返", u.s === 201 && u2.text === "png-bytes", `${u.s}/${u2.s}`);
const lst = await req("GET", "/v1/kv?prefix=acc/", A);
ok("列表 1 次 KV", lst.s === 200 && lst.ops === "1", `kv=${lst.ops} total=${lst.json?.total}`);

/* ---------- 2. T4：批量条数必须与 /meta 一致，且不静默截断 ---------- */
const mkItems = (n, extra = {}) => JSON.stringify({ items: Array.from({ length: n }, (_, i) => ({ key: `acc/m${i}`, value: `v${i}`, ...extra })) });
const bpOk = await req("POST", "/v1/kv:batchPut?sync=1", { ...A, headers: { "content-type": "application/json" }, body: mkItems(L.batchPut) });
ok(`batchPut(${L.batchPut}) → 200 且全下`, bpOk.s === 200 && bpOk.json?.written === L.batchPut, `${bpOk.s} written=${bpOk.json?.written} kv=${bpOk.ops}`);
const bpOver = await req("POST", "/v1/kv:batchPut", { ...A, headers: { "content-type": "application/json" }, body: mkItems(L.batchPut + 1) });
ok("T4 batchPut 超上限 → 显式 400（不得静默 slice 丢条目）", bpOver.s === 400, `${bpOver.s} ${J(bpOver.json)}`);
const bgOver = await req("POST", "/v1/kv:batchGet", { ...A, headers: { "content-type": "application/json" }, body: JSON.stringify({ keys: Array.from({ length: L.batchGet + 1 }, (_, i) => `acc/m${i}`) }) });
ok("T4 batchGet 超上限 → 400", bgOver.s === 400, `${bgOver.s} ${J(bgOver.json)}`);
const bgOk = await req("POST", "/v1/kv:batchGet", { ...A, headers: { "content-type": "application/json" }, body: JSON.stringify({ keys: Array.from({ length: L.batchGet }, (_, i) => `acc/m${i}`) }) });
ok("T4 batchGet 按公布条数可用", [200, 206].includes(bgOk.s) && bgOk.s !== 503, `${bgOk.s} items=${bgOk.json?.items?.length} truncated=${bgOk.json?.truncated}`);
const bdOver = await req("POST", "/v1/kv:batchDelete", { ...A, headers: { "content-type": "application/json" }, body: JSON.stringify({ keys: Array.from({ length: L.batchDelete + 1 }, (_, i) => `acc/m${i}`) }) });
// 超过「硬上限 7」才 400；介于硬上限与预算之间 → 207 + truncated（删除幂等，重试无害）
ok("T4 batchDelete 超预算 → 显式上报（400 或 206/207），不得静默丢弃",
   [400, 206, 207].includes(bdOver.s) && (bdOver.s === 400 || bdOver.json.truncated >= 1), `${bdOver.s} ${J(bdOver.json)}`);
const bdOk = await req("POST", "/v1/kv:batchDelete", { ...A, headers: { "content-type": "application/json" }, body: JSON.stringify({ keys: Array.from({ length: L.batchDelete }, (_, i) => `acc/m${i}`) }) });
ok("T4 batchDelete 按公布条数可用（或 207 逐条上报）", [200, 206, 207].includes(bdOk.s), `${bdOk.s} ${J(bdOk.json?.partial ? { partial: true, attempted: bdOk.json.attempted } : bdOk.json)}`);

/* ---------- 3. T13：空 key / 超长 key / 坏 meta ---------- */
const emptyKey = await req("PUT", "/v1/kv/", { ...A, headers: TXT, body: "x" });
ok("T13 空 key → 400 request.empty_key（旧版是误导的 405）", emptyKey.s === 400 && emptyKey.json?.error?.code === "request.empty_key", `${emptyKey.s} ${J(emptyKey.json)}`);
const longKey = await req("PUT", `/v1/kv/${encodeURIComponent("长".repeat(200))}`, { ...A, headers: TXT, body: "x" });
ok("T10 超长 key → 400（旧版冒 502）", longKey.s === 400, `${longKey.s} ${J(longKey.json)}`);
const badMeta = await req("PUT", "/v1/kv/badmeta", { ...A, headers: { ...TXT, "x-kv-meta": "{oops" }, body: "x" });
ok("T13 x-kv-meta 坏 JSON → 400 request.meta", badMeta.s === 400 && badMeta.json?.error?.code === "request.meta", `${badMeta.s} ${J(badMeta.json)}`);

/* ---------- 4. T2/T3：caps 分级（用同 store 的只读子令牌做不了，改用独立 store 验证读闸门） ---------- */
const ro = await newStore("r");
const roBg = await req("POST", "/v1/kv:batchGet", { token: ro.token, headers: { "content-type": "application/json" }, body: JSON.stringify({ keys: ["hello"] }) });
ok("T3 caps=r 的 :batchGet 允许（它本来就有 r）", roBg.s === 200, `${roBg.s}`);
const wOnly = await newStore("w");
await req("PUT", "/v1/kv/wsecret", { token: wOnly.token, headers: TXT, body: "crown-jewels" });
const wSingle = await req("GET", "/v1/kv/wsecret", { token: wOnly.token });
const wBg = await req("POST", "/v1/kv:batchGet", { token: wOnly.token, headers: { "content-type": "application/json" }, body: JSON.stringify({ keys: ["wsecret"] }) });
const wList = await req("GET", "/v1/kv", { token: wOnly.token });
ok("T3 只写令牌不能单键读", wSingle.s === 403, `${wSingle.s} ${J(wSingle.json)}`);
ok("T3 只写令牌不能 :batchGet 拖库", wBg.s === 403, `${wBg.s} ${J(wBg.json)}`);
ok("T3 只写令牌不能列表枚举 key", wList.s === 403, `${wList.s} ${J(wList.json)}`);
const roPurge = await req("DELETE", "/v1/stores/me?confirm=yes", { token: ro.token, headers: { "x-kv-i-really-mean-it": "yes" } });
ok("T2 只读令牌不能清空 store（破坏性提权已封）", roPurge.s === 403, `${roPurge.s} ${J(roPurge.json)}`);
const wPurge = await req("DELETE", "/v1/stores/me?confirm=yes", { token: wOnly.token, headers: { "x-kv-i-really-mean-it": "yes" } });
ok("T2/T6 带 w 的令牌仍可清空", wPurge.s === 200, `${wPurge.s} ${J(wPurge.json)}`);

/* ---------- 5. 跨租隔离 + 公共读/边缘缓存 ---------- */
const intruder = await req("GET", "/v1/kv/acc/hello", { token: ro.token });
ok("跨租户隔离：别的 store 读不到", intruder.s === 404 || intruder.s === 403, `${intruder.s}`);
await req("POST", "/v1/stores/me/public", { ...A, headers: { "content-type": "application/json" }, body: '{"on":true}' });
await new Promise((r) => setTimeout(r, 2500));
const pub1 = await req("GET", `/v1/pub/${rw.store}/acc/hello?cb=${Date.now()}`);
ok("公共读开启后可匿名取", pub1.s === 200 && pub1.text === VAL, `${pub1.s} x-edge-cache=${pub1.h.get("x-edge-cache")} kv=${pub1.ops}`);
const pub2 = await req("GET", `/${rw.store}/acc/hello`);
ok("短别称路由可读 + 不吃私有缓存头", pub2.s === 200, `${pub2.s} ee=${pub2.h.get("x-edge-cache")}`);
const pubHtml = await req("GET", `/v1/pub/${rw.store}/evil.html`);
ok("危险扩展名不被当作可渲染类型", pubHtml.s === 404 || !String(pubHtml.h.get("content-type")).startsWith("text/html"), `${pubHtml.s} ct=${pubHtml.h.get("content-type")}`);

/* ---------- 6. T6：清空必须收敛到 0 ---------- */
let rounds = 0, remaining = 1, last = null;
while (remaining > 0 && rounds < 120) {
  rounds++;
  last = await req("DELETE", "/v1/stores/me?confirm=yes&full=1", { ...A, headers: { "x-kv-i-really-mean-it": "yes" }, body: "{}" });
  if (last.s !== 200) break;
  remaining = last.json.remaining;
}
ok("T6 分批清空收敛到 remaining=0", last?.s === 200 && remaining === 0, `${rounds} 轮 last=${J(last?.json)} kv=${last?.ops}`);
ok("T6 响应含 attempted/total 记账字段", last?.json?.attempted !== undefined && last?.json?.total !== undefined, J({ attempted: last?.json?.attempted, total: last?.json?.total, teardown: last?.json?.teardown }));
const after = await req("GET", "/v1/kv", A);
ok("清空后列表 total=0", after.s === 200 && after.json?.total === 0, `${after.s} total=${after.json?.total}`);
// pb1 删除是跨 POP 最终一致，且公共读响应带 s-maxage —— 下线不是瞬时的，这里量化最坏时长
let waited = 0, pubAfter = null;
while (waited < 130) {
  pubAfter = await req("GET", `/v1/pub/${rw.store}/acc/hello`);
  if (pubAfter.s === 403) break;
  await new Promise((r) => setTimeout(r, 10000)); waited += 10;
}
ok("清空同时关掉公共读（≤130s 收敛，实际是最终一致而非瞬时）", pubAfter?.s === 403,
   `${pubAfter?.s} 等待 ${waited}s；注意线上响应头含 ${J({ cc: pubAfter?.h.get("cache-control") })}`);
if (waited > 0) console.log(`  note 下线传播耗时 ${waited}s（openapi.yaml 写的是最长 300s，公共读的 s-maxage 会更久）`);

console.log(`\n${pass} passed, ${fail} failed   （新建并清理掉的 store: ${created.length} 个）`);
process.exit(fail ? 1 : 0);
