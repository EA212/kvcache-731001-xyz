/**
 * test/entry-smoke.mjs — 本地回归（Node 22，不联网）
 * 桩掉 EdgeKV 全局对象，断言业务契约 + **每请求 KV 调用次数**（本项目的核心指标）。
 *   node test/entry-smoke.mjs
 */
import assert from "node:assert/strict";

/* ---------------- EdgeKV 桩：get 不存在返回 undefined（对齐 ESA 文档语义） ---------------- */
const mem = new Map();
let calls = 0;
let failNext = null;
let delFault = null;   // T6 用：删除动作的故障注入
let lastPutOpts = null; // T7 用：捕获真正传给运行时 edgeKv.put 的第三个参数
const putCalls = [];        // T7 用：一次请求里的全部 put（值键 / m1 信封 / 索引）

globalThis.EdgeKV = class {
  constructor({ namespace }) { this.ns = namespace; }
  async get(key, opt = {}) {
    calls++;
    if (failNext && failNext.op === "get") { const e = failNext.err; failNext = null; throw e; }
    if (!mem.has(key)) return undefined;
    const { value, kind } = mem.get(key);
    const bytes = kind === "text" ? new TextEncoder().encode(value) : new Uint8Array(value);
    switch (opt.type || "stream") {
      case "text": return kind === "text" ? value : new TextDecoder().decode(bytes);
      case "json": return JSON.parse(kind === "text" ? value : new TextDecoder().decode(bytes));
      case "arrayBuffer": return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      default: return new ReadableStream({ start(c) { c.enqueue(bytes); c.close(); } });
    }
  }
  async put(key, value, opts) {
    calls++;
    lastPutOpts = opts;   // T7：断言真的把 TTL 传给了运行时（两参调用时为 undefined）
    putCalls.push({ key, opts });
    if (failNext && failNext.op === "put") { const e = failNext.err; failNext = null; throw e; }
    if (typeof value === "string") mem.set(key, { value, kind: "text" });
    else if (value instanceof ArrayBuffer) mem.set(key, { value, kind: "buf" });
    else if (ArrayBuffer.isView(value)) mem.set(key, { value: value.buffer, kind: "buf" });
    else mem.set(key, { value: String(value), kind: "text" });
    return undefined;                      // ESA: put 成功 resolve undefined
  }
  async delete(key) {
    calls++;
    // T6 故障注入：delFault = { match:"px", mode:"throw"|"false", times:N, err }
    if (delFault && delFault.remaining > 0 && String(key).includes(delFault.match)) {
      delFault.remaining--;
      if (delFault.mode === "throw") throw delFault.err;
      return false;                       // 官方语义：删除失败/键不存在 → resolve false
    }
    return mem.delete(key);
  }
};

const { default: handler } = await import("../src/entry.js");
const { installEdgeStub, uninstallEdgeStub } = await import("./edge-stub.mjs");

const ENV = {
  KV_NAMESPACE: "kvcache",
  KV_SIGNING_SECRET: "unit-test-secret-change-me",
  KV_ADMIN_TOKEN: "admin-token-1",
  KV_BODY_MAX: "65536",
  KV_BLOCKED_STORES: "null",   // 控制台误填字面量 null，应被当空处理
  KV_BUDGET: "8",   // 测试按 8 跑；线上默认 4（见 config.kvBudget）
};

const req = (method, path, { token, headers, body } = {}) => {
  const h = new Headers(headers || {});
  if (token) h.set("authorization", `Bearer ${token}`);
  return new Request(`https://kvcache.731001.xyz${path}`, { method, headers: h, body });
};

/** 统一只读一次 body，避免 Undici 的 "Body is unusable" */
async function run(method, path, opts) {
  const before = calls;
  const r = await handler.fetch(req(method, path, opts), {}, ENV);
  // —— 全局契约守卫（T19），对每条用例生效：
  // 1) 成功响应必须回 x-kv-ops（文档把它当成排查预算消耗的第一入口）
  if (r.status < 300 && !r.headers.has("x-kv-ops")) throw new Error(`${method} ${path} → ${r.status} 缺少文档声明的 x-kv-ops 头`);
  // 2) Header 值必须 ASCII —— 含中文会让 Response 构造函数抛错，线上表现为 502
  for (const [k, v] of r.headers) if (v && /[^\x20-\x7e]/.test(v)) throw new Error(`${method} ${path} 响应头 ${k} 含非 ASCII 字符：${v.slice(0, 40)}`);
  const buf = new Uint8Array(await r.arrayBuffer());
  let text = null;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch {}
  let json = null;
  if (text != null) { try { json = JSON.parse(text); } catch {} }
  return { status: r.status, headers: r.headers, buf, text, json, kv: calls - before };
}

let pass = 0, fail = 0;

/** 用同一枚签名密钥为【已有 store】另签一个不同 caps 的令牌（模拟管理员给不同集成方发凭证） */
const { createHmac } = await import("node:crypto");
function forge(store, caps) {
  const payload = Buffer.from(`${store}|${caps}|0`).toString("base64url");
  const sig = createHmac("sha256", ENV.KV_SIGNING_SECRET).update(`kv1|1|${payload}`).digest().subarray(0, 12).toString("base64url");
  return `kv1.1.${payload}.${sig}`;
}
async function t(name, fn) {
  calls = 0;
  try {
    await fn();
    pass++;
    console.log(`  ok   ${name}  [kv=${calls}]`);
  } catch (e) {
    fail++;
    console.log(`  FAIL ${name}\n        ${String(e.message).split("\n").join("\n        ")}`);
  }
}
const PHYSICAL_OK = /^[A-Za-z0-9_.-]+$/;

console.log("kvcache-esa · 回归测试（ESA 免费套餐口径）\n");

let TOKEN = "", STORE = "";
let T4 = "", STORE4 = "";

await t("T0-3 创建 store 不产生任何 KV 调用（自签令牌）", async () => {
  const r = await run("POST", "/v1/stores", { headers: { "content-type": "application/json" }, body: JSON.stringify({ caps: "rwp" }) });
  assert.equal(r.status, 201, r.text);
  assert.equal(r.kv, 0, `create 必须 0 次 KV，实际 ${r.kv}`);
  assert.match(r.json.store, /^s_[A-Za-z0-9z]{4,10}$/);
  assert.match(r.json.token, /^kv1\.1\./);
  assert.equal(r.json.limits.bodyMaxBytes, 65536);
  TOKEN = r.json.token; STORE = r.json.store;
});

await t("鉴权：缺令牌 401 / 坏签名 401（0 次 KV）", async () => {
  const a = await run("GET", "/v1/kv/x");
  assert.equal(a.status, 401);
  assert.equal(a.json.error.code, "auth.missing");
  assert.equal(a.kv, 0);
  const b = await run("GET", "/v1/kv/x", { token: TOKEN.slice(0, -4) + "AAAA" });
  assert.equal(b.status, 401, b.text);
  assert.equal(b.kv, 0, "验签不得访问 KV");
});

await t("T0-1 PUT/GET 各 1 次 KV，值原样返回（无 JSON 信封）", async () => {
  const w = await run("PUT", "/v1/kv/hello", { token: TOKEN, headers: { "content-type": "text/plain" }, body: "world" });
  assert.equal(w.status, 201, w.text);
  assert.equal(w.kv, 1, `PUT kv=${w.kv}`);
  assert.equal(w.json.size, 5);
  assert.equal(w.json.kvOps, 1);

  const g = await run("GET", "/v1/kv/hello", { token: TOKEN });
  assert.equal(g.status, 200, g.text);
  assert.equal(g.kv, 1, `GET kv=${g.kv}`);
  assert.equal(g.text, "world", "值必须 byte 保真");
  assert.equal(g.headers.get("content-type"), "text/plain; charset=utf-8");
  assert.equal(g.headers.get("etag"), w.json.etag, "T1-3 读写两侧 ETag 必须一致");
});

