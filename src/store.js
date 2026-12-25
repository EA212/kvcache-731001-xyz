/**
 * store.js — ESA EdgeKV 数据层（T2 / T4 / T5）
 *
 * 目标只有一个：**每请求 1 次 KV 调用**（写 1 次、读 1 次、删 1 次），
 * 因为站点免费套餐里 KV 是按量付费、写单价约为读的 9 倍、且单次函数调用 KV ≤10 次。
 *
 * 与上游 AwesomeKV 一致的优点（保留）：值原样存，不做任何 JSON 包装 / base64。
 * 差异（改造）：值不再等于 request.url；命名空间内用 store 前缀做租户隔离；
 * list 用「单文档索引 + 内存合并惰性写回」补齐平台缺失的枚举能力。
 */
import { K, decodeKey, encodeKey, etagOf, physKey, utf8 } from "./codec.js";
import { mimeOf } from "./mime.js";

// 免费版单次调用 KV ≤10 次；留 1–2 次给索引写回等收尾，超出即早退（不是限流，是预算边界）
const KV_BUDGET = 4; // 可被函数变量 KV_BUDGET 覆盖（官方两处口径：KV≤10 / 子请求≤4）

export class KvError extends Error {
  constructor(code, message, status = 502) { super(message); this.code = code; this.status = status; }
}

/** 每请求一个句柄，带调用计数 */
export function makeKv(namespace, budget = KV_BUDGET) {
  const kv = new EdgeKV({ namespace });
  const st = { ops: 0, budget };
  const run = async (kind, fn) => {
    if (st.ops >= st.budget) throw new KvError("platform.kv_budget", `KV operation budget (${st.budget}) exceeded`, 503);
    st.ops++;
    try {
      return await fn();
    } catch (e) {
      throw mapPlatformError(e, kind);
    }
  };
  return {
    st,
    async get(key, type = "text") { return run("get", () => kv.get(key, { type })); },
    async getBuf(key) { return run("get", () => kv.get(key, { type: "arrayBuffer" })); },
    async put(key, value, opts = {}) { return run("put", () => (opts.ttl ? kv.put(key, value, { expiration_ttl: opts.ttl }) : kv.put(key, value))); },
    async del(key) { return run("delete", () => kv.delete(key)); },
  };
}

/** 把 OpenAPI/运行时错误翻译成我们的错误码（T12，纯透传，不自建频控状态） */
export function mapPlatformError(e, kind) {
  const msg = String((e && (e.message || e.code)) || e || "kv error");
  const code = String((e && e.code) || "");
  if (/TooManyRequests/i.test(code) || /TooManyRequests/i.test(msg)) return new KvError("rate.platform_too_many_requests", "platform throttled this request", 429);
  if (/TooQuickRequests/i.test(code) || /TooQuickRequests/i.test(msg)) return new KvError("rate.platform_write_too_frequent", "write/delete too frequent on this key", 429);
  if (/ExceedsCapacity|QuotaFull/i.test(code + msg)) return new KvError("store.namespace_full", "namespace capacity exhausted", 507);
  if (/ExceedsMaximum/i.test(code + msg)) return new KvError("kv.value_too_large", "value exceeds platform limit (1.8MB via function API)", 413);
  if (/NotFound/i.test(code) && /namespace/i.test(msg)) return new KvError("store.namespace_missing", "KV namespace not created", 500);
  return new KvError("platform.kv_error", `${kind} failed: ${msg}`, 502);
}

/* ------------------------------------------------------------------ 索引（T4） */

/** 每个 isolate 内的待写回索引：store → Map(userKey → {op,size,at,ct,e}) */
const pending = new Map();
const PENDING_MAX = 16;      // 攒够这么多条再写回（1 读 + 1 写）
const PENDING_AGE_MS = 25000; // 或超过这个年龄

function q(store) {
  let m = pending.get(store);
  if (!m) { m = new Map(); if (pending.size > 300) pending.clear(); pending.set(store, m); }
  return m;
}

export function trackWrite(store, key, info, op = "put") {
  const m = q(store);
  m.set(key, { ...info, op, at: Date.now(), tok: encodeKey(key) });
  const first = m.get("__first__") || { at: Date.now() };
  if (!m.get("__first__")) m.set("__first__", first);
  return m.size - 1;
}

