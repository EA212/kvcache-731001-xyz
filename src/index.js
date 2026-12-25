/**
 * kvcache-esa · 边缘函数入口（阿里云 ESA Function & Pages / Edge Routine）
 * 上游基线：GitHub30/AwesomeKV（Cloudflare Workers KV 极简 HTTP KV）
 * 本版按 PLAN.md 的 T1–T14 针对「站点免费套餐 + 不含中国内地加速 + KV 按量付费」重写。
 *
 * 设计取舍（重要）：
 *   - 不做限流 / 熔断 / 配额账本：平台侧（智能限频、频次控制规则、一键防盗刷、额度上限）负责
 *   - 本层只优化一件事：**每请求 1 次 KV 调用**（读=1、写=1、删=1、列=1、建号=0）
 *   - list / TTL / metadata 三项平台 ER API 没有的能力，用「单文档索引 + 原生 expiration_ttl +
 *     可选 m1 明细键」补齐，且后两者只在真的用到时才花调用次数
 *
 * 路由
 *   GET    /docs                  开发文档总入口（0 次 KV，构建期由 openapi.yaml 渲染）
 *   GET    /docs/api              API 参考（0 次 KV，同上）
 *   GET    /                      用法与限额（0 次 KV）
 *   GET    /healthz               探活（0）
 *   GET    /meta                  cfg.global + 生效限额（≤1）
 *   POST   /v1/stores             签发 store 令牌（0 次 KV：自签 HMAC）
 *   GET    /v1/stores/me          解析令牌（0）
 *   POST   /v1/stores/me/public   开/关公共读（1 写）
 *   DELETE /v1/stores/me          分批清空（需 caps w 或 a；1 索引读 + N 删 + ≤2 收尾，N 由预算推导）
 *                               返回 removed/remaining/attempted/total + failed[](永久失败,orphan) + retrying[](瞬时)
 *   PUT    /v1/kv/{key}           写（1）      ?ttl= &sync=1 立即落索引
 *   GET    /v1/kv/{key}           读（1）      ?full=1 连元信息一起读（2）
 *   HEAD   /v1/kv/{key}           同上不带体（1）
 *   DELETE /v1/kv/{key}           删（1）
 *   GET    /v1/kv?prefix=&limit=&cursor=   列表（1）
 *   POST   /v1/kv:batchPut|batchGet|batchDelete
 *   GET    /v1/pub/{store}/{key}  公共读（≤2，CDN 命中为 0）
 *   GET    /{store}/{key}         同上的短别称（store id 形如 s_xxxxxxxx）
 *   GET    /debug/echo            管理令牌：回显请求头（用于确认客户端真实 IP 头）
 */
import { ApiError, CORS, errorResponse, json, readConfig } from "./config.js";
import { CodecError, b64url, etagOf, randomId, utf8 } from "./codec.js";
import { can, issue, verify } from "./tokens.js";
import {
  KvError, deleteValue, edgeAvailable, edgeGet, edgePut, flushIndex, isPublic, listKeys, makeKv,
  maybeFlushIndex, pendingCount, purgeStore, readBody, readValue, setPublic, trackWrite, writeValue,
} from "./store.js";
import { mimeOf } from "./mime.js";
import { SPEC_HASH, DOCS_HOME, DOCS_API } from "./docs.generated.js";

const RESERVED = new Set(["", "v1", "meta", "healthz", "index.json", "openapi.json", "docs", "llms.txt", "debug", "admin", "favicon.ico", "robots.txt"]);

/**
 * 文档页（/docs 总入口、/docs/api 接口参考）
 * 内容由构建期从 openapi.yaml 渲染成静态 HTML 内联进函数：
 *   · 0 次 KV、不鉴权、不读请求体 ⇒ 任何 AI / 浏览器拿 URL 就能读
 *   · CSP 收紧到只允许内联样式（页面里没有 <script>），HTML 来自仓库源文件而非用户数据
 */
function docsPage(request, html) {
  if (request.method !== "GET" && request.method !== "HEAD") throw new ApiError(405, "request.method", "GET or HEAD");
  const headers = {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "public, max-age=300, s-maxage=3600",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'",
    "x-docs-source": "openapi.yaml",
    "x-spec-hash": SPEC_HASH,
    link: '</docs>; rel="service-doc"; title="Documentation", </docs/api>; rel="service-doc"; title="API Reference"',
  };
  return new Response(request.method === "HEAD" ? null : html, { status: 200, headers });
}