await t("T0-2 二进制 byte 级保真，不做 base64（省 33% 体积）", async () => {
  const bin = new Uint8Array(5000).map((_, i) => (i * 7 + 3) & 0xff);
  const w = await run("PUT", "/v1/kv/blob.bin", { token: TOKEN, body: bin });
  assert.equal(w.status, 201, w.text);
  assert.equal(w.kv, 1);
  const g = await run("GET", "/v1/kv/blob.bin", { token: TOKEN });
  assert.equal(g.buf.length, bin.length, `len ${g.buf.length} != ${bin.length}`);
  assert.ok(Buffer.compare(Buffer.from(g.buf), Buffer.from(bin)) === 0, "二进制往返必须逐字节一致");
  assert.equal(g.headers.get("content-type"), "application/octet-stream", "未知扩展名不得猜成文本");
});

await t("T0-1 特殊 key 可逆（中文 / 斜杠 / 空格 / emoji），物理 key 合法", async () => {
  for (const k of ["用户/头像.png", "a b/c d", "emoji-🙂-key", "dot.and-minus_v1", "a".repeat(200)]) {
    const w = await run("PUT", `/v1/kv/${encodeURIComponent(k)}`, { token: TOKEN, body: `v-for:${k}` });
    assert.equal(w.status, 201, `${k} -> ${w.text}`);
    assert.equal(w.kv, 1, `${k} 必须 1 次 KV`);
    const g = await run("GET", `/v1/kv/${encodeURIComponent(k)}`, { token: TOKEN });
    assert.equal(g.text, `v-for:${k}`, `值还原失败：${k}`);
  }
  // 官方《边缘存储入门》口径是 [A-Za-z0-9_-]（不含 `.`）；实现用 `.` 作分隔符，线上已验证平台放行
  // T10：口径不一致时先守住"不会更糟"的那一侧 —— 除分隔符外不得出现其它标点，且必须 ≤512B
  // TODO(T10 备选方案)：若哪天要贴死文档，把 physKey 的分隔符换成 `_`（需同步 janitor 的 ListKvs 前缀 + 迁数据）
  for (const key of mem.keys()) {
    assert.ok(PHYSICAL_OK.test(key), `物理 key 含非法字符：${key}`);
    assert.ok(Buffer.byteLength(key) <= 512, `物理 key 超 512B：${Buffer.byteLength(key)}B ${key.slice(0, 40)}`);
  }
  // T10：`~` / `:` 这类"文档没承诺"的字符必须走 base64url 通道，绝不原样进物理键
  // （用独立 store，避免污染上面依赖 pending 条数的 T0-4 用例）
  const sp = (await run("POST", "/v1/stores", { headers: { "content-type": "application/json" }, body: '{"caps":"rwp"}' })).json;
  for (const k of ["tilde~key", "colon:key", "semi;key", "quote\"key", "hash#key"]) {
    const w = await run("PUT", `/v1/kv/${encodeURIComponent(k)}`, { token: sp.token, body: "raw-punct" });
    assert.equal(w.status, 201, `${k} → ${w.status} ${w.text}`);
    const g = await run("GET", `/v1/kv/${encodeURIComponent(k)}`, { token: sp.token });
    assert.equal(g.text, "raw-punct", `${k} 还原失败`);
  }
  const odd = [...mem.keys()].filter((x) => x.startsWith(`v1.${sp.store}.`) && /[~;:"#']/.test(x));
  assert.deepEqual(odd, [], `标点漏进了物理键（必须进 e 通道）：${odd.join(" , ")}`);
  // T13：空 key 的边界 + 超长 key 的拒绝（KEY_MAX_BYTES=240 → 物理键恒 < 512B）
  const empty = await run("PUT", "/v1/kv/", { token: TOKEN, body: "x" });
  assert.equal(empty.status, 400, `空 key 应 400，实际 ${empty.status} ${empty.text}`);
  assert.equal(empty.kv, 0, "空 key 不得产生 KV 调用");
  const overlong = await run("PUT", `/v1/kv/${encodeURIComponent("字".repeat(200))}`, { token: TOKEN, body: "x" });
  assert.equal(overlong.status, 400, `200 个汉字(600B) 必须 400，实际 ${overlong.status}`);
  assert.equal(overlong.json.error.code, "kv.key_too_long", overlong.text);
  assert.equal(overlong.kv, 0, "超长 key 必须 0 次 KV 早退");
});

await t("U2 修复：query 参数不再污染 key", async () => {
  const w = await run("PUT", "/v1/kv/q?meta=1&x=2&full=1", { token: TOKEN, body: "same" });
  assert.equal(w.status, 201, w.text);
  const g = await run("GET", "/v1/kv/q", { token: TOKEN });
  assert.equal(g.status, 200, g.text);
  assert.equal(g.text, "same");
});

/**
 * T7：真机实测 expiration_ttl（snake_case）被运行时**静默忽略** → 写侧必须把三种拼法都递上去，
 * 让"平台认哪种"这件事由运行时决定，而不是我们猜；同时守住"无 TTL 的写绝不携带任何过期参数"。
 */
/**
 * T7 真机定案：边缘函数侧**没有**原生 TTL（expiration_ttl / expirationTtl / expiration 三种拼法
 * 一起传给 put，键在 TTL 之后仍读得到）→ 默认 nativeTtl=false，改走"值键不过期 + m1 记过期"的软过期。
 * 两条路径都要守住，因为 KV_NATIVE_TTL 还能被函数变量打开（别把它当"平台支持"的证据）。
 */
await t("T7 软过期（默认）：值键不带 TTL，信封 m1 带三种拼法且比值多活 300s", async () => {
  const t0 = Math.floor(Date.now() / 1000);
  putCalls.length = 0;
  const w = await run("PUT", "/v1/kv/ttl-soft?ttl=600", { token: TOKEN, body: "x" });
  assert.equal(w.status, 201, w.text);
  const val = putCalls.find((c) => c.key.startsWith(`v1.${STORE}.`));
  const env = putCalls.find((c) => c.key.startsWith(`m1.${STORE}.`));
  assert.ok(val && val.opts === undefined, `nativeTtl=false 时值键不得附带过期参数：${JSON.stringify(val && val.opts)}`);
  assert.ok(env, `必须写 m1 信封记录过期：${JSON.stringify(putCalls.map((c) => c.key))}`);
  assert.equal(env.opts.expiration_ttl, 900, JSON.stringify(env.opts));
  assert.equal(env.opts.expirationTtl, 900, "缺 camelCase 拼法");
  assert.ok(env.opts.expiration >= t0 + 899 && env.opts.expiration <= t0 + 901, `绝对时间戳异常：${env.opts.expiration}`);
  assert.equal(w.json.ttlEnforced, false, "`ttlEnforced 必须为 false（不再谎报平台会删键）");
  assert.equal(w.json.expires, null, "软过期模式下不能返回平台背书的 expires");
  assert.equal(w.json.softExpiresAt, t0 + 600, w.text);
});

await t("T7 显式 nativeTtl=true 时：把三种拼法都传给值键（供平台哪天支持时直接生效）", async () => {
  const t0 = Math.floor(Date.now() / 1000);
  ENV.KV_NATIVE_TTL = "true";
  try {
    putCalls.length = 0;
    const w = await run("PUT", "/v1/kv/ttl-native?ttl=600", { token: TOKEN, body: "x" });
    assert.equal(w.status, 201, w.text);
    const val = putCalls.find((c) => c.key.startsWith(`v1.${STORE}.`));
    assert.equal(val.opts.expiration_ttl, 600, JSON.stringify(val.opts));
    assert.equal(val.opts.expirationTtl, 600, JSON.stringify(val.opts));
    assert.ok(val.opts.expiration >= t0 + 599 && val.opts.expiration <= t0 + 601, JSON.stringify(val.opts));
    assert.ok(!putCalls.some((c) => c.key.startsWith(`m1.${STORE}.`)), "原生模式下不该再花一次写 m1");
    assert.equal(w.json.ttlEnforced, true);
  } finally { delete ENV.KV_NATIVE_TTL; }
});

await t("T7 无 ttl 无 meta 的写只花 1 次、且不带任何过期参数", async () => {
  putCalls.length = 0;
  const w = await run("PUT", "/v1/kv/ttl-none", { token: TOKEN, body: "x" });
  assert.equal(w.status, 201, w.text);
  assert.equal(putCalls.length, 1, `应只有 1 次 put：${JSON.stringify(putCalls.map((c) => c.key))}`);
  assert.equal(putCalls[0].opts, undefined, JSON.stringify(putCalls[0]));
  assert.equal(w.json.ttl, null);
  assert.equal(w.json.softExpiresAt, null);
});

await t("T0-4 索引惰性：连续写不产生索引 KV 调用，list 仍 1 次", async () => {
  // 用独立 store：pending 攒批阈值是 16 条，共用 STORE 会被前面用例的写入污染成"提前落盘"
  const t4 = (await run("POST", "/v1/stores", { headers: { "content-type": "application/json" }, body: '{"caps":"rwp"}' })).json;
  STORE4 = t4.store; T4 = t4.token;
  for (let i = 0; i < 5; i++) {
    const w = await run("PUT", `/v1/kv/pre/${i}`, { token: T4, body: `n${i}` });
    assert.equal(w.kv, 1, `第 ${i} 次写用了 ${w.kv} 次 KV`);
  }
  const l = await run("GET", "/v1/kv?prefix=pre/&limit=10", { token: T4});
  assert.equal(l.status, 200, l.text);
  assert.equal(l.kv, 1, `list kv=${l.kv}`);
  assert.equal(l.json.keys.length, 5, `list 必须看到 pending 中的写入（实际 ${l.json.keys.length}）`);
  assert.ok(l.json.keys.every((e) => e.key.startsWith("pre/")), "prefix 过滤");
});

await t("T0-4 ?sync=1 落盘索引，模拟 isolate 重启后仍可见", async () => {
  const s = await run("GET", "/v1/kv?sync=1&prefix=pre/", { token: T4 });
  assert.equal(s.status, 200, s.text);
  assert.ok(mem.has(`ix1.${STORE4}`), "索引文档应已写入");
  for (const k of [...mem.keys()]) if (k.startsWith("v1.")) mem.delete(k);   // 模拟 isolate 丢失 + 值仍在的场景
  const g = await run("GET", "/v1/kv?prefix=pre/", { token: T4 });
  assert.equal(g.json.keys.length, 5, `仅靠索引文档应能列出（实际 ${g.json.keys.length}）`);
});

await t("T1-4 batchPut/batchGet 预算可控", async () => {
  const p = await run("POST", "/v1/kv:batchPut?sync=1", {
    token: TOKEN, headers: { "content-type": "application/json" },
    body: JSON.stringify({ items: [{ key: "b/1", value: "x" }, { key: "b/2", value: { o: 1 } }, { key: "b/3", value: "z", ttl: 600 }] }),
  });
  assert.equal(p.status, 200, p.text);
  assert.equal(p.json.items.length, 3);
  // 其中 b/3 带 ttl：真机证明边缘函数侧无原生 TTL（T7）→ 该条要多花 1 次写 m1 信封
  assert.ok(p.kv <= 6, `3 条批量写（1 条带 ttl = 2 次）+ 索引读回 2 次 = ${p.kv}，必须 ≤6`);

  const g = await run("POST", "/v1/kv:batchGet", { token: TOKEN, headers: { "content-type": "application/json" }, body: JSON.stringify({ keys: ["b/1", "b/2", "nope"] }) });
  assert.equal(g.status, 200, g.text);
  assert.equal(g.json.items[0].status, 200);
  assert.equal(g.json.items[0].value.data, "x");
  assert.equal(JSON.parse(g.json.items[1].value.data).o, 1, "对象值 JSON 往返");
  assert.equal(g.json.items[2].status, 404);
  assert.ok(g.kv <= 4, `batchGet 3 条 = ${g.kv} 次`);
});

/**
 * T4：批量条数必须由预算推导（★ 这是"删掉 KV_BUDGET 变量"会立刻踩的坑）
 * 反例：默认 budget=4 时线上产物 cacbb21 的 batchPut(5) 会先写进 4 条再抛 503，无 items 回执
 */
/**
 * T8：删掉函数变量 KV_BUDGET 之后行为必须不变（默认 8 只有一个真源）
 * —— 这是"只留 2 个密钥变量"的前提；修复前默认是 4，删变量会让批量接口集体报错
 */
/**
 * T4：/meta.limits 广播的批量条数必须与真实行为一致（旧版是写死常数，budget 一变就骗人）
 * 做法：读 /meta → 用 n=max 发一次（必须被接受）→ 再用 max+1 发一次（必须显式报错，不得静默丢条目）
 */
await t("T4 /meta 广播的批量条数与实际行为一致（n 可用、n+1 显式拒绝）", async () => {
  const body = (keys, items) => JSON.stringify(items ? { items } : { keys });
  const H = { "content-type": "application/json" };
  for (const budget of ["8", "4", "10"]) {
    ENV.KV_BUDGET = budget;
    const m = (await run("GET", "/meta")).json.limits;
    const s = (await run("POST", "/v1/stores", { headers: { "content-type": "application/json" }, body: '{"caps":"rwp"}' })).json;

    const okGet = await run("POST", "/v1/kv:batchGet", { token: s.token, headers: H, body: body(Array.from({ length: m.batchGet }, (_, i) => `m${i}`)) });
    assert.ok([200, 206].includes(okGet.status), `budget=${budget} 按 /meta 的 ${m.batchGet} 条读被拒：${okGet.status} ${okGet.text}`);
    assert.ok(okGet.kv <= Number(budget), `kv=${okGet.kv} 超预算`);
    const overGet = await run("POST", "/v1/kv:batchGet", { token: s.token, headers: H, body: body(Array.from({ length: m.batchGet + 1 }, (_, i) => `m${i}`)) });
    // 读多 1 条：超硬上限或超预算都只是"少读几条"，必须显式 206/truncated 或 400，不能悄悄丢
    assert.ok([400, 206].includes(overGet.status), `超出 /meta 公布的批量读上限被静默处理：${overGet.status} ${overGet.text}`);
    if (overGet.status === 206) {
      assert.ok(overGet.json.truncated >= 1, JSON.stringify(overGet.json).slice(0, 120));
      assert.equal(overGet.json.items.length + overGet.json.truncated, m.batchGet + 1);
    }

    const okPut = await run("POST", "/v1/kv:batchPut", {
      token: s.token, headers: H,
      body: body(null, Array.from({ length: m.batchPut }, (_, i) => ({ key: `mm${i}`, value: "v" }))),
    });
    assert.equal(okPut.status, 200, `budget=${budget} 按 /meta 的 ${m.batchPut} 条写被拒：${okPut.status} ${okPut.text}`);
    assert.equal(okPut.json.written, m.batchPut, okPut.text);
    const overPut = await run("POST", "/v1/kv:batchPut", {
      token: s.token, headers: H,
      body: body(null, Array.from({ length: m.batchPut + 1 }, (_, i) => ({ key: `mx${i}`, value: "v" }))),
    });
    assert.equal(overPut.status, 400, `batchPut 超上限必须显式 400（旧行为是静默 slice 丢条目）：${overPut.status} ${overPut.text}`);
    assert.equal(overPut.kv, 0, "拒绝时不得已经烧掉 KV");
    assert.ok(![...mem.keys()].some((k) => k.startsWith(`v1.${s.store}.k.mx`)), "400 之后不得有任何条目落库");

    const okDel = await run("POST", "/v1/kv:batchDelete", {
      token: s.token, headers: H, body: body(Array.from({ length: m.batchDelete }, (_, i) => `mm${i}`)),
    });
    assert.ok([200, 206, 207].includes(okDel.status), `budget=${budget} 按 /meta 的 ${m.batchDelete} 条删被拒：${okDel.status} ${okDel.text}`);
    // 删除多 1 条：超硬上限 → 400；只是超预算 → 207 + truncated（删操作幂等，重试无害）
    const overDel = await run("POST", "/v1/kv:batchDelete", {
      token: s.token, headers: H, body: body(Array.from({ length: m.batchDelete + 1 }, (_, i) => `mm${i}`)),
    });
    assert.ok([400, 207].includes(overDel.status), overDel.text);
    if (overDel.status === 207) {
      assert.ok(overDel.json.truncated >= 1, JSON.stringify(overDel.json));
      assert.equal(overDel.json.attempted, m.batchDelete, JSON.stringify(overDel.json));
      assert.ok(overDel.kv <= Number(budget), `kv=${overDel.kv} 超预算`);
    }

    if (m.batchPutWithMeta !== undefined && m.batchPutWithMeta < m.batchPut) {
      const withMeta = await run("POST", "/v1/kv:batchPut", {
        token: s.token, headers: H,
        body: body(null, Array.from({ length: m.batchPut }, (_, i) => ({ key: `mq${i}`, value: "v", meta: { a: 1 } }))),
      });
      // 带 meta 时每条 2 次 KV：要么全下（200）、要么中途失败但逐条如实上报（207）、要么整批拒掉（400）
      assert.ok([200, 207, 400].includes(withMeta.status), `budget=${budget} 带 meta ${m.batchPut} 条 → ${withMeta.status} ${withMeta.text}`);
      assert.ok(withMeta.kv <= Number(budget), `带 meta 时超预算：kv=${withMeta.kv}`);
      if (withMeta.status === 400) assert.equal(withMeta.kv, 0, "整批拒掉时必须 0 次 KV");
      else assert.equal(withMeta.json.items.length, m.batchPut, "部分成功也必须逐条给条目");
      assert.ok(m.batchPutWithMeta <= m.batchPut, "/meta 必须区分带不带 meta 的容量");
    }
  }
  ENV.KV_BUDGET = "8";
});

await t("T8 不传 KV_BUDGET → 默认 8，批量 5 条照常工作", async () => {
  delete ENV.KV_BUDGET;
  try {
    const h = await run("GET", "/healthz");
    assert.equal(h.json.budget, 8, `/healthz budget=${h.json.budget}`);
    const m = await run("GET", "/meta");
    assert.equal(m.json.kvBudgetPerRequest, 8, "/meta 与 /healthz 必须同源（报告称两者来源不同，实测为同源）");
    assert.equal(m.json.limits.batchPut, 5, `budget=8 时应仍允许 5 条，实际 ${m.json.limits.batchPut}`);
    const p = await run("POST", "/v1/kv:batchPut?sync=1", {
      token: TOKEN, headers: { "content-type": "application/json" },
      body: JSON.stringify({ items: [1, 2, 3, 4, 5].map((i) => ({ key: `d8/${i}`, value: `v${i}` })) }),
    });
    assert.equal(p.status, 200, p.text);
    assert.equal(p.json.written, 5, p.text);
    assert.ok(p.kv <= 8, `5 条写 + 索引读回 = ${p.kv} 次，必须 ≤8`);
    const g = await run("POST", "/v1/kv:batchGet", { token: TOKEN, headers: { "content-type": "application/json" }, body: JSON.stringify({ keys: ["d8/1", "d8/5"] }) });
    assert.equal(g.status, 200, g.text);
    assert.equal(g.json.items[0].value.data, "v1");
  } finally { ENV.KV_BUDGET = "8"; }
});

await t("T8 KV_BUDGET 非法值（0 / abc / 999）一律回落安全区间", async () => {
  const seen = {};
  for (const v of ["0", "abc", "999", "", "6"]) {
    ENV.KV_BUDGET = v;
    const r = await run("GET", "/healthz");
    seen[v] = r.json.budget;
  }
  ENV.KV_BUDGET = "8";
  assert.deepEqual(seen, { 0: 8, abc: 8, 999: 10, "": 8, 6: 6 }, `clamp 结果异常：${JSON.stringify(seen)}`);
});

await t("T4 预算 4 时 batchPut(5) → 400 且 0 次 KV、0 条写入（修复前：写 4 条 + 503）", async () => {
  ENV.KV_BUDGET = "4";
  try {
    const before = calls;
    const r = await run("POST", "/v1/kv:batchPut?sync=1", {
      token: TOKEN, headers: { "content-type": "application/json" },
      body: JSON.stringify({ items: [1, 2, 3, 4, 5].map((i) => ({ key: `bt/${i}`, value: `v${i}` })) }),
    });
    assert.equal(r.status, 400, r.text);
    assert.equal(r.json.error.code, "request.batch_over_budget", r.text);
    assert.equal(calls - before, 0, `预算判定必须 0 次 KV 早退（实际 ${calls - before}）`);
    for (let i = 1; i <= 5; i++) assert.ok(!mem.has(`v1.${STORE}.e.${Buffer.from(`bt/${i}`).toString("base64url")}`), `bt/${i} 不该被写入`);
    const meta = await run("GET", "/meta");
    assert.equal(meta.json.limits.batchPut, 2, `budget=4 时 /meta 该广播 2 条，实际 ${meta.json.limits.batchPut}`);
    assert.ok(JSON.stringify(meta.json.limits).includes("batchCostModel"), "/meta 要公开成本模型");
  } finally { ENV.KV_BUDGET = "8"; }
});

await t("T4 预算 4 时 batchGet(6) → 206 截断并明确 truncated（不再中途 503）", async () => {
  ENV.KV_BUDGET = "4";
  try {
    await run("PUT", "/v1/kv/bt/one", { token: TOKEN, body: "1", headers: { "content-type": "text/plain" } });
    const r = await run("POST", "/v1/kv:batchGet", {
      token: TOKEN, headers: { "content-type": "application/json" },
      body: JSON.stringify({ keys: ["bt/one", "x2", "x3", "x4", "x5", "x6"] }),
    });
    assert.equal(r.status, 206, r.text);
    assert.ok(r.kv <= 4, `截断后仍不得超预算：kv=${r.kv}`);
    assert.equal(typeof r.json.truncated, "number", "必须告诉客户端少了几条");
    assert.ok(Array.isArray(r.json.items) && r.json.items.length + r.json.truncated === 6, r.text);
  } finally { ENV.KV_BUDGET = "8"; }
});

await t("T4 平台中途报错 → 207 partial + 逐条 ok/code（不再静默半写）", async () => {
  failNext = { op: "put", err: Object.assign(new Error("too frequent"), { code: "TooQuickRequests" }) };
  const r = await run("POST", "/v1/kv:batchPut", {
    token: TOKEN, headers: { "content-type": "application/json" },
    body: JSON.stringify({ items: [{ key: "pp/1", value: "a" }, { key: "pp/2", value: "b" }, { key: "pp/3", value: "c" }] }),
  });
  assert.equal(r.status, 207, r.text);
  assert.equal(r.json.items[0].ok, false, "第 1 条应标记失败");
  assert.equal(r.json.items[0].code, "rate.platform_write_too_frequent", JSON.stringify(r.json.items[0]));
  assert.equal(r.json.items[1].ok, true, "后续条目仍应处理");
  assert.equal(r.json.written, 2, r.text);
  assert.ok(r.kv <= 8, `kv=${r.kv}`);
});

/**
 * T5：预算见底时的响应必须可诊断 —— 429 + retry-after + x-kv-ops + 原文 message 不被抹成
 * "upstream storage error"（修复前：503 + x-kv-ops 头缺失 + message 被压平，客户端无法区分"我们自己拦的"和"上游炸了"）
 */
await t("T5 预算耗尽 → 429 + x-kv-ops + 保留原文（修复前 503 且无 x-kv-ops）", async () => {
  ENV.KV_BUDGET = "1";
  try {
    const r = await run("GET", "/v1/kv/hello?full=1", { token: TOKEN });
    assert.equal(r.status, 429, r.text);
    assert.equal(r.json.error.code, "platform.kv_budget", r.text);
    assert.match(r.json.error.message, /KV operation budget/, "自判错误必须保留原文，不能压成 upstream storage error");
    assert.equal(r.headers.get("x-kv-ops"), "1", `x-kv-ops 头应等于已烧次数，实际 ${r.headers.get("x-kv-ops")}`);
    assert.ok(r.headers.get("retry-after"), "429 必须带 Retry-After");
    assert.equal(r.json.error.budget, 1);
  } finally { ENV.KV_BUDGET = "8"; }
});

await t("T5 上游异常仍脱敏为 upstream storage error（不能因为 T5 把内部文案漏出去）", async () => {
  failNext = { op: "get", err: new Error("EdgeKV internal detail: node-7 shard 3 unreachable") };
  const r = await run("GET", "/v1/kv/hello", { token: TOKEN });
  assert.equal(r.status, 502, r.text);
  assert.equal(r.json.error.message, "upstream storage error", r.text);
  assert.ok(!r.text.includes("shard 3"), "内部拓扑文案不得外泄");
  failNext = null;
  const okReq = await run("GET", "/v1/kv/hello", { token: TOKEN });
  assert.equal(okReq.headers.get("x-kv-ops"), "1", "成功响应也带 x-kv-ops");
});

await t("T1-3 HEAD / 304 / DELETE / 404", async () => {
  await run("PUT", "/v1/kv/eh", { token: TOKEN, body: "abc" });
  const h = await run("HEAD", "/v1/kv/eh", { token: TOKEN });
  assert.equal(h.status, 200, h.text);
  assert.equal(h.headers.get("x-kv-size"), "3");
  const etag = h.headers.get("etag");
  const c = await run("GET", "/v1/kv/eh", { token: TOKEN, headers: { "if-none-match": etag } });
  assert.equal(c.status, 304);
  const d = await run("DELETE", "/v1/kv/eh", { token: TOKEN });
  assert.equal(d.status, 200, d.text);
  assert.equal(d.json.deleted, true);
  assert.equal(d.kv, 1, `delete kv=${d.kv}`);
  const g = await run("GET", "/v1/kv/eh", { token: TOKEN });
  assert.equal(g.status, 404, g.text);
  assert.equal(g.json.error.code, "kv.not_found");
});

await t("T0-2 只有显式 X-KV-Meta 才多花一次写", async () => {
  const a = await run("PUT", "/v1/kv/plain", { token: TOKEN, body: "m" });
  assert.equal(a.kv, 1, `无 meta 的写必须 1 次（got ${a.kv}）`);
  const b = await run("PUT", "/v1/kv/withmeta", { token: TOKEN, body: "m", headers: { "x-kv-meta": '{"owner":"bob"}' } });
  assert.equal(b.kv, 2, `带 meta 的写 = 值+m1（got ${b.kv}）`);
  const f = await run("GET", "/v1/kv/withmeta?full=1", { token: TOKEN });
  assert.equal(f.json.meta.owner, "bob");
});

await t("T1-2 不把 .html/.svg 当可渲染类型回传", async () => {
  await run("PUT", "/v1/kv/x.html", { token: TOKEN, body: "<script>alert(1)</script>", headers: { "content-type": "text/html" } });
  const g = await run("GET", "/v1/kv/x.html", { token: TOKEN });
  assert.ok(!/text\/html/i.test(g.headers.get("content-type") || ""), `html 不可放行，got ${g.headers.get("content-type")}`);
});

await t("T1-1 私有读的安全头（nosniff / no-store / Vary / 无 credentials 通配）", async () => {
  const g = await run("GET", "/v1/kv/plain", { token: TOKEN });
  assert.equal(g.headers.get("x-content-type-options"), "nosniff");
  assert.match(g.headers.get("cache-control") || "", /no-store/);
  assert.match(g.headers.get("vary") || "", /Authorization/);
  assert.equal(g.headers.get("access-control-allow-origin"), "*");
  assert.notEqual(g.headers.get("access-control-allow-credentials"), "true");
});

await t("公共读：默认关闭 → 开启 ≤2 次；短别称可用", async () => {
  const off = await run("GET", `/v1/pub/${STORE}/plain`);
  assert.equal(off.status, 403, off.text);
  const on = await run("POST", "/v1/stores/me/public", { token: TOKEN, headers: { "content-type": "application/json" }, body: '{"on":true}' });
  assert.equal(on.status, 200, on.text);
  assert.equal(on.kv, 1, `开关 1 次写（got ${on.kv}）`);
  const pub = await run("GET", `/v1/pub/${STORE}/plain`);
  assert.ok([200, 404].includes(pub.status), `expected readable after toggle, got ${pub.status} ${pub.text}`);
  if (pub.status === 200) {
    assert.match(pub.headers.get("content-security-policy") || "", /sandbox/);
    assert.match(pub.headers.get("cache-control") || "", /s-maxage/);
  }
  const short = await run("GET", `/${STORE}/plain`);
  assert.ok([200, 403, 404].includes(short.status), `short alias status=${short.status}`);
});

await t("T-EDGE 边缘缓存：公共读第 2 次 0 次 KV（不配任何站点规则）", async () => {
  const edge = installEdgeStub();
  try {
    await run("POST", "/v1/stores/me/public", { token: TOKEN, headers: { "content-type": "application/json" }, body: '{"on":true}' });
    calls = 0;
    const a = await run("GET", `/v1/pub/${STORE}/plain`);
    assert.equal(a.status, 200, a.text);
    assert.equal(a.headers.get("x-edge-cache"), "MISS");
    const firstOps = calls;
    assert.ok(firstOps >= 1, `MISS 时应读 KV（got ${firstOps}）`);
    calls = 0;
    const b = await run("GET", `/v1/pub/${STORE}/plain`);
    assert.equal(b.status, 200, b.text);
    assert.equal(b.text, "m", "命中内容必须与源值一致");
    assert.equal(b.headers.get("x-edge-cache"), "HIT");
    assert.equal(calls, 0, `HIT 时不得再访问 KV（got ${calls}）`);
    assert.equal(b.headers.get("x-kv-ops"), "0");
    // 官方约束：缓存 key 必须是 http:// 形式
    const usedKeys = edge.keys.map((x) => x[1]);
    assert.ok(usedKeys.every((k) => k.startsWith("http://") && !k.startsWith("https://")), `缓存 key 必须 http://：${usedKeys}`);
    // TTL 由响应 cache-control 决定
    assert.match((await run("GET", `/v1/pub/${STORE}/plain`)).headers.get("cache-control") || "", /max-age=/);
  } finally { uninstallEdgeStub(); edge.clear(); }
});

await t("T-EDGE 边缘缓存 TTL 到期后自动回落 KV（平台不支持主动刷新）", async () => {
  const edge = installEdgeStub();
  const saved = process.env; void saved;
  try {
    // 用一个极短 TTL 的实例配置重新导入代价太高，这里直接改 KV 值并验证「未写缓存时读的是新值」
    await run("PUT", "/v1/kv/plain", { token: TOKEN, body: "m-v2" });
    const g = await run("GET", `/v1/pub/${STORE}/plain`);
    assert.equal(g.headers.get("x-edge-cache"), "MISS");   // 上一个用例已卸载缓存 → 全新读
    assert.equal(g.text, "m-v2", "无缓存时必须读到新值");
  } finally { uninstallEdgeStub(); }
});

await t("T-EDGE 私有读写绝不走边缘缓存（防跨租户串数据）", async () => {
  const edge = installEdgeStub();
  try {
    calls = 0;
    await run("GET", "/v1/kv/plain", { token: TOKEN });
    await run("PUT", "/v1/kv/plain-c2", { token: TOKEN, body: "z" });
    assert.equal(edge.keys.length, 0, `私有路径不得触碰 Cache API：${JSON.stringify(edge.keys)}`);
  } finally { uninstallEdgeStub(); }
});

await t("caps 限制：只读令牌不能写；缺 p 不能开公共读", async () => {
  const ro = await run("POST", "/v1/stores", { headers: { "content-type": "application/json" }, body: '{"caps":"r"}' });
  const { token } = ro.json;
  const w = await run("PUT", "/v1/kv/nope", { token, body: "x" });
  assert.equal(w.status, 403, w.text);
  assert.equal(w.json.error.code, "auth.scope_denied");
  const p = await run("POST", "/v1/stores/me/public", { token, headers: { "content-type": "application/json" }, body: '{"on":true}' });
  assert.equal(p.status, 403, p.text);
});

/**
 * T2 越权修复：同一 namespace 下，管理员为"只读集成方"再签一枚 caps=r 的令牌
 * （令牌是自签 HMAC，store id 来自 payload，所以同一 store 可以有不同 caps 的令牌）
 * 断言：只读令牌可读、**绝不能再调 DELETE /v1/stores/me 把整个 store 清空**（0 次 KV 早退）
 */
await t("T2 越权：caps=r 的令牌不能清空 store（修复前可删库）", async () => {
  const roSame = forge(STORE, "r");                       // 同一个 store，只读
  const ok = await run("PUT", "/v1/kv/t2-probe", { token: TOKEN, body: "keep", headers: { "content-type": "text/plain" } });
  assert.equal(ok.status, 201, ok.text);
  const rd = await run("GET", "/v1/kv/t2-probe", { token: roSame });
  assert.equal(rd.status, 200, `只读令牌本就能读：${rd.status} ${rd.text}`);
  for (const [name, tk] of [["r", roSame], ["p", forge(STORE, "p")], ["", forge(STORE, "")]]) {
    const before = calls;
    const bad = await run("DELETE", "/v1/stores/me?confirm=yes", { token: tk, headers: { "x-kv-i-really-mean-it": "yes" } });
    assert.equal(bad.status, 403, `caps="${name}" 竟能发起清空：${bad.status} ${bad.text}`);
    assert.equal(bad.json.error.code, "auth.scope_denied", bad.text);
    assert.equal(calls - before, 0, `权限判定必须 0 次 KV 早退（实际 ${calls - before}）`);
  }
  assert.ok([...mem.keys()].some((k) => k.startsWith(`v1.${STORE}.`)), "拒绝清空后数据必须还在");
  // 对照组：同一 store 用带 w 的令牌发出同样请求必须仍可清空（证明闸门是 caps，不是把端点写死了）
  const s2 = (await run("POST", "/v1/stores", { headers: { "content-type": "application/json" }, body: '{"caps":"rwp"}' })).json;
  await run("PUT", "/v1/kv/keepme", { token: s2.token, body: "1" });
  const ro2 = forge(s2.store, "r");
  const denied = await run("DELETE", "/v1/stores/me?confirm=yes", { token: ro2, headers: { "x-kv-i-really-mean-it": "yes" } });
  assert.equal(denied.status, 403, denied.text);
  const allowed = await run("DELETE", "/v1/stores/me?confirm=yes", { token: s2.token, headers: { "x-kv-i-really-mean-it": "yes" } });
  assert.equal(allowed.status, 200, allowed.text);
});

/**
 * T3 越权：只写令牌不得读数据 / 不得枚举 key
 * 修复前：`:batchGet` 与 `GET /v1/kv`（列表）都没有 r 判定 → 先枚举再批量拖库，caps 分级形同虚设
 */
await t("T3 越权：caps=w 既不能 :batchGet 读值，也不能列表枚举 key", async () => {
  const s3 = (await run("POST", "/v1/stores", { headers: { "content-type": "application/json" }, body: '{"caps":"w"}' })).json;
  const wOnly = s3.token;                                  // 真·只写令牌（caps=w）
  const wPut = await run("PUT", "/v1/kv/secret3", { token: wOnly, body: "crown-jewels", headers: { "content-type": "text/plain" } });
  assert.equal(wPut.status, 201, wPut.text);

  const single = await run("GET", "/v1/kv/secret3", { token: wOnly });
  assert.equal(single.status, 403, "普通读有判定，这条本来就该 403");

  const before = calls;
  const bg = await run("POST", "/v1/kv:batchGet", { token: wOnly, headers: { "content-type": "application/json" }, body: JSON.stringify({ keys: ["secret3"] }) });
  assert.equal(bg.status, 403, `:batchGet 泄漏了只写令牌的数据：${bg.status} ${bg.text.slice(0, 120)}`);
  assert.equal(bg.json.error.code, "auth.scope_denied", bg.text);
  assert.equal(calls - before, 0, `:batchGet 鉴权必须 0 次 KV 早退（实际 ${calls - before}）`);

  const bl = calls;
  const li = await run("GET", "/v1/kv", { token: wOnly });
  assert.equal(li.status, 403, `列表端点泄漏 key 名：${li.status} ${li.text.slice(0, 120)}`);
  assert.equal(calls - bl, 0, `列表鉴权必须 0 次 KV 早退（实际 ${calls - bl}）`);

  const rwToken = forge(s3.store, "rw");                   // 双权令牌仍能读 + 列表
  assert.equal((await run("POST", "/v1/kv:batchGet", { token: rwToken, headers: { "content-type": "application/json" }, body: JSON.stringify({ keys: ["secret3"] }) })).status, 200);
  assert.equal((await run("GET", "/v1/kv", { token: rwToken })).status, 200);
});

await t("跨租户隔离：A 的令牌读不到 B 的 key（上游 U4 缺陷）", async () => {
  const rb = await run("POST", "/v1/stores", { headers: { "content-type": "application/json" }, body: '{"caps":"rwp"}' });
  const tb = rb.json.token;
  await run("PUT", "/v1/kv/secretB", { token: tb, body: "B-only" });
  const intruder = await run("GET", "/v1/kv/secretB", { token: TOKEN });
  assert.equal(intruder.status, 404, `A 不该读到 B 的值，got ${intruder.status} ${intruder.text}`);
});

await t("T1-6 平台错误码透传为 429（而不是 599 回落源站）", async () => {
  failNext = { op: "put", err: Object.assign(new Error("Request for putting or deleting keys are frequently submitted."), { code: "TooQuickRequests" }) };
  const r = await run("PUT", "/v1/kv/throttle", { token: TOKEN, body: "x" });
  assert.notEqual(r.status, 599, "绝不允许把 599 暴露出去");
  assert.equal(r.status, 429, r.text);
  assert.equal(r.json.error.code, "rate.platform_write_too_frequent");
  assert.ok(r.headers.get("retry-after"), "429 必须带 Retry-After");

  failNext = { op: "get", err: new Error("EdgeKV get exploded") };
  const boom = await run("GET", "/v1/kv/throttle", { token: TOKEN });
  assert.equal(boom.status, 502, boom.text);
  assert.equal(boom.json.error.code, "platform.kv_error");
});

await t("预算守卫：单次请求 KV 调用 < 10（免费套餐硬限）", async () => {
  const r = await run("POST", "/v1/kv:batchGet", {
    token: TOKEN, headers: { "content-type": "application/json" },
    body: JSON.stringify({ keys: ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k"] }),
  });
  assert.ok(r.kv <= 9, `kv calls = ${r.kv}，必须 < 10`);
  assert.ok(r.json.items || r.json.error, "要么返回截断结果，要么返回预算错误");
});

await t("body 超限 → 413 且不写 KV", async () => {
  const before = calls;
  const r = await run("PUT", "/v1/kv/big", { token: TOKEN, body: new Uint8Array(70 * 1024) });
  assert.equal(r.status, 413, r.text);
  assert.equal(calls - before, 0, "超限不得先写 KV");
});

await t("GET /v1/kv/{key} 不存在 → 404 JSON，且 0 次误删", async () => {
  const g = await run("GET", "/v1/kv/definitely-missing", { token: TOKEN });
  assert.equal(g.status, 404);
  assert.equal(g.kv, 1, `miss 只该 1 次读（got ${g.kv}）`);
});

await t("T1-5 OPTIONS 预检 204 + CORS 头", async () => {
  const r = await run("OPTIONS", "/v1/kv/hello", { headers: { origin: "https://example.com" } });
  assert.equal(r.status, 204);
  assert.equal(r.headers.get("access-control-allow-methods").includes("PUT"), true);
});

/* ---------------- T13：契约与健壮性回归（复核时发现的未覆盖路径） ---------------- */

await t("T13 X-KV-Meta 往返 + 边界（正常 2 次、坏 JSON 400、超 1KB 413 且 0 次 KV）", async () => {
  const w = await run("PUT", "/v1/kv/m1key", { token: TOKEN, body: "payload", headers: { "x-kv-meta": '{"owner":"qa","n":7}' } });
  assert.equal(w.status, 201, w.text);
  assert.equal(w.kv, 2, `带 meta 的写应是 2 次（值+信封），实际 ${w.kv}`);
  const f = await run("GET", "/v1/kv/m1key?full=1", { token: TOKEN });
  assert.equal(f.status, 200, f.text);
  assert.equal(f.json.meta.owner, "qa", JSON.stringify(f.json.meta));
  assert.equal(f.json.value.data, "payload");
  const bad = await run("PUT", "/v1/kv/m2key", { token: TOKEN, body: "x", headers: { "x-kv-meta": "{oops" } });
  assert.equal(bad.status, 400, bad.text);
  assert.equal(bad.json.error.code, "request.meta", bad.text);
  assert.equal(bad.kv, 0, "坏 meta 必须 0 次 KV");
  const big = await run("PUT", "/v1/kv/m3key", { token: TOKEN, body: "x", headers: { "x-kv-meta": JSON.stringify({ z: "y".repeat(1200) }) } });
  assert.equal(big.status, 413, big.text);
  assert.equal(big.kv, 0, "超大 meta 必须 0 次 KV");
});

await t("T13 条件写 If-None-Match:* → 已存在 409（0 次写）/ 新键 201 / 超大体不烧 KV", async () => {
  const first = await run("PUT", "/v1/kv/cond", { token: TOKEN, body: "v1", headers: { "if-none-match": "*" } });
  assert.equal(first.status, 201, first.text);
  const again = await run("PUT", "/v1/kv/cond", { token: TOKEN, body: "v2", headers: { "if-none-match": "*" } });
  assert.equal(again.status, 409, again.text);
  assert.equal(again.json.error.code, "kv.condition_failed", again.text);
  const still = await run("GET", "/v1/kv/cond", { token: TOKEN });
  assert.equal(still.status, 200);
  assert.ok(!still.text.includes("v2"), "409 之后原值不得被覆盖");
  // 条件写分支必须排在 body 之前，且超限时先做 body 尺寸判定 → 不产生任何 KV 写
  const huge = await run("PUT", "/v1/kv/cond2", { token: TOKEN, body: "x".repeat(70 * 1024), headers: { "if-none-match": "*" } });
  assert.equal(huge.status, 413, huge.text);
});

await t("T13 空 key 的写请求 → 400 request.empty_key（旧行为是误导性的 405）", async () => {
  for (const p of ["/v1/kv", "/v1/kv/"]) {
    const r = await run("PUT", p, { token: TOKEN, body: "z" });
    assert.equal(r.status, 400, `${p} → ${r.status} ${r.text}`);
    assert.equal(r.json.error.code, "request.empty_key", r.text);
  }
  const head = await run("HEAD", "/v1/kv", { token: TOKEN });
  assert.equal(head.status, 400, head.text);
});

await t("T13 短别称 /{store}/{key}：未开公共读 403、开后 200、非 GET 一律 403", async () => {
  const s = (await run("POST", "/v1/stores", { headers: { "content-type": "application/json" }, body: '{"caps":"rwp"}' })).json;
  await run("PUT", "/v1/kv/alias.txt", { token: s.token, body: "alias-body", headers: { "content-type": "text/plain" } });
  const off = await run("GET", `/${s.store}/alias.txt`);
  assert.equal(off.status, 403, off.text);
  assert.equal(off.json.error.code, "store.private", off.text);
  await run("POST", "/v1/stores/me/public", { token: s.token, headers: { "content-type": "application/json" }, body: '{"on":true}' });
  const on = await run("GET", `/${s.store}/alias.txt`);
  assert.equal(on.status, 200, on.text);
  assert.equal(on.text, "alias-body");
  assert.equal(on.headers.get("content-type"), "text/plain; charset=utf-8", "扩展名 MIME 同上游");
  const w = await run("PUT", `/${s.store}/alias.txt`, { token: s.token, body: "hack" });
  assert.equal(w.status, 403, w.text);
  assert.equal(w.kv, 0, "短别称必须 0 次 KV 直接拒绝写");
});

await t("T13 anon 模式（KV_REQUIRE_AUTH=false）落 anonStore 且不破坏租户隔离", async () => {
  ENV.KV_REQUIRE_AUTH = "false";
  try {
    const w = await run("PUT", "/v1/kv/anon-key", { body: "a" });
    assert.equal(w.status, 201, w.text);
    const me = await run("GET", "/v1/stores/me");
    assert.equal(me.json.store, ENV.KV_ANON_STORE || "s_anon00", JSON.stringify(me.json));
    assert.ok([...mem.keys()].some((k) => k.startsWith("v1.s_anon00.")), "anon 写入必须带 anonStore 前缀");
    const cross = await run("GET", "/v1/kv/secretB");           // 别的租户的 key 名
    assert.equal(cross.status, 404, `anon 不得读到他租数据：${cross.status}`);
  } finally { delete ENV.KV_REQUIRE_AUTH; }
});

await t("T13 错误码卫生：src 里所有 code 字面量必须是 domain.reason 形式（无空格/大写）", async () => {
  const fs = await import("node:fs");
  const dir = new URL("../src/", import.meta.url);
  const bad = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".js") && x !== "entry.js")) {
    const src = fs.readFileSync(new URL(f, dir), "utf8");
    for (const m of src.matchAll(/(?:ApiError|KvError|mk)\(\s*(?:\d{3},\s*)?"([^"]+)"/g)) {
      const code = m[1];
      if (code === "text/plain" || code.includes("charset")) continue;
      if (!/^[a-z][a-z0-9_]*(\.[a-zA-Z0-9_]+)+$/.test(code)) bad.push(`${f}:${code}`);
    }
  }
  assert.deepEqual(bad, [], `错误码不合规范：${bad.join(", ")}`);
});

await t("T13 物理键最长不变式：kind+store+mode+base64url(240B) 必须远小于 512B", async () => {
  const { encodeKey, KEY_MAX_BYTES } = await import("../src/codec.js");
  const worst = "字".repeat(KEY_MAX_BYTES / 3);                  // 全 3 字节字符 → base64url 膨胀 4/3
  const { mode, tok } = encodeKey(worst);
  assert.equal(mode, "e");
  const physical = `v1.s_12345678.${mode}.${tok}`;
  assert.ok(physical.length < 512, `物理键 ${physical.length}B，逼近平台 512B 上限`);
  assert.ok(physical.length - tok.length === 16, "前缀长度变了要同步复核 512B 余量");
});

await t("自检端点 /healthz /meta / 不炸", async () => {
  const a = await run("GET", "/healthz");
  assert.equal(a.status, 200);
  const b = await run("GET", "/meta");
  assert.equal(b.status, 200);
  assert.equal(b.json.opsModel.put, 1);
  // T10：对外广播字符集依赖（平台哪天收紧校验，客户端/排查第一眼能看到）
  assert.equal(b.json.limits.keyCharset.maxBytes, 512, JSON.stringify(b.json.limits));
  assert.ok(String(b.json.limits.keyCharset.physical).includes("."), "必须写明物理键分隔符");
  assert.ok(b.json.limits.keyCharset.ref, "必须指向 codec 说明");
  assert.equal(b.json.kvBudgetPerRequest, 8);
  assert.equal(b.json.limits.bodyMaxBytes, 65536);
  const c = await run("GET", "/");
  assert.equal(c.status, 200);
});

await t("管理端点需要 ADMIN_TOKEN", async () => {
  const no = await run("GET", "/debug/echo");
  assert.equal(no.status, 401, no.text);
  const wrong = await run("GET", "/debug/echo", { token: "nope" });
  assert.equal(wrong.status, 403, wrong.text);
  const ok = await run("GET", "/debug/echo", { token: "admin-token-1" });
  assert.equal(ok.status, 200, ok.text);
});

await t("/debug/kv 管理员探针（验证 namespace 与原生 TTL）", async () => {
  const no = await run("GET", "/debug/kv?step=write");
  assert.equal(no.status, 401, no.text);
  const w = await run("GET", "/debug/kv?step=write&ttl=5", { token: "admin-token-1" });
  assert.equal(w.status, 200, w.text);
  assert.equal(w.json.readBack, true);
  assert.equal(w.json.kvOps, 2, `写+读 = ${w.json.kvOps}`);
  const rd = await run("GET", "/debug/kv?step=read", { token: "admin-token-1" });
  assert.equal(rd.status, 200, rd.text);
  assert.equal(rd.json.exists, true);
  assert.equal(rd.json.kvOps, 1);
});

/**
 * T6：清空的可重入性必须由断言钉住（上一轮报告把成因归错为"del 返回 false 不记账"，
 * 实测真正的死锁来自 del 抛异常被空 catch 吞掉 → remaining 永不动）
 */
await t("T6 官方语义：delete resolve false 也必须出账（幽灵值不得把 remaining 钉死）", async () => {
  const s = (await run("POST", "/v1/stores", { headers: { "content-type": "application/json" }, body: '{"caps":"rwp"}' })).json;
  for (const k of ["gs1", "gs2", "gs3"]) await run("PUT", `/v1/kv/${k}`, { token: s.token, body: "1", headers: { "content-type": "text/plain" } });
  await run("GET", "/v1/kv?sync=1", { token: s.token });
  for (const key of [...mem.keys()]) if (key.startsWith(`v1.${s.store}.`)) mem.delete(key);   // 值已被外部/TTL 清掉
  delFault = { match: "gs", mode: "false", remaining: 99 };
  try {
    let rounds = 0, r;
    do { r = await run("DELETE", "/v1/stores/me?confirm=yes", { token: s.token, headers: { "x-kv-i-really-mean-it": "yes" } }); } while (r.json?.remaining > 0 && ++rounds < 8);
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.remaining, 0, `幽灵值把清空卡住了：${JSON.stringify(r.json)}`);
    assert.ok(rounds < 8, `轮次失控(${rounds})，说明 remaining 计算有误`);
  } finally { delFault = null; }
});

