#!/usr/bin/env node
/**
 * tools/cleanup.mjs — 安全清理某个 store 的残留数据（只走数据面令牌，不碰别人的 store）
 *
 * 为什么单独写这个：T14 的遗留数据是上一轮验证时建的测试 store。
 * 免费版没有 cron、EdgeKV 内置 API 没有枚举，能用的只有 `DELETE /v1/stores/me`（可重入、分批）。
 * 这个脚本把"重复调用直到 remaining=0 + 每轮记账回显"固化下来，避免出现"删一半以为删完了"。
 *
 * 用法：
 *   export KV_BASE=https://kvcache.731001.xyz
 *   export KV_TOKEN=kv1.1.xxxx.xxxx            # 只读/只写都行，但清空需要 caps 含 w（或 a）
 *   node tools/cleanup.mjs --check                                   # 只读体检：看归属 + 剩余条数
 *   node tools/cleanup.mjs --expect-store s_6DhV8QVv --yes-i-mean-delete
 *
 * 没有令牌时走控制面（需要 AK/SK，RAM 只给这一个 namespace）：
 *   node tools/janitor.mjs gc --namespace kvcache --store s_6DhV8QVv --dry-run
 *   node tools/janitor.mjs gc --namespace kvcache --store s_6DhV8QVv
 *   node tools/janitor.mjs audit --namespace kvcache        # 全 namespace 孤儿/容量审计
 */
const BASE = (process.env.KV_BASE || "https://kvcache.731001.xyz").replace(/\/+$/, "");
const TOKEN = process.env.KV_TOKEN || "";
const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const CHECK = flag("check") || !flag("yes-i-mean-delete");
const EXPECT = opt("expect-store", "");
const MAX = Number(opt("max-rounds", 400)) || 400;
const HDRS = { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" };

async function req(method, path, { body, headers } = {}) {
  const r = await fetch(BASE + path, { method, headers: { ...(TOKEN ? { authorization: `Bearer ${TOKEN}` } : {}), ...(headers || {}) }, body });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text, ops: r.headers.get("x-kv-ops"), reqId: r.headers.get("x-request-id") };
}

const die = (msg, extra) => { console.error("✗ " + msg + (extra ? " → " + JSON.stringify(extra) : "")); process.exit(1); };

if (!TOKEN) die("需要 KV_TOKEN（上一轮建 store 时一次性返回的那枚 kv1.1.* 令牌）");

// 1) 先确认这枚令牌是谁、有多大权限 —— 防止误用别的 store 的令牌去删
const me = await req("GET", "/v1/stores/me");
if (me.status !== 200) die(`令牌无效或已失效（${me.status}）`, me.json);
const { store, caps } = me.json;
console.log(`store = ${store}   caps = "${caps}"   命名空间 = ${me.json.namespace}`);
if (EXPECT && EXPECT !== store) die(`--expect-store 不匹配：令牌归属 ${store}，你要清的是 ${EXPECT}。拒绝执行。`);
if (!/w|a/.test(caps)) {
  die("这枚令牌 caps 里没有 w/a，无权清空（v0.1.1 起为硬性要求）。用带 w 的令牌重跑，或走 janitor（OpenAPI）。");
}

// 2) 体检：还剩多少（列表是索引视图，可能少报——真删完以 removed/remaining=0 为准）
const list = await req("GET", "/v1/kv?limit=200");
if (list.status === 200) {
  console.log(`索引视图：total=${list.json.total} 本页=${list.json.keys.length} 待落盘写入=${list.json.pendingWrites} kv=${list.ops}`);
  if (list.json.keys.slice(0, 8).length) console.log("  样本 key:", list.json.keys.slice(0, 8).map((k) => k.key).join(", "));
} else console.log(`列表读取 ${list.status}（不影响清理）`);

if (CHECK) {
  console.log("\n--check 模式：只看不动。真正清理请加 --yes-i-mean-delete");
  process.exit(0);
}

// 3) 分批清空：full=1 → 同时删 m1 元信息键，避免留孤儿
let round = 0, remaining = -1, last = null;
const agg = { removed: 0, failed: 0, retrying: 0 };
while (remaining !== 0 && round < MAX) {
  round++;
  const r = await req("DELETE", "/v1/stores/me?confirm=yes&full=1", { body: "{}", headers: { ...HDRS, "x-kv-i-really-mean-it": "yes" } });
  last = r;
  if (r.status !== 200) die(`第 ${round} 轮返回 ${r.status}`, r.json || r.text.slice(0, 200));
  const j = r.json;
  agg.removed += j.removed || 0;
  agg.failed += (j.failed || []).length;
  agg.retrying += (j.retrying || []).length;
  remaining = j.remaining;
  console.log(`  轮 ${round}: removed=${j.removed} remaining=${j.remaining} (index=${j.inIndex} pending=${j.inPending}) kv=${r.ops}`
    + (j.failed?.length ? ` failed=${j.failed.map((f) => `${f.key}:${f.code}`).join(",")}` : "")
    + (j.retrying?.length ? ` retrying=${j.retrying.map((f) => `${f.key}:${f.code}`).join(",")}` : ""));
  if (round % 20 === 0) await new Promise((s) => setTimeout(s, 1500));   // 别把平台写频控打死
}

console.log(`\n${remaining === 0 ? "✓ 已清空" : "△ 未清完（达到 --max-rounds）"}：${round} 轮，累计 removed=${agg.removed} failed=${agg.failed} retrying=${agg.retrying}`);
if (remaining === 0 && last?.json?.teardown) console.log("  收尾：索引键 ix1 =", last.json.teardown.index ? "已删" : "删除失败", "；公共读开关 pb1 =", last.json.teardown.public === false ? "删除失败 → 该 store 仍可能被公共读，务必手工关" : "已删/无关");
if (agg.failed) console.log("  ⚠ 有永久性失败键（值可能仍在 namespace 里）→ `node tools/janitor.mjs gc --store " + store + "` 用 ListKvs 兜底");
const after = await req("GET", "/v1/kv");
if (after.status === 200) console.log("  复查索引 total =", after.json.total);