export const pendingCount = (store) => Math.max(0, (pending.get(store)?.size || 1) - 1);

/** 强制把内存索引落到 KV（2 次调用）；返回是否真的写了 */
export async function flushIndex(kv, store) {
  const m = pending.get(store);
  if (!m || m.size <= 1) return false;
  m.delete("__first__");
  const doc = (await readIndexRaw(kv, store)) || { v: 1, keys: {}, u: 0 };
  let changed = 0;
  for (const [key, e] of m) {
    const entry = { k: key, s: e.size | 0, u: e.at, c: e.ct || "" };
    if (e.e) entry.x = e.e;
    if (e.op === "del") { delete doc.keys[key]; delete doc.keys[decodeKey(e.tok.mode, e.tok.tok) || key]; }
    else doc.keys[key] = entry;
    changed++;
  }
  // 体积护栏：索引本身也是一条 KV 值（≤1.8MB），超限按最旧丢弃（list 是尽力而为，真值仍在 KV）
  const names = Object.keys(doc.keys);
  if (names.length > 4000) {
    names.sort((a, b) => (doc.keys[a].u || 0) - (doc.keys[b].u || 0));
    for (const n of names.slice(0, names.length - 4000)) delete doc.keys[n];
  }
  doc.u = Date.now();
  await kv.put(K.index(store), JSON.stringify(doc));
  pending.set(store, new Map([["__first__", { at: Date.now() }]]));
  return changed > 0;
}

/** 需要写回就写（阈值：条数或年龄）；sync=true 无条件写 */
export async function maybeFlushIndex(kv, store, sync = false) {
  const m = pending.get(store);
  if (!m) return false;
  const first = m.get("__first__");
  const age = first ? Date.now() - first.at : 0;
  if (sync || m.size - 1 >= PENDING_MAX || (m.size > 1 && age >= PENDING_AGE_MS)) return flushIndex(kv, store);
  return false;
}

async function readIndexRaw(kv, store) {
  const raw = await kv.get(K.index(store), "text");
  if (!raw) return null;
  try { const o = JSON.parse(raw); return o && typeof o === "object" && o.keys ? o : null; } catch { return null; }
}

export async function listKeys(kv, store, { prefix = "", limit = 50, cursor = null } = {}) {
  const doc = (await readIndexRaw(kv, store)) || { keys: {} };
  // 合并内存里尚未落盘的写入，保证「同一 isolate 内自己刚写的 key 一定看得见」
  const m = pending.get(store);
  if (m) for (const [key, e] of m) {
    if (key === "__first__") continue;
    if (e.op === "del") delete doc.keys[key];
    else doc.keys[key] = { k: key, s: e.size | 0, u: e.at, c: e.ct || "", ...(e.e ? { x: e.e } : {}) };
  }
  const rows = Object.values(doc.keys)
    .filter((e) => !e.x || e.x > Date.now())
    .filter((e) => !prefix || String(e.k).startsWith(prefix))
    .sort((a, b) => (b.u || 0) - (a.u || 0) || String(a.k).localeCompare(String(b.k)));
  const off = Math.max(0, Number(cursor) || 0);
  const page = rows.slice(off, off + limit);
  return {
    keys: page.map((e) => ({ key: e.k, size: e.s, updatedAt: e.u, contentType: e.c || mimeOf(e.k), expires: e.x ? Math.floor(e.x / 1000) : null })),
    cursor: off + page.length < rows.length ? String(off + page.length) : null,
    total: rows.length,
  };
}

/* ------------------------------------------------------------------ 值（T2/T9/T10） */

export async function writeValue(kv, store, key, body, { ttl = 0, meta = null, nativeTtl = true } = {}) {
  const vk = physKey(store, "v1", key);
  const value = body.binary ? body.buffer : body.text;
  // 值：1 次写；TTL 优先交给平台原生 expiration_ttl（0 额外调用）
  await kv.put(vk, value, { ttl: nativeTtl && ttl > 0 ? Math.max(1, Math.min(ttl, 31536000)) : 0 });

  const needSoftTtl = ttl > 0 && !nativeTtl;
  if (meta || needSoftTtl) {
    const doc = { ...(meta ? { m: meta } : {}), ...(needSoftTtl ? { e: Date.now() + ttl * 1000 } : {}), ct: body.contentType || null, sz: body.len };
    await kv.put(physKey(store, "m1", key), JSON.stringify(doc), { ttl: needSoftTtl ? Math.max(1, Math.min(ttl + 300, 31536000)) : (ttl > 0 ? ttl : 0) });
  }
  return { vk, size: body.len };
}