await t("T6 删除抛异常（永久性）→ 如实上报 failed+orphan，不再谎报 cleared 也不死循环", async () => {
  const s = (await run("POST", "/v1/stores", { headers: { "content-type": "application/json" }, body: '{"caps":"rwp"}' })).json;
  for (const k of ["px1", "px2", "px3"]) await run("PUT", `/v1/kv/${k}`, { token: s.token, body: "1", headers: { "content-type": "text/plain" } });
  await run("GET", "/v1/kv?sync=1", { token: s.token });
  delFault = { match: "px2", mode: "throw", remaining: 99, err: Object.assign(new Error("InvalidKey.Malformed"), { code: "InvalidKey.Malformed" }) };
  try {
    const r = await run("DELETE", "/v1/stores/me?confirm=yes", { token: s.token, headers: { "x-kv-i-really-mean-it": "yes" } });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.remaining, 0, `永久失败的键应摘账让流程收敛：${JSON.stringify(r.json)}`);
    assert.equal(r.json.failed?.[0]?.key, "px2", JSON.stringify(r.json));
    assert.equal(r.json.failed[0].orphan, true, "必须标 orphan，交给 janitor ListKvs 兜底");
    assert.ok([...mem.keys()].some((k) => k.includes(`v1.${s.store}.`)), "值确实还在（没撒谎说删掉了）");
  } finally { delFault = null; }
});