export default {
  async fetch(request, ctx, maybeEnv) {
    const reqId = randomId(4);
    const t0 = Date.now();
    // T6-2：env 位置兼容（ESA 官方是第 3 参；流传示例里有第 2 参）
    const env = pickEnv(maybeEnv, ctx);
    const cfg = readConfig(env);
    let kv = null;
    try {
      kv = makeKv(cfg.namespace, cfg.kvBudget);
      const url = new URL(request.url);
      const res = await route(request, url, kv, cfg, env, reqId);
      set(res, "x-request-id", reqId);
      set(res, "x-kv-ops", String(kv.st.ops));
      set(res, "x-kvcache-ms", String(Date.now() - t0));
      return res;
    } catch (e) {
      // T0-8：任何异常都必须变成 JSON 响应 —— 否则 ESA 返回 599 并回落兜底源站
      let api;
      if (e instanceof ApiError || e instanceof KvError) api = e;
      // T13：编址层的失败（空 key / 超长 key / 非法 base64）是**客户端错误**，绝不能冒成 502
      else if (e instanceof CodecError) api = new ApiError(400, e.code || "request.invalid", String(e.message || "bad key"));
      else api = new ApiError(502, "platform.kv_error", String((e && e.message) || e));
      if (api.ops == null && kv) api.ops = kv.st.ops;        // T5：5xx 也要能回答"这次烧了几次 KV"
      return errorResponse(api, reqId);
    }
  },
};

function pickEnv(a, b) {
  const looks = (o) => o && typeof o === "object" && ("KV_NAMESPACE" in o || "KV_SIGNING_SECRET" in o || "KV_ADMIN_TOKEN" in o);
  if (looks(a)) return a;
  if (looks(b)) return b;
  return a || b || {};
}
const set = (res, k, v) => { try { res.headers.set(k, v); } catch {} };

/* ---------------------------------------------------------------- 路由 */

async function route(request, url, kv, cfg, env, reqId) {
  const p = url.pathname;
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...CORS, "Access-Control-Max-Age": "86400" } });

  if (p === "/" || p === "/index.json") return landing(cfg, url);
  if (p === "/healthz") return json({ ok: 1, namespace: cfg.namespace, budget: cfg.kvBudget, edgeCache: edgeAvailable(), consistency: "eventual", propagationSecondsMax: 300 });
  if (p === "/meta") return meta(cfg, kv);
  if (p === "/docs" || p === "/docs/") return docsPage(request, DOCS_HOME);
  if (p === "/docs/api" || p === "/docs/api/") return docsPage(request, DOCS_API);
  if (p === "/debug/echo") return echo(request, cfg);
  if (p === "/debug/kv") return debugKv(request, url, kv, cfg);

  if (p.startsWith("/v1/stores")) return stores(request, url, kv, cfg);
  if (p.startsWith("/v1/kv")) return data(request, url, kv, cfg);
  if (p.startsWith("/v1/pub/")) return pub(request, url, kv, cfg, p.replace(/^\/v1\/pub\//, ""));

  // 短别称：/{s_xxxxxxxx}/{key}
  const seg0 = decodeURIComponent(p.split("/")[1] || "");
  if (/^s_[A-Za-z0-9z]{4,12}$/.test(seg0) && !RESERVED.has(seg0)) {
    const rest = p.slice(p.indexOf("/", 1) + 1);
    if (request.method !== "GET" && request.method !== "HEAD") throw new ApiError(403, "auth.scope_denied", "short form is read-only");
    return pub(request, url, kv, cfg, `${seg0}/${decodeURIComponent(rest)}`);
  }
  throw new ApiError(404, "route.not_found", `no route for ${request.method} ${p}`);
}

/* ---------------------------------------------------------------- 令牌 */

function secretsOf(cfg) {
  const s = { "1": cfg.signingSecret };
  if (cfg.signingSecretPrev) s["2"] = cfg.signingSecretPrev;
  if (cfg.signingSecret2) s["3"] = cfg.signingSecret2;
  return s;
}

/** T5-2：默认要求凭证。requireAuth=false 时退化成上游 AwesomeKV 的「整站单命名空间、无鉴权」模式 */
async function auth(request, kv, cfg, need) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim()
    || request.headers.get("x-kv-token") || "";
  if (!token) {
    if (cfg.requireAuth) throw new ApiError(401, "auth.missing", "Authorization: Bearer <token> required");
    return { store: cfg.anonStore, caps: "rwp", anon: true };
  }
  let claims;
  try {
    claims = await verify(secretsOf(cfg), cfg.blockedStores, token);
  } catch (e) {
    throw new ApiError(401, e.code || "auth.invalid_token", e.message);
  }
  if (need && !can(claims.caps, need)) throw new ApiError(403, "auth.scope_denied", `token caps "${claims.caps}" lacks "${need}"`);
  return claims;
}