/** 读值：默认 1 次 KV；?full=1 再读 m1（+1） */
export async function readValue(kv, store, key, { full = false } = {}) {
  const buf = await kv.getBuf(physKey(store, "v1", key));
  if (buf === undefined || buf === null) {
    // 区分「从没写过」与「软 TTL 已过期」只在降级模式需要，且只在 miss 时发生
    if (!full) return { found: false };
    const md = await kv.get(physKey(store, "m1", key), "text");
    if (md) { try { const o = JSON.parse(md); if (o.e && o.e <= Date.now()) return { found: false, expired: true }; } catch {} }
    return { found: false };
  }
  const bytes = new Uint8Array(buf);
  const etag = await etagOf(bytes);
  const out = { found: true, bytes, etag, contentType: sniffCt(key, bytes), size: bytes.length };
  if (full) {
    const md = await kv.get(physKey(store, "m1", key), "text");
    if (md) {
      try {
        const o = JSON.parse(md);
        out.meta = o.m || null;
        out.expires = o.e ? Math.floor(o.e / 1000) : null;
        if (o.e && o.e <= Date.now()) { out.found = false; out.expired = true; }
        if (o.ct) out.contentType = o.ct;
      } catch {}
    }
  }
  return out;
}

export async function deleteValue(kv, store, key, { full = false } = {}) {
  const ok = await kv.del(physKey(store, "v1", key));
  if (full) { try { await kv.del(physKey(store, "m1", key)); } catch {} }
  return !!ok;
}

/**
 * 分页清空（免费套餐没有 cron，删除必须可重入）
 * 预算：1 次索引读 + batchSize 次删 + 1 次索引写 ≤ 8
 */
export async function purgeStore(kv, store, { withMeta = false } = {}) {
  const doc = (await readIndexRaw(kv, store)) || { keys: {} };
  const m = pending.get(store);
  // 待写回的「删除」在 deleteValue 时值已真删，这里直接丢弃这些记账项，否则会永远算作剩余
  if (m) for (const [k, e] of [...m]) if (e.op === "del") m.delete(k);
  const names = new Set(Object.keys(doc.keys));
  if (m) for (const [k] of m) if (k !== "__first__") names.add(k);
  const per = withMeta ? 2 : 1;                                  // 每个 key 的删除次数
  // 预算：索引读 1 + 删除 n*per + 收尾 1–2（写回或删 ix/pb），必须 ≤ budget
  const room = Math.max(1, Math.floor((kv.st.budget - 3) / per));
  const batch = [...names].slice(0, room);
  const removed = [];
  for (const k of batch) {
    try { await kv.del(physKey(store, "v1", k)); if (withMeta) { try { await kv.del(physKey(store, "m1", k)); } catch {} } removed.push(k); } catch {}
  }
  for (const k of removed) { delete doc.keys[k]; if (m) m.delete(k); }
  const leftIdx = Object.keys(doc.keys).filter((k) => !removed.includes(k)).length;
  const leftPend = m ? [...m.keys()].filter((x) => x !== "__first__").length : 0;
  const remaining = leftIdx + leftPend;
  if (remaining === 0) {
    try { await kv.del(K.index(store)); } catch {}
    try { await kv.del(K.public(store)); } catch {}   // 收尾同时关掉公共读
    pending.delete(store);
    invalidatePublic(store);
  } else {
    doc.u = Date.now();
    await kv.put(K.index(store), JSON.stringify(doc));
  }
  return { removed: removed.length, remaining, inIndex: leftIdx, inPending: leftPend };
}