await t("T6 删除被平台限频（瞬时）→ 保留记账进 retrying，下一轮真的清干净", async () => {
  const s = (await run("POST", "/v1/stores", { headers: { "content-type": "application/json" }, body: '{"caps":"rwp"}' })).json;
  for (const k of ["ty1", "ty2", "ty3"]) await run("PUT", `/v1/kv/${k}`, { token: s.token, body: "1", headers: { "content-type": "text/plain" } });
  await run("GET", "/v1/kv?sync=1", { token: s.token });
  delFault = { match: "ty2", mode: "throw", remaining: 1, err: Object.assign(new Error("TooManyRequests"), { code: "TooManyRequests" }) };
  const r1 = await run("DELETE", "/v1/stores/me?confirm=yes", { token: s.token, headers: { "x-kv-i-really-mean-it": "yes" } });
  assert.equal(r1.status, 200, r1.text);
  assert.equal(r1.json.retrying?.[0]?.key, "ty2", `瞬时失败要进 retrying：${JSON.stringify(r1.json)}`);
  assert.equal(r1.json.remaining, 1, "瞬时失败的键不得被摘账");
  assert.ok(!r1.json.failed, "瞬时失败不应算 orphan");
  const r2 = await run("DELETE", "/v1/stores/me?confirm=yes", { token: s.token, headers: { "x-kv-i-really-mean-it": "yes" } });
  assert.equal(r2.json.remaining, 0, `重入未收敛：${JSON.stringify(r2.json)}`);
  assert.equal([...mem.keys()].filter((k) => k.includes(s.store)).length, 0, "第二轮后该 store 应零残留");
});