async function stores(request, url, kv, cfg) {
  const p = url.pathname;

  // 创建：0 次 KV（自签令牌）
  if (p === "/v1/stores" && request.method === "POST") {
    if (!cfg.selfService) throw new ApiError(403, "store.closed", "self-service is disabled; operator issues tokens");
    if (!cfg.signingSecret) throw new ApiError(500, "config.secret_missing", "KV_SIGNING_SECRET not set in function variables");
    const body = await request.json().catch(() => ({}));
    const caps = String(body.caps || "rwp").replace(/[^rwpa]/g, "");
    if (!caps) throw new ApiError(400, "request.invalid", "caps must contain at least one of r/w/p");
    const ttlDays = Math.min(3650, Math.max(0, Number(body.ttlDays) || 0));
    const out = await issue(cfg.signingSecret, "1", caps, ttlDays);
    return json({
      store: out.store,
      token: out.token,
      caps: out.caps,
      expires: out.exp || null,
      baseUrl: `${url.protocol}//${url.host}`,
      limits: { keyMaxBytes: 240, bodyMaxBytes: cfg.bodyMax, valueMaxBytes: 1_887_436 },
      notice: "一次性返回，请立即保存；数据落在同一 namespace 的 v1.<store>.* 前缀下",
    }, 201);
  }

  const claims = await auth(request, kv, cfg, null);

  if (p === "/v1/stores/me") {
    if (request.method === "DELETE") {
      // T2：清空是破坏性动作 —— 只读令牌（caps=r）绝不能删库。anon 模式 caps 含 w，不受影响。
      if (!can(claims.caps, "w") && !can(claims.caps, "a")) {
        throw new ApiError(403, "auth.scope_denied", `token caps "${claims.caps}" cannot purge (needs "w" or "a")`);
      }
      if (url.searchParams.get("confirm") !== "yes") throw new ApiError(400, "request.invalid", "add ?confirm=yes");
      if (request.headers.get("x-kv-i-really-mean-it") !== "yes") throw new ApiError(400, "request.invalid", "add header x-kv-i-really-mean-it: yes");
      const r = await purgeStore(kv, claims.store, { withMeta: url.searchParams.get("full") === "1" });
      const stuck = (r.failed || []).length;
      return json({
        ...r,
        store: claims.store,
        hint: r.remaining
          ? `再调 ${Math.ceil(r.remaining / Math.max(1, r.attempted))} 轮可清完（本轮 removed=${r.removed}/${r.total}，预算 ${kv.st.budget} 每轮只够 ${r.attempted} 条；退避重试 ${r.retrying ? r.retrying.length : 0} 条）`
          : stuck ? "索引已清空，但个别键值删除失败（见 failed[]，用 tools/janitor.mjs 的 ListKvs 兜底）" : "cleared",
        ...(url.searchParams.get("full") !== "1" && r.remaining === 0 ? { notice: "未带 ?full=1 → 元信息键 m1.* 可能残留，可再调一次 ?full=1" } : {}),
      }, 200);
    }
    if (request.method === "GET" || request.method === "HEAD") {
      return json({ store: claims.store, caps: claims.caps, expires: claims.exp || null, anon: !!claims.anon, namespace: cfg.namespace });
    }
    throw new ApiError(405, "request.method", "GET or DELETE");
  }

  if (p === "/v1/stores/me/public" && request.method === "POST") {
    if (!can(claims.caps, "p")) throw new ApiError(403, "auth.scope_denied", 'token lacks cap "p"');
    const body = await request.json().catch(() => ({}));
    const on = body.on !== false;
    await setPublic(kv, claims.store, on);                 // 1 次写
    return json({ store: claims.store, publicRead: on, url: `${url.protocol}//${url.host}/v1/pub/${claims.store}/<key>`,
      notice: "其他边缘节点最长 300 秒内生效，期间可能仍返回 403" });
  }

  throw new ApiError(404, "route.not_found", p);
}

/* ---------------------------------------------------------------- 数据面 */