/* ------------------------------------------------ 边缘缓存（官方内置 Cache API，不占站点「缓存规则」额度）
 * 线上实测（2026-12-26）：不配任何站点缓存规则时，同一公共读连续两次都是 kv=2，
 * 说明 ESA 不会自动缓存「函数作为源站」的动态响应。
 * 官方给出的另一条路是在边缘函数里直接用内置 Cache API：
 *   await cache.put("http://host/path", new Response(..., {headers:{ "cache-control":"max-age=60" }}))
 * 三个必须遵守的约束（官方文档）：
 *   1) 缓存 key 必须是 **http://** 形式的 URL（ESA 缓存引擎不接受 https:// 作 key）
 *   2) TTL 只能靠响应里的 cache-control 设定，**不支持主动刷新** → 只适合可容忍陈旧读
 *   3) cache 调用属于**子请求**，与 fetch 共享单次请求子请求上限 → 只用在公共读，别用在私有读写
 *   另外：LRU，put 后不保证一定命中；并发写同一 key 可能返回 pending
 */

function cacheHandle() {
  try {
    if (typeof globalThis.cache === "object" && globalThis.cache) return globalThis.cache;          // ESA 文档写法
    if (globalThis.caches?.default) return globalThis.caches.default;                                 // 标准 Cache API 写法
    if (globalThis.caches) return globalThis.caches;
  } catch {}
  return null;
}

/** 只用于公共读：命中返回 Response，未命中/异常返回 null（永不抛错） */
export async function edgeGet(cacheKey) {
  const c = cacheHandle();
  if (!c) return null;
  try {
    const hit = await c.get(cacheKey);
    return hit && hit.status === 200 ? hit : null;
  } catch { return null; }
}

export async function edgePut(cacheKey, response) {
  const c = cacheHandle();
  if (!c) return false;
  try { await c.put(cacheKey, response.clone()); return true; } catch { return false; }
}

export const edgeAvailable = () => !!cacheHandle();

/* ------------------------------------------------ 公共读开关（带内存缓存）
 * 线上实测教训（2026-12-26 闭环）：pb1 刚写成 "1"，其他 POP 要几秒～几十秒才读到，
 * 若把「关闭」状态缓存 60s，用户开完公共读会持续 403，像坏掉了一样。
 * → 只缓存可信的稳定状态：开=60s，关=5s（关是默认值，读不到就当关，不需要长时间记忆）
 */

const pubCache = new Map(); // store → { v, at }
const PUB_TTL_ON = 60_000;
const PUB_TTL_OFF = 5_000;

export function invalidatePublic(store) { pubCache.delete(store); }

export async function isPublic(store, kv) {
  const e = pubCache.get(store);
  const life = e && e.v ? PUB_TTL_ON : PUB_TTL_OFF;
  if (e && Date.now() - e.at < life) return e.v;
  let v = false;
  try { v = (await kv.get(K.public(store), "text")) === "1"; } catch {}
  if (pubCache.size > 400) pubCache.clear();
  pubCache.set(store, { v, at: Date.now() });
  return v;
}

export async function setPublic(kv, store, on) {
  await kv.put(K.public(store), on ? "1" : "0");   // 1 次写
  pubCache.set(store, { v: on, at: Date.now() });
}

/* ------------------------------------------------------------------ 请求体 */

/** 无扩展名时的类型嗅探：可 UTF-8 解码 → text/plain，否则 octet-stream（绝不猜 html） */
export function sniffCt(key, bytes) {
  const byExt = mimeOf(key, "");
  if (byExt) return byExt;
  try { new TextDecoder("utf-8", { fatal: true }).decode(bytes); return "text/plain; charset=utf-8"; }
  catch { return "application/octet-stream"; }
}

/** UTF-8 可无损解码 → 存文本；否则存原始字节（不做 base64，省 33% 体积与 CPU） */
export async function readBody(request, maxBytes) {
  const ab = await request.arrayBuffer();
  const len = ab.byteLength;
  if (len > maxBytes) {
    const e = new KvError("kv.value_too_large", `body ${len}B > ${maxBytes}B`, 413);
    throw e;
  }
  const bytes = new Uint8Array(ab);
  let text = null;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { text = null; }
  return {
    len,
    binary: text === null,
    text: text === null ? "" : text,
    buffer: text === null ? copyBuffer(bytes) : null,
    contentType: request.headers.get("content-type") || null,
  };
}

/** 复制到独立 ArrayBuffer（某些实现下 Uint8Array 视图不能直接给 put） */
function copyBuffer(bytes) {
  const b = new ArrayBuffer(bytes.length);
  new Uint8Array(b).set(bytes);
  return b;
}

export const utils = { utf8, decodeKey };
