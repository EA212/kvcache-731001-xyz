// 线上验证脚本：验证「函数内置 Cache API 是否可用 + 命中后是否 0 次 KV」
//   node test/live.mjs                      # 默认 https://kvcache.731001.xyz
//   E2E_BASE=https://xxx node test/live.mjs
const B = (process.env.E2E_BASE || "https://kvcache.731001.xyz").replace(/\/+$/, "");
const f = async (p, o = {}, ms = 15000) => {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), ms);
  try { const r = await fetch(B + p, { ...o, signal: ac.signal, cache: "no-store" }); const txt = await r.text(); return { s: r.status, h: r.headers, txt }; }
  catch (e) { return { s: 0, txt: "ERR " + e.name }; } finally { clearTimeout(t); }
};
// 1) 等新版本生效（/healthz 出现 edgeCache 字段）
let ver = null;
for (let i = 0; i < 14; i++) {
  const r = await f("/healthz");
  try { const j = JSON.parse(r.txt); if ("edgeCache" in j) { ver = j; break; } } catch {}
  console.log(`.. 第 ${i + 1} 次探测：${r.s} ${r.txt.slice(0, 70)}`);
  await new Promise((s) => setTimeout(s, 12000));
}
if (!ver) { console.log("新版本还没上线（/healthz 还没有 edgeCache 字段），稍后再测"); process.exit(0); }
console.log("\n[1] 运行时是否提供内置 Cache API → edgeCache =", ver.edgeCache, " budget =", ver.budget);

const s = await f("/v1/stores", { method: "POST", headers: { "content-type": "application/json" }, body: '{"caps":"rwp"}' });
const { token: TK, store: ST } = JSON.parse(s.txt);
const A = { authorization: `Bearer ${TK}`, "content-type": "text/plain" };
console.log("[2] store =", ST);

const w = await f(`/v1/kv/pub-target?sync=1`, { method: "PUT", headers: A, body: "cached-value-1" });
console.log("[3] 写值 →", w.s, "kv=", w.h.get("x-kv-ops"));

await f("/v1/stores/me/public", { method: "POST", headers: { ...A, "content-type": "application/json" }, body: '{"on":true}' });
await new Promise((r) => setTimeout(r, 3000));

for (let i = 1; i <= 4; i++) {
  const r = await f(`/v1/pub/${ST}/pub-target?cb=${i}`, { headers: A });
  console.log(`[4.${i}] 公共读 → ${r.s} x-edge-cache=${r.h.get("x-edge-cache")} kv=${r.h.get("x-kv-ops")} cc="${r.h.get("cache-control")}" len=${r.txt.length}`);
}
const hit = (await f(`/v1/pub/${ST}/pub-target?cb=x`)).h.get("x-edge-cache");
console.log("\n[5] 判定：", hit === "HIT" ? "★ 函数内置 Cache API 生效，完全不需要站点缓存规则" : "缓存未命中（可能 LRU 未驻留或该 POP 未写入）");

// 变体隔离 + 私有路径不吃缓存
const d = await f(`/v1/pub/${ST}/pub-target?download=1&cb=y`);
console.log("[6] ?download=1 变体 →", d.s, "disp=", d.h.get("content-disposition"), "x-edge-cache=", d.h.get("x-edge-cache"));
const pv = await f("/v1/kv/pub-target", { headers: A });
console.log("[7] 私有读 →", pv.s, "kv=", pv.h.get("x-kv-ops"), "x-edge-cache=", pv.h.get("x-edge-cache") || "(不涉及)", "cc=", pv.h.get("cache-control"));

// 改值后，缓存变体在 TTL 内仍是旧值（官方：不支持主动刷新）→ 记录事实
await f(`/v1/kv/pub-target?sync=1`, { method: "PUT", headers: A, body: "cached-value-2-CHANGED" });
const after = await f(`/v1/pub/${ST}/pub-target?cb=z`);
console.log("[8] 改值后立刻公共读 →", after.txt.slice(0, 30), `（x-edge-cache=${after.h.get("x-edge-cache")}；这就是不能主动刷新的表现）`);
await f("/v1/stores/me?confirm=yes&full=1", { method: "DELETE", headers: { ...A, "x-kv-i-really-mean-it": "yes" } });
console.log("[9] 测试数据已清理");