async function data(request, url, kv, cfg) {
  const claims = await auth(request, kv, cfg, null);
  const store = claims.store;
  const sync = url.searchParams.get("sync") === "1";
  const tail = url.pathname.replace(/^\/v1\/kv\/?/, "");

  // 集合类：list / 批处理
  if (url.pathname === "/v1/kv" || url.pathname === "/v1/kv/") {
    // T13：集合路径只支持 GET 列表；写请求打到这里 = 漏拼 key，给可诊断的 400 而不是 "GET to list"
    if (request.method !== "GET") {
      throw new ApiError(400, "request.empty_key", `${request.method} 需要一个 key：/v1/kv/{key}（集合路径 /v1/kv 只支持 GET 列表）`);
    }
    // T3：列表 = 读（key 名本身就是数据），缺 r 一律拒绝；否则只写令牌可先枚举再走 :batchGet 拖库
    if (!can(claims.caps, "r") && !claims.anon) throw new ApiError(403, "auth.scope_denied", 'token lacks cap "r"');

    if (sync) { try { await listKeys(kv, store, { prefix: "__noop__" }); } catch {} await flushIndex(kv, store); }
    const r = await listKeys(kv, store, {
      prefix: url.searchParams.get("prefix") || "",
      limit: Math.min(200, Math.max(1, Number(url.searchParams.get("limit")) || 100)),
      cursor: url.searchParams.get("cursor"),
    });
    return json({ store, ...r, pendingWrites: pendingCount(store), kvOps: kv.st.ops });
  }
  if (tail.startsWith(":batch")) return batch(request, url, kv, cfg, store, claims, tail, sync);

  const key = decodeURIComponent(tail);
  if (!key) throw new ApiError(400, "request.invalid", "empty key");

  const m = request.method;
  if (m === "PUT" || m === "POST") {
    if (!can(claims.caps, "w")) throw new ApiError(403, "auth.scope_denied", 'token lacks cap "w"');
    const body = await readBody(request, cfg.bodyMax);
    const ttl = clampTtl(url.searchParams.get("ttl") || request.headers.get("x-kv-ttl"));
    const metaRaw = request.headers.get("x-kv-meta");
    let meta = null;
    if (metaRaw) {
      try { meta = JSON.parse(metaRaw); } catch { throw new ApiError(400, "request.meta", "x-kv-meta must be JSON"); }
      if (JSON.stringify(meta).length > 1024) throw new ApiError(413, "kv.meta_too_large", "x-kv-meta > 1KB");
    }
    const inm = request.headers.get("if-none-match");
    if (inm === "*" && !claims.anon) {           // 尽力而为「仅新建」：+1 读
      const prev = await readValue(kv, store, key, { full: false });
      if (prev.found) throw new ApiError(409, "kv.condition_failed", "key already exists");
    }
    const r = await writeValue(kv, store, key, body, { ttl, meta, nativeTtl: cfg.nativeTtl });
    const tag = await etagOf(body.binary ? new Uint8Array(body.buffer) : utf8(body.text));
    trackWrite(store, key, { size: body.len, ct: body.contentType || guessCt(key, body), e: ttl ? Date.now() + ttl * 1000 : 0 });
    if (sync) await flushIndex(kv, store); else await maybeFlushIndex(kv, store);
    return json({
      key, size: body.len, etag: tag,
      ttl: ttl || null,
      // T7 真机结论（三拼法均被忽略）：平台不会自己删键 → 不能再声称 expires
      ttlEnforced: !!cfg.nativeTtl,
      expires: cfg.nativeTtl && ttl ? Math.floor((Date.now() + ttl * 1000) / 1000) : null,
      softExpiresAt: !cfg.nativeTtl && ttl ? Math.floor((Date.now() + ttl * 1000) / 1000) : null,
      ttlNote: ttl && !cfg.nativeTtl ? "边缘函数侧无原生 TTL：此键的过期只在 list/?full=1 视图可见，需 janitor expire 或自行 DELETE 才真正释放存储" : undefined,
      contentType: body.contentType || guessCt(key, body),
      consistency: "eventual", propagationSecondsMax: 300,
      kvOps: kv.st.ops,
    }, 201, { etag: tag });
  }

  if (m === "GET" || m === "HEAD") {
    if (!can(claims.caps, "r") && !claims.anon) throw new ApiError(403, "auth.scope_denied", 'token lacks cap "r"');
    const full = url.searchParams.get("full") === "1";
    const r = await readValue(kv, store, key, { full });
    if (!r.found) throw new ApiError(r.expired ? 410 : 404, r.expired ? "kv.expired" : "kv.not_found", r.expired ? "entry expired" : "no value for key");
    if (full) {
      // ?full=1 → JSON 元信息视图（会多 1 次 m1 读）；值以 utf8/base64url 编码给出
      return json({
        key, size: r.size, etag: r.etag, contentType: r.contentType,
        expires: r.expires || null, meta: r.meta || null,
        value: r.bytes ? textOrB64(r.bytes) : null, kvOps: kv.st.ops,
      }, 200, { etag: r.etag, "cache-control": "no-store" });
    }
    const inm = request.headers.get("if-none-match");
    if (inm && inm === r.etag) return new Response(null, { status: 304, headers: { ...CORS, etag: r.etag } });
    const headers = {
      ...CORS,
      etag: r.etag,
      "x-kv-size": String(r.size),
      "content-type": r.contentType || guessCt(key, { binary: false }),
      "x-content-type-options": "nosniff",
      "cache-control": "no-store",
      vary: "Authorization",
      ...(r.expires ? { "x-kv-expires": String(r.expires) } : {}),
    };
    if (m === "HEAD") return new Response(null, { status: 200, headers });
    return new Response(r.bytes, { status: 200, headers });
  }

  if (m === "DELETE") {
    if (!can(claims.caps, "w")) throw new ApiError(403, "auth.scope_denied", 'token lacks cap "w"');
    const ok = await deleteValue(kv, store, key, { full: url.searchParams.get("full") === "1" });
    trackWrite(store, key, {}, "del");
    if (sync) await flushIndex(kv, store); else await maybeFlushIndex(kv, store);
    return json({ key, deleted: !!ok, kvOps: kv.st.ops });
  }

  throw new ApiError(405, "request.method", m);
}

/* ---------------------------------------------------------------- 批量 */

/**
 * T4：批量条数必须由「本请求剩余 KV 预算」推导，不能写死常数。
 * ★ 反例（线上产物 cacbb21 实测）：默认 budget=4 时 batchPut(5) 会先写进 4 条再抛 503，
 *   响应里既没有 items 也不知道哪几条已落库 —— 非原子 + 静默半写。
 * 策略：**进循环前先算账**，装不下就 400（0 次 KV 调用、0 条写入）；
 *      循环中途失败（平台频控等）才返回 207，并逐条给出 ok/code。
 * 写路径每次 flushIndex = 1 读 + 1 写 = 2 次，必须预留（sync=1 无条件落盘，非 sync 也可能达到阈值）。
 */
const FLUSH_COST = 2;

/** 单条 PUT 的真实开销：值 1 次；带 meta，或平台不支持原生 TTL 而需软过期信封 m1，再多 1 次 */
function putCost(it, nativeTtl) {
  return 1 + (it.meta || (!nativeTtl && clampTtl(it.ttl) > 0) ? 1 : 0);
}

