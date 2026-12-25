/**
 * T7 真机探针：原生 expiration_ttl 到底生效没有（不需要 admin 令牌，用普通 store 令牌即可）
 *   export KV_TOKEN=kv1.1.xxxx.xxxx         # 任意含 w 的令牌（可现建：tools/kvcli.mjs new）
 *   node test/ttl-probe.mjs                 # 默认 E2E_BASE=https://kvcache.731001.xyz
 * 用法上刻意只写 ttl=8s 的键 → 探针本身会自动过期，不留残留。
 */
const B = (process.env.E2E_BASE || "https://kvcache.731001.xyz").replace(/\/+$/, "");
const TOKEN = process.env.KV_TOKEN || "";
if (!TOKEN) { console.error("需要 KV_TOKEN（含 w 权限）"); process.exit(1); }
const TTL = Number(process.env.TTL || 8);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function req(method, path, body) {
  const r = await fetch(B + path, { method, headers: { authorization: `Bearer ${TOKEN}`, "content-type": "text/plain", ...(body ? {} : {}) }, body, cache: "no-store" });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return { s: r.status, json, text, ops: r.headers.get("x-kv-ops"), etag: r.headers.get("etag") };
}
const key = `probe/ttl-${Date.now()}`;
const qk = encodeURIComponent(key);

console.log(`== 原生 TTL 真机探针（${B}，ttl=${TTL}s）==`);
const me = await req("GET", "/v1/stores/me");
console.log(`store=${me.json.store}  caps="${me.json.caps}"`);
const meta = await req("GET", "/meta");
console.log(`/meta nativeTtl=${meta.json.nativeTtl}  budget=${meta.json.kvBudgetPerRequest}`);

const w1 = await req("PUT", `/v1/kv/${qk}?ttl=${TTL}&sync=1`, "ttl-probe-value");
console.log(`[写入] ${w1.s} kv=${w1.ops} expires=${w1.json?.expires ? new Date(w1.json.expires * 1000).toISOString() : null}`);
if (w1.s !== 201) { console.error("✗ 写入失败，探针中止：" + JSON.stringify(w1.json || w1.text)); process.exit(1); }
const g0 = await req("GET", `/v1/kv/${qk}`, undefined);
console.log(`[t+0s 读] ${g0.s} ${JSON.stringify(g0.text).slice(0, 40)}`);
if (g0.s !== 200) { console.error("✗ 立刻回读就失败（可能是跨 POP 最终一致，重试一次）"); await sleep(4000); }
await sleep(TTL * 1000 + 6000);
const g1 = await req("GET", `/v1/kv/${qk}`);
const f1 = await req("GET", `/v1/kv/${qk}?full=1`);
const lst = await req("GET", "/v1/kv?prefix=probe/");
console.log(`[t+${TTL + 6}s 读] ${g1.s} code=${g1.json?.error?.code ?? "-"} | ?full=1 → ${f1.s} code=${f1.json?.error?.code ?? "-"} | 索引里仍在=${(lst.json?.total ?? 0) > 0}`);

const gone = g1.s === 404 || g1.s === 410;
console.log("\n判定：");
if (gone) console.log(`✓ 原生 expiration_ttl **生效**（${g1.s}${g1.json?.error?.code ? " " + g1.json.error.code : ""}）→ KV_NATIVE_TTL 可以删掉，代码默认 true 是对的`);
else console.log(`✗ 原生 expiration_ttl **未生效**（${TTL + 6}s 后仍 ${g1.s} 返回数据）→ 必须把 config.DEFAULT 的 nativeTtl 改成 false（走 m1 软过期 + 读侧判定），否则所有 TTL 键永久驻留`);
console.log(`  索引残留情况：${(lst.json?.total ?? 0) > 0 ? "ix1 里还记着这条（list 会列出已过期键，前端需注意 expires 字段）" : "索引已随 ?x 过期标记过滤"}`);
const g2 = await req("DELETE", `/v1/kv/${qk}?sync=1&full=1`);
console.log(`  清理探针键：${g2.s} deleted=${g2.json?.deleted}（键若已自然过期则 deleted=false 属正常）`);