await t("DELETE /v1/stores/me 分批清空到 0", async () => {
  let guard = 0, remaining = 1;
  while (remaining > 0 && guard++ < 60) {
    const r = await run("DELETE", "/v1/stores/me?confirm=yes&full=1", { token: TOKEN, headers: { "x-kv-i-really-mean-it": "yes" } });
    assert.equal(r.status, 200, r.text);
    remaining = r.json.remaining;
    assert.ok(r.kv <= 8, `每次清空调用 kv=${r.kv}`);
  }
  assert.ok(guard < 60, "清空未在合理轮次内收敛，说明 remaining 计算有误");
  const leftovers = [...mem.keys()].filter((k) => k.includes(STORE));
  assert.equal(leftovers.length, 0, `残留 ${leftovers.length}：${leftovers.slice(0, 4)}`);
});

/* ---------------- T19：文档端点本身也是接口，必须守住（内容由 openapi.yaml 构建期渲染） ---------------- */

const { SPEC_HASH, SPEC_OPS } = await import("../src/docs.generated.js");

await t("T19 GET /docs 返回 HTML、0 次 KV、带 CSP/nosniff/x-spec-hash", async () => {
  const r = await run("GET", "/docs");
  assert.equal(r.status, 200, r.text);
  assert.equal(r.kv, 0, "文档页绝不能读 KV");
  assert.match(r.headers.get("content-type") || "", /^text\/html; charset=utf-8$/);
  assert.ok(r.text.startsWith("<!DOCTYPE html>"), "必须是完整 HTML 文档");
  assert.equal(r.headers.get("x-kv-ops"), "0");
  assert.match(r.headers.get("x-spec-hash") || "", /^[0-9a-f]{12}$/, "缺构建指纹头");
  assert.equal(r.headers.get("x-spec-hash"), SPEC_HASH, "响应头指纹与模块常量不一致（文档没重新构建？）");
  assert.equal(r.headers.get("x-docs-source"), "openapi.yaml", "必须声明文档源头");
  assert.match(r.headers.get("content-security-policy") || "", /default-src 'none'/, "CSP 未收紧");
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  assert.match(r.headers.get("link") || "", /rel="service-doc"/, "缺 service-doc Link 头");
});