function preflight(kv, need, kind, n) {
  const left = kv.st.budget - kv.st.ops;
  if (n * need + FLUSH_COST > left) {
    throw new ApiError(
      400, "request.batch_over_budget",
      `${kind} 本请求最多 ${Math.max(0, Math.floor((left - FLUSH_COST) / need))} 条（每条 ${need} 次 KV + 索引 ${FLUSH_COST} 次，剩余预算 ${left}）；请拆批或提高 KV_BUDGET`,
    );
  }
}

async function batch(request, url, kv, cfg, store, claims, kind, sync) {
  if (request.method !== "POST") throw new ApiError(405, "request.method", "POST");
  const body = await request.json().catch(() => ({}));

  if (kind === ":batchGet") {
    // T3：批量读与单键读同权（上游 U-类缺陷：POST 形态一度被当写接口，只判了 w）
    if (!can(claims.caps, "r") && !claims.anon) throw new ApiError(403, "auth.scope_denied", 'token lacks cap "r"');
    const wanted = asArray(body.keys, 6);
    const keys = wanted.slice(0, Math.max(1, kv.st.budget - kv.st.ops));   // 读无索引开销，预算即上限
    if (keys.length < wanted.length) {
      return json({
        items: await batchRead(kv, store, keys),
        kvOps: kv.st.ops, truncated: wanted.length - keys.length,
        hint: `预算 ${kv.st.budget} 只够 ${keys.length} 条，剩余 ${wanted.length - keys.length} 条未读，请再来一次`,
      }, 206);
    }
    return json({ items: await batchRead(kv, store, keys), kvOps: kv.st.ops });
  }

  if (!can(claims.caps, "w")) throw new ApiError(403, "auth.scope_denied", 'batch write needs cap "w"');

  if (kind === ":batchPut") {
    const raw = Array.isArray(body.items) ? body.items : [];
    if (!raw.length) throw new ApiError(400, "request.invalid", "items[] required (≤5)");
    // T4：超过硬上限不再静默 slice 丢弃（客户端会误以为整批已写），与 batchGet/batchDelete 一样显式报错
    if (raw.length > 5) {
      throw new ApiError(400, "request.batch_over_budget", `:batchPut 单次最多 5 条，收到 ${raw.length} 条`);
    }
    const items = raw;
    const costs = items.map((it) => putCost(it, cfg.nativeTtl));
    const worst = Math.max(...costs);
    preflight(kv, worst, ":batchPut", items.length);           // ← 0 次 KV 之前判定，绝不半写
    const out = [];
    let failed = null;
    for (const it of items) {
      const key = String(it.key);
      try {
        const b = packValue(it);
        await writeValue(kv, store, key, b, { ttl: clampTtl(it.ttl), meta: it.meta || null, nativeTtl: cfg.nativeTtl });
        trackWrite(store, key, { size: b.len, ct: b.contentType || guessCt(key, b), e: it.ttl ? Date.now() + clampTtl(it.ttl) * 1000 : 0 });
        out.push({ key, size: b.len, ok: true });
      } catch (e) {
        failed = e;
        out.push({ key, ok: false, code: e.code || "internal.error", message: String(e.message || "").slice(0, 160) });
        if (e.code === "platform.kv_budget") break;            // 预算见底，再试也只是空烧计数
      }
    }
    const flushed = await safeFlushIndex(kv, store, sync);
    const partial = out.some((x) => !x.ok);
    return json({
      items: out, written: out.filter((x) => x.ok).length, kvOps: kv.st.ops,
      ...(!partial && flushed !== null ? { indexFlushed: flushed } : {}),
      ...(partial ? { partial: true, stopped: out.length < items.length, error: { code: failed?.code, message: String(failed?.message || "").slice(0, 160) } } : {}),
      ...(flushed === "skipped" ? { indexFlushed: "skipped(budget)" } : {}),
    }, partial ? 207 : 200);
  }

  if (kind === ":batchDelete") {
    const wanted = asArray(body.keys, 7);
    const keys = wanted.slice(0, Math.max(0, Math.floor((kv.st.budget - kv.st.ops - FLUSH_COST) / 1)));
    if (!keys.length) throw new ApiError(400, "request.batch_over_budget", `:batchDelete 剩余预算 ${kv.st.budget - kv.st.ops} 不够（需 1/条 + 索引 ${FLUSH_COST}）`);
    let n = 0, nf = 0;
    const out = [];
    for (const k of keys) {
      try { if (await deleteValue(kv, store, k, { full: false })) n++; else nf++; trackWrite(store, k, {}, "del"); out.push({ key: k, ok: true }); }
      catch (e) { out.push({ key: k, ok: false, code: e.code || "internal.error" }); if (e.code === "platform.kv_budget") break; }
    }
    const flushed = await safeFlushIndex(kv, store, sync);
    const partial = out.length < wanted.length || out.some((x) => !x.ok);
    return json({
      deleted: n, notFound: nf, kvOps: kv.st.ops,
      ...(partial ? { partial: true, requested: wanted.length, attempted: keys.length, truncated: wanted.length - keys.length, items: out } : {}),
      ...(flushed === "skipped" ? { indexFlushed: "skipped(budget)" } : {}),
    }, partial ? 207 : 200);
  }
  throw new ApiError(404, "route.not_found", kind);
}

/** batchGet 的逐条读（拆出来让 206 截断分支复用） */
async function batchRead(kv, store, keys) {
  const items = [];
  for (const k of keys) {
    const r = await readValue(kv, store, k, { full: false });
    items.push(r.found
      ? { key: k, status: 200, size: r.size, etag: r.etag, contentType: r.contentType, value: textOrB64(r.bytes) }
      : { key: k, status: r.expired ? 410 : 404 });
  }
  return items;
}

/**
 * 索引落盘失败/装不下不该让整批写回 5xx（值已经在 KV 里了，索引是尽力而为）
 * 返回 true/false = 是否落盘，"skipped" = 预算不够主动跳过
 */
async function safeFlushIndex(kv, store, sync) {
  if (kv.st.budget - kv.st.ops < FLUSH_COST) return "skipped";
  try { return sync ? await flushIndex(kv, store) : await maybeFlushIndex(kv, store); } catch { return "skipped"; }
}

/* ---------------------------------------------------------------- 公共只读 */

async function pub(request, url, kv, cfg, rest) {
  // —— 第一层：内置 Cache API（不占站点「缓存规则」额度，纯函数侧行为）——
  const useEdge = cfg.pubCache && cfg.pubCacheTtl > 0 && edgeAvailable() && request.method !== "HEAD";
  // 官方约束：缓存 key 必须 http://。只把「会改变响应形态」的参数纳入 key，
  // 其余（cache-busting 的 ?n=123 等）一律忽略，避免缓存被无意义打散。
  const variant = [url.searchParams.get("download") === "1" ? "d" : "", url.searchParams.get("full") === "1" ? "f" : ""].filter(Boolean).join("");
  const ckey = `http://${url.host}${url.pathname}${variant ? `?v=${variant}` : ""}`;
  if (useEdge) {
    const hit = await edgeGet(ckey);
    if (hit) {
      const out = new Response(hit.body, { status: 200, headers: hit.headers });
      out.headers.set("x-edge-cache", "HIT");
      out.headers.set("x-kv-ops", "0");
      return out;
    }
  }
  const i = rest.indexOf("/");
  if (i < 1) throw new ApiError(400, "request.invalid", "usage /v1/pub/{store}/{key}");
  const store = rest.slice(0, i);
  const key = decodeURIComponent(rest.slice(i + 1));
  if (!/^[A-Za-z0-9_-]{4,20}$/.test(store)) throw new ApiError(400, "request.invalid", "bad store id");
  if (!(await isPublic(store, kv))) throw new ApiError(403, "store.private", 'store public read is off (POST /v1/stores/me/public {"on":true})');

  const r = await readValue(kv, store, key, { full: url.searchParams.get("full") === "1" });
  if (!r.found) throw new ApiError(r.expired ? 410 : 404, r.expired ? "kv.expired" : "kv.not_found", "no public value");

  const headers = {
    ...CORS,
    etag: r.etag,
    "x-kv-size": String(r.size),
    "content-type": safePublicCt(key, r.contentType),
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; sandbox; frame-ancestors 'none'",
    "cross-origin-resource-policy": "cross-origin",
    "referrer-policy": "no-referrer",
    "cache-control": "public, max-age=60, s-maxage=86400, stale-while-revalidate=3600",
  };
  if (url.searchParams.get("download") === "1") headers["content-disposition"] = `attachment; filename="${safeFilename(key)}"`;
  if (request.headers.get("if-none-match") === r.etag) return new Response(null, { status: 304, headers });
  if (request.method === "HEAD") return new Response(null, { status: 200, headers });
  headers["x-edge-cache"] = useEdge ? "MISS" : "OFF";
  const out = new Response(r.bytes, { status: 200, headers });
  if (useEdge) {
    out.headers.set("cache-control", `public, max-age=${cfg.pubCacheTtl}, s-maxage=${cfg.pubCacheTtl}`);
    try { await edgePut(ckey, out); } catch {}
  }
  return out;
}

/** 上游把整表 MIME 直接回传（含 html/svg/php）→ 这里只放行安全类型，其余按附件下载 */
function safePublicCt(key, ct) {
  const m = mimeOf(key, "");
  if (m) return m;
  return (ct && /^(text\/plain|application\/json)/.test(ct)) ? ct : "application/octet-stream";
}
const safeFilename = (key) => (key.split("/").pop() || "file").replace(/[^\w.\-]/g, "_").slice(0, 120);

/* ---------------------------------------------------------------- 杂项 */

function guessCt(key, body) {
  const byExt = mimeOf(key, "");
  if (byExt) return byExt;
  return body.binary ? "application/octet-stream" : "text/plain; charset=utf-8";
}
function clampTtl(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(31536000, Math.max(5, Math.round(n)));
}
/** 批量入参统一解析：必须是非空数组，条数超硬上限直接 400（静默截断会让客户端误判） */
const asArray = (v, max) => {
  if (!Array.isArray(v) || !v.length) throw new ApiError(400, "request.invalid", `keys[] required (≤${max})`);
  if (v.length > max) throw new ApiError(400, "request.batch_over_budget", `单次最多 ${max} 条，收到 ${v.length} 条`);
  return v;
};