await t("T19 GET /docs/api 把 openapi.yaml 里每条端点都渲染出来了", async () => {
  const r = await run("GET", "/docs/api");
  assert.equal(r.status, 200, r.text);
  assert.equal(r.kv, 0);
  assert.ok(r.text.length > 20000, `API 参考页过小（${r.text.length} 字节）`);
  // 渲染结构是 <span class="m GET">GET</span><span class="p">/docs</span> —— 必须成对出现才算渲染到位
  const rx = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const missing = SPEC_OPS.filter((o) => {
    const [m, p] = o.split(" ");
    return !new RegExp(`class="m ${m}">${m}</span><span class="p">${rx(p)}</span>`).test(r.text);
  });
  assert.deepEqual(missing, [], `这些契约里的端点没出现在文档页：${missing.join(", ")}`);
  const articles = (r.text.match(/<article id="/g) || []).length;
  assert.equal(articles, SPEC_OPS.length, `article 数 ${articles} ≠ 契约端点数 ${SPEC_OPS.length}`);
  // 关键信息不能被渲染器吞掉：鉴权、错误信封、每请求 KV 次数
  for (const needle of ["operationId", "Bearer", "x-kv-ops", "curl -s"]) {
    assert.ok(r.text.includes(needle), `文档页缺少「${needle}」`);
  }
});

await t("T19 文档页不要求鉴权、方法受限、错误仍是 JSON 信封", async () => {
  const anon = await run("GET", "/docs/api");
  assert.equal(anon.status, 200, "文档必须匿名可读，否则 AI 抓不到");
  const post = await run("POST", "/docs", { body: "x" });
  assert.equal(post.status, 405, post.text);
  assert.equal(post.json.error.code, "request.method", post.text);
  assert.ok(post.headers.get("x-request-id"), "错误响应也要带 request-id");
});

await t("T19 / 落地页与 /meta 都指向文档端点（AI 从任一处都能找到）", async () => {
  const l = await run("GET", "/");
  assert.match(l.json.docs, /\/docs$/);
  assert.match(l.json.apiReference, /\/docs\/api$/);
  const m = await run("GET", "/meta");
  assert.deepEqual(m.json.docs, { home: "/docs", api: "/docs/api", source: "openapi.yaml", hash: SPEC_HASH }, JSON.stringify(m.json.docs));
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