function packValue(it) {
  if (it.encoding === "base64" || it.binary) {
    const bin = atobUrlSafe(String(it.value ?? ""));
    return { len: bin.length, binary: true, buffer: bin.buffer, text: "", contentType: it.contentType || null };
  }
  const text = typeof it.value === "object" && it.value !== null ? JSON.stringify(it.value) : String(it.value ?? "");
  const u = utf8(text);
  return { len: u.length, binary: false, buffer: null, text, contentType: it.contentType || null };
}
function atobUrlSafe(s) {
  const std = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = typeof globalThis.atob === "function" ? globalThis.atob(std) : Buffer.from(std, "base64").toString("binary");
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function textOrB64(bytes) {
  try {
    const t = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return { encoding: "utf8", data: t };
  } catch {
    return { encoding: "base64url", data: b64url(bytes) };
  }
}

function kvBudgetOf(kv) { try { return kv.st.budget; } catch { return null; } }
async function meta(cfg, kv) {
  let g = null;
  try { g = JSON.parse((await kv.get("cfg.global", "text")) || "null"); } catch {}
  return json({
    service: "kvcache-esa", spec: "2026-12-26", namespace: cfg.namespace,
    docs: { home: "/docs", api: "/docs/api", source: "openapi.yaml", hash: SPEC_HASH },
    consistency: "eventual", propagationSecondsMax: 300,
    kvBudgetPerRequest: kvBudgetOf(kv), nativeTtl: cfg.nativeTtl,
    ttlCapability: {
      edgeRuntimeNativeTtl: false,                     // 真机实测（2026-12-25）：三种拼法全被忽略
      verifiedBy: "test/ttl-probe.mjs",
      note: "边缘函数侧 put(key,value) 无 TTL 参数；OpenAPI PutKv 的 ExpirationTtl 才有背书",
      howExpiredWorks: "写 ttl → 另外存 m1 信封（软过期）+ 索引 x 标记；list/?full=1 可识别，真删靠 janitor expire 或 DELETE",
    },

    // 版本指纹：用于确认线上跑的是哪一版（发布后先轮询这个字段，再跑 TTL 复测，避免假阴性）
    ttlProbeOptions: ["expiration_ttl", "expirationTtl", "expiration"],
    edgeCache: { available: edgeAvailable(), enabled: cfg.pubCache, ttlSeconds: cfg.pubCacheTtl, appliesTo: "/v1/pub/* only" },
    limits: {
      bodyMaxBytes: cfg.bodyMax, keyMaxBytes: 240, listPageMax: 200,
      // ★ 随 KV_BUDGET 推导，不再写死 —— 免得"文档说 5 条、实际预算只够 2 条"
      //   与 preflight/slice 的实际语义一一对应：batchPut 硬上限 5、batchGet 硬上限 6、batchDelete 硬上限 7
      batchPut: Math.min(5, Math.max(0, Math.floor((cfg.kvBudget - FLUSH_COST) / 1))),
      batchPutWithMeta: Math.min(5, Math.max(0, Math.floor((cfg.kvBudget - FLUSH_COST) / 2))),  // 带 meta 或非原生 TTL 时每条 2 次
      batchGet: Math.min(6, Math.max(0, cfg.kvBudget)),
      batchDelete: Math.min(7, Math.max(0, Math.floor((cfg.kvBudget - FLUSH_COST) / 1))),
      batchCostModel: { flushIndex: FLUSH_COST, perPut: "1（带 meta 或非原生 TTL 时 2）", perGet: 1, perDelete: 1 },
      // T10：显式广播我们对物理键字符集的依赖（平台哪天收紧校验，这里就是排查入口）
      keyCharset: {
        userKeysAccepted: "任意 UTF-8（≤240B）",
        physical: `[A-Za-z0-9_-] + 分隔符 "."`,
        maxBytes: 512,
        dependsOn: 'platform accepts "." as a key char (observed OK in production namespace)',
        ref: "src/codec.js 头注释 / PLAN V-2",
      },
    },
    opsModel: { create: 0, put: 1, get: 1, delete: 1, list: 1, pubRead: "0-1 (CDN cache)" },
    plan: g?.plan || "free (site plan, overseas only)",
    notice: g?.notice || "免费套餐：无 SLA、平台侧频控自动生效、不要当数据库用",
  });
}

/**
 * GET /debug/kv?step=write&ttl=5   → 写探针键（带 expiration_ttl）并立刻读回
 * GET /debug/kv?step=read          → 隔 ttl+几秒 再读：键没了 = 原生 TTL 生效；还在 = 不生效
 * 同时验证 KV 存储空间是否已创建（没建会在 put 时报错）
 *
 * ★ T7：探针值里带 {at,ttl}，read 步骤回传 elapsed → 结论可量化，不再是"你自己数秒"
 * ★ 探针键名只用 [A-Za-z0-9_]，不掺 `.`（见 codec.js 注释 / PLAN V-2 的字符集口径）
 */
async function debugKv(request, url, kv, cfg) {
  const token = bearerFor(request);
  if (!token) throw new ApiError(401, "auth.missing", "admin token required");
  if (!cfg.adminToken || token !== cfg.adminToken) throw new ApiError(403, "auth.scope_denied", "admin only");
  const step = url.searchParams.get("step") || "write";
  const ttl = Math.max(1, Number(url.searchParams.get("ttl")) || 5);
  const PROBE = "__probe__last";
  if (step === "read") {
    const v = await kv.get(PROBE, "text");
    let at = 0, wroteTtl = null;
    try { const o = JSON.parse(v); at = o.at || 0; wroteTtl = o.ttl ?? null; } catch {}
    const elapsed = at ? Math.round((Date.now() - at) / 1000) : null;
    const exists = v !== undefined && v !== null;
    return json({
      step, exists, elapsedSeconds: elapsed, ttlRequested: wroteTtl, key: PROBE, kvOps: kv.st.ops,
      verdict: exists
        ? (wroteTtl && elapsed != null && elapsed > wroteTtl
            ? `✗ 原生 TTL 未生效：请求 ${wroteTtl}s，已过 ${elapsed}s 键仍在 → 代码默认应改 KV_NATIVE_TTL=false（软过期）`
            : `时间还没到（请求 ${wroteTtl}s / 已过 ${elapsed}s），请再等一会儿读`)
        : `✓ 原生 TTL 生效：请求 ${wroteTtl}s，已过 ${elapsed}s 键已自动消失`,
    });
  }
  await kv.put(PROBE, JSON.stringify({ at: Date.now(), ttl, note: "kvcache-esa TTL probe" }), { ttl });
  const back = await kv.get(PROBE, "text");
  return json({
    step: "write", namespace: cfg.namespace, wrote: true, readBack: back !== undefined, ttlRequested: ttl,
    verdict: `请在 ${ttl + 5}s 后调 GET /debug/kv?step=read；exists=false → expiration_ttl 有效`,
    key: PROBE, kvOps: kv.st.ops,
    tip: "若本请求报错 InvalidNameSpace.NotFound，说明控制台还没建该存储空间；若报 config.native_ttl_invalid，说明运行时不接受第三个参数",
  });
}

function bearerFor(request) {
  return (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim() || request.headers.get("x-kv-token") || "";
}

async function echo(request, cfg) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) throw new ApiError(401, "auth.missing", "admin token required");
  if (!cfg.adminToken || token !== cfg.adminToken) throw new ApiError(403, "auth.scope_denied", "admin only");
  const h = {};
  request.headers.forEach((v, k) => { h[k] = v; });
  return json({ method: request.method, url: request.url, headers: h });
}

function landing(cfg, url) {
  return json({
    name: "kvcache-esa",
    basedir: "/v1",
    docs: `${url.protocol}//${url.host}/docs`,           // 开发文档总入口（HTML）
    apiReference: `${url.protocol}//${url.host}/docs/api`, // API 参考（HTML，22 端点）
    upstream: "GitHub30/AwesomeKV (Cloudflare Workers KV) → 本服务：阿里云 ESA 边缘函数 + Edge KV",
    quickstart: [
      `curl -X POST ${'$BASE'}/v1/stores -H 'content-type: application/json' -d '{"caps":"rwp"}'`,
      `curl -X PUT  "$BASE/v1/kv/hello" -H "Authorization: Bearer $TOKEN" -H 'x-kv-ttl: 3600' --data-binary 'world'`,
      `curl       "$BASE/v1/kv/hello" -H "Authorization: Bearer $TOKEN"`,
      `curl       "$BASE/v1/kv?prefix=use&limit=50" -H "Authorization: Bearer $TOKEN"`,
      `curl -X POST "$BASE/v1/stores/me/public" -H "Authorization: Bearer $TOKEN" -d '{"on":true}'`,
      `curl -I    "$BASE/v1/pub/$STORE/hello"`,
    ],
    semantics: {
      consistency: "eventual（≤300s）", readAfterWrite: "以 PUT 响应为准，别立刻回读",
      ttl: cfg.nativeTtl
        ? "原生 expiration_ttl（注意：真机实测边缘函数侧被忽略，见 /meta.ttlCapability）"
        : "软过期：值键 + m1 信封记 expiresAt；list/?full=1 会识别为过期，但**不会自动删键**（需 janitor expire 或 DELETE）",

      list: "单文档索引，写后 ≤25s 或 ≥16 条才落盘；可用 ?sync=1 立刻落",
      contentType: "由 key 扩展名推断（同上游）；需要自定义请用 X-KV-Meta（+1 次写）",
    },
    freePlanNotes: [
      "KV namespace 需先在控制台/OpenAPI 建好（ER 内不能创建）",
      "免费版函数路由 5 条：/v1/* 与 /* 各一条即可",
      "预览域名 *.debug.er.aliyun-esa.net 带 307/token，不能当 API base",
      "不含中国内地加速 → 无需工信部 ICP 备案",
    ],
  });
}
