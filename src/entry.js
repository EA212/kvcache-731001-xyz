// \u81ea\u52a8\u751f\u6210\uff0c\u8bf7\u52ff\u624b\u6539 \u2014\u2014 tools/build.mjs \u4ece src/*.js \u6253\u5305\uff08openapi.yaml \u6307\u7eb9 29df26c02bc5\uff09
const __defs = {};
__defs["index.js"] = () => {
  const __exp = {};
/**
 * kvcache-esa \u00b7 \u8fb9\u7f18\u51fd\u6570\u5165\u53e3\uff08\u963f\u91cc\u4e91 ESA Function & Pages / Edge Routine\uff09
 * \u4e0a\u6e38\u57fa\u7ebf\uff1aGitHub30/AwesomeKV\uff08Cloudflare Workers KV \u6781\u7b80 HTTP KV\uff09
 * \u672c\u7248\u6309 PLAN.md \u7684 T1\u2013T14 \u9488\u5bf9\u300c\u7ad9\u70b9\u514d\u8d39\u5957\u9910 + \u4e0d\u542b\u4e2d\u56fd\u5185\u5730\u52a0\u901f + KV \u6309\u91cf\u4ed8\u8d39\u300d\u91cd\u5199\u3002
 *
 * \u8bbe\u8ba1\u53d6\u820d\uff08\u91cd\u8981\uff09\uff1a
 *   - \u4e0d\u505a\u9650\u6d41 / \u7194\u65ad / \u914d\u989d\u8d26\u672c\uff1a\u5e73\u53f0\u4fa7\uff08\u667a\u80fd\u9650\u9891\u3001\u9891\u6b21\u63a7\u5236\u89c4\u5219\u3001\u4e00\u952e\u9632\u76d7\u5237\u3001\u989d\u5ea6\u4e0a\u9650\uff09\u8d1f\u8d23
 *   - \u672c\u5c42\u53ea\u4f18\u5316\u4e00\u4ef6\u4e8b\uff1a**\u6bcf\u8bf7\u6c42 1 \u6b21 KV \u8c03\u7528**\uff08\u8bfb=1\u3001\u5199=1\u3001\u5220=1\u3001\u5217=1\u3001\u5efa\u53f7=0\uff09
 *   - list / TTL / metadata \u4e09\u9879\u5e73\u53f0 ER API \u6ca1\u6709\u7684\u80fd\u529b\uff0c\u7528\u300c\u5355\u6587\u6863\u7d22\u5f15 + \u539f\u751f expiration_ttl +
 *     \u53ef\u9009 m1 \u660e\u7ec6\u952e\u300d\u8865\u9f50\uff0c\u4e14\u540e\u4e24\u8005\u53ea\u5728\u771f\u7684\u7528\u5230\u65f6\u624d\u82b1\u8c03\u7528\u6b21\u6570
 *
 * \u8def\u7531
 *   GET    /docs                  \u5f00\u53d1\u6587\u6863\u603b\u5165\u53e3\uff080 \u6b21 KV\uff0c\u6784\u5efa\u671f\u7531 openapi.yaml \u6e32\u67d3\uff09
 *   GET    /docs/api              API \u53c2\u8003\uff080 \u6b21 KV\uff0c\u540c\u4e0a\uff09
 *   GET    /                      \u7528\u6cd5\u4e0e\u9650\u989d\uff080 \u6b21 KV\uff09
 *   GET    /healthz               \u63a2\u6d3b\uff080\uff09
 *   GET    /meta                  cfg.global + \u751f\u6548\u9650\u989d\uff08\u22641\uff09
 *   POST   /v1/stores             \u7b7e\u53d1 store \u4ee4\u724c\uff080 \u6b21 KV\uff1a\u81ea\u7b7e HMAC\uff09
 *   GET    /v1/stores/me          \u89e3\u6790\u4ee4\u724c\uff080\uff09
 *   POST   /v1/stores/me/public   \u5f00/\u5173\u516c\u5171\u8bfb\uff081 \u5199\uff09
 *   DELETE /v1/stores/me          \u5206\u6279\u6e05\u7a7a\uff08\u9700 caps w \u6216 a\uff1b1 \u7d22\u5f15\u8bfb + N \u5220 + \u22642 \u6536\u5c3e\uff0cN \u7531\u9884\u7b97\u63a8\u5bfc\uff09
 *                               \u8fd4\u56de removed/remaining/attempted/total + failed[](\u6c38\u4e45\u5931\u8d25,orphan) + retrying[](\u77ac\u65f6)
 *   PUT    /v1/kv/{key}           \u5199\uff081\uff09      ?ttl= &sync=1 \u7acb\u5373\u843d\u7d22\u5f15
 *   GET    /v1/kv/{key}           \u8bfb\uff081\uff09      ?full=1 \u8fde\u5143\u4fe1\u606f\u4e00\u8d77\u8bfb\uff082\uff09
 *   HEAD   /v1/kv/{key}           \u540c\u4e0a\u4e0d\u5e26\u4f53\uff081\uff09
 *   DELETE /v1/kv/{key}           \u5220\uff081\uff09
 *   GET    /v1/kv?prefix=&limit=&cursor=   \u5217\u8868\uff081\uff09
 *   POST   /v1/kv:batchPut|batchGet|batchDelete
 *   GET    /v1/pub/{store}/{key}  \u516c\u5171\u8bfb\uff08\u22642\uff0cCDN \u547d\u4e2d\u4e3a 0\uff09
 *   GET    /{store}/{key}         \u540c\u4e0a\u7684\u77ed\u522b\u79f0\uff08store id \u5f62\u5982 s_xxxxxxxx\uff09
 *   GET    /debug/echo            \u7ba1\u7406\u4ee4\u724c\uff1a\u56de\u663e\u8bf7\u6c42\u5934\uff08\u7528\u4e8e\u786e\u8ba4\u5ba2\u6237\u7aef\u771f\u5b9e IP \u5934\uff09
 */
const { ApiError, CORS, errorResponse, json, readConfig } = __req("config.js");
const { CodecError, b64url, etagOf, randomId, utf8 } = __req("codec.js");
const { can, issue, verify } = __req("tokens.js");
const { KvError, deleteValue, edgeAvailable, edgeGet, edgePut, flushIndex, isPublic, listKeys, makeKv, maybeFlushIndex, pendingCount, purgeStore, readBody, readValue, setPublic, trackWrite, writeValue } = __req("store.js");
const { mimeOf } = __req("mime.js");
const { SPEC_HASH, DOCS_HOME, DOCS_API } = __req("docs.generated.js");

const RESERVED = new Set(["", "v1", "meta", "healthz", "index.json", "openapi.json", "docs", "llms.txt", "debug", "admin", "favicon.ico", "robots.txt"]);

/**
 * \u6587\u6863\u9875\uff08/docs \u603b\u5165\u53e3\u3001/docs/api \u63a5\u53e3\u53c2\u8003\uff09
 * \u5185\u5bb9\u7531\u6784\u5efa\u671f\u4ece openapi.yaml \u6e32\u67d3\u6210\u9759\u6001 HTML \u5185\u8054\u8fdb\u51fd\u6570\uff1a
 *   \u00b7 0 \u6b21 KV\u3001\u4e0d\u9274\u6743\u3001\u4e0d\u8bfb\u8bf7\u6c42\u4f53 \u21d2 \u4efb\u4f55 AI / \u6d4f\u89c8\u5668\u62ff URL \u5c31\u80fd\u8bfb
 *   \u00b7 CSP \u6536\u7d27\u5230\u53ea\u5141\u8bb8\u5185\u8054\u6837\u5f0f\uff08\u9875\u9762\u91cc\u6ca1\u6709 <script>\uff09\uff0cHTML \u6765\u81ea\u4ed3\u5e93\u6e90\u6587\u4ef6\u800c\u975e\u7528\u6237\u6570\u636e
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

const __default = {
  async fetch(request, ctx, maybeEnv) {
    const reqId = randomId(4);
    const t0 = Date.now();
    // T6-2\uff1aenv \u4f4d\u7f6e\u517c\u5bb9\uff08ESA \u5b98\u65b9\u662f\u7b2c 3 \u53c2\uff1b\u6d41\u4f20\u793a\u4f8b\u91cc\u6709\u7b2c 2 \u53c2\uff09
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
      // T0-8\uff1a\u4efb\u4f55\u5f02\u5e38\u90fd\u5fc5\u987b\u53d8\u6210 JSON \u54cd\u5e94 \u2014\u2014 \u5426\u5219 ESA \u8fd4\u56de 599 \u5e76\u56de\u843d\u515c\u5e95\u6e90\u7ad9
      let api;
      if (e instanceof ApiError || e instanceof KvError) api = e;
      // T13\uff1a\u7f16\u5740\u5c42\u7684\u5931\u8d25\uff08\u7a7a key / \u8d85\u957f key / \u975e\u6cd5 base64\uff09\u662f**\u5ba2\u6237\u7aef\u9519\u8bef**\uff0c\u7edd\u4e0d\u80fd\u5192\u6210 502
      else if (e instanceof CodecError) api = new ApiError(400, e.code || "request.invalid", String(e.message || "bad key"));
      else api = new ApiError(502, "platform.kv_error", String((e && e.message) || e));
      if (api.ops == null && kv) api.ops = kv.st.ops;        // T5\uff1a5xx \u4e5f\u8981\u80fd\u56de\u7b54"\u8fd9\u6b21\u70e7\u4e86\u51e0\u6b21 KV"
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

/* ---------------------------------------------------------------- \u8def\u7531 */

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

  // \u77ed\u522b\u79f0\uff1a/{s_xxxxxxxx}/{key}
  const seg0 = decodeURIComponent(p.split("/")[1] || "");
  if (/^s_[A-Za-z0-9z]{4,12}$/.test(seg0) && !RESERVED.has(seg0)) {
    const rest = p.slice(p.indexOf("/", 1) + 1);
    if (request.method !== "GET" && request.method !== "HEAD") throw new ApiError(403, "auth.scope_denied", "short form is read-only");
    return pub(request, url, kv, cfg, `${seg0}/${decodeURIComponent(rest)}`);
  }
  throw new ApiError(404, "route.not_found", `no route for ${request.method} ${p}`);
}

/* ---------------------------------------------------------------- \u4ee4\u724c */

function secretsOf(cfg) {
  const s = { "1": cfg.signingSecret };
  if (cfg.signingSecretPrev) s["2"] = cfg.signingSecretPrev;
  if (cfg.signingSecret2) s["3"] = cfg.signingSecret2;
  return s;
}

/** T5-2\uff1a\u9ed8\u8ba4\u8981\u6c42\u51ed\u8bc1\u3002requireAuth=false \u65f6\u9000\u5316\u6210\u4e0a\u6e38 AwesomeKV \u7684\u300c\u6574\u7ad9\u5355\u547d\u540d\u7a7a\u95f4\u3001\u65e0\u9274\u6743\u300d\u6a21\u5f0f */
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

  // \u521b\u5efa\uff1a0 \u6b21 KV\uff08\u81ea\u7b7e\u4ee4\u724c\uff09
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
      notice: "\u4e00\u6b21\u6027\u8fd4\u56de\uff0c\u8bf7\u7acb\u5373\u4fdd\u5b58\uff1b\u6570\u636e\u843d\u5728\u540c\u4e00 namespace \u7684 v1.<store>.* \u524d\u7f00\u4e0b",
    }, 201);
  }

  const claims = await auth(request, kv, cfg, null);

  if (p === "/v1/stores/me") {
    if (request.method === "DELETE") {
      // T2\uff1a\u6e05\u7a7a\u662f\u7834\u574f\u6027\u52a8\u4f5c \u2014\u2014 \u53ea\u8bfb\u4ee4\u724c\uff08caps=r\uff09\u7edd\u4e0d\u80fd\u5220\u5e93\u3002anon \u6a21\u5f0f caps \u542b w\uff0c\u4e0d\u53d7\u5f71\u54cd\u3002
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
          ? `\u518d\u8c03 ${Math.ceil(r.remaining / Math.max(1, r.attempted))} \u8f6e\u53ef\u6e05\u5b8c\uff08\u672c\u8f6e removed=${r.removed}/${r.total}\uff0c\u9884\u7b97 ${kv.st.budget} \u6bcf\u8f6e\u53ea\u591f ${r.attempted} \u6761\uff1b\u9000\u907f\u91cd\u8bd5 ${r.retrying ? r.retrying.length : 0} \u6761\uff09`
          : stuck ? "\u7d22\u5f15\u5df2\u6e05\u7a7a\uff0c\u4f46\u4e2a\u522b\u952e\u503c\u5220\u9664\u5931\u8d25\uff08\u89c1 failed[]\uff0c\u7528 tools/janitor.mjs \u7684 ListKvs \u515c\u5e95\uff09" : "cleared",
        ...(url.searchParams.get("full") !== "1" && r.remaining === 0 ? { notice: "\u672a\u5e26 ?full=1 \u2192 \u5143\u4fe1\u606f\u952e m1.* \u53ef\u80fd\u6b8b\u7559\uff0c\u53ef\u518d\u8c03\u4e00\u6b21 ?full=1" } : {}),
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
    await setPublic(kv, claims.store, on);                 // 1 \u6b21\u5199
    return json({ store: claims.store, publicRead: on, url: `${url.protocol}//${url.host}/v1/pub/${claims.store}/<key>`,
      notice: "\u5176\u4ed6\u8fb9\u7f18\u8282\u70b9\u6700\u957f 300 \u79d2\u5185\u751f\u6548\uff0c\u671f\u95f4\u53ef\u80fd\u4ecd\u8fd4\u56de 403" });
  }

  throw new ApiError(404, "route.not_found", p);
}

/* ---------------------------------------------------------------- \u6570\u636e\u9762 */

async function data(request, url, kv, cfg) {
  const claims = await auth(request, kv, cfg, null);
  const store = claims.store;
  const sync = url.searchParams.get("sync") === "1";
  const tail = url.pathname.replace(/^\/v1\/kv\/?/, "");

  // \u96c6\u5408\u7c7b\uff1alist / \u6279\u5904\u7406
  if (url.pathname === "/v1/kv" || url.pathname === "/v1/kv/") {
    // T13\uff1a\u96c6\u5408\u8def\u5f84\u53ea\u652f\u6301 GET \u5217\u8868\uff1b\u5199\u8bf7\u6c42\u6253\u5230\u8fd9\u91cc = \u6f0f\u62fc key\uff0c\u7ed9\u53ef\u8bca\u65ad\u7684 400 \u800c\u4e0d\u662f "GET to list"
    if (request.method !== "GET") {
      throw new ApiError(400, "request.empty_key", `${request.method} \u9700\u8981\u4e00\u4e2a key\uff1a/v1/kv/{key}\uff08\u96c6\u5408\u8def\u5f84 /v1/kv \u53ea\u652f\u6301 GET \u5217\u8868\uff09`);
    }
    // T3\uff1a\u5217\u8868 = \u8bfb\uff08key \u540d\u672c\u8eab\u5c31\u662f\u6570\u636e\uff09\uff0c\u7f3a r \u4e00\u5f8b\u62d2\u7edd\uff1b\u5426\u5219\u53ea\u5199\u4ee4\u724c\u53ef\u5148\u679a\u4e3e\u518d\u8d70 :batchGet \u62d6\u5e93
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
    if (inm === "*" && !claims.anon) {           // \u5c3d\u529b\u800c\u4e3a\u300c\u4ec5\u65b0\u5efa\u300d\uff1a+1 \u8bfb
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
      // T7 \u771f\u673a\u7ed3\u8bba\uff08\u4e09\u62fc\u6cd5\u5747\u88ab\u5ffd\u7565\uff09\uff1a\u5e73\u53f0\u4e0d\u4f1a\u81ea\u5df1\u5220\u952e \u2192 \u4e0d\u80fd\u518d\u58f0\u79f0 expires
      ttlEnforced: !!cfg.nativeTtl,
      expires: cfg.nativeTtl && ttl ? Math.floor((Date.now() + ttl * 1000) / 1000) : null,
      softExpiresAt: !cfg.nativeTtl && ttl ? Math.floor((Date.now() + ttl * 1000) / 1000) : null,
      ttlNote: ttl && !cfg.nativeTtl ? "\u8fb9\u7f18\u51fd\u6570\u4fa7\u65e0\u539f\u751f TTL\uff1a\u6b64\u952e\u7684\u8fc7\u671f\u53ea\u5728 list/?full=1 \u89c6\u56fe\u53ef\u89c1\uff0c\u9700 janitor expire \u6216\u81ea\u884c DELETE \u624d\u771f\u6b63\u91ca\u653e\u5b58\u50a8" : undefined,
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
      // ?full=1 \u2192 JSON \u5143\u4fe1\u606f\u89c6\u56fe\uff08\u4f1a\u591a 1 \u6b21 m1 \u8bfb\uff09\uff1b\u503c\u4ee5 utf8/base64url \u7f16\u7801\u7ed9\u51fa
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

/* ---------------------------------------------------------------- \u6279\u91cf */

/**
 * T4\uff1a\u6279\u91cf\u6761\u6570\u5fc5\u987b\u7531\u300c\u672c\u8bf7\u6c42\u5269\u4f59 KV \u9884\u7b97\u300d\u63a8\u5bfc\uff0c\u4e0d\u80fd\u5199\u6b7b\u5e38\u6570\u3002
 * \u2605 \u53cd\u4f8b\uff08\u7ebf\u4e0a\u4ea7\u7269 cacbb21 \u5b9e\u6d4b\uff09\uff1a\u9ed8\u8ba4 budget=4 \u65f6 batchPut(5) \u4f1a\u5148\u5199\u8fdb 4 \u6761\u518d\u629b 503\uff0c
 *   \u54cd\u5e94\u91cc\u65e2\u6ca1\u6709 items \u4e5f\u4e0d\u77e5\u9053\u54ea\u51e0\u6761\u5df2\u843d\u5e93 \u2014\u2014 \u975e\u539f\u5b50 + \u9759\u9ed8\u534a\u5199\u3002
 * \u7b56\u7565\uff1a**\u8fdb\u5faa\u73af\u524d\u5148\u7b97\u8d26**\uff0c\u88c5\u4e0d\u4e0b\u5c31 400\uff080 \u6b21 KV \u8c03\u7528\u30010 \u6761\u5199\u5165\uff09\uff1b
 *      \u5faa\u73af\u4e2d\u9014\u5931\u8d25\uff08\u5e73\u53f0\u9891\u63a7\u7b49\uff09\u624d\u8fd4\u56de 207\uff0c\u5e76\u9010\u6761\u7ed9\u51fa ok/code\u3002
 * \u5199\u8def\u5f84\u6bcf\u6b21 flushIndex = 1 \u8bfb + 1 \u5199 = 2 \u6b21\uff0c\u5fc5\u987b\u9884\u7559\uff08sync=1 \u65e0\u6761\u4ef6\u843d\u76d8\uff0c\u975e sync \u4e5f\u53ef\u80fd\u8fbe\u5230\u9608\u503c\uff09\u3002
 */
const FLUSH_COST = 2;

/** \u5355\u6761 PUT \u7684\u771f\u5b9e\u5f00\u9500\uff1a\u503c 1 \u6b21\uff1b\u5e26 meta\uff0c\u6216\u5e73\u53f0\u4e0d\u652f\u6301\u539f\u751f TTL \u800c\u9700\u8f6f\u8fc7\u671f\u4fe1\u5c01 m1\uff0c\u518d\u591a 1 \u6b21 */
function putCost(it, nativeTtl) {
  return 1 + (it.meta || (!nativeTtl && clampTtl(it.ttl) > 0) ? 1 : 0);
}

function preflight(kv, need, kind, n) {
  const left = kv.st.budget - kv.st.ops;
  if (n * need + FLUSH_COST > left) {
    throw new ApiError(
      400, "request.batch_over_budget",
      `${kind} \u672c\u8bf7\u6c42\u6700\u591a ${Math.max(0, Math.floor((left - FLUSH_COST) / need))} \u6761\uff08\u6bcf\u6761 ${need} \u6b21 KV + \u7d22\u5f15 ${FLUSH_COST} \u6b21\uff0c\u5269\u4f59\u9884\u7b97 ${left}\uff09\uff1b\u8bf7\u62c6\u6279\u6216\u63d0\u9ad8 KV_BUDGET`,
    );
  }
}

async function batch(request, url, kv, cfg, store, claims, kind, sync) {
  if (request.method !== "POST") throw new ApiError(405, "request.method", "POST");
  const body = await request.json().catch(() => ({}));

  if (kind === ":batchGet") {
    // T3\uff1a\u6279\u91cf\u8bfb\u4e0e\u5355\u952e\u8bfb\u540c\u6743\uff08\u4e0a\u6e38 U-\u7c7b\u7f3a\u9677\uff1aPOST \u5f62\u6001\u4e00\u5ea6\u88ab\u5f53\u5199\u63a5\u53e3\uff0c\u53ea\u5224\u4e86 w\uff09
    if (!can(claims.caps, "r") && !claims.anon) throw new ApiError(403, "auth.scope_denied", 'token lacks cap "r"');
    const wanted = asArray(body.keys, 6);
    const keys = wanted.slice(0, Math.max(1, kv.st.budget - kv.st.ops));   // \u8bfb\u65e0\u7d22\u5f15\u5f00\u9500\uff0c\u9884\u7b97\u5373\u4e0a\u9650
    if (keys.length < wanted.length) {
      return json({
        items: await batchRead(kv, store, keys),
        kvOps: kv.st.ops, truncated: wanted.length - keys.length,
        hint: `\u9884\u7b97 ${kv.st.budget} \u53ea\u591f ${keys.length} \u6761\uff0c\u5269\u4f59 ${wanted.length - keys.length} \u6761\u672a\u8bfb\uff0c\u8bf7\u518d\u6765\u4e00\u6b21`,
      }, 206);
    }
    return json({ items: await batchRead(kv, store, keys), kvOps: kv.st.ops });
  }

  if (!can(claims.caps, "w")) throw new ApiError(403, "auth.scope_denied", 'batch write needs cap "w"');

  if (kind === ":batchPut") {
    const raw = Array.isArray(body.items) ? body.items : [];
    if (!raw.length) throw new ApiError(400, "request.invalid", "items[] required (\u22645)");
    // T4\uff1a\u8d85\u8fc7\u786c\u4e0a\u9650\u4e0d\u518d\u9759\u9ed8 slice \u4e22\u5f03\uff08\u5ba2\u6237\u7aef\u4f1a\u8bef\u4ee5\u4e3a\u6574\u6279\u5df2\u5199\uff09\uff0c\u4e0e batchGet/batchDelete \u4e00\u6837\u663e\u5f0f\u62a5\u9519
    if (raw.length > 5) {
      throw new ApiError(400, "request.batch_over_budget", `:batchPut \u5355\u6b21\u6700\u591a 5 \u6761\uff0c\u6536\u5230 ${raw.length} \u6761`);
    }
    const items = raw;
    const costs = items.map((it) => putCost(it, cfg.nativeTtl));
    const worst = Math.max(...costs);
    preflight(kv, worst, ":batchPut", items.length);           // \u2190 0 \u6b21 KV \u4e4b\u524d\u5224\u5b9a\uff0c\u7edd\u4e0d\u534a\u5199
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
        if (e.code === "platform.kv_budget") break;            // \u9884\u7b97\u89c1\u5e95\uff0c\u518d\u8bd5\u4e5f\u53ea\u662f\u7a7a\u70e7\u8ba1\u6570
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
    if (!keys.length) throw new ApiError(400, "request.batch_over_budget", `:batchDelete \u5269\u4f59\u9884\u7b97 ${kv.st.budget - kv.st.ops} \u4e0d\u591f\uff08\u9700 1/\u6761 + \u7d22\u5f15 ${FLUSH_COST}\uff09`);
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

/** batchGet \u7684\u9010\u6761\u8bfb\uff08\u62c6\u51fa\u6765\u8ba9 206 \u622a\u65ad\u5206\u652f\u590d\u7528\uff09 */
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
 * \u7d22\u5f15\u843d\u76d8\u5931\u8d25/\u88c5\u4e0d\u4e0b\u4e0d\u8be5\u8ba9\u6574\u6279\u5199\u56de 5xx\uff08\u503c\u5df2\u7ecf\u5728 KV \u91cc\u4e86\uff0c\u7d22\u5f15\u662f\u5c3d\u529b\u800c\u4e3a\uff09
 * \u8fd4\u56de true/false = \u662f\u5426\u843d\u76d8\uff0c"skipped" = \u9884\u7b97\u4e0d\u591f\u4e3b\u52a8\u8df3\u8fc7
 */
async function safeFlushIndex(kv, store, sync) {
  if (kv.st.budget - kv.st.ops < FLUSH_COST) return "skipped";
  try { return sync ? await flushIndex(kv, store) : await maybeFlushIndex(kv, store); } catch { return "skipped"; }
}

/* ---------------------------------------------------------------- \u516c\u5171\u53ea\u8bfb */

async function pub(request, url, kv, cfg, rest) {
  // \u2014\u2014 \u7b2c\u4e00\u5c42\uff1a\u5185\u7f6e Cache API\uff08\u4e0d\u5360\u7ad9\u70b9\u300c\u7f13\u5b58\u89c4\u5219\u300d\u989d\u5ea6\uff0c\u7eaf\u51fd\u6570\u4fa7\u884c\u4e3a\uff09\u2014\u2014
  const useEdge = cfg.pubCache && cfg.pubCacheTtl > 0 && edgeAvailable() && request.method !== "HEAD";
  // \u5b98\u65b9\u7ea6\u675f\uff1a\u7f13\u5b58 key \u5fc5\u987b http://\u3002\u53ea\u628a\u300c\u4f1a\u6539\u53d8\u54cd\u5e94\u5f62\u6001\u300d\u7684\u53c2\u6570\u7eb3\u5165 key\uff0c
  // \u5176\u4f59\uff08cache-busting \u7684 ?n=123 \u7b49\uff09\u4e00\u5f8b\u5ffd\u7565\uff0c\u907f\u514d\u7f13\u5b58\u88ab\u65e0\u610f\u4e49\u6253\u6563\u3002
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

/** \u4e0a\u6e38\u628a\u6574\u8868 MIME \u76f4\u63a5\u56de\u4f20\uff08\u542b html/svg/php\uff09\u2192 \u8fd9\u91cc\u53ea\u653e\u884c\u5b89\u5168\u7c7b\u578b\uff0c\u5176\u4f59\u6309\u9644\u4ef6\u4e0b\u8f7d */
function safePublicCt(key, ct) {
  const m = mimeOf(key, "");
  if (m) return m;
  return (ct && /^(text\/plain|application\/json)/.test(ct)) ? ct : "application/octet-stream";
}
const safeFilename = (key) => (key.split("/").pop() || "file").replace(/[^\w.\-]/g, "_").slice(0, 120);

/* ---------------------------------------------------------------- \u6742\u9879 */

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
/** \u6279\u91cf\u5165\u53c2\u7edf\u4e00\u89e3\u6790\uff1a\u5fc5\u987b\u662f\u975e\u7a7a\u6570\u7ec4\uff0c\u6761\u6570\u8d85\u786c\u4e0a\u9650\u76f4\u63a5 400\uff08\u9759\u9ed8\u622a\u65ad\u4f1a\u8ba9\u5ba2\u6237\u7aef\u8bef\u5224\uff09 */
const asArray = (v, max) => {
  if (!Array.isArray(v) || !v.length) throw new ApiError(400, "request.invalid", `keys[] required (\u2264${max})`);
  if (v.length > max) throw new ApiError(400, "request.batch_over_budget", `\u5355\u6b21\u6700\u591a ${max} \u6761\uff0c\u6536\u5230 ${v.length} \u6761`);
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
      edgeRuntimeNativeTtl: false,                     // \u771f\u673a\u5b9e\u6d4b\uff082026-12-25\uff09\uff1a\u4e09\u79cd\u62fc\u6cd5\u5168\u88ab\u5ffd\u7565
      verifiedBy: "test/ttl-probe.mjs",
      note: "\u8fb9\u7f18\u51fd\u6570\u4fa7 put(key,value) \u65e0 TTL \u53c2\u6570\uff1bOpenAPI PutKv \u7684 ExpirationTtl \u624d\u6709\u80cc\u4e66",
      howExpiredWorks: "\u5199 ttl \u2192 \u53e6\u5916\u5b58 m1 \u4fe1\u5c01\uff08\u8f6f\u8fc7\u671f\uff09+ \u7d22\u5f15 x \u6807\u8bb0\uff1blist/?full=1 \u53ef\u8bc6\u522b\uff0c\u771f\u5220\u9760 janitor expire \u6216 DELETE",
    },

    // \u7248\u672c\u6307\u7eb9\uff1a\u7528\u4e8e\u786e\u8ba4\u7ebf\u4e0a\u8dd1\u7684\u662f\u54ea\u4e00\u7248\uff08\u53d1\u5e03\u540e\u5148\u8f6e\u8be2\u8fd9\u4e2a\u5b57\u6bb5\uff0c\u518d\u8dd1 TTL \u590d\u6d4b\uff0c\u907f\u514d\u5047\u9634\u6027\uff09
    ttlProbeOptions: ["expiration_ttl", "expirationTtl", "expiration"],
    edgeCache: { available: edgeAvailable(), enabled: cfg.pubCache, ttlSeconds: cfg.pubCacheTtl, appliesTo: "/v1/pub/* only" },
    limits: {
      bodyMaxBytes: cfg.bodyMax, keyMaxBytes: 240, listPageMax: 200,
      // \u2605 \u968f KV_BUDGET \u63a8\u5bfc\uff0c\u4e0d\u518d\u5199\u6b7b \u2014\u2014 \u514d\u5f97"\u6587\u6863\u8bf4 5 \u6761\u3001\u5b9e\u9645\u9884\u7b97\u53ea\u591f 2 \u6761"
      //   \u4e0e preflight/slice \u7684\u5b9e\u9645\u8bed\u4e49\u4e00\u4e00\u5bf9\u5e94\uff1abatchPut \u786c\u4e0a\u9650 5\u3001batchGet \u786c\u4e0a\u9650 6\u3001batchDelete \u786c\u4e0a\u9650 7
      batchPut: Math.min(5, Math.max(0, Math.floor((cfg.kvBudget - FLUSH_COST) / 1))),
      batchPutWithMeta: Math.min(5, Math.max(0, Math.floor((cfg.kvBudget - FLUSH_COST) / 2))),  // \u5e26 meta \u6216\u975e\u539f\u751f TTL \u65f6\u6bcf\u6761 2 \u6b21
      batchGet: Math.min(6, Math.max(0, cfg.kvBudget)),
      batchDelete: Math.min(7, Math.max(0, Math.floor((cfg.kvBudget - FLUSH_COST) / 1))),
      batchCostModel: { flushIndex: FLUSH_COST, perPut: "1\uff08\u5e26 meta \u6216\u975e\u539f\u751f TTL \u65f6 2\uff09", perGet: 1, perDelete: 1 },
      // T10\uff1a\u663e\u5f0f\u5e7f\u64ad\u6211\u4eec\u5bf9\u7269\u7406\u952e\u5b57\u7b26\u96c6\u7684\u4f9d\u8d56\uff08\u5e73\u53f0\u54ea\u5929\u6536\u7d27\u6821\u9a8c\uff0c\u8fd9\u91cc\u5c31\u662f\u6392\u67e5\u5165\u53e3\uff09
      keyCharset: {
        userKeysAccepted: "\u4efb\u610f UTF-8\uff08\u2264240B\uff09",
        physical: `[A-Za-z0-9_-] + \u5206\u9694\u7b26 "."`,
        maxBytes: 512,
        dependsOn: 'platform accepts "." as a key char (observed OK in production namespace)',
        ref: "src/codec.js \u5934\u6ce8\u91ca / PLAN V-2",
      },
    },
    opsModel: { create: 0, put: 1, get: 1, delete: 1, list: 1, pubRead: "0-1 (CDN cache)" },
    plan: g?.plan || "free (site plan, overseas only)",
    notice: g?.notice || "\u514d\u8d39\u5957\u9910\uff1a\u65e0 SLA\u3001\u5e73\u53f0\u4fa7\u9891\u63a7\u81ea\u52a8\u751f\u6548\u3001\u4e0d\u8981\u5f53\u6570\u636e\u5e93\u7528",
  });
}

/**
 * GET /debug/kv?step=write&ttl=5   \u2192 \u5199\u63a2\u9488\u952e\uff08\u5e26 expiration_ttl\uff09\u5e76\u7acb\u523b\u8bfb\u56de
 * GET /debug/kv?step=read          \u2192 \u9694 ttl+\u51e0\u79d2 \u518d\u8bfb\uff1a\u952e\u6ca1\u4e86 = \u539f\u751f TTL \u751f\u6548\uff1b\u8fd8\u5728 = \u4e0d\u751f\u6548
 * \u540c\u65f6\u9a8c\u8bc1 KV \u5b58\u50a8\u7a7a\u95f4\u662f\u5426\u5df2\u521b\u5efa\uff08\u6ca1\u5efa\u4f1a\u5728 put \u65f6\u62a5\u9519\uff09
 *
 * \u2605 T7\uff1a\u63a2\u9488\u503c\u91cc\u5e26 {at,ttl}\uff0cread \u6b65\u9aa4\u56de\u4f20 elapsed \u2192 \u7ed3\u8bba\u53ef\u91cf\u5316\uff0c\u4e0d\u518d\u662f"\u4f60\u81ea\u5df1\u6570\u79d2"
 * \u2605 \u63a2\u9488\u952e\u540d\u53ea\u7528 [A-Za-z0-9_]\uff0c\u4e0d\u63ba `.`\uff08\u89c1 codec.js \u6ce8\u91ca / PLAN V-2 \u7684\u5b57\u7b26\u96c6\u53e3\u5f84\uff09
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
            ? `\u2717 \u539f\u751f TTL \u672a\u751f\u6548\uff1a\u8bf7\u6c42 ${wroteTtl}s\uff0c\u5df2\u8fc7 ${elapsed}s \u952e\u4ecd\u5728 \u2192 \u4ee3\u7801\u9ed8\u8ba4\u5e94\u6539 KV_NATIVE_TTL=false\uff08\u8f6f\u8fc7\u671f\uff09`
            : `\u65f6\u95f4\u8fd8\u6ca1\u5230\uff08\u8bf7\u6c42 ${wroteTtl}s / \u5df2\u8fc7 ${elapsed}s\uff09\uff0c\u8bf7\u518d\u7b49\u4e00\u4f1a\u513f\u8bfb`)
        : `\u2713 \u539f\u751f TTL \u751f\u6548\uff1a\u8bf7\u6c42 ${wroteTtl}s\uff0c\u5df2\u8fc7 ${elapsed}s \u952e\u5df2\u81ea\u52a8\u6d88\u5931`,
    });
  }
  await kv.put(PROBE, JSON.stringify({ at: Date.now(), ttl, note: "kvcache-esa TTL probe" }), { ttl });
  const back = await kv.get(PROBE, "text");
  return json({
    step: "write", namespace: cfg.namespace, wrote: true, readBack: back !== undefined, ttlRequested: ttl,
    verdict: `\u8bf7\u5728 ${ttl + 5}s \u540e\u8c03 GET /debug/kv?step=read\uff1bexists=false \u2192 expiration_ttl \u6709\u6548`,
    key: PROBE, kvOps: kv.st.ops,
    tip: "\u82e5\u672c\u8bf7\u6c42\u62a5\u9519 InvalidNameSpace.NotFound\uff0c\u8bf4\u660e\u63a7\u5236\u53f0\u8fd8\u6ca1\u5efa\u8be5\u5b58\u50a8\u7a7a\u95f4\uff1b\u82e5\u62a5 config.native_ttl_invalid\uff0c\u8bf4\u660e\u8fd0\u884c\u65f6\u4e0d\u63a5\u53d7\u7b2c\u4e09\u4e2a\u53c2\u6570",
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
    docs: `${url.protocol}//${url.host}/docs`,           // \u5f00\u53d1\u6587\u6863\u603b\u5165\u53e3\uff08HTML\uff09
    apiReference: `${url.protocol}//${url.host}/docs/api`, // API \u53c2\u8003\uff08HTML\uff0c22 \u7aef\u70b9\uff09
    upstream: "GitHub30/AwesomeKV (Cloudflare Workers KV) \u2192 \u672c\u670d\u52a1\uff1a\u963f\u91cc\u4e91 ESA \u8fb9\u7f18\u51fd\u6570 + Edge KV",
    quickstart: [
      `curl -X POST ${'$BASE'}/v1/stores -H 'content-type: application/json' -d '{"caps":"rwp"}'`,
      `curl -X PUT  "$BASE/v1/kv/hello" -H "Authorization: Bearer $TOKEN" -H 'x-kv-ttl: 3600' --data-binary 'world'`,
      `curl       "$BASE/v1/kv/hello" -H "Authorization: Bearer $TOKEN"`,
      `curl       "$BASE/v1/kv?prefix=use&limit=50" -H "Authorization: Bearer $TOKEN"`,
      `curl -X POST "$BASE/v1/stores/me/public" -H "Authorization: Bearer $TOKEN" -d '{"on":true}'`,
      `curl -I    "$BASE/v1/pub/$STORE/hello"`,
    ],
    semantics: {
      consistency: "eventual\uff08\u2264300s\uff09", readAfterWrite: "\u4ee5 PUT \u54cd\u5e94\u4e3a\u51c6\uff0c\u522b\u7acb\u523b\u56de\u8bfb",
      ttl: cfg.nativeTtl
        ? "\u539f\u751f expiration_ttl\uff08\u6ce8\u610f\uff1a\u771f\u673a\u5b9e\u6d4b\u8fb9\u7f18\u51fd\u6570\u4fa7\u88ab\u5ffd\u7565\uff0c\u89c1 /meta.ttlCapability\uff09"
        : "\u8f6f\u8fc7\u671f\uff1a\u503c\u952e + m1 \u4fe1\u5c01\u8bb0 expiresAt\uff1blist/?full=1 \u4f1a\u8bc6\u522b\u4e3a\u8fc7\u671f\uff0c\u4f46**\u4e0d\u4f1a\u81ea\u52a8\u5220\u952e**\uff08\u9700 janitor expire \u6216 DELETE\uff09",

      list: "\u5355\u6587\u6863\u7d22\u5f15\uff0c\u5199\u540e \u226425s \u6216 \u226516 \u6761\u624d\u843d\u76d8\uff1b\u53ef\u7528 ?sync=1 \u7acb\u523b\u843d",
      contentType: "\u7531 key \u6269\u5c55\u540d\u63a8\u65ad\uff08\u540c\u4e0a\u6e38\uff09\uff1b\u9700\u8981\u81ea\u5b9a\u4e49\u8bf7\u7528 X-KV-Meta\uff08+1 \u6b21\u5199\uff09",
    },
    freePlanNotes: [
      "KV namespace \u9700\u5148\u5728\u63a7\u5236\u53f0/OpenAPI \u5efa\u597d\uff08ER \u5185\u4e0d\u80fd\u521b\u5efa\uff09",
      "\u514d\u8d39\u7248\u51fd\u6570\u8def\u7531 5 \u6761\uff1a/v1/* \u4e0e /* \u5404\u4e00\u6761\u5373\u53ef",
      "\u9884\u89c8\u57df\u540d *.debug.er.aliyun-esa.net \u5e26 307/token\uff0c\u4e0d\u80fd\u5f53 API base",
      "\u4e0d\u542b\u4e2d\u56fd\u5185\u5730\u52a0\u901f \u2192 \u65e0\u9700\u5de5\u4fe1\u90e8 ICP \u5907\u6848",
    ],
  });
}

  __exp.default = __default;
  return __exp;
};
__defs["config.js"] = () => {
  const __exp = {};
/**
 * config.js \u2014 \u8fd0\u884c\u914d\u7f6e\uff08ESA\u300c\u51fd\u6570\u53d8\u91cf\u300d\uff09\u4e0e HTTP \u5de5\u5177
 *
 * \u51fd\u6570\u53d8\u91cf\u4f4d\u7f6e\uff1aESA \u63a7\u5236\u53f0 \u2192 \u5e94\u7528 \u2192 \u6784\u5efa\u4fe1\u606f \u2192 \u51fd\u6570\u53d8\u91cf\uff1b\u52fe\u9009\u300c\u52a0\u5bc6\u5b58\u50a8\u300d\u4fdd\u5b58\u4e3a\u5bc6\u6587\uff0c
 * \u4ee3\u7801\u91cc\u8bfb\u5230\u7684\u4ecd\u662f\u660e\u6587\u3002\u53d8\u91cf\u968f\u7248\u672c\u7ed1\u5b9a\uff1a\u6539\u5b8c\u5fc5\u987b\u91cd\u65b0 commit/deploy \u624d\u751f\u6548\uff0c
 * \u56e0\u6b64**\u80fd\u70ed\u6539\u7684\u4e1a\u52a1\u5f00\u5173\u653e KV \u7684 cfg.global**\uff08\u7531\u63a7\u5236\u9762\u7528 OpenAPI PutKv \u5199\uff09\uff0c\u51fd\u6570\u53d8\u91cf\u53ea\u653e\u5bc6\u94a5\u3002
 *
 * \u53d8\u91cf\u6e05\u5355\uff08T9 \u590d\u6838\u540e\u7684\u7ed3\u8bba\uff1a**\u53ea\u9700\u8981\u914d 2 \u4e2a**\uff0c\u5176\u4f59\u7559\u7a7a\u5373\u53d6\u4ee3\u7801\u9ed8\u8ba4\u503c\uff09
 *
 *   \u2500\u2500 \u5fc5\u914d\uff08\u52fe"\u52a0\u5bc6\u5b58\u50a8"\uff09\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
 *   KV_SIGNING_SECRET    \u7b7e store \u4ee4\u724c\u7684\u4e3b\u5bc6\u94a5\u3002\u6cc4\u9732 = \u4efb\u4f55\u4eba\u53ef\u4f2a\u9020\u4ee4\u724c\u8bfb\u5199\u6574\u4e2a namespace
 *                        kid \u6620\u5c04\uff1akid1=\u672c\u503c\uff0ckid2=KV_SIGNING_SECRET_PREV\uff0ckid3=KV_SIGNING_SECRET_2
 *   KV_ADMIN_TOKEN       \u7ba1\u7406\u4ee4\u724c\uff08/debug/echo\u3001/debug/kv\u3001janitor \u52a8\u4f5c\u7528\uff09
 *
 *   \u2500\u2500 \u8f6e\u6362\u671f\u4e34\u65f6\uff08\u7528\u5b8c\u5373\u5220\uff0c\u522b\u5fd8\u4e86\u518d\u53d1\u5e03\u4e00\u7248\uff09\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
 *   KV_SIGNING_SECRET_PREV  \u65e7\u5bc6\u94a5\uff0c\u8f6e\u6362\u8fc7\u6e21\u671f\u7ee7\u7eed\u63a5\u53d7\u8001\u4ee4\u724c
 *
 *   \u2500\u2500 \u53ef\u4e0d\u914d\uff08\u6709\u4ee3\u7801\u9ed8\u8ba4\u503c\uff1b\u586b\u4e86\u975e\u6570\u5b57/0 \u4e5f\u56de\u843d\u9ed8\u8ba4\uff09\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
 *   KV_NAMESPACE         \u9ed8\u8ba4 "kvcache"\uff08\u5fc5\u987b\u5148\u5728\u63a7\u5236\u53f0/OpenAPI CreateKvNamespace \u5efa\u597d\uff09
 *   KV_BLOCKED_STORES    \u9ed8\u8ba4\u7a7a\uff1b\u9017\u53f7\u5206\u9694\u7684\u5c01\u7981 store id\uff08\u586b "null"/"none"/\u7a7a \u5747\u89c6\u4e3a\u7a7a\uff09
 *   KV_REQUIRE_AUTH      \u9ed8\u8ba4 true\uff1bfalse = \u9000\u5316\u4e3a\u4e0a\u6e38 AwesomeKV \u7684\u65e0\u9274\u6743\u6a21\u5f0f\uff08\u843d anonStore\uff09
 *   KV_SELF_SERVICE      \u9ed8\u8ba4 true\uff1bfalse = \u5173\u95ed\u81ea\u52a9\u5efa\u53f7
 *   KV_NATIVE_TTL        \u9ed8\u8ba4 true\uff08\u7528 expiration_ttl\uff09\uff1bfalse = \u8f6f\u8fc7\u671f\uff08\u591a 1 \u6b21 m1 \u5199\uff09
 *   KV_BODY_MAX          \u9ed8\u8ba4 262144\uff08256KB\uff09\uff0c\u786c\u4e0a\u9650 1.8MB
 *   KV_BUDGET            \u9ed8\u8ba4 8\uff0c\u89c1 DEFAULT_KV_BUDGET \u6ce8\u91ca
 *   KV_PUB_CACHE / KV_PUB_TTL  \u516c\u5171\u8bfb\u8fb9\u7f18\u7f13\u5b58\u5f00\u5173\u4e0e TTL\uff08\u9ed8\u8ba4 on / 60s\uff0c\u4ec5 /v1/pub/*\uff09
 *   KV_ANON_STORE        \u9ed8\u8ba4 "s_anon00"\uff0c\u65e0\u9274\u6743\u6a21\u5f0f\u4e0b\u7684 store \u524d\u7f00
 */

const NAMESPACE = "kvcache";

/**
 * T8\uff1aKV \u9884\u7b97\u7684**\u552f\u4e00\u771f\u6e90**\uff08\u6b64\u524d config.js:55 \u4e0e store.js:15 \u5404\u5199\u4e00\u4efd 4\uff0c\u63a7\u5236\u53f0\u518d\u53e0\u4e00\u5c42 8\uff09
 *
 * \u5b98\u65b9\u53e3\u5f84\uff08\u8ba1\u8d39\u8bf4\u660e 2026-11-23\uff09\uff1a\u514d\u8d39\u7248**\u5355\u6b21\u51fd\u6570\u8c03\u7528 KV \u8bf7\u6c42\u6570 \u2264 10 \u6b21**\uff0cFetch \u2264 10 \u6b21\u3002
 * \u53d6 8 \u800c\u4e0d\u662f 10\uff1a\u7d22\u5f15\u5199\u56de\uff081 \u8bfb + 1 \u5199\uff09\u5fc5\u987b\u7559\u5728\u9884\u7b97\u5185\uff0c\u5426\u5219\u4e00\u6b21\u666e\u901a PUT \u4f1a\u56e0\u6536\u5c3e\u5199\u4e0d\u4e0b\u800c\u534a\u9014\u4e2d\u65ad\u3002
 * \u2192 \u5220\u6389\u51fd\u6570\u53d8\u91cf KV_BUDGET \u65f6\u884c\u4e3a\u4e0d\u53d8\uff08\u8fd9\u662f"\u53ea\u7559 2 \u4e2a\u5bc6\u94a5\u53d8\u91cf"\u7684\u524d\u63d0\uff09\u3002
 */
const DEFAULT_KV_BUDGET = 8;
const KV_BUDGET_PLATFORM_MAX = 10;

class ApiError extends Error {
  constructor(status, code, message) {
    super(message || code);
    this.status = status;
    this.code = code;
  }
}

function readConfig(env = {}) {
  const g = (k) => { try { return env?.[k]; } catch { return undefined; } };
  // \u2605 namespace \u5fc5\u987b\u5df2\u5728\u300cESA \u63a7\u5236\u53f0 \u2192 \u8fb9\u7f18\u8ba1\u7b97\u548c AI \u2192 KV \u5b58\u50a8\u300d\u91cc\u521b\u5efa\u597d\uff1b
  //   \u8fb9\u7f18\u51fd\u6570\u5185\u4e0d\u80fd\u521b\u5efa\u5b58\u50a8\u7a7a\u95f4\uff0c\u5199\u4e0d\u5b58\u5728\u7684 namespace \u4f1a\u5728\u7b2c\u4e00\u6b21 put \u65f6\u5931\u8d25\uff08\u8868\u73b0\u4e3a put \u629b\u5f02\u5e38\u5e76 reject\uff09\u3002
  const ns = String(g("KV_NAMESPACE") || NAMESPACE).trim();
  if (!/^[A-Za-z0-9_-]{1,32}$/.test(ns)) throw new ApiError(500, "config.namespace", "KV_NAMESPACE invalid (letters/digits/_/-, <=32)");
  const num = (v, d) => (Number.isFinite(Number(v)) && v !== "" && v != null ? Number(v) : d);
  const bool = (v, d) => (v == null ? d : String(v) !== "false");
  return {
    namespace: ns,
    signingSecret: String(g("KV_SIGNING_SECRET") || ""),
    signingSecretPrev: String(g("KV_SIGNING_SECRET_PREV") || ""),
    signingSecret2: String(g("KV_SIGNING_SECRET_2") || ""),
    adminToken: String(g("KV_ADMIN_TOKEN") || ""),
    // \u63a7\u5236\u53f0\u5f88\u5bb9\u6613\u586b\u6210 "null" / "undefined" \u5b57\u9762\u91cf\uff0c\u8fd9\u91cc\u4e00\u5f8b\u5f53\u7a7a\u5904\u7406
    blockedStores: (() => {
      const v = String(g("KV_BLOCKED_STORES") ?? "").trim();
      return ["", "null", "undefined", "none"].includes(v.toLowerCase()) ? "" : v;
    })(),
    requireAuth: bool(g("KV_REQUIRE_AUTH"), true),
    selfService: bool(g("KV_SELF_SERVICE"), true),
    // \u2605 T7 \u771f\u673a\u5b9a\u6848\uff082026-12-25\uff0ckvcache.731001.xyz\uff0c\u4e34\u65f6 store s_Hy0KOgvA / s_LbCDUorB\uff09\uff1a
    //   \u5e26 ttl=10 \u7684\u5199\u5165\uff0c\u5148\u628a\u952e\u786e\u8ba4\u53ef\u8bfb\uff08\u6392\u9664\u8de8 POP \u540c\u6b65\u5ef6\u8fdf\u7684\u5047\u9634\u6027\uff09\uff0c26s \u540e GET \u4ecd 200\u3002
    //   \u5199\u4fa7\u5f53\u65f6\u5df2\u540c\u65f6\u4f20 expiration_ttl / expirationTtl / expiration \u4e09\u79cd\u62fc\u6cd5 \u2192 **\u5168\u90e8\u88ab\u8fd0\u884c\u65f6\u5ffd\u7565**\u3002
    //   \u5b98\u65b9\u300aKV \u5b58\u50a8\u300bAPI \u9875\u4e5f\u53ea\u5199 put(key, value)\uff0cTTL \u4ec5 OpenAPI PutKv \u7684 ExpirationTtl \u6709\u80cc\u4e66\u3002
    //   \u21d2 \u8fb9\u7f18\u51fd\u6570\u4fa7\u6ca1\u6709 TTL \u80fd\u529b\u3002\u9ed8\u8ba4\u6539\u4e3a false\uff1attl>0 \u65f6\u5199 m1 \u8f6f\u8fc7\u671f\u4fe1\u5c01\uff08\u4ee3\u4ef7 +1 \u6b21\u5199\uff09\uff0c
    //     \u8fd9\u6837 list / ?full=1 \u81f3\u5c11\u80fd\u8bc6\u522b\u5e76\u8fc7\u6ee4\u8fc7\u671f\u9879\uff1b\u771f\u6b63\u5220\u9664\u9760 `tools/janitor.mjs expire`\u3002
    //     \u628a\u9ed8\u8ba4\u8bbe\u56de true \u4e4b\u524d\u5fc5\u987b\u5148\u91cd\u8dd1 test/ttl-probe.mjs\u2014\u2014\u522b\u62ff\u6587\u6863\u5f53\u8bc1\u636e\u3002
    nativeTtl: bool(g("KV_NATIVE_TTL"), false),

    bodyMax: Math.min(1_800_000, Math.max(1024, num(g("KV_BODY_MAX"), 256 * 1024))),
    // \u2605 T8\uff1a\u5355\u6b21\u8c03\u7528\u7684 KV \u6b21\u6570\u9884\u7b97\u2014\u2014\u552f\u4e00\u771f\u6e90 DEFAULT_KV_BUDGET
    //   \u5b98\u65b9\u300a\u8ba1\u8d39\u8bf4\u660e\u300b(2026-11-23)\uff1a\u514d\u8d39\u7248\u5355\u6b21\u51fd\u6570\u8c03\u7528 KV \u226410 \u6b21\uff1b\u53d6 8 \u662f\u7ed9\u7d22\u5f15\u5199\u56de\u7559\u4f59\u91cf
    //   \u586b 0 / \u8d1f\u6570 / \u975e\u6570\u5b57 \u2192 \u56de\u843d\u9ed8\u8ba4\uff08"0" \u4e0d\u53ef\u80fd\u662f\u672c\u610f\uff0c\u843d\u5230 1 \u4f1a\u8ba9\u6240\u6709\u5199\u63a5\u53e3\u7acb\u523b\u5e9f\u6389\uff09
    //   \u586b >10 \u2192 clamp \u5230\u5e73\u53f0\u786c\u9650 10
    kvBudget: (() => {
      const b = num(g("KV_BUDGET"), DEFAULT_KV_BUDGET);
      return b >= 1 ? Math.min(KV_BUDGET_PLATFORM_MAX, b) : DEFAULT_KV_BUDGET;
    })(),
    // \u8fb9\u7f18\u7f13\u5b58\uff08\u5185\u7f6e Cache API\uff09\uff1a\u53ea\u4f5c\u7528\u4e8e /v1/pub/*\uff0c0 \u6761\u7ad9\u70b9\u89c4\u5219\u5373\u53ef\uff0c\u89c1 store.js \u6ce8\u91ca
    pubCache: bool(g("KV_PUB_CACHE"), true),
    pubCacheTtl: Math.min(86400, Math.max(10, num(g("KV_PUB_TTL"), 60))),
    anonStore: String(g("KV_ANON_STORE") || "s_anon00"),
  };
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,HEAD,PUT,POST,DELETE,OPTIONS",
  "Access-Control-Allow-Headers": "Authorization,Content-Type,X-KV-TTL,X-KV-Meta,If-None-Match,X-KV-Token",
  "Access-Control-Expose-Headers": "ETag,X-KV-Size,X-KV-Expires,X-KV-Ops,X-Request-Id,X-KVCache-Ms,Retry-After",
};

/** \u9519\u8bef\u7801\u767d\u540d\u5355\uff1a\u672a\u5217\u51fa\u7684 code \u4e00\u5f8b\u4ee5 500 \u8fd4\u56de\uff0c\u907f\u514d\u628a\u5185\u90e8\u5f02\u5e38\u6587\u6848\u6f0f\u7ed9\u7528\u6237 */
const SAFE_MESSAGE = /^[\x20-\x7e\s]{0,240}$/;

function json(obj, status = 200, headers = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...CORS, ...headers },
  });
}

function errorResponse(e, requestId) {
  const status = Number(e?.status) || 500;
  const code = e?.code || "internal.error";
  const raw = String(e?.message || "internal error");
  // \u5e73\u53f0\u4fa7\u9891\u63a7\uff08TooManyRequests / TooQuickRequests\uff09\u5df2\u5728 store.mapPlatformError \u5f52\u4e00\uff0c\u8fd9\u91cc\u53ea\u900f\u4f20
  const platform = code.startsWith("rate.platform");
  // \u2605 T5\uff1a\u9884\u7b97\u7c7b\u9519\u8bef\uff08platform.kv_budget\uff09\u662f**\u6211\u4eec\u81ea\u5df1\u5224\u5b9a**\u7684\uff0c\u4e0d\u662f\u4e0a\u6e38\u5f02\u5e38 \u2192 \u4fdd\u7559\u539f\u6587 + 429/Retry-After\uff0c
  //   \u7edd\u4e0d\u80fd\u538b\u6210 503 "upstream storage error"\uff1a\u5ba2\u6237\u7aef\u4f1a\u8bef\u4ee5\u4e3a\u4e91\u5b58\u50a8\u6302\u4e86\u800c\u65e0\u9650\u91cd\u8bd5\u3002
  const budget = code === "platform.kv_budget";
  const outStatus = platform || budget ? 429 : status;
  const keepMessage = platform || budget;
  const body = {
    error: {
      code,
      message: ((outStatus < 500 || keepMessage) && SAFE_MESSAGE.test(raw) ? raw : "upstream storage error").slice(0, 240),
      retryable: platform || budget || outStatus === 503 || outStatus >= 500,
      requestId,
      ...(budget ? { budget: e.budget, ops: e.ops } : {}),
    },
  };
  const headers = { "x-request-id": requestId };
  if (budget) headers["retry-after"] = "2";
  else if (platform) headers["retry-after"] = code.endsWith("too_frequent") ? "5" : "1";
  else if (outStatus === 503) headers["retry-after"] = "2";
  if (e?.ops != null) headers["x-kv-ops"] = String(e.ops);
  return json(body, outStatus, headers);
}

  __exp.NAMESPACE = NAMESPACE;
  __exp.DEFAULT_KV_BUDGET = DEFAULT_KV_BUDGET;
  __exp.KV_BUDGET_PLATFORM_MAX = KV_BUDGET_PLATFORM_MAX;
  __exp.ApiError = ApiError;
  __exp.readConfig = readConfig;
  __exp.CORS = CORS;
  __exp.json = json;
  __exp.errorResponse = errorResponse;
  return __exp;
};
__defs["codec.js"] = () => {
  const __exp = {};
/**
 * codec.js \u2014 \u7269\u7406 key \u7f16\u5740 + \u6458\u8981 / base64 \u5de5\u5177\uff08\u5bf9\u9f50\u963f\u91cc\u4e91 ESA EdgeKV \u7684 key \u7ea6\u675f\uff09
 *
 * \u2605 \u5b57\u7b26\u96c6\u53e3\u5f84\uff08T10 \u590d\u6838\u7ed3\u8bba\uff0c\u522b\u518d\u81ea\u76f8\u77db\u76fe\uff09\uff1a
 *   \u5b98\u65b9\u4e24\u5904\u8bf4\u6cd5\u4e0d\u4e00\u81f4 \u2014\u2014 \u300a\u8fb9\u7f18\u5b58\u50a8\u5165\u95e8\u300b\u9650\u5236\u6761\u4ef6\u5199"\u53ea\u5141\u8bb8\u5b57\u6bcd\u3001\u6570\u5b57\u3001- \u548c _"\uff1b
 *   OpenAPI PutKv \u5199"\u4e0d\u80fd\u5305\u542b\u7a7a\u683c\u3001/"\u3002\u672c\u5b9e\u73b0\u7684\u7269\u7406\u952e\u7528 `.` \u4f5c\u5206\u9694\u7b26\uff08\u5f62\u5982 v1.s_xxxx.k.hello\uff09\uff0c
 *   **\u5df2\u5728\u751f\u4ea7 namespace \u4e0a\u7a33\u5b9a\u8bfb\u5199** \u2192 \u8bf4\u660e\u8fd0\u884c\u65f6\u5b9e\u9645\u653e\u884c `.`\uff0c\u5c5e\u4e8e\u6587\u6863\u504f\u4fdd\u5b88\u3002
 *   \u56e0\u6b64\u8fd9\u91cc\u523b\u610f**\u4e0d\u505a**\u5206\u9694\u7b26\u8fc1\u79fb\uff1a`_` \u4f1a\u4e0e base64url \u7684 `_` \u649e\u8f66\uff08\u89c1 encodeKey \u7684 e \u901a\u9053\uff09\uff0c
 *   \u6539\u4e00\u6b21\u7b49\u4e8e\u628a\u6240\u6709\u5b58\u91cf\u952e\u6362\u5740 + \u53cc\u5199\u8fc1\u6570\u636e\uff0c\u98ce\u9669\u8fdc\u5927\u4e8e\u6536\u76ca\u3002
 *   \u8981\u9632\u7684\u662f"\u5e73\u53f0\u67d0\u5929\u6536\u7d27\u6821\u9a8c" \u2014\u2014 \u6240\u4ee5\u4e0b\u9762\u4e09\u6761\u5b88\u4f4f\u8fb9\u754c\uff1a
 *     1) SAFE_RE \u53ea\u653e\u884c [A-Za-z0-9_-] \u7684\u7528\u6237 key \u8d70\u76f4\u5b58\u901a\u9053\uff08`k`\uff09\uff1b
 *     2) \u5176\u4f59\u4e00\u5f8b base64url\uff08`e`\uff09\uff0c\u4fdd\u8bc1\u7269\u7406\u952e\u91cc\u9664\u5206\u9694\u7b26\u5916\u4e0d\u51fa\u73b0\u4efb\u4f55\u6807\u70b9\uff1b
 *     3) \u957f\u5ea6\u786c\u6821\u9a8c\uff1a\u7269\u7406\u952e >512B \u76f4\u63a5\u629b\u9519\uff0c\u4e0d\u628a\u5e73\u53f0\u9519\u8bef\u7801 leaking \u7ed9\u7528\u6237\uff1b
 *        \u5e76\u5728 /meta \u91cc\u5e7f\u64ad keyCharset \u4f9d\u8d56 + \u56de\u5f52\u65ad\u8a00 PHYSICAL_CHARSET \u904d\u5386 namespace \u5168\u90e8\u952e\u3002
 *
 * \u4e0a\u6e38 AwesomeKV \u76f4\u63a5 `put(request.url)` \u5728 ESA \u5fc5\u7136\u5931\u8d25\uff08\u542b `:` `/` `?` \u4e2d\u6587\uff09\u2192 \u53cc\u901a\u9053\u7f16\u5740\u3002
 */

const B64A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const SAFE_RE = /^[A-Za-z0-9_-]{1,240}$/;
const enc = new TextEncoder();
const dec = new TextDecoder();

/** \u7528\u6237\u53ef\u63d0\u4ea4\u7684 key \u6700\u957f\uff08UTF-8 \u5b57\u8282\uff09\uff1bbase64url \u540e \u2264320\uff0c\u52a0\u524d\u7f00\u4ecd\u8fdc\u5c0f\u4e8e 512 */
const KEY_MAX_BYTES = 240;

class CodecError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/* ---------------- base64 / base64url ---------------- */

function bytesToB64(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i], b1 = bytes[i + 1], b2 = bytes[i + 2];
    out += B64A[b0 >> 2];
    out += B64A[((b0 & 3) << 4) | ((b1 === undefined ? 0 : b1) >> 4)];
    out += b1 === undefined ? "" : B64A[((b1 & 15) << 2) | ((b2 === undefined ? 0 : b2) >> 6)];
    out += b2 === undefined ? "" : B64A[b2 & 63];
  }
  return out;
}

function b64ToBytes(s) {
  const rev = new Int16Array(128).fill(-1);
  for (let i = 0; i < 64; i++) rev[B64A.charCodeAt(i)] = i;
  const out = [];
  let acc = 0, bits = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === 61 /* = */ || c === 10 || c === 13) continue;
    const v = c < 128 ? rev[c] : -1;
    if (v < 0) throw new CodecError("kv.key_invalid_encoding", "bad base64 char");
    acc = (acc << 6) | v;
    bits += 6;
    if (bits >= 8) { bits -= 8; out.push((acc >> bits) & 0xff); }
  }
  return new Uint8Array(out);
}

const toB64Url = (s) => s.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64Url = (s) => s.replace(/-/g, "+").replace(/_/g, "/");
const b64url = (bytes) => toB64Url(bytesToB64(bytes));
const unb64url = (str) => b64ToBytes(fromB64Url(str));

/* ---------------- \u6458\u8981\uff08Web Crypto \u4f18\u5148\uff0cnode:crypto \u515c\u5e95\uff09 ---------------- */

async function sha256(input) {
  const data = typeof input === "string" ? enc.encode(input) : input;
  if (globalThis.crypto?.subtle) {
    return new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  }
  const { createHash } = await import("node:crypto");
  return new Uint8Array(createHash("sha256").update(data).digest());
}

const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

/** \u5185\u5bb9\u6307\u7eb9\uff0c\u7528\u4f5c ETag\uff08\u8bfb\u5199\u4e24\u4fa7\u4e00\u81f4\uff0c\u65e0\u9700\u989d\u5916\u5b58\u5143\u6570\u636e \u2192 \u7701 KV \u8c03\u7528\uff09 */
async function etagOf(bytes) { return `"kv-${b64url((await sha256(bytes)).subarray(0, 12))}"`; }

function randomBytes(n) {
  const b = new Uint8Array(n);
  if (globalThis.crypto?.getRandomValues) crypto.getRandomValues(b);
  else for (let i = 0; i < n; i++) b[i] = (Math.random() * 256) | 0;
  return b;
}
/** \u77ed\u968f\u673a ID\uff08\u4ec5\u5b89\u5168\u5b57\u7b26\uff0c\u53ef\u76f4\u63a5\u8fdb\u7269\u7406 key\uff09 */
const randomId = (n = 6) => b64url(randomBytes(n)).replace(/[-_]/g, "z").slice(0, Math.max(4, n));

/* ---------------- \u7269\u7406 key \u7a7a\u95f4 ---------------- */

/** \u7528\u6237 key \u2192 {mode:'k'|'e', tok} */
function encodeKey(key) {
  if (typeof key !== "string" || key.length === 0) throw new CodecError("request.invalid", "empty key");
  if (SAFE_RE.test(key)) return { mode: "k", tok: key };
  const bytes = enc.encode(key);
  if (bytes.length > KEY_MAX_BYTES) throw new CodecError("kv.key_too_long", `key ${bytes.length}B > ${KEY_MAX_BYTES}B`);
  return { mode: "e", tok: b64url(bytes) };
}

/** {mode,tok} \u2192 \u7528\u6237 key\uff08\u7d22\u5f15/\u5217\u8868\u8fd8\u539f\u7528\uff09 */
function decodeKey(mode, tok) {
  if (mode === "k") return tok;
  try { return dec.decode(unb64url(tok)); } catch { return null; }
}

/** \u5b8c\u6574\u7269\u7406 key\uff08\u542b store \u524d\u7f00\uff09\uff1b>512 \u76f4\u63a5\u62d2\u7edd\uff0c\u907f\u514d\u628a\u5e73\u53f0\u9519\u8bef\u629b\u7ed9\u7528\u6237 */
function physKey(store, kind, key) {
  const { mode, tok } = typeof key === "string" ? encodeKey(key) : key;
  const k = `${kind}.${store}.${mode}.${tok}`;
  if (enc.encode(k).length > 512) throw new CodecError("kv.key_too_long", `physical key > 512 bytes`);
  return k;
}

const K = {
  value: (store, key) => physKey(store, "v1", key),
  meta: (store, key) => physKey(store, "m1", key),   // \u4ec5\u5728\u5ba2\u6237\u7aef\u7ed9\u4e86 X-KV-Meta / \u9700\u8981 TTL \u660e\u7ec6\u65f6\u4f7f\u7528
  index: (store) => `ix1.${store}`,                   // \u5355\u6587\u6863\u7d22\u5f15\uff1alist \u53ea\u9700 1 \u6b21\u8bfb
  public: (store) => `pb1.${store}`,                  // \u516c\u5171\u8bfb\u5f00\u5173\uff08\u53ef\u88ab CDN/\u5185\u5b58\u7f13\u5b58\uff09
};

const utf8 = (s) => enc.encode(s);
const fromUtf8 = (b) => dec.decode(b);

  __exp.KEY_MAX_BYTES = KEY_MAX_BYTES;
  __exp.CodecError = CodecError;
  __exp.bytesToB64 = bytesToB64;
  __exp.b64ToBytes = b64ToBytes;
  __exp.toB64Url = toB64Url;
  __exp.fromB64Url = fromB64Url;
  __exp.b64url = b64url;
  __exp.unb64url = unb64url;
  __exp.sha256 = sha256;
  __exp.hex = hex;
  __exp.etagOf = etagOf;
  __exp.randomBytes = randomBytes;
  __exp.randomId = randomId;
  __exp.encodeKey = encodeKey;
  __exp.decodeKey = decodeKey;
  __exp.physKey = physKey;
  __exp.K = K;
  __exp.utf8 = utf8;
  __exp.fromUtf8 = fromUtf8;
  return __exp;
};
__defs["tokens.js"] = () => {
  const __exp = {};
/**
 * tokens.js \u2014 \u81ea\u7b7e store \u4ee4\u724c\uff08T3\uff09
 *
 * \u4e3a\u4ec0\u4e48\u4e0d\u7528\u300ctoken \u2192 KV \u7d22\u5f15\u300d\uff1a\u90a3\u4f1a\u8ba9\u6bcf\u4e2a\u8bf7\u6c42\u591a 1\u20132 \u6b21 KV \u8bfb\uff08\u514d\u8d39\u5957\u9910\u91cc\u8bfb\u4e5f\u6709\u6210\u672c\u3001
 * \u4e14\u5355\u6b21\u8c03\u7528 KV \u226410 \u6b21\u7684\u9884\u7b97\u8981\u7559\u7ed9\u4e1a\u52a1\uff09\u3002\u5e73\u53f0\u5c42\u5df2\u8d1f\u8d23\u9891\u63a7\uff0c\u672c\u5c42\u53ea\u9700\u8981\u300c\u53ef\u9a8c\u8bc1\u3001\u53ef\u64a4\u9500\u3001
 * \u53ef\u9650\u6743\u300d\u7684\u51ed\u8bc1 \u2192 \u7528 HMAC \u81ea\u7b7e\u4ee4\u724c\uff0c\u9a8c\u7b7e\u7eaf CPU\uff08Web Crypto\uff0c\u5fae\u79d2\u7ea7\uff09\u3002
 *
 *   token = kv1.<kid>.<b64url(payload)>.<b64url(HMAC-SHA256(secret, "kv1|kid|payload")[0:12])>
 *   payload = <store>|<caps>|<expEpochSec|0>
 *
 *   store  id\uff1as_xxxxxxx\uff088 \u4f4d\u5b89\u5168\u5b57\u7b26\uff0c\u540c\u65f6\u662f\u7269\u7406 key \u524d\u7f00 = \u79df\u6237\u9694\u79bb\u8fb9\u754c\uff09
 *   caps    \uff1ar \u8bfb / w \u5199 / p \u5141\u8bb8\u5f00\u542f\u516c\u5171\u8bfb / a \u7ba1\u7406
 *   kid     \uff1a\u5bc6\u94a5\u4ee3\u6b21\uff081|2\uff09\uff0c\u914d\u5408 KV_SIGNING_SECRET_PREV \u505a\u65e0\u635f\u8f6e\u6362
 *   \u64a4\u9500    \uff1aKV_BLOCKED_STORES\uff08\u51fd\u6570\u53d8\u91cf\uff0c\u9017\u53f7\u5206\u9694\uff09\uff1b\u6216\u6574\u4ee3\u5931\u6548\uff08\u6362 secret/\u5347 kid\uff09
 *
 * \u6ce8\u610f\uff1a\u4ee4\u724c\u91cc\u4e0d\u542b\u9650\u989d\u4fe1\u606f\uff0c\u4e5f\u4e0d\u843d\u4efb\u4f55 KV \u8bb0\u5f55 \u2014\u2014 \u8fd9\u662f\u523b\u610f\u7684\uff08\u89c1 PLAN \u00a7\u4e94\uff09\u3002
 */
const { b64url, unb64url, utf8, fromUtf8 } = __req("codec.js");

const SIG_BYTES = 12; // \u622a\u65ad\u7b7e\u540d 96bit\uff0c\u8db3\u591f\uff08\u4f2a\u9020\u9700 HMAC oracle\uff09

async function hmac(secret, msg) {
  if (globalThis.crypto?.subtle) {
    const key = await crypto.subtle.importKey("raw", utf8(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return new Uint8Array(await crypto.subtle.sign("HMAC", key, utf8(msg))).subarray(0, SIG_BYTES);
  }
  const { createHmac } = await import("node:crypto");
  return new Uint8Array(createHmac("sha256", secret).update(msg).digest().subarray(0, SIG_BYTES));
}

const timingSafeEqualBytes = (a, b) => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
};

/** \u7b7e\u53d1 */
async function issue(secret, kid, caps = "rwp", ttlDays = 0) {
  if (!secret) throw new Error("KV_SIGNING_SECRET is not configured");
  const store = "s_" + b64url(globalThis.crypto?.getRandomValues
    ? (() => { const b = new Uint8Array(6); crypto.getRandomValues(b); return b; })()
    : Uint8Array.from({ length: 6 }, () => (Math.random() * 256) | 0)).replace(/[-_]/g, "z").slice(0, 8);
  const exp = ttlDays > 0 ? Math.floor(Date.now() / 1000) + ttlDays * 86400 : 0;
  const payload = b64url(utf8(`${store}|${caps}|${exp}`));
  const sig = b64url(await hmac(secret, `kv1|${kid}|${payload}`));
  return { store, caps, exp, token: `kv1.${kid}.${payload}.${sig}` };
}

/** \u9a8c\u7b7e\uff1a\u5931\u8d25\u4e00\u5f8b\u629b\u9519\uff0c\u9519\u8bef\u7801 auth.*\uff08\u4e0d\u67e5\u4efb\u4f55\u5b58\u50a8 \u2192 0 KV \u8c03\u7528\uff09 */
async function verify(secrets /* {kid:secret} */, blocked /* Set|string */, token) {
  const m = /^kv1\.(\d)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(token || "");
  if (!m) throw mk("auth.missing", "token format must be kv1.<kid>.<payload>.<sig>");
  const [, kid, payload, sig] = m;
  const secret = secrets[kid];
  if (!secret) throw mk("auth.invalid_token", "unknown key id (rotated?)");
  const expect = unb64url(sig);
  const got = await hmac(secret, `kv1|${kid}|${payload}`);
  if (!timingSafeEqualBytes(expect, got)) throw mk("auth.invalid_token", "signature mismatch");
  let body;
  try { body = fromUtf8(unb64url(payload)); } catch { throw mk("auth.invalid_token", "bad payload"); }
  const [store, caps, expStr] = String(body).split("|");
  if (!store) throw mk("auth.invalid_token", "bad store");
  const exp = Number(expStr) || 0;
  if (exp && exp < Math.floor(Date.now() / 1000)) throw mk("auth.expired", "token expired");
  const blockedSet = typeof blocked === "string"
    ? new Set(blocked.split(",").map((s) => s.trim()).filter(Boolean))
    : (blocked || new Set());
  if (blockedSet.has(store)) throw mk("store.blocked", "store blocked by operator");
  return { store, caps: String(caps || ""), exp, kid };
}

const can = (caps, need) => caps.includes(need);

function mk(code, message) {
  const e = new Error(message);
  e.code = code;
  return e;
}

  __exp.issue = issue;
  __exp.verify = verify;
  __exp.can = can;
  return __exp;
};
__defs["store.js"] = () => {
  const __exp = {};
/**
 * store.js \u2014 ESA EdgeKV \u6570\u636e\u5c42\uff08T2 / T4 / T5\uff09
 *
 * \u76ee\u6807\u53ea\u6709\u4e00\u4e2a\uff1a**\u6bcf\u8bf7\u6c42 1 \u6b21 KV \u8c03\u7528**\uff08\u5199 1 \u6b21\u3001\u8bfb 1 \u6b21\u3001\u5220 1 \u6b21\uff09\uff0c
 * \u56e0\u4e3a\u7ad9\u70b9\u514d\u8d39\u5957\u9910\u91cc KV \u662f\u6309\u91cf\u4ed8\u8d39\u3001\u5199\u5355\u4ef7\u7ea6\u4e3a\u8bfb\u7684 9 \u500d\u3001\u4e14\u5355\u6b21\u51fd\u6570\u8c03\u7528 KV \u226410 \u6b21\u3002
 *
 * \u4e0e\u4e0a\u6e38 AwesomeKV \u4e00\u81f4\u7684\u4f18\u70b9\uff08\u4fdd\u7559\uff09\uff1a\u503c\u539f\u6837\u5b58\uff0c\u4e0d\u505a\u4efb\u4f55 JSON \u5305\u88c5 / base64\u3002
 * \u5dee\u5f02\uff08\u6539\u9020\uff09\uff1a\u503c\u4e0d\u518d\u7b49\u4e8e request.url\uff1b\u547d\u540d\u7a7a\u95f4\u5185\u7528 store \u524d\u7f00\u505a\u79df\u6237\u9694\u79bb\uff1b
 * list \u7528\u300c\u5355\u6587\u6863\u7d22\u5f15 + \u5185\u5b58\u5408\u5e76\u60f0\u6027\u5199\u56de\u300d\u8865\u9f50\u5e73\u53f0\u7f3a\u5931\u7684\u679a\u4e3e\u80fd\u529b\u3002
 */
const { K, decodeKey, encodeKey, etagOf, physKey, utf8 } = __req("codec.js");
const { DEFAULT_KV_BUDGET } = __req("config.js");
const { mimeOf } = __req("mime.js");

// \u2605 T8\uff1a\u9884\u7b97\u53ea\u6709\u4e00\u4e2a\u771f\u6e90 config.DEFAULT_KV_BUDGET \u2014\u2014 \u4e0b\u9762\u7684 makeKv \u9ed8\u8ba4\u503c\u53ea\u662f\u515c\u5e95\uff0c
//   \u8fd0\u884c\u65f6\u7531 index.js \u4f20 cfg.kvBudget\uff08\u5df2\u6309\u5e73\u53f0 \u226410 \u6b21 clamp\uff09

class KvError extends Error {
  constructor(code, message, status = 502) { super(message); this.code = code; this.status = status; }
}

/** \u6bcf\u8bf7\u6c42\u4e00\u4e2a\u53e5\u67c4\uff0c\u5e26\u8c03\u7528\u8ba1\u6570 */
function makeKv(namespace, budget = DEFAULT_KV_BUDGET) {
  const kv = new EdgeKV({ namespace });
  const st = { ops: 0, budget };
  const run = async (kind, fn) => {
    if (st.ops >= st.budget) {
      // T5\uff1a\u5e26\u4e0a\u73b0\u573a\uff08budget/ops\uff09\u2014\u2014 \u4e0a\u5c42\u636e\u6b64\u8fd4\u56de 429 + x-kv-ops\uff0c\u800c\u4e0d\u662f\u542b\u7cca\u7684 503
      const e = new KvError("platform.kv_budget", `KV operation budget (${st.budget}) exceeded after ${st.ops} ops`, 429);
      e.budget = st.budget; e.ops = st.ops;
      throw e;
    }
    st.ops++;
    try {
      return await fn();
    } catch (e) {
      throw mapPlatformError(e, kind, st);
    }
  };
  return {
    st,
    async get(key, type = "text") { return run("get", () => kv.get(key, { type })); },
    async getBuf(key) { return run("get", () => kv.get(key, { type: "arrayBuffer" })); },
    // T7 \u771f\u673a\u5b9e\u6d4b\uff082026-12-25\uff0cs_LbCDUorB / ttl=8s\uff09\uff1a\u53ea\u4f20 snake_case \u7684 expiration_ttl \u88ab**\u9759\u9ed8\u5ffd\u7565**
    // \u2014\u2014 14s \u540e GET \u4ecd 200\u3001x-kv-ops \u663e\u793a\u51fd\u6570\u786e\u5b9e\u8dd1\u4e86\uff08\u4e0d\u662f\u8fb9\u7f18\u7f13\u5b58\u7684\u5047\u8c61\uff09\u3002
    // \u5b98\u65b9\u300aKV \u5b58\u50a8\u300bAPI \u9875\u53ea\u5199 put(key, value)\uff0cTTL \u4ec5 OpenAPI PutKv \u7684 ExpirationTtl \u6709\u80cc\u4e66\u3002
    // \u56e0\u6b64\u8fd9\u91cc\u540c\u65f6\u4f20\u4e09\u79cd\u62fc\u6cd5\uff08\u8fd0\u884c\u65f6\u4e0d\u8ba4\u8bc6\u7684\u952e\u4f1a\u88ab\u5ffd\u7565\uff0c\u4ee3\u4ef7\u4e3a 0\uff09\uff1a
    //   expiration_ttl \uff08\u793e\u533a ER \u4ee3\u7801\u5e38\u7528\uff09\u3001expirationTtl \uff08\u5bf9\u9f50 OpenAPI \u9a7c\u5cf0\uff09\u3001expiration \uff08\u7edd\u5bf9\u5230\u671f\u65f6\u95f4\u6233\uff09
    async put(key, value, opts = {}) {
      return run("put", () => {
        if (!opts.ttl) return kv.put(key, value);
        const now = Math.floor(Date.now() / 1000);
        return kv.put(key, value, { expiration_ttl: opts.ttl, expirationTtl: opts.ttl, expiration: now + opts.ttl });
      });
    },

    async del(key) { return run("delete", () => kv.delete(key)); },
  };
}

/** \u628a OpenAPI/\u8fd0\u884c\u65f6\u9519\u8bef\u7ffb\u8bd1\u6210\u6211\u4eec\u7684\u9519\u8bef\u7801\uff08T12\uff0c\u7eaf\u900f\u4f20\uff0c\u4e0d\u81ea\u5efa\u9891\u63a7\u72b6\u6001\uff09 */
function mapPlatformError(e, kind, st) {
  const msg = String((e && (e.message || e.code)) || e || "kv error");
  const code = String((e && e.code) || "");
  const mark = (err) => { if (st && st.ops != null) err.ops = st.ops; return err; };
  if (/TooManyRequests/i.test(code) || /TooManyRequests/i.test(msg)) return mark(new KvError("rate.platform_too_many_requests", "platform throttled this request", 429));
  if (/TooQuickRequests/i.test(code) || /TooQuickRequests/i.test(msg)) return mark(new KvError("rate.platform_write_too_frequent", "write/delete too frequent on this key", 429));
  if (/ExceedsCapacity|QuotaFull/i.test(code + msg)) return mark(new KvError("store.namespace_full", "namespace capacity exhausted", 507));
  if (/ExceedsMaximum/i.test(code + msg)) return mark(new KvError("kv.value_too_large", "value exceeds platform limit (1.8MB via function API)", 413));
  if (/NotFound/i.test(code) && /namespace/i.test(msg)) return mark(new KvError("store.namespace_missing", "KV namespace not created", 500));
  return mark(new KvError("platform.kv_error", `${kind} failed: ${msg}`, 502));
}

/* ------------------------------------------------------------------ \u7d22\u5f15\uff08T4\uff09 */

/** \u6bcf\u4e2a isolate \u5185\u7684\u5f85\u5199\u56de\u7d22\u5f15\uff1astore \u2192 Map(userKey \u2192 {op,size,at,ct,e}) */
const pending = new Map();
const PENDING_MAX = 16;      // \u6512\u591f\u8fd9\u4e48\u591a\u6761\u518d\u5199\u56de\uff081 \u8bfb + 1 \u5199\uff09
const PENDING_AGE_MS = 25000; // \u6216\u8d85\u8fc7\u8fd9\u4e2a\u5e74\u9f84

function q(store) {
  let m = pending.get(store);
  if (!m) { m = new Map(); if (pending.size > 300) pending.clear(); pending.set(store, m); }
  return m;
}

function trackWrite(store, key, info, op = "put") {
  const m = q(store);
  m.set(key, { ...info, op, at: Date.now(), tok: encodeKey(key) });
  const first = m.get("__first__") || { at: Date.now() };
  if (!m.get("__first__")) m.set("__first__", first);
  return m.size - 1;
}

const pendingCount = (store) => Math.max(0, (pending.get(store)?.size || 1) - 1);

/** \u5f3a\u5236\u628a\u5185\u5b58\u7d22\u5f15\u843d\u5230 KV\uff082 \u6b21\u8c03\u7528\uff09\uff1b\u8fd4\u56de\u662f\u5426\u771f\u7684\u5199\u4e86 */
async function flushIndex(kv, store) {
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
  // \u4f53\u79ef\u62a4\u680f\uff1a\u7d22\u5f15\u672c\u8eab\u4e5f\u662f\u4e00\u6761 KV \u503c\uff08\u22641.8MB\uff09\uff0c\u8d85\u9650\u6309\u6700\u65e7\u4e22\u5f03\uff08list \u662f\u5c3d\u529b\u800c\u4e3a\uff0c\u771f\u503c\u4ecd\u5728 KV\uff09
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

/** \u9700\u8981\u5199\u56de\u5c31\u5199\uff08\u9608\u503c\uff1a\u6761\u6570\u6216\u5e74\u9f84\uff09\uff1bsync=true \u65e0\u6761\u4ef6\u5199 */
async function maybeFlushIndex(kv, store, sync = false) {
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

async function listKeys(kv, store, { prefix = "", limit = 50, cursor = null } = {}) {
  const doc = (await readIndexRaw(kv, store)) || { keys: {} };
  // \u5408\u5e76\u5185\u5b58\u91cc\u5c1a\u672a\u843d\u76d8\u7684\u5199\u5165\uff0c\u4fdd\u8bc1\u300c\u540c\u4e00 isolate \u5185\u81ea\u5df1\u521a\u5199\u7684 key \u4e00\u5b9a\u770b\u5f97\u89c1\u300d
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

/* ------------------------------------------------------------------ \u503c\uff08T2/T9/T10\uff09 */

async function writeValue(kv, store, key, body, { ttl = 0, meta = null, nativeTtl = true } = {}) {
  const vk = physKey(store, "v1", key);
  const value = body.binary ? body.buffer : body.text;
  // \u503c\uff1a1 \u6b21\u5199\uff1bTTL \u4f18\u5148\u4ea4\u7ed9\u5e73\u53f0\u539f\u751f expiration_ttl\uff080 \u989d\u5916\u8c03\u7528\uff09
  await kv.put(vk, value, { ttl: nativeTtl && ttl > 0 ? Math.max(1, Math.min(ttl, 31536000)) : 0 });

  const needSoftTtl = ttl > 0 && !nativeTtl;
  if (meta || needSoftTtl) {
    const doc = { ...(meta ? { m: meta } : {}), ...(needSoftTtl ? { e: Date.now() + ttl * 1000 } : {}), ct: body.contentType || null, sz: body.len };
    await kv.put(physKey(store, "m1", key), JSON.stringify(doc), { ttl: needSoftTtl ? Math.max(1, Math.min(ttl + 300, 31536000)) : (ttl > 0 ? ttl : 0) });
  }
  return { vk, size: body.len };
}

/** \u8bfb\u503c\uff1a\u9ed8\u8ba4 1 \u6b21 KV\uff1b?full=1 \u518d\u8bfb m1\uff08+1\uff09 */
async function readValue(kv, store, key, { full = false } = {}) {
  const buf = await kv.getBuf(physKey(store, "v1", key));
  if (buf === undefined || buf === null) {
    // \u533a\u5206\u300c\u4ece\u6ca1\u5199\u8fc7\u300d\u4e0e\u300c\u8f6f TTL \u5df2\u8fc7\u671f\u300d\u53ea\u5728\u964d\u7ea7\u6a21\u5f0f\u9700\u8981\uff0c\u4e14\u53ea\u5728 miss \u65f6\u53d1\u751f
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

async function deleteValue(kv, store, key, { full = false } = {}) {
  const ok = await kv.del(physKey(store, "v1", key));
  if (full) { try { await kv.del(physKey(store, "m1", key)); } catch {} }
  return !!ok;
}

/**
 * \u5206\u9875\u6e05\u7a7a\uff08\u514d\u8d39\u5957\u9910\u6ca1\u6709 cron\uff0c\u5220\u9664\u5fc5\u987b\u53ef\u91cd\u5165\uff09
 * \u9884\u7b97\uff1a1 \u6b21\u7d22\u5f15\u8bfb + n*per \u6b21\u5220 + \u6536\u5c3e 1\uff08\u5199\u56de\uff09\u6216 2\uff08\u5220 ix+pb\uff09 \u2264 budget
 *
 * T6 \u4fee\u6b63\uff08\u590d\u6838\u7ed3\u8bba\uff09\uff1a
 *   \u00b7 \u4e0a\u4e00\u8f6e\u62a5\u544a\u8bf4"del \u8fd4\u56de false \u4e0d\u8bb0\u8d26 \u2192 \u6c38\u8fdc\u6e05\u4e0d\u6389"\uff0c**\u5b9e\u6d4b\u4e0d\u6210\u7acb**\uff1a\u8fd9\u91cc\u4ece\u4e0d\u8bfb del \u7684\u8fd4\u56de\u503c\uff0c
 *     resolve false \u4e0e resolve true \u4e00\u6837\u8ba1\u5165 removed\uff08\u5b98\u65b9\u8bed\u4e49\uff1a\u5220\u4e0d\u5b58\u5728\u7684\u952e\u4e5f resolve false\uff09\u3002
 *   \u00b7 **\u771f\u6b63\u4f1a\u9020\u6210"remaining \u6c38\u4e0d\u52a8"\u7684\u662f del \u629b\u5f02\u5e38\u88ab\u7a7a catch \u541e\u6389**\uff08\u9884\u7b97\u89c1\u5e95 / \u5e73\u53f0 429 / \u952e\u975e\u6cd5\uff09\uff0c
 *     \u8868\u73b0\u6b63\u597d\u662f\u7ebf\u4e0a\u89c2\u5bdf\u5230\u7684 removed:0 / remaining:6 / inIndex:0 \u5361\u6b7b\u5f62\u6001\u3002
 *   \u00b7 \u6240\u4ee5\u8fd9\u91cc\u6539\u4e3a\uff1a\u5931\u8d25\u952e**\u51fa\u8d26\u4f46\u4e0d\u8c0e\u62a5**\u2014\u2014\u8bb0\u8fdb failed \u5e76\u56de\u4f20 code\uff0c\u7d22\u5f15\u7167\u5e38\u6536\u7f29\uff0c
 *     \u7531\u8c03\u7528\u65b9\u51b3\u5b9a\u91cd\u8bd5\u8fd8\u662f\u4ea4\u7ed9 janitor\uff08ListKvs \u515c\u5e95\uff09\uff0c\u907f\u514d"\u770b\u4f3c\u8fd8\u6709 6 \u6761\u3001\u5b9e\u5219\u6c38\u8fdc\u5220\u4e0d\u6389"\u3002
 */
async function purgeStore(kv, store, { withMeta = false } = {}) {
  const doc = (await readIndexRaw(kv, store)) || { keys: {} };
  const m = pending.get(store);
  // \u5f85\u5199\u56de\u7684\u300c\u5220\u9664\u300d\u5728 deleteValue \u65f6\u503c\u5df2\u771f\u5220\uff0c\u8fd9\u91cc\u76f4\u63a5\u4e22\u5f03\u8fd9\u4e9b\u8bb0\u8d26\u9879\uff0c\u5426\u5219\u4f1a\u6c38\u8fdc\u7b97\u4f5c\u5269\u4f59
  if (m) for (const [k, e] of [...m]) if (e.op === "del") m.delete(k);
  const names = new Set(Object.keys(doc.keys));
  if (m) for (const [k] of m) if (k !== "__first__") names.add(k);
  const per = withMeta ? 2 : 1;                                  // \u6bcf\u4e2a key \u7684\u5220\u9664\u6b21\u6570
  // \u9884\u7b97\uff1a\u7d22\u5f15\u8bfb 1 + \u5220\u9664 n*per + \u6536\u5c3e 1\u20132\uff08\u5199\u56de\u6216\u5220 ix/pb\uff09\uff0c\u5fc5\u987b \u2264 budget
  const room = Math.max(1, Math.floor((kv.st.budget - 3) / per));
  const batch = [...names].slice(0, room);
  const removed = [];
  const failed = [];
  const retrying = [];
  for (const k of batch) {
    let valueErr = null;
    try { await kv.del(physKey(store, "v1", k)); } catch (e) { valueErr = e; }
    if (valueErr) {
      const transient = valueErr.code === "platform.kv_budget" || String(valueErr.code).startsWith("rate.platform");
      if (transient) { retrying.push({ key: k, code: valueErr.code }); continue; }   // \u4fdd\u7559\u8bb0\u8d26\uff0c\u4e0b\u8f6e\u518d\u5220
      // \u6c38\u4e45\u6027\u5931\u8d25\uff08\u952e\u975e\u6cd5\u7b49\uff09\uff1a\u518d\u91cd\u8bd5\u4e5f\u4e0d\u4f1a\u6709\u8fdb\u5c55 \u2192 \u4ece\u7d22\u5f15\u6458\u8d26\u5e76\u5982\u5b9e\u4e0a\u62a5\uff0c\u7531 janitor \u7528 ListKvs \u515c\u5e95\u6e05\u5b64\u513f\u503c
      removed.push(k);
      failed.push({ key: k, part: "value", code: valueErr.code || "platform.kv_error", orphan: true });
    } else {
      removed.push(k);   // \u5b98\u65b9\u8bed\u4e49\uff1a\u952e\u672c\u6765\u4e0d\u5b58\u5728\u4e5f resolve false \u2014\u2014 \u540c\u6837\u7b97\u6e05\u5b8c
      if (withMeta) { try { await kv.del(physKey(store, "m1", k)); } catch (e) { failed.push({ key: k, part: "meta", code: e.code || "platform.kv_error" }); } }
    }
  }
  for (const k of removed) { delete doc.keys[k]; if (m) m.delete(k); }
  const leftIdx = Object.keys(doc.keys).length;
  const leftPend = m ? [...m.keys()].filter((x) => x !== "__first__").length : 0;
  const remaining = leftIdx + leftPend;
  const teardown = { index: null, public: null };
  if (remaining === 0) {
    try { await kv.del(K.index(store)); teardown.index = true; } catch { teardown.index = false; }
    try { await kv.del(K.public(store)); teardown.public = true; } catch { teardown.public = false; }   // \u6536\u5c3e\u540c\u65f6\u5173\u6389\u516c\u5171\u8bfb
    pending.delete(store);
    invalidatePublic(store);
  } else {
    doc.u = Date.now();
    await kv.put(K.index(store), JSON.stringify(doc));
  }
  return {
    removed: removed.length, remaining, inIndex: leftIdx, inPending: leftPend,
    attempted: batch.length, total: names.size,
    ...(failed.length ? { failed } : {}),
    ...(retrying.length ? { retrying } : {}),
    ...(remaining === 0 ? { teardown } : {}),
  };
}

/* ------------------------------------------------ \u8fb9\u7f18\u7f13\u5b58\uff08\u5b98\u65b9\u5185\u7f6e Cache API\uff0c\u4e0d\u5360\u7ad9\u70b9\u300c\u7f13\u5b58\u89c4\u5219\u300d\u989d\u5ea6\uff09
 * \u7ebf\u4e0a\u5b9e\u6d4b\uff082026-12-26\uff09\uff1a\u4e0d\u914d\u4efb\u4f55\u7ad9\u70b9\u7f13\u5b58\u89c4\u5219\u65f6\uff0c\u540c\u4e00\u516c\u5171\u8bfb\u8fde\u7eed\u4e24\u6b21\u90fd\u662f kv=2\uff0c
 * \u8bf4\u660e ESA \u4e0d\u4f1a\u81ea\u52a8\u7f13\u5b58\u300c\u51fd\u6570\u4f5c\u4e3a\u6e90\u7ad9\u300d\u7684\u52a8\u6001\u54cd\u5e94\u3002
 * \u5b98\u65b9\u7ed9\u51fa\u7684\u53e6\u4e00\u6761\u8def\u662f\u5728\u8fb9\u7f18\u51fd\u6570\u91cc\u76f4\u63a5\u7528\u5185\u7f6e Cache API\uff1a
 *   await cache.put("http://host/path", new Response(..., {headers:{ "cache-control":"max-age=60" }}))
 * \u4e09\u4e2a\u5fc5\u987b\u9075\u5b88\u7684\u7ea6\u675f\uff08\u5b98\u65b9\u6587\u6863\uff09\uff1a
 *   1) \u7f13\u5b58 key \u5fc5\u987b\u662f **http://** \u5f62\u5f0f\u7684 URL\uff08ESA \u7f13\u5b58\u5f15\u64ce\u4e0d\u63a5\u53d7 https:// \u4f5c key\uff09
 *   2) TTL \u53ea\u80fd\u9760\u54cd\u5e94\u91cc\u7684 cache-control \u8bbe\u5b9a\uff0c**\u4e0d\u652f\u6301\u4e3b\u52a8\u5237\u65b0** \u2192 \u53ea\u9002\u5408\u53ef\u5bb9\u5fcd\u9648\u65e7\u8bfb
 *   3) cache \u8c03\u7528\u5c5e\u4e8e**\u5b50\u8bf7\u6c42**\uff0c\u4e0e fetch \u5171\u4eab\u5355\u6b21\u8bf7\u6c42\u5b50\u8bf7\u6c42\u4e0a\u9650 \u2192 \u53ea\u7528\u5728\u516c\u5171\u8bfb\uff0c\u522b\u7528\u5728\u79c1\u6709\u8bfb\u5199
 *   \u53e6\u5916\uff1aLRU\uff0cput \u540e\u4e0d\u4fdd\u8bc1\u4e00\u5b9a\u547d\u4e2d\uff1b\u5e76\u53d1\u5199\u540c\u4e00 key \u53ef\u80fd\u8fd4\u56de pending
 */

function cacheHandle() {
  try {
    if (typeof globalThis.cache === "object" && globalThis.cache) return globalThis.cache;          // ESA \u6587\u6863\u5199\u6cd5
    if (globalThis.caches?.default) return globalThis.caches.default;                                 // \u6807\u51c6 Cache API \u5199\u6cd5
    if (globalThis.caches) return globalThis.caches;
  } catch {}
  return null;
}

/** \u53ea\u7528\u4e8e\u516c\u5171\u8bfb\uff1a\u547d\u4e2d\u8fd4\u56de Response\uff0c\u672a\u547d\u4e2d/\u5f02\u5e38\u8fd4\u56de null\uff08\u6c38\u4e0d\u629b\u9519\uff09 */
async function edgeGet(cacheKey) {
  const c = cacheHandle();
  if (!c) return null;
  try {
    const hit = await c.get(cacheKey);
    return hit && hit.status === 200 ? hit : null;
  } catch { return null; }
}

async function edgePut(cacheKey, response) {
  const c = cacheHandle();
  if (!c) return false;
  try { await c.put(cacheKey, response.clone()); return true; } catch { return false; }
}

const edgeAvailable = () => !!cacheHandle();

/* ------------------------------------------------ \u516c\u5171\u8bfb\u5f00\u5173\uff08\u5e26\u5185\u5b58\u7f13\u5b58\uff09
 * \u7ebf\u4e0a\u5b9e\u6d4b\u6559\u8bad\uff082026-12-26 \u95ed\u73af\uff09\uff1apb1 \u521a\u5199\u6210 "1"\uff0c\u5176\u4ed6 POP \u8981\u51e0\u79d2\uff5e\u51e0\u5341\u79d2\u624d\u8bfb\u5230\uff0c
 * \u82e5\u628a\u300c\u5173\u95ed\u300d\u72b6\u6001\u7f13\u5b58 60s\uff0c\u7528\u6237\u5f00\u5b8c\u516c\u5171\u8bfb\u4f1a\u6301\u7eed 403\uff0c\u50cf\u574f\u6389\u4e86\u4e00\u6837\u3002
 * \u2192 \u53ea\u7f13\u5b58\u53ef\u4fe1\u7684\u7a33\u5b9a\u72b6\u6001\uff1a\u5f00=60s\uff0c\u5173=5s\uff08\u5173\u662f\u9ed8\u8ba4\u503c\uff0c\u8bfb\u4e0d\u5230\u5c31\u5f53\u5173\uff0c\u4e0d\u9700\u8981\u957f\u65f6\u95f4\u8bb0\u5fc6\uff09
 */

const pubCache = new Map(); // store \u2192 { v, at }
const PUB_TTL_ON = 60_000;
const PUB_TTL_OFF = 5_000;

function invalidatePublic(store) { pubCache.delete(store); }

async function isPublic(store, kv) {
  const e = pubCache.get(store);
  const life = e && e.v ? PUB_TTL_ON : PUB_TTL_OFF;
  if (e && Date.now() - e.at < life) return e.v;
  let v = false;
  try { v = (await kv.get(K.public(store), "text")) === "1"; } catch {}
  if (pubCache.size > 400) pubCache.clear();
  pubCache.set(store, { v, at: Date.now() });
  return v;
}

async function setPublic(kv, store, on) {
  await kv.put(K.public(store), on ? "1" : "0");   // 1 \u6b21\u5199
  pubCache.set(store, { v: on, at: Date.now() });
}

/* ------------------------------------------------------------------ \u8bf7\u6c42\u4f53 */

/** \u65e0\u6269\u5c55\u540d\u65f6\u7684\u7c7b\u578b\u55c5\u63a2\uff1a\u53ef UTF-8 \u89e3\u7801 \u2192 text/plain\uff0c\u5426\u5219 octet-stream\uff08\u7edd\u4e0d\u731c html\uff09 */
function sniffCt(key, bytes) {
  const byExt = mimeOf(key, "");
  if (byExt) return byExt;
  try { new TextDecoder("utf-8", { fatal: true }).decode(bytes); return "text/plain; charset=utf-8"; }
  catch { return "application/octet-stream"; }
}

/** UTF-8 \u53ef\u65e0\u635f\u89e3\u7801 \u2192 \u5b58\u6587\u672c\uff1b\u5426\u5219\u5b58\u539f\u59cb\u5b57\u8282\uff08\u4e0d\u505a base64\uff0c\u7701 33% \u4f53\u79ef\u4e0e CPU\uff09 */
async function readBody(request, maxBytes) {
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

/** \u590d\u5236\u5230\u72ec\u7acb ArrayBuffer\uff08\u67d0\u4e9b\u5b9e\u73b0\u4e0b Uint8Array \u89c6\u56fe\u4e0d\u80fd\u76f4\u63a5\u7ed9 put\uff09 */
function copyBuffer(bytes) {
  const b = new ArrayBuffer(bytes.length);
  new Uint8Array(b).set(bytes);
  return b;
}

const utils = { utf8, decodeKey };

  __exp.KvError = KvError;
  __exp.makeKv = makeKv;
  __exp.mapPlatformError = mapPlatformError;
  __exp.trackWrite = trackWrite;
  __exp.pendingCount = pendingCount;
  __exp.flushIndex = flushIndex;
  __exp.maybeFlushIndex = maybeFlushIndex;
  __exp.listKeys = listKeys;
  __exp.writeValue = writeValue;
  __exp.readValue = readValue;
  __exp.deleteValue = deleteValue;
  __exp.purgeStore = purgeStore;
  __exp.edgeGet = edgeGet;
  __exp.edgePut = edgePut;
  __exp.edgeAvailable = edgeAvailable;
  __exp.invalidatePublic = invalidatePublic;
  __exp.isPublic = isPublic;
  __exp.setPublic = setPublic;
  __exp.sniffCt = sniffCt;
  __exp.readBody = readBody;
  __exp.utils = utils;
  return __exp;
};
__defs["mime.js"] = () => {
  const __exp = {};
/**
 * mime.js \u2014 \u6269\u5c55\u540d \u2192 Content-Type\uff08T8\uff09
 *
 * \u6765\u81ea\u4e0a\u6e38 AwesomeKV \u7684\u5e38\u89c1\u7c7b\u578b\u8868\uff0c\u4f46\u6309\u300c\u53ef\u88ab\u516c\u5f00\u53ea\u8bfb\u8bbf\u95ee\u300d\u7684\u5b89\u5168\u8981\u6c42\u88c1\u526a\uff1a
 *   \u5220\u9664 html / htm / svg / xml / xhtml / js / mjs / css / php / doc / ppt \u7b49
 *   \u2014\u2014 \u5b83\u4eec\u5728\u6d4f\u89c8\u5668\u91cc\u53ef\u88ab\u89e3\u91ca\u6267\u884c\uff0c\u7b49\u4e8e\u628a\u7528\u6237\u5185\u5bb9\u53d8\u6210\u540c\u57df XSS / \u9493\u9c7c\u8f7d\u4f53\uff0c
 *      \u4e14\u4f1a\u88ab CDN \u7f13\u5b58\u653e\u5927\u3002\u672a\u547d\u4e2d\u7684\u7c7b\u578b\u4e00\u5f8b octet-stream\uff08\u914d\u5408 nosniff + \u5f3a\u5236\u4e0b\u8f7d\uff09\u3002
 */

const EXT_MIME = {
  // text & data
  txt: "text/plain; charset=utf-8",
  md: "text/plain; charset=utf-8",
  log: "text/plain; charset=utf-8",
  csv: "text/csv; charset=utf-8",
  tsv: "text/tab-separated-values; charset=utf-8",
  json: "application/json",
  jsonl: "application/x-ndjson",
  yaml: "text/yaml; charset=utf-8",
  yml: "text/yaml; charset=utf-8",
  toml: "text/plain; charset=utf-8",
  // images\uff08svg \u6545\u610f\u6392\u9664\uff09
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  ico: "image/vnd.microsoft.icon",
  bmp: "image/bmp",
  tif: "image/tiff",
  tiff: "image/tiff",
  heic: "image/heic",
  // audio / video
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  flac: "audio/flac",
  mp4: "video/mp4",
  m4v: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  // fonts
  woff: "font/woff",
  woff2: "font/woff2",
  ttf: "font/ttf",
  otf: "font/otf",
  // binary / archive
  zip: "application/zip",
  gz: "application/gzip",
  br: "application/brotli",
  pdf: "application/pdf",
  wasm: "application/wasm",
  parquet: "application/vnd.apache.parquet",
};

const extOf = (key) => (key.includes(".") ? key.slice(key.lastIndexOf(".") + 1).toLowerCase() : "");

function mimeOf(key, fallback = "application/octet-stream") {
  return EXT_MIME[extOf(key)] || fallback;
}

  __exp.EXT_MIME = EXT_MIME;
  __exp.extOf = extOf;
  __exp.mimeOf = mimeOf;
  return __exp;
};
__defs["docs.generated.js"] = () => {
  const __exp = {};
/**
 * \u26a0\ufe0f \u81ea\u52a8\u751f\u6210\uff0c\u8bf7\u52ff\u624b\u6539 \u2014\u2014 \u552f\u4e00\u771f\u6e90\u662f\u4ed3\u5e93\u6839\u7684 openapi.yaml
 * \u91cd\u65b0\u751f\u6210\uff1anode tools/gen-docs.mjs\uff08npm run build \u4f1a\u5148\u8dd1\u5b83\uff09
 * \u6e90\u6587\u4ef6 sha256(\u524d 12) = 29df26c02bc5
 */
const SPEC_HASH = "29df26c02bc5";
/** "METHOD /path" \u5168\u6e05\u5355\uff0c\u4f9b\u56de\u5f52\u7528\u4f8b\u65ad\u8a00\u300c\u6587\u6863\u9875\u91cc\u6bcf\u6761\u7aef\u70b9\u90fd\u6e32\u67d3\u51fa\u6765\u4e86\u300d */
const SPEC_OPS = ["GET /docs","GET /docs/api","GET /","GET /healthz","GET /meta","POST /v1/stores","GET /v1/stores/me","DELETE /v1/stores/me","POST /v1/stores/me/public","GET /v1/kv","POST /v1/kv:batchGet","POST /v1/kv:batchPut","POST /v1/kv:batchDelete","GET /v1/kv/{key}","PUT /v1/kv/{key}","POST /v1/kv/{key}","DELETE /v1/kv/{key}","HEAD /v1/kv/{key}","GET /v1/pub/{store}/{key}","GET /{store}/{key}","GET /debug/echo","GET /debug/kv"];
const DOCS_HOME = "<!DOCTYPE html><html lang=\"zh-Hans\"><head><meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\n<title>\u5f00\u53d1\u6587\u6863 \u00b7 kvcache-esa \u2014 KV over HTTP\uff08\u963f\u91cc\u4e91 ESA \u8fb9\u7f18\u51fd\u6570 + Edge KV\uff09</title>\n<meta name=\"description\" content=\"AwesomeKV \u8bed\u4e49\u7684\u952e\u503c\u5b58\u50a8 HTTP \u63a5\u53e3\uff1b\u503c\u539f\u6837\u5b58\u3001\u6309 key \u6269\u5c55\u540d\u7ed9 Content-Type\u3001\u81ea\u7b7e\u4ee4\u724c\u9274\u6743\">\n<style>\n:root{--bd:#e5e7eb;--mu:#6b7280;--ac:#2563eb;--sf:#f6f8fa;--hd:#111827}\n*{box-sizing:border-box}html{scroll-behavior:smooth}\nbody{margin:0;font:15px/1.65 -apple-system,BlinkMacSystemFont,\"Segoe UI\",Roboto,\"Helvetica Neue\",\"PingFang SC\",\"Microsoft YaHei\",Arial,sans-serif;color:#1f2328;background:#fff}\na{color:var(--ac);text-decoration:none}a:hover{text-decoration:underline}\n.top{position:sticky;top:0;z-index:9;background:#fff;border-bottom:1px solid var(--bd);padding:12px 22px;display:flex;gap:16px;align-items:center;flex-wrap:wrap}\n.top b{font-size:15px}.top .v{color:var(--mu);font-size:12px}\n.top nav{margin-left:auto;font-size:13.5px}.top nav a{margin-left:16px}.top nav a.on{font-weight:700;text-decoration:underline}\n.wrap{max-width:1200px;margin:0 auto;padding:26px 22px 60px}\n.cols{display:grid;grid-template-columns:270px minmax(0,1fr);gap:34px}\naside{position:sticky;top:66px;align-self:start;max-height:calc(100vh - 90px);overflow:auto;font-size:13px;border-left:1px solid var(--bd);padding-left:14px}\naside h4{font-size:11px;letter-spacing:.07em;text-transform:uppercase;color:var(--mu);margin:15px 0 5px}\naside a{display:block;padding:2px 0;color:#374151}\nh1{font-size:25px;margin:0 0 8px}h2{font-size:21px;margin:34px 0 10px;padding-top:16px;border-top:1px solid var(--bd)}\nh3{font-size:16.5px;margin:24px 0 8px}h4{font-size:14px;margin:18px 0 6px}\np{margin:0 0 12px}ul,ol{margin:0 0 14px;padding-left:22px}li{margin:4px 0}\ncode{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.8px;background:var(--sf);border:1px solid var(--bd);border-radius:5px;padding:1px 5px}\npre{background:#0d1117;color:#e6edf3;padding:13px 15px;border-radius:9px;overflow:auto;font-size:12.8px;line-height:1.6}\npre code{background:none;border:0;color:inherit;padding:0}\ntable{border-collapse:collapse;width:100%;margin:6px 0 16px;font-size:13.4px}\nth,td{border-bottom:1px solid var(--bd);padding:8px 10px;text-align:left;vertical-align:top}\nth{background:var(--sf);font-size:11.5px;text-transform:uppercase;letter-spacing:.05em;color:#4b5563}\n.m{display:inline-block;font:700 11px/1 ui-monospace,Menlo,monospace;padding:4px 7px;border-radius:5px;color:#fff;letter-spacing:.04em}\n.GET{background:#1d6fd1}.PUT{background:#1a7f37}.POST{background:#7c4ddb}.DELETE{background:#cb2434}.HEAD{background:#6b7280}.PATCH{background:#b26a00}\narticle{border:1px solid var(--bd);border-radius:11px;margin:0 0 22px;overflow:hidden;background:#fff}\n.ah{display:flex;gap:10px;align-items:center;padding:13px 16px;background:#fbfcfd;border-bottom:1px solid var(--bd);flex-wrap:wrap}\n.ah .p{font:600 14px ui-monospace,Menlo,monospace}\n.ah .s{color:var(--mu);font-size:13px}\n.ab{padding:14px 16px}\n.kv{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:6px 18px;font-size:13px;margin:0 0 12px}\n.kv b{color:var(--mu);font-weight:600;display:block;font-size:11px;text-transform:uppercase;letter-spacing:.05em}\n.pill{display:inline-block;font:600 11.5px ui-monospace,Menlo,monospace;padding:2px 8px;border-radius:20px;border:1px solid var(--bd);background:var(--sf)}\n.s2{color:#1a7f37;border-color:#bfe8cd;background:#f2fbf5}.s3{color:#8a5a00;border-color:#f0dcb4;background:#fff9ec}\n.s4{color:#b42318;border-color:#f5cfc9;background:#fff5f4}.s5{color:#5b21b6;border-color:#ddd3f7;background:#f8f5ff}\n.req{color:#cb2434;font-size:11px}.loc{color:var(--mu);font-size:11.5px}\n.note{border-left:3px solid var(--ac);background:#f5f8ff;padding:10px 14px;border-radius:0 8px 8px 0;margin:0 0 16px;font-size:13.6px}\nfooter{border-top:1px solid var(--bd);color:var(--mu);font-size:12.5px;padding:20px 22px;text-align:center}\n@media(max-width:940px){.cols{grid-template-columns:1fr}aside{position:static;max-height:none;border-left:0;padding-left:0}}</style></head><body>\n<div class=\"top\"><b>kvcache-esa \u2014 KV over HTTP\uff08\u963f\u91cc\u4e91 ESA \u8fb9\u7f18\u51fd\u6570 + Edge KV\uff09</b>\n<span class=\"v\">v0.1.1 \u00b7 OpenAPI 3.1.0 \u00b7 \u6784\u5efa <code>29df26c02bc5</code></span>\n<nav><a href=\"/docs\" class=\"on\">\u5f00\u53d1\u6587\u6863</a><a href=\"/docs/api\">API \u53c2\u8003</a><a href=\"https://kvcache.731001.xyz/meta\">\u8fd0\u884c\u65f6\u5951\u7ea6</a><a href=\"https://kvcache.731001.xyz/healthz\">\u63a2\u6d3b</a></nav></div>\n<div class=\"wrap\"><h1>kvcache-esa \u2014 KV over HTTP\uff08\u963f\u91cc\u4e91 ESA \u8fb9\u7f18\u51fd\u6570 + Edge KV\uff09</h1>\n<p class=\"note\">AwesomeKV \u8bed\u4e49\u7684\u952e\u503c\u5b58\u50a8 HTTP \u63a5\u53e3\uff1b\u503c\u539f\u6837\u5b58\u3001\u6309 key \u6269\u5c55\u540d\u7ed9 Content-Type\u3001\u81ea\u7b7e\u4ee4\u724c\u9274\u6743</p>\n<div class=\"kv\"><div><b>Base URL</b><code>https://kvcache.731001.xyz</code></div>\n<div><b>\u63a5\u53e3\u53c2\u8003</b><a href=\"/docs/api\">/docs/api\uff0822 \u4e2a\u7aef\u70b9\uff09</a></div>\n<div><b>\u8fd0\u884c\u65f6\u5feb\u7167</b><a href=\"https://kvcache.731001.xyz/meta\">https://kvcache.731001.xyz/meta</a></div>\n<div><b>\u673a\u5668\u53ef\u8bfb\u5951\u7ea6</b>\u7531\u670d\u52a1\u7aef\u5b9e\u73b0\u4e0e openapi.yaml \u540c\u6e90\u751f\u6210</div></div>\n<h2>\u8fd9\u4e2a\u63a5\u53e3\u662f\u4ec0\u4e48</h2><p>\u8dd1\u5728\u963f\u91cc\u4e91 ESA\uff08Edge Security Acceleration\uff09\u8fb9\u7f18\u51fd\u6570 + Edge KV \u4e0a\u7684\u6781\u7b80 KV over HTTP\u3002 \u63a5\u53e3\u5f62\u6001\u53c2\u8003 <a href=\"https://github.com/GitHub30/AwesomeKV\">AwesomeKV</a>\uff08Cloudflare Workers KV \u7684 REST \u8bed\u4e49\uff09\uff0c \u6570\u636e\u5c42\u3001\u7f16\u5740\u3001\u4ee4\u724c\u3001\u7d22\u5f15\u3001\u9519\u8bef\u5904\u7406\u4e3a ESA \u91cd\u5199\u3002</p><pre><code>POST /v1/stores                 # \u5efa store\uff0c\u8fd4\u56de\u4e00\u6b21\u6027\u4ee4\u724c\uff080 \u6b21 KV\uff09\nPUT  /v1/kv/{key}               # \u5199\u503c\uff081 \u6b21 KV\uff09\nGET  /v1/kv/{key}               # \u8bfb\u503c\uff081 \u6b21 KV\uff0cbyte \u4fdd\u771f\uff0c\u65e0 JSON \u4fe1\u5c01\uff09\nGET  /v1/kv?prefix=             # \u5217\u8868\uff081 \u6b21 KV\uff09\nPOST /v1/stores/me/public       # \u5f00\u516c\u5171\u8bfb \u2192 GET /v1/pub/{store}/{key}</code></pre><h2>\u9274\u6743\uff08\u4e0e OpenAI \u7684\u4e60\u60ef\u4e00\u81f4\uff1aBearer \u4ee4\u724c\uff09</h2><pre><code>Authorization: Bearer kv1.&lt;kid&gt;.&lt;payload&gt;.&lt;sig&gt;</code></pre><p>\u4e5f\u63a5\u53d7 <code>X-KV-Token: &lt;token&gt;</code>\u3002<strong>\u4ee4\u724c\u662f\u670d\u52a1\u7aef\u7528 HMAC-SHA256 \u81ea\u7b7e\u7684\u51ed\u8bc1\uff0c\u4e0d\u843d\u4efb\u4f55\u5b58\u50a8</strong>\uff0c \u6240\u4ee5\u9a8c\u7b7e\u4e0d\u6d88\u8017 KV \u6b21\u6570\u3002payload \u5185\u542b <code>store|caps|exp</code>\uff1a</p><table><thead><tr><th>cap</th><th>\u542b\u4e49</th><th>\u7f3a\u5b83\u65f6\u7684\u54cd\u5e94</th></tr></thead><tbody><tr><td><code>r</code></td><td>\u8bfb\u503c\u3001\u5217\u8868\u3001<code>:batchGet</code></td><td><code>403 auth.scope_denied</code></td></tr><tr><td><code>w</code></td><td>\u5199 / \u5220 / \u6279\u91cf\u5199\u5220 / <strong>\u6e05\u7a7a store</strong></td><td><code>403 auth.scope_denied</code></td></tr><tr><td><code>p</code></td><td>\u5f00/\u5173\u516c\u5171\u8bfb</td><td><code>403 auth.scope_denied</code></td></tr><tr><td><code>a</code></td><td>\u7ba1\u7406\u52a8\u4f5c\uff08\u76ee\u524d\u7b49\u4ef7\u4e8e\"\u53ef\u6e05\u7a7a\"\uff09</td><td>\u2014</td></tr></tbody></table><p>\u7ba1\u7406\u578b\u7aef\u70b9\uff08<code>/debug/*</code>\uff09\u7528\u7684\u662f\u53e6\u4e00\u679a\u51ed\u8bc1\uff1a<code>KV_ADMIN_TOKEN</code>\uff0c\u540c\u6837\u8d70 <code>Authorization: Bearer</code>\u3002</p><h2>\u5fc5\u987b\u77e5\u9053\u7684\u516d\u4e2a\u5951\u7ea6\u8981\u70b9\uff08\u90fd\u662f\u771f\u673a\u9a8c\u8bc1\u8fc7\u7684\uff0c\u522b\u7167\u6587\u6863\u60f3\u5f53\u7136\uff09</h2><ol><li><strong>\u6700\u7ec8\u4e00\u81f4\uff0c\u6ca1\u6709 read-your-writes</strong>\uff1a\u5199\u5165\u843d\u4e2d\u5fc3\u5b58\u50a8\u540e\u540c\u6b65\u5230\u5168\u7403\u8fb9\u7f18 POP\uff0c\u5178\u578b\u51e0\u79d2\u3001\u6700\u8fdf 300 \u79d2</li><li>\uff08\u54cd\u5e94\u5934 <code>x-request-id</code> \u53ef\u7528\u4e8e\u5bf9\u65f6\uff09\u3002\u4ee5 <code>PUT</code> \u54cd\u5e94\u4e2d\u7684 <code>etag</code>/<code>size</code> \u4e3a\u6743\u5a01\u503c\uff0c\u8de8\u5927\u6d32\u4e0d\u8981\u7acb\u523b\u56de\u8bfb\u3002</li><li><strong>\u5e73\u53f0\u4fa7\u6ca1\u6709 TTL</strong>\uff1aESA \u8fb9\u7f18\u51fd\u6570\u7684 <code>EdgeKV.put</code> \u53ea\u63a5\u53d7 <code>(key, value)</code>\uff0c\u5b9e\u6d4b</li><li><code>expiration_ttl</code> / <code>expirationTtl</code> / <code>expiration</code> \u4e09\u79cd\u62fc\u6cd5\u5168\u90e8\u88ab\u9759\u9ed8\u5ffd\u7565\uff08<code>ttl=10s</code> \u4e0e <code>ttl=60s</code></li><li>\u4e24\u8f6e\u590d\u6d4b\uff0c\u5148\u786e\u8ba4\u952e\u53ef\u8bfb\u3001\u8d85\u65f6\u540e\u4ecd\u8fd4\u56de 200\uff09\u3002\u56e0\u6b64\u672c API \u7684 TTL \u662f<strong>\u8f6f\u8fc7\u671f</strong>\uff1a\u989d\u5916\u5199\u4e00\u679a <code>m1.*</code> \u4fe1\u5c01</li><li>\u8bb0\u5f55\u5230\u671f\u65f6\u95f4\uff08\u6bd4\u503c\u591a\u6d3b 300 \u79d2\uff09\u3002\u21d2 <code>GET /v1/kv/{key}?full=1</code> \u4e0e\u5217\u8868\u4f1a\u628a\u5b83\u5224\u4e3a\u8fc7\u671f\uff0c</li><li><strong>\u4f46\u666e\u901a <code>GET /v1/kv/{key}</code> \u4ecd\u4f1a\u8fd4\u56de\u5df2\u8fc7\u671f\u7684\u503c</strong>\uff1b\u8981\u771f\u6b63\u91ca\u653e\u5b58\u50a8\u5fc5\u987b <code>DELETE</code></li></ol><p> \uff08\u5199\u54cd\u5e94\u91cc\u7684 <code>softExpiresAt</code> / <code>ttlNote</code> \u5b57\u6bb5\u5c31\u662f\u5728\u63d0\u9192\u8fd9\u4ef6\u4e8b\uff09\u3002</p><ol><li><strong>list \u662f\u5c3d\u529b\u800c\u4e3a\uff0c\u4e0d\u662f\u8d26\u672c</strong>\uff1a\u7d22\u5f15\u662f\u5355\u4e2a KV \u6587\u6863 <code>ix1.{store}</code>\uff0c\u6512\u6279\u843d\u76d8\uff08\u226516 \u6761\u6216 \u226525 \u79d2\uff0c<code>?sync=1</code> \u5f3a\u5236\uff09\u3002</li><li>\u540c\u4e00 isolate \u5185\u521a\u5199\u7684\u952e\u4f1a\u5185\u5b58\u5408\u5e76\uff0c<strong>\u8de8 isolate \u7684\u540e\u5199\u4f1a\u8986\u76d6\u524d\u5199 \u2192 \u5217\u8868\u53ef\u80fd\u5c11\u62a5</strong>\uff1b</li><li>\u771f\u503c\u6c38\u8fdc\u4ee5 <code>v1.*</code> \u4e3a\u51c6\uff0c\u7cbe\u786e\u679a\u4e3e/\u5bf9\u8d26\u53ea\u80fd\u9760\u63a7\u5236\u9762 OpenAPI <code>ListKvs</code>\uff08\u89c1 <code>tools/janitor.mjs</code>\uff09\u3002</li><li><strong>\u6bcf\u8bf7\u6c42 KV \u8c03\u7528\u6709\u9884\u7b97</strong>\uff1a\u9ed8\u8ba4 8\uff08\u5e73\u53f0\u786c\u9650 10\uff09\u3002\u6240\u6709\u54cd\u5e94\u5934\u5e26 <code>x-kv-ops</code> \u544a\u8bc9\u4f60\u8fd9\u6b21\u70e7\u4e86\u51e0\u6b21\uff1b</li><li>\u8d85\u9884\u7b97 \u2192 <code>429 platform.kv_budget</code> + <code>Retry-After</code>\u3002\u6279\u91cf\u7aef\u70b9\u7684\u6761\u6570\u4e0a\u9650<strong>\u7531\u9884\u7b97\u63a8\u5bfc</strong>\uff0c\u89c1 <code>/meta</code>\u3002</li><li><strong>\u4e0d\u9759\u9ed8\u622a\u65ad</strong>\uff1a\u8d85\u8fc7\u786c\u4e0a\u9650\uff08batchPut 5 / batchGet 6 / batchDelete 7\uff09\u2192 <code>400 request.batch_over_budget</code>\uff0c</li><li><strong>0 \u6b21 KV\u30010 \u6761\u5199\u5165</strong>\uff1b\u9884\u7b97\u53ea\u591f\u4e00\u90e8\u5206 \u2192 \u8bfb/\u5220\u8fd4\u56de <code>206</code>/<code>207</code> + <code>truncated</code>\uff0c\u5199\u76f4\u63a5 <code>400</code>\uff0c\u7edd\u4e0d\"\u5199\u4e00\u534a\u518d\u70b8\"\u3002</li><li><strong>\u516c\u5171\u8bfb\u662f\u533f\u540d\u53ef\u8bbf\u95ee\u7684\u72ec\u7acb\u9762</strong>\uff1a<code>/v1/pub/{store}/{key}</code> \u4e0e\u77ed\u522b\u79f0 <code>/{store}/{key}</code> \u4e0d\u9700\u8981\u4ee4\u724c\uff0c</li><li>\u4f46\u5fc5\u987b\u5148\u663e\u5f0f\u5f00\u542f\uff1b\u54cd\u5e94\u5e26 CSP sandbox + <code>x-content-type-options: nosniff</code>\uff0c\u5371\u9669\u6269\u5c55\u540d\uff08html/svg/php\u2026\uff09</li><li>\u4e00\u5f8b\u964d\u7ea7\u4e3a <code>application/octet-stream</code>\uff0c\u907f\u514d\u540c\u57df XSS\u3002\u5f00/\u5173\u90fd\u662f<strong>\u6700\u7ec8\u4e00\u81f4</strong>\uff08\u5b9e\u6d4b\u4e0b\u7ebf\u4f20\u64ad\u53ef\u81f3 ~60s\uff0c</li><li>\u4e14 <code>s-maxage</code> \u8ba9\u65e7\u5185\u5bb9\u5728\u7f13\u5b58\u91cc\u6d3b\u5f97\u66f4\u4e45\uff09\u3002</li></ol><h2>\u9650\u5236\u4e0e\u914d\u989d\uff08\u514d\u8d39\u5957\u9910\u53e3\u5f84\uff0c2026-11-23 \u5b98\u65b9\u8ba1\u8d39\u8bf4\u660e\uff09</h2><table><thead><tr><th>\u9879</th><th>\u503c</th></tr></thead><tbody><tr><td>\u5355\u8bf7\u6c42 KV \u8c03\u7528</td><td>\u2264 10\uff08\u672c\u670d\u52a1\u9ed8\u8ba4\u9884\u7b97 8\uff0c\u7559\u7d22\u5f15\u5199\u56de\u4f59\u91cf\uff09</td></tr><tr><td>\u5355\u4e2a value</td><td>1.8 MB\uff08\u51fd\u6570\u4fa7\u4e0a\u9650\uff09</td></tr><tr><td>\u8bf7\u6c42\u4f53\u9ed8\u8ba4\u4e0a\u9650</td><td>256 KB\uff08<code>KV_BODY_MAX</code>\uff0c\u6700\u5927 1.8 MB\uff09\uff0c\u8d85\u9650 <code>413</code></td></tr><tr><td>\u7528\u6237 key</td><td>\u2264 240 \u5b57\u8282\uff08UTF-8\uff09\uff1b\u7269\u7406\u952e = `v1.{store}.{k</td><td>e}.{tok}` \u2264 512 \u5b57\u8282</td></tr><tr><td>\u5355 namespace \u5bb9\u91cf / \u6570\u91cf</td><td>1024 MB / \u514d\u8d39\u7248 1 \u4e2a</td></tr><tr><td>\u6bcf\u6708\u989d\u5ea6</td><td>100 Credits\uff0c<strong>\u7528\u5c3d\u5373\u505c\u670d\u3001\u4e0d\u81ea\u52a8\u8f6c\u6309\u91cf</strong>\uff08\u770b Credits \u4f59\u91cf\uff0c\u4e0d\u662f\u770b\u8d26\u5355\uff09</td></tr><tr><td>KV \u8bfb\u5199\u5355\u4ef7\u6bd4</td><td>\u5199\u7ea6\u4e3a\u8bfb\u7684 9 \u500d\uff080.7 vs 6.5 \u5143/\u767e\u4e07\u6b21\uff0cCredits 3.5 vs 32.5\uff09</td></tr></tbody></table><h2>\u6bcf\u7aef\u70b9 KV \u8c03\u7528\u6b21\u6570\uff08\u56de\u5f52\u5b9e\u6d4b\u503c\uff0c\u4e0d\u662f\u4f30\u7b97\uff09</h2><table><thead><tr><th>\u7aef\u70b9</th><th>\u6b21\u6570</th></tr></thead><tbody><tr><td><code>POST /v1/stores</code></td><td>0</td></tr><tr><td><code>PUT /v1/kv/{key}</code></td><td>1\uff08\u5e26 <code>ttl</code> \u6216 <code>X-KV-Meta</code> \u2192 2\uff09</td></tr><tr><td><code>GET /v1/kv/{key}</code></td><td>1\uff08<code>?full=1</code> \u2192 2\uff09</td></tr><tr><td><code>HEAD</code> / <code>DELETE /v1/kv/{key}</code></td><td>1</td></tr><tr><td><code>GET /v1/kv</code>\uff08\u5217\u8868\uff09</td><td>1\uff08<code>?sync=1</code> \u2192 3\uff09</td></tr><tr><td><code>POST /v1/kv:batchPut</code> \u00d7N</td><td>N + 2\uff08\u5e26 ttl/meta \u7684\u6761\u76ee\u5404 +1\uff09</td></tr><tr><td><code>POST /v1/kv:batchGet</code> \u00d7N</td><td>N</td></tr><tr><td><code>POST /v1/stores/me/public</code></td><td>1</td></tr><tr><td><code>DELETE /v1/stores/me</code></td><td>\u2264 6/\u8f6e\uff081 \u8bfb\u7d22\u5f15 + N \u5220 + \u22642 \u6536\u5c3e\uff09</td></tr><tr><td><code>GET /v1/pub/{store}/{key}</code></td><td>0\u20132\uff08\u547d\u4e2d\u8fb9\u7f18\u7f13\u5b58 = 0\uff09</td></tr></tbody></table><h2>\u600e\u4e48\u8bfb\u8fd9\u4efd\u6587\u6863</h2><p>\u672c\u6587\u4ef6\uff08<code>openapi.yaml</code>\uff09\u662f\u63a5\u53e3\u7684\u552f\u4e00\u6743\u5a01\u63cf\u8ff0\uff1a<code>paths</code> \u662f\u8def\u7531\uff0c<code>components.headers</code> \u662f\u54cd\u5e94\u5934\u8bed\u4e49\uff0c <code>components.responses.Error</code> \u662f\u5168\u5c40\u9519\u8bef\u4fe1\u5c01\uff0c\u5404\u7aef\u70b9\u7684 <code>x-kv-ops</code> / <code>x-kv-*</code> \u6ce8\u91ca\u89e3\u91ca\u4e86\u6210\u672c\u4e0e\u4e00\u81f4\u6027\u3002 \u8fd0\u7ef4\u90e8\u7f72\u6b65\u9aa4\uff08\u4e0d\u5728\u63a5\u53e3\u91cc\uff09\u89c1 git \u5386\u53f2\u4e2d\u7684 README \u4e0e <code>PLAN.md</code>\uff1b\u63a5\u53e3\u53d8\u66f4\u540e\u8dd1 <code>npm run check</code> \u5b88\u5951\u7ea6\u3002</p>\n<h2>\u9274\u6743\u4e0e\u4ee4\u724c</h2>\n<table><tr><th>\u65b9\u6848</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>storeToken</code></td><td>http/bearer</td><td><p><code>Authorization: Bearer kv1.&lt;kid&gt;.&lt;b64url(payload)&gt;.&lt;b64url(sig)&gt;</code></p><ul><li>payload = <code>store|caps|exp</code>\uff08exp=0 \u8868\u793a\u6c38\u4e0d\u8fc7\u671f\uff09</li><li>\u670d\u52a1\u7aef HMAC-SHA256 \u9a8c\u7b7e\uff0c<strong>\u4e0d\u67e5\u4efb\u4f55\u5b58\u50a8 \u2192 0 \u6b21 KV</strong></li><li>\u4e00\u6b21\u6027\u5728 <code>POST /v1/stores</code> \u7684\u54cd\u5e94\u91cc\u8fd4\u56de\uff0c\u670d\u52a1\u7aef\u4e0d\u7559\u767b\u8bb0 \u21d2 \u4e22\u4e86\u53ea\u80fd\u53e6\u5efa store</li><li>\u64a4\u9500\uff1a\u6362 <code>KV_SIGNING_SECRET</code>\uff08\u6574\u4ee3\u5931\u6548\uff09\u6216\u628a store id \u586b\u8fdb <code>KV_BLOCKED_STORES</code></li><li>\u8f6e\u6362\u671f\u53ef\u540c\u65f6\u63a5\u53d7\u65e7\u4ee4\u724c\uff1a<code>KV_SIGNING_SECRET_PREV</code>\uff08kid=2\uff09\u3001<code>KV_SIGNING_SECRET_2</code>\uff08kid=3\uff09</li></ul></td></tr><tr><td><code>adminToken</code></td><td>http/bearer</td><td><p><code>/debug/*</code> \u7528\u7684\u8fd0\u7ef4\u4ee4\u724c\uff0c\u53d6\u81ea\u51fd\u6570\u53d8\u91cf <code>KV_ADMIN_TOKEN</code>\uff08\u4e0e store \u4ee4\u724c\u8d70\u540c\u4e00\u4e2a <code>Authorization: Bearer</code> \u5934\uff0c\u4e8c\u8005\u4e0d\u53ef\u6df7\u7528\uff1astore \u4ee4\u724c\u8fc7 <code>/debug</code> \u4f1a 403 auth.scope_denied\uff09\u3002</p></td></tr><tr><td><code>storeTokenOrAnon</code></td><td>http/bearer</td><td><p>\u5f53\u51fd\u6570\u53d8\u91cf <code>KV_REQUIRE_AUTH=false</code> \u65f6\u6570\u636e\u9762\u5141\u8bb8\u533f\u540d\u8c03\u7528\uff0c\u6b64\u65f6\u6240\u6709\u952e\u843d\u5728 <code>KV_ANON_STORE</code> \uff08\u9ed8\u8ba4 <code>s_anon00</code>\uff09\u524d\u7f00\u4e0b\uff0c\u7b49\u4ef7\u4e8e\u4e0a\u6e38 AwesomeKV \u7684\"\u6574\u7ad9\u5355\u547d\u540d\u7a7a\u95f4\u3001\u65e0\u9274\u6743\"\u6a21\u5f0f\u3002</p></td></tr></table>\n<h2>\u7aef\u70b9\u603b\u89c8</h2>\n<h3>docs</h3><p><p>\u6587\u6863\u9875\u672c\u8eab\uff08/docs \u603b\u5165\u53e3\u3001/docs/api \u63a5\u53e3\u53c2\u8003\uff09\uff1b\u5185\u5bb9\u7531 openapi.yaml \u6784\u5efa\u671f\u6e32\u67d3\uff0c0 \u6b21 KV\u3002</p></p>\n<table><tr><th>\u65b9\u6cd5</th><th>\u8def\u5f84</th><th>\u8bf4\u660e</th><th>\u9274\u6743</th></tr>\n<tr><td><span class=\"m GET\">GET</span></td><td><code>/docs</code></td><td>\u5f00\u53d1\u6587\u6863\u603b\u5165\u53e3\uff08HTML\uff0c0 \u6b21 KV\uff09</td><td>\u533f\u540d\u53ef\u8bbf\u95ee</td></tr><tr><td><span class=\"m GET\">GET</span></td><td><code>/docs/api</code></td><td>API \u53c2\u8003\uff08HTML\uff0c\u5168\u90e8\u7aef\u70b9\uff0c0 \u6b21 KV\uff09</td><td>\u533f\u540d\u53ef\u8bbf\u95ee</td></tr>\n</table>\n<h3>discovery</h3><p><p>\u533f\u540d\u53ef\u8bfb\u7684\u81ea\u68c0\u7aef\u70b9\uff08<code>/</code>\u3001<code>/healthz</code>\u3001<code>/meta</code>\uff09\u3002\u4e0a\u7ebf\u540e\u5148\u8dd1 <code>/meta</code> \u786e\u8ba4\u751f\u6548\u7684\u662f\u54ea\u4e00\u7248\u3002</p></p>\n<table><tr><th>\u65b9\u6cd5</th><th>\u8def\u5f84</th><th>\u8bf4\u660e</th><th>\u9274\u6743</th></tr>\n<tr><td><span class=\"m GET\">GET</span></td><td><code>/</code></td><td>\u63a5\u53e3\u81ea\u8ff0\u4e0e\u5feb\u901f\u4e0a\u624b</td><td>\u533f\u540d\u53ef\u8bbf\u95ee</td></tr><tr><td><span class=\"m GET\">GET</span></td><td><code>/healthz</code></td><td>\u63a2\u6d3b\u4e0e\u751f\u6548\u914d\u7f6e</td><td>\u533f\u540d\u53ef\u8bbf\u95ee</td></tr><tr><td><span class=\"m GET\">GET</span></td><td><code>/meta</code></td><td>\u8fd0\u884c\u65f6\u5951\u7ea6\u5feb\u7167\uff08\u9650\u989d\u3001TTL \u80fd\u529b\u3001\u8fb9\u7f18\u7f13\u5b58\uff09</td><td>\u533f\u540d\u53ef\u8bbf\u95ee</td></tr>\n</table>\n<h3>stores</h3><p><p>store \u751f\u547d\u5468\u671f\uff1a\u7b7e\u53d1\u4ee4\u724c\u3001\u89e3\u6790\u4ee4\u724c\u3001\u5f00\u5173\u516c\u5171\u8bfb\u3001\u5206\u6279\u6e05\u7a7a\u3002\u4ee4\u724c\u81ea\u7b7e\uff0c\u5efa\u53f7 0 \u6b21 KV\u3002</p></p>\n<table><tr><th>\u65b9\u6cd5</th><th>\u8def\u5f84</th><th>\u8bf4\u660e</th><th>\u9274\u6743</th></tr>\n<tr><td><span class=\"m POST\">POST</span></td><td><code>/v1/stores</code></td><td>\u81ea\u7b7e\u4e00\u679a store \u4ee4\u724c</td><td>\u533f\u540d\u53ef\u8bbf\u95ee</td></tr><tr><td><span class=\"m GET\">GET</span></td><td><code>/v1/stores/me</code></td><td>\u89e3\u6790\u4ee4\u724c\uff080 \u6b21 KV\uff09</td><td>storeToken / storeTokenOrAnon</td></tr><tr><td><span class=\"m DELETE\">DELETE</span></td><td><code>/v1/stores/me</code></td><td>\u5206\u6279\u6e05\u7a7a\u672c store\uff08**\u9700\u8981 w \u6216 a**\uff09</td><td>storeToken</td></tr><tr><td><span class=\"m POST\">POST</span></td><td><code>/v1/stores/me/public</code></td><td>\u5f00 / \u5173\u516c\u5171\u8bfb\uff08\u9700\u8981 p\uff09</td><td>storeToken</td></tr>\n</table>\n<h3>objects</h3><p><p>\u5355\u952e\u8bfb\u5199\u5220\uff08\u6570\u636e\u9762\uff09\u3002\u9ed8\u8ba4\u8981\u6c42 Bearer \u4ee4\u724c\uff1b<code>r</code>/<code>w</code> \u5206\u6743\u3002</p></p>\n<table><tr><th>\u65b9\u6cd5</th><th>\u8def\u5f84</th><th>\u8bf4\u660e</th><th>\u9274\u6743</th></tr>\n<tr><td><span class=\"m GET\">GET</span></td><td><code>/v1/kv</code></td><td>\u5217\u51fa\u952e\uff081 \u6b21 KV\uff1b**\u9700\u8981 r**\uff09</td><td>storeToken / storeTokenOrAnon</td></tr><tr><td><span class=\"m GET\">GET</span></td><td><code>/v1/kv/{key}</code></td><td>\u8bfb\u503c\uff081 \u6b21 KV\uff1b**\u9700\u8981 r**\uff09</td><td>storeToken / storeTokenOrAnon</td></tr><tr><td><span class=\"m PUT\">PUT</span></td><td><code>/v1/kv/{key}</code></td><td>\u5199\u503c\uff081 \u6b21 KV\uff1b**\u9700\u8981 w**\uff09</td><td>storeToken / storeTokenOrAnon</td></tr><tr><td><span class=\"m POST\">POST</span></td><td><code>/v1/kv/{key}</code></td><td>\u540c PUT\uff08REST \u517c\u5bb9\u522b\u540d\uff0cAwesomeKV \u8bed\u4e49\uff09</td><td>storeToken / storeTokenOrAnon</td></tr><tr><td><span class=\"m DELETE\">DELETE</span></td><td><code>/v1/kv/{key}</code></td><td>\u5220\u503c\uff081 \u6b21 KV\uff1b**\u9700\u8981 w**\uff09</td><td>storeToken / storeTokenOrAnon</td></tr><tr><td><span class=\"m HEAD\">HEAD</span></td><td><code>/v1/kv/{key}</code></td><td>\u53ea HEAD\uff081 \u6b21 KV\uff1b\u9700\u8981 r\uff09</td><td>storeToken / storeTokenOrAnon</td></tr>\n</table>\n<h3>batches</h3><p><p>\u6279\u91cf\u7aef\u70b9\u3002\u6761\u6570\u4e0a\u9650\u7531\u6bcf\u8bf7\u6c42 KV \u9884\u7b97\u63a8\u5bfc\uff0c\u8d85\u9650\u4e00\u5f8b\u663e\u5f0f\u62a5\u9519\uff0c\u7edd\u4e0d\u9759\u9ed8\u4e22\u6761\u76ee\u3002</p></p>\n<table><tr><th>\u65b9\u6cd5</th><th>\u8def\u5f84</th><th>\u8bf4\u660e</th><th>\u9274\u6743</th></tr>\n<tr><td><span class=\"m POST\">POST</span></td><td><code>/v1/kv:batchGet</code></td><td>\u6279\u91cf\u8bfb\uff08\u6bcf\u6761 1 \u6b21 KV\uff1b**\u9700\u8981 r**\uff09</td><td>storeToken / storeTokenOrAnon</td></tr><tr><td><span class=\"m POST\">POST</span></td><td><code>/v1/kv:batchPut</code></td><td>\u6279\u91cf\u5199\uff08**\u9700\u8981 w**\uff1b\u6761\u6570\u7531\u9884\u7b97\u63a8\u5bfc\uff09</td><td>storeToken</td></tr><tr><td><span class=\"m POST\">POST</span></td><td><code>/v1/kv:batchDelete</code></td><td>\u6279\u91cf\u5220\uff08**\u9700\u8981 w**\uff09</td><td>storeToken</td></tr>\n</table>\n<h3>public</h3><p><p>\u516c\u5171\u53ea\u8bfb\u9762\uff08\u533f\u540d\uff09\u3002\u9700\u8981\u5148\u6709\u5e26 <code>p</code> \u7684\u4ee4\u724c\u663e\u5f0f\u5f00\u542f\uff1b\u4e0b\u7ebf\u662f\u6700\u7ec8\u4e00\u81f4\u800c\u975e\u77ac\u65f6\u3002</p></p>\n<table><tr><th>\u65b9\u6cd5</th><th>\u8def\u5f84</th><th>\u8bf4\u660e</th><th>\u9274\u6743</th></tr>\n<tr><td><span class=\"m GET\">GET</span></td><td><code>/v1/pub/{store}/{key}</code></td><td>\u516c\u5171\u8bfb\uff080\u20132 \u6b21 KV\uff0c\u547d\u4e2d\u8fb9\u7f18\u7f13\u5b58\u4e3a 0\uff09</td><td>\u533f\u540d\u53ef\u8bbf\u95ee</td></tr><tr><td><span class=\"m GET\">GET</span></td><td><code>/{store}/{key}</code></td><td>\u516c\u5171\u8bfb\u77ed\u522b\u79f0\uff08\u7b49\u4ef7\u4e8e /v1/pub/{store}/{key}\uff09</td><td>\u533f\u540d\u53ef\u8bbf\u95ee</td></tr>\n</table>\n<h3>admin</h3><p><p>\u8fd0\u7ef4\u63a2\u9488\uff08<code>KV_ADMIN_TOKEN</code>\uff09\u3002\u7528\u4e8e\u6392\u67e5\u771f\u5b9e\u5ba2\u6237\u7aef IP\u3001\u9a8c\u8bc1 namespace \u4e0e TTL\u3002</p></p>\n<table><tr><th>\u65b9\u6cd5</th><th>\u8def\u5f84</th><th>\u8bf4\u660e</th><th>\u9274\u6743</th></tr>\n<tr><td><span class=\"m GET\">GET</span></td><td><code>/debug/echo</code></td><td>\u56de\u663e\u8bf7\u6c42\u5934\uff08KV_ADMIN_TOKEN\uff09</td><td>adminToken</td></tr><tr><td><span class=\"m GET\">GET</span></td><td><code>/debug/kv</code></td><td>TTL / namespace \u771f\u673a\u63a2\u9488\uff08KV_ADMIN_TOKEN\uff09</td><td>adminToken</td></tr>\n</table></div>\n<footer>\u672c\u9875\u7531 openapi.yaml \u5728\u6784\u5efa\u671f\u6e32\u67d3\uff08\u6e90\u6587\u4ef6 sha256 \u524d 12 \u4f4d = 29df26c02bc5\uff09\uff0c\u968f\u51fd\u6570\u4e00\u8d77\u53d1\u5e03\uff1b\u63a5\u53e3\u53d8\u66f4\u5fc5\u987b\u5148\u6539 openapi.yaml\uff0c\u4e0d\u63a5\u53d7\u7b2c\u4e8c\u4efd\u624b\u6284\u6587\u6863\u3002</footer>\n</body></html>";
const DOCS_API = "<!DOCTYPE html><html lang=\"zh-Hans\"><head><meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\n<title>API \u53c2\u8003 \u00b7 kvcache-esa \u2014 KV over HTTP\uff08\u963f\u91cc\u4e91 ESA \u8fb9\u7f18\u51fd\u6570 + Edge KV\uff09</title>\n<meta name=\"description\" content=\"AwesomeKV \u8bed\u4e49\u7684\u952e\u503c\u5b58\u50a8 HTTP \u63a5\u53e3\uff1b\u503c\u539f\u6837\u5b58\u3001\u6309 key \u6269\u5c55\u540d\u7ed9 Content-Type\u3001\u81ea\u7b7e\u4ee4\u724c\u9274\u6743\">\n<style>\n:root{--bd:#e5e7eb;--mu:#6b7280;--ac:#2563eb;--sf:#f6f8fa;--hd:#111827}\n*{box-sizing:border-box}html{scroll-behavior:smooth}\nbody{margin:0;font:15px/1.65 -apple-system,BlinkMacSystemFont,\"Segoe UI\",Roboto,\"Helvetica Neue\",\"PingFang SC\",\"Microsoft YaHei\",Arial,sans-serif;color:#1f2328;background:#fff}\na{color:var(--ac);text-decoration:none}a:hover{text-decoration:underline}\n.top{position:sticky;top:0;z-index:9;background:#fff;border-bottom:1px solid var(--bd);padding:12px 22px;display:flex;gap:16px;align-items:center;flex-wrap:wrap}\n.top b{font-size:15px}.top .v{color:var(--mu);font-size:12px}\n.top nav{margin-left:auto;font-size:13.5px}.top nav a{margin-left:16px}.top nav a.on{font-weight:700;text-decoration:underline}\n.wrap{max-width:1200px;margin:0 auto;padding:26px 22px 60px}\n.cols{display:grid;grid-template-columns:270px minmax(0,1fr);gap:34px}\naside{position:sticky;top:66px;align-self:start;max-height:calc(100vh - 90px);overflow:auto;font-size:13px;border-left:1px solid var(--bd);padding-left:14px}\naside h4{font-size:11px;letter-spacing:.07em;text-transform:uppercase;color:var(--mu);margin:15px 0 5px}\naside a{display:block;padding:2px 0;color:#374151}\nh1{font-size:25px;margin:0 0 8px}h2{font-size:21px;margin:34px 0 10px;padding-top:16px;border-top:1px solid var(--bd)}\nh3{font-size:16.5px;margin:24px 0 8px}h4{font-size:14px;margin:18px 0 6px}\np{margin:0 0 12px}ul,ol{margin:0 0 14px;padding-left:22px}li{margin:4px 0}\ncode{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.8px;background:var(--sf);border:1px solid var(--bd);border-radius:5px;padding:1px 5px}\npre{background:#0d1117;color:#e6edf3;padding:13px 15px;border-radius:9px;overflow:auto;font-size:12.8px;line-height:1.6}\npre code{background:none;border:0;color:inherit;padding:0}\ntable{border-collapse:collapse;width:100%;margin:6px 0 16px;font-size:13.4px}\nth,td{border-bottom:1px solid var(--bd);padding:8px 10px;text-align:left;vertical-align:top}\nth{background:var(--sf);font-size:11.5px;text-transform:uppercase;letter-spacing:.05em;color:#4b5563}\n.m{display:inline-block;font:700 11px/1 ui-monospace,Menlo,monospace;padding:4px 7px;border-radius:5px;color:#fff;letter-spacing:.04em}\n.GET{background:#1d6fd1}.PUT{background:#1a7f37}.POST{background:#7c4ddb}.DELETE{background:#cb2434}.HEAD{background:#6b7280}.PATCH{background:#b26a00}\narticle{border:1px solid var(--bd);border-radius:11px;margin:0 0 22px;overflow:hidden;background:#fff}\n.ah{display:flex;gap:10px;align-items:center;padding:13px 16px;background:#fbfcfd;border-bottom:1px solid var(--bd);flex-wrap:wrap}\n.ah .p{font:600 14px ui-monospace,Menlo,monospace}\n.ah .s{color:var(--mu);font-size:13px}\n.ab{padding:14px 16px}\n.kv{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:6px 18px;font-size:13px;margin:0 0 12px}\n.kv b{color:var(--mu);font-weight:600;display:block;font-size:11px;text-transform:uppercase;letter-spacing:.05em}\n.pill{display:inline-block;font:600 11.5px ui-monospace,Menlo,monospace;padding:2px 8px;border-radius:20px;border:1px solid var(--bd);background:var(--sf)}\n.s2{color:#1a7f37;border-color:#bfe8cd;background:#f2fbf5}.s3{color:#8a5a00;border-color:#f0dcb4;background:#fff9ec}\n.s4{color:#b42318;border-color:#f5cfc9;background:#fff5f4}.s5{color:#5b21b6;border-color:#ddd3f7;background:#f8f5ff}\n.req{color:#cb2434;font-size:11px}.loc{color:var(--mu);font-size:11.5px}\n.note{border-left:3px solid var(--ac);background:#f5f8ff;padding:10px 14px;border-radius:0 8px 8px 0;margin:0 0 16px;font-size:13.6px}\nfooter{border-top:1px solid var(--bd);color:var(--mu);font-size:12.5px;padding:20px 22px;text-align:center}\n@media(max-width:940px){.cols{grid-template-columns:1fr}aside{position:static;max-height:none;border-left:0;padding-left:0}}</style></head><body>\n<div class=\"top\"><b>kvcache-esa \u2014 KV over HTTP\uff08\u963f\u91cc\u4e91 ESA \u8fb9\u7f18\u51fd\u6570 + Edge KV\uff09</b>\n<span class=\"v\">v0.1.1 \u00b7 OpenAPI 3.1.0 \u00b7 \u6784\u5efa <code>29df26c02bc5</code></span>\n<nav><a href=\"/docs\">\u5f00\u53d1\u6587\u6863</a><a href=\"/docs/api\" class=\"on\">API \u53c2\u8003</a><a href=\"https://kvcache.731001.xyz/meta\">\u8fd0\u884c\u65f6\u5951\u7ea6</a><a href=\"https://kvcache.731001.xyz/healthz\">\u63a2\u6d3b</a></nav></div>\n<div class=\"wrap\"><div><div class=\"cols\"><aside><h4>docs</h4><a href=\"#get-docs\"><span class=\"m GET\" style=\"padding:2px 5px;font-size:10px\">GET</span> /docs</a><a href=\"#get-docs-api\"><span class=\"m GET\" style=\"padding:2px 5px;font-size:10px\">GET</span> /docs/api</a><h4>discovery</h4><a href=\"#get-root\"><span class=\"m GET\" style=\"padding:2px 5px;font-size:10px\">GET</span> root</a><a href=\"#get-healthz\"><span class=\"m GET\" style=\"padding:2px 5px;font-size:10px\">GET</span> /healthz</a><a href=\"#get-meta\"><span class=\"m GET\" style=\"padding:2px 5px;font-size:10px\">GET</span> /meta</a><h4>stores</h4><a href=\"#post-v1-stores\"><span class=\"m POST\" style=\"padding:2px 5px;font-size:10px\">POST</span> /v1/stores</a><a href=\"#get-v1-stores-me\"><span class=\"m GET\" style=\"padding:2px 5px;font-size:10px\">GET</span> /v1/stores/me</a><a href=\"#delete-v1-stores-me\"><span class=\"m DELETE\" style=\"padding:2px 5px;font-size:10px\">DELETE</span> /v1/stores/me</a><a href=\"#post-v1-stores-me-public\"><span class=\"m POST\" style=\"padding:2px 5px;font-size:10px\">POST</span> /v1/stores/me/public</a><h4>objects</h4><a href=\"#get-v1-kv\"><span class=\"m GET\" style=\"padding:2px 5px;font-size:10px\">GET</span> /v1/kv</a><a href=\"#get-v1-kv-key\"><span class=\"m GET\" style=\"padding:2px 5px;font-size:10px\">GET</span> /v1/kv/{key}</a><a href=\"#put-v1-kv-key\"><span class=\"m PUT\" style=\"padding:2px 5px;font-size:10px\">PUT</span> /v1/kv/{key}</a><a href=\"#post-v1-kv-key\"><span class=\"m POST\" style=\"padding:2px 5px;font-size:10px\">POST</span> /v1/kv/{key}</a><a href=\"#delete-v1-kv-key\"><span class=\"m DELETE\" style=\"padding:2px 5px;font-size:10px\">DELETE</span> /v1/kv/{key}</a><a href=\"#head-v1-kv-key\"><span class=\"m HEAD\" style=\"padding:2px 5px;font-size:10px\">HEAD</span> /v1/kv/{key}</a><h4>batches</h4><a href=\"#post-v1-kv-batchGet\"><span class=\"m POST\" style=\"padding:2px 5px;font-size:10px\">POST</span> /v1/kv:batchGet</a><a href=\"#post-v1-kv-batchPut\"><span class=\"m POST\" style=\"padding:2px 5px;font-size:10px\">POST</span> /v1/kv:batchPut</a><a href=\"#post-v1-kv-batchDelete\"><span class=\"m POST\" style=\"padding:2px 5px;font-size:10px\">POST</span> /v1/kv:batchDelete</a><h4>public</h4><a href=\"#get-v1-pub-store-key\"><span class=\"m GET\" style=\"padding:2px 5px;font-size:10px\">GET</span> /v1/pub/{store}/{key}</a><a href=\"#get--store-key\"><span class=\"m GET\" style=\"padding:2px 5px;font-size:10px\">GET</span> /{store}/{key}\uff08\u77ed\u522b\u540d\uff09</a><h4>admin</h4><a href=\"#get-debug-echo\"><span class=\"m GET\" style=\"padding:2px 5px;font-size:10px\">GET</span> /debug/echo</a><a href=\"#get-debug-kv\"><span class=\"m GET\" style=\"padding:2px 5px;font-size:10px\">GET</span> /debug/kv</a></aside><div>\n<h1>API \u53c2\u8003</h1>\n<p class=\"note\">\u5171 22 \u4e2a\u7aef\u70b9\uff0c\u5185\u5bb9\u9010\u6761\u6765\u81ea openapi.yaml\uff1b\u7ebf\u4e0a\u751f\u6548\u503c\u8bf7\u7528 <a href=\"https://kvcache.731001.xyz/meta\">GET /meta</a> \u5bf9\u8d26\uff08\u9650\u989d\u3001TTL \u80fd\u529b\u3001\u8fb9\u7f18\u7f13\u5b58\u90fd\u7531\u5b83\u5e7f\u64ad\uff09\u3002</p>\n<article id=\"get-docs\">\n<div class=\"ah\"><span class=\"m GET\">GET</span><span class=\"p\">/docs</span><span class=\"s\">\u5f00\u53d1\u6587\u6863\u603b\u5165\u53e3\uff08HTML\uff0c0 \u6b21 KV\uff09</span></div>\n<div class=\"ab\">\n<p>\u7531\u4ed3\u5e93 <code>openapi.yaml</code> \u5728\u6784\u5efa\u671f\u6e32\u67d3\u751f\u6210\uff0c\u968f\u51fd\u6570\u4e00\u8d77\u53d1\u5e03 \u2014\u2014 \u6240\u4ee5<strong>\u63a5\u53e3\u6539\u4e86\uff0c\u6587\u6863\u4e0d\u53ef\u80fd\u5fd8\u4e86\u6539</strong>\u3002 \u65e0\u9274\u6743\u3001\u4e0d\u8bfb KV\u3001\u5e26 CSP\uff08\u53ea\u5141\u8bb8\u5185\u8054\u6837\u5f0f\uff0c\u9875\u9762\u91cc\u6ca1\u6709 script\uff09\u3001<code>x-spec-hash</code> \u6307\u660e\u5951\u7ea6\u7248\u672c\u3002 \u5185\u5bb9\u5305\u542b\uff1aBase URL\u3001\u9274\u6743\u4e0e caps\u3001\u516d\u4e2a\u5fc5\u987b\u77e5\u9053\u7684\u5951\u7ea6\u8981\u70b9\u3001\u9650\u989d\u4e0e\u914d\u989d\u3001\u6bcf\u7aef\u70b9 KV \u8c03\u7528\u6b21\u6570\u3001\u7aef\u70b9\u603b\u89c8\u3002</p>\n<div class=\"kv\"><div><b>operationId</b><code>docsHome</code></div><div><b>\u5206\u7ec4</b>docs</div><div><b>\u9274\u6743</b>\u533f\u540d\u53ef\u8bbf\u95ee</div></div>\n\n\n<h4>\u54cd\u5e94</h4><table><tr><th>\u7801 \u00b7 \u8bf4\u660e</th></tr><tr><td><span class=\"pill s2\">200</span></td><td><p>HTML \u9875\u9762</p><div class=\"loc\">\u54cd\u5e94\u5934\uff1a<code>X-Spec-Hash</code> <code>X-Docs-Source</code> <code>Cache-Control</code> <code>Content-Security-Policy</code></div></td></tr><tr><td><span class=\"pill s4\">405</span></td><td></td></tr></table>\n<h4>\u8c03\u7528\u8303\u4f8b</h4><pre><code>curl -s https://kvcache.731001.xyz/docs</code></pre>\n</div></article>\n<article id=\"get-docs-api\">\n<div class=\"ah\"><span class=\"m GET\">GET</span><span class=\"p\">/docs/api</span><span class=\"s\">API \u53c2\u8003\uff08HTML\uff0c\u5168\u90e8\u7aef\u70b9\uff0c0 \u6b21 KV\uff09</span></div>\n<div class=\"ab\">\n<p>\u9010\u7aef\u70b9\u5217\u51fa\uff1a\u65b9\u6cd5\u3001\u8def\u5f84\u3001summary\u3001description\u3001\u53c2\u6570\u8868\uff08\u542b\u4f4d\u7f6e\u4e0e\u5fc5\u586b\uff09\u3001\u8bf7\u6c42\u4f53\u7ed3\u6784\u3001 \u5168\u90e8\u54cd\u5e94\u7801\u4e0e\u7ed3\u6784\u3001\u9274\u6743\u8981\u6c42\u3001curl \u8303\u4f8b\u3002\u5de6\u4fa7\u4e3a\u6309 tag \u5206\u7ec4\u7684\u951a\u70b9\u5bfc\u822a\u3002 \u540c\u6837\u662f\u6784\u5efa\u671f\u6e32\u67d3\uff0c\u65e0\u9274\u6743\u3001\u4e0d\u8bfb KV\u3002</p>\n<div class=\"kv\"><div><b>operationId</b><code>docsApi</code></div><div><b>\u5206\u7ec4</b>docs</div><div><b>\u9274\u6743</b>\u533f\u540d\u53ef\u8bbf\u95ee</div></div>\n\n\n<h4>\u54cd\u5e94</h4><table><tr><th>\u7801 \u00b7 \u8bf4\u660e</th></tr><tr><td><span class=\"pill s2\">200</span></td><td><p>HTML \u9875\u9762</p><div class=\"loc\">\u54cd\u5e94\u5934\uff1a<code>X-Spec-Hash</code> <code>X-Docs-Source</code> <code>Cache-Control</code> <code>Content-Security-Policy</code></div></td></tr><tr><td><span class=\"pill s4\">405</span></td><td></td></tr></table>\n<h4>\u8c03\u7528\u8303\u4f8b</h4><pre><code>curl -s https://kvcache.731001.xyz/docs/api</code></pre>\n</div></article>\n<article id=\"get-root\">\n<div class=\"ah\"><span class=\"m GET\">GET</span><span class=\"p\">/</span><span class=\"s\">\u63a5\u53e3\u81ea\u8ff0\u4e0e\u5feb\u901f\u4e0a\u624b</span></div>\n<div class=\"ab\">\n<p>0 \u6b21 KV\u3002\u7ed9\u4eba\u7c7b/\u811a\u672c\u770b\u7684\u843d\u5730\u9875\uff0c\u542b\u6bcf\u4e2a\u7aef\u70b9\u7684 curl \u6a21\u677f\u4e0e\u5957\u9910\u6ce8\u610f\u4e8b\u9879\u3002</p>\n<div class=\"kv\"><div><b>operationId</b><code>getLanding</code></div><div><b>\u5206\u7ec4</b>discovery</div><div><b>\u9274\u6743</b>\u533f\u540d\u53ef\u8bbf\u95ee</div></div>\n\n\n<h4>\u54cd\u5e94</h4><table><tr><th>\u7801 \u00b7 \u8bf4\u660e</th></tr><tr><td><span class=\"pill s2\">200</span></td><td><p>\u7528\u6cd5\u6458\u8981</p><details><summary>\u7ed3\u6784 <code>object</code></summary><table><tr><th>\u5b57\u6bb5</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>name</code></td><td><code>string</code></td><td></td></tr><tr><td><code>basedir</code></td><td><code>string</code></td><td></td></tr><tr><td><code>upstream</code></td><td><code>string</code></td><td></td></tr><tr><td><code>quickstart</code></td><td><code>array</code></td><td></td></tr><tr><td><code>semantics</code></td><td><code>object</code></td><td></td></tr><tr><td><code>freePlanNotes</code></td><td><code>array</code></td><td></td></tr></table></details></td></tr></table>\n<h4>\u8c03\u7528\u8303\u4f8b</h4><pre><code>curl -s https://kvcache.731001.xyz/</code></pre>\n</div></article>\n<article id=\"get-healthz\">\n<div class=\"ah\"><span class=\"m GET\">GET</span><span class=\"p\">/healthz</span><span class=\"s\">\u63a2\u6d3b\u4e0e\u751f\u6548\u914d\u7f6e</span></div>\n<div class=\"ab\">\n<p>0 \u6b21 KV\uff0c\u53ea\u8bfb\u5185\u5b58\u6001\u914d\u7f6e\u3002\u53d1\u5e03\u540e\u7528\u5b83\u786e\u8ba4 <code>budget</code> / <code>edgeCache</code> \u662f\u5426\u4e3a\u9884\u671f\u503c\u3002 \u6ce8\u610f\uff1a\u8fd9\u91cc\u8fd4\u56de\u7684\u662f<strong>\u5f53\u524d\u547d\u4e2d\u7684\u90a3\u4e2a isolate</strong> \u7684\u914d\u7f6e\uff1b\u7070\u5ea6\u671f\u4e0d\u540c POP \u53ef\u80fd\u8fd4\u56de\u4e0d\u540c\u7248\u672c\u3002</p>\n<div class=\"kv\"><div><b>operationId</b><code>healthz</code></div><div><b>\u5206\u7ec4</b>discovery</div><div><b>\u9274\u6743</b>\u533f\u540d\u53ef\u8bbf\u95ee</div></div>\n\n\n<h4>\u54cd\u5e94</h4><table><tr><th>\u7801 \u00b7 \u8bf4\u660e</th></tr><tr><td><span class=\"pill s2\">200</span></td><td><p>\u5b58\u6d3b</p><div class=\"loc\">\u54cd\u5e94\u5934\uff1a<code>X-Kv-Ops</code> <code>X-Request-Id</code></div><details><summary>\u7ed3\u6784 <code>object</code></summary><table><tr><th>\u5b57\u6bb5</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>ok</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td></td></tr><tr><td><code>namespace</code> <span class=\"req\">required</span></td><td><code>string</code></td><td></td></tr><tr><td><code>budget</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td><p>\u672c\u51fd\u6570\u5b9e\u4f8b\u751f\u6548\u7684\u6bcf\u8bf7\u6c42 KV \u9884\u7b97</p></td></tr><tr><td><code>edgeCache</code> <span class=\"req\">required</span></td><td><code>boolean</code></td><td><p>\u8fd0\u884c\u65f6\u662f\u5426\u63d0\u4f9b\u5185\u7f6e Cache API\uff08\u51b3\u5b9a\u516c\u5171\u8bfb\u80fd\u5426 0 \u6b21 KV\uff09</p></td></tr><tr><td><code>consistency</code></td><td><code>string</code></td><td></td></tr><tr><td><code>propagationSecondsMax</code></td><td><code>integer</code></td><td></td></tr></table></details></td></tr></table>\n<h4>\u8c03\u7528\u8303\u4f8b</h4><pre><code>curl -s https://kvcache.731001.xyz/healthz</code></pre>\n</div></article>\n<article id=\"get-meta\">\n<div class=\"ah\"><span class=\"m GET\">GET</span><span class=\"p\">/meta</span><span class=\"s\">\u8fd0\u884c\u65f6\u5951\u7ea6\u5feb\u7167\uff08\u9650\u989d\u3001TTL \u80fd\u529b\u3001\u8fb9\u7f18\u7f13\u5b58\uff09</span></div>\n<div class=\"ab\">\n<p>\u22641 \u6b21 KV\uff08\u8bfb <code>cfg.global</code> \u4f5c\u4e3a\u8fd0\u7ef4\u81ea\u8ff0\uff09\u3002<code>spec</code> + <code>ttlProbeOptions</code> + <code>ttlCapability</code> \u662f\u7248\u672c\u6307\u7eb9\u3002 <code>limits</code> \u662f<strong>\u63a8\u5bfc\u503c</strong>\uff0c\u4e0e\u771f\u5b9e\u53ef\u63d0\u4ea4\u91cf\u4e00\u81f4\uff08<code>npm run check</code> \u91cc\u6709\u65ad\u8a00\u5b88\u7740\u8fd9\u6761\uff09\u3002</p>\n<div class=\"kv\"><div><b>operationId</b><code>meta</code></div><div><b>\u5206\u7ec4</b>discovery</div><div><b>\u9274\u6743</b>\u533f\u540d\u53ef\u8bbf\u95ee</div></div>\n\n\n<h4>\u54cd\u5e94</h4><table><tr><th>\u7801 \u00b7 \u8bf4\u660e</th></tr><tr><td><span class=\"pill s2\">200</span></td><td><p>\u5951\u7ea6\u5feb\u7167</p><div class=\"loc\">\u54cd\u5e94\u5934\uff1a<code>X-Kv-Ops</code> <code>X-KvCache-Ms</code></div><details><summary>\u7ed3\u6784 <code>object</code></summary><table><tr><th>\u5b57\u6bb5</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>service</code> <span class=\"req\">required</span></td><td><code>string</code></td><td></td></tr><tr><td><code>spec</code> <span class=\"req\">required</span></td><td><code>string</code></td><td><p>\u5951\u7ea6\u65e5\u671f\u6233\uff0c\u5982 2026-12-26\uff1b\u7528\u4e8e\u7070\u5ea6\u671f\u786e\u8ba4 POP \u4e0a\u8dd1\u7684\u662f\u54ea\u4e00\u7248</p></td></tr><tr><td><code>namespace</code> <span class=\"req\">required</span></td><td><code>string</code></td><td><p>Edge KV namespace\uff08\u514d\u8d39\u7248\u6574\u8d26\u53f7\u53ea\u80fd\u6709 1 \u4e2a\uff09</p></td></tr><tr><td><code>consistency</code></td><td><code>string</code></td><td></td></tr><tr><td><code>propagationSecondsMax</code></td><td><code>integer</code></td><td></td></tr><tr><td><code>kvBudgetPerRequest</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td><p>\u4e0e /healthz.budget \u540c\u6e90\uff08cfg.kvBudget\uff09\uff0c\u4e0d\u662f\u4e24\u5904\u72ec\u7acb\u914d\u7f6e</p></td></tr><tr><td><code>nativeTtl</code> <span class=\"req\">required</span></td><td><code>boolean</code></td><td><p>false = \u8f6f\u8fc7\u671f\u4fe1\u5c01\uff08\u771f\u673a\u5b9a\u6848\u7684\u9ed8\u8ba4\u503c\uff09</p></td></tr><tr><td><code>ttlCapability</code> <span class=\"req\">required</span></td><td><code>object</code></td><td></td></tr><tr><td><code>ttlProbeOptions</code></td><td><code>array</code></td><td><p>\u5199\u4fa7\u5b9e\u9645\u4f20\u7ed9 EdgeKV.put \u7684\u8fc7\u671f\u53c2\u6570\u540d\uff08\u53d1\u5e03\u6307\u7eb9\u4e4b\u4e00\uff09</p></td></tr><tr><td><code>edgeCache</code> <span class=\"req\">required</span></td><td><code>object</code></td><td></td></tr><tr><td><code>limits</code> <span class=\"req\">required</span></td><td><code>object</code></td><td><p>\u9650\u989d<strong>\u7531\u914d\u7f6e\u63a8\u5bfc</strong>\uff0c\u4e0d\u662f\u5199\u6b7b\u5e38\u6570 \u2014\u2014 \u4e0e\u771f\u5b9e\u53ef\u63d0\u4ea4\u91cf\u4e00\u81f4\uff08\u6709\u56de\u5f52\u7528\u4f8b\u5b88\u7740\uff09</p></td></tr><tr><td><code>opsModel</code> <span class=\"req\">required</span></td><td><code>object</code></td><td></td></tr><tr><td><code>plan</code></td><td><code>string</code></td><td><p>\u4ee3\u7801\u515c\u5e95\u6587\u6848\uff08\u6765\u81ea KV \u7684 cfg.global\uff09\uff0c\u4e0d\u662f\u63a2\u6d4b\u7ed3\u679c \u2014\u2014 \u522b\u5f53\u8bc1\u636e</p></td></tr><tr><td><code>notice</code></td><td><code>string</code></td><td></td></tr></table></details></td></tr></table>\n<h4>\u8c03\u7528\u8303\u4f8b</h4><pre><code>curl -s https://kvcache.731001.xyz/meta</code></pre>\n</div></article>\n<article id=\"post-v1-stores\">\n<div class=\"ah\"><span class=\"m POST\">POST</span><span class=\"p\">/v1/stores</span><span class=\"s\">\u81ea\u7b7e\u4e00\u679a store \u4ee4\u724c</span></div>\n<div class=\"ab\">\n<p>0 \u6b21 KV\uff1a\u4ee4\u724c\u7531 <code>KV_SIGNING_SECRET</code> HMAC \u81ea\u7b7e\uff0c\u670d\u52a1\u7aef<strong>\u4e0d\u843d\u4efb\u4f55\u767b\u8bb0</strong>\uff0c \u56e0\u6b64\u6ca1\u6709\"\u5217\u51fa\u6211\u7684 store\"\u8fd9\u79cd\u63a5\u53e3 \u2014\u2014 \u54cd\u5e94\u91cc\u7684 <code>token</code> \u662f\u4e00\u6b21\u6027\u7684\uff0c\u7acb\u523b\u81ea\u884c\u4fdd\u5b58\u3002 \u5173\u6389\u81ea\u52a9\u5efa\u53f7\uff1a\u51fd\u6570\u53d8\u91cf <code>KV_SELF_SERVICE=false</code>\uff08\u8fd4\u56de <code>403 store.closed</code>\uff09\u3002</p>\n<div class=\"kv\"><div><b>operationId</b><code>createStore</code></div><div><b>\u5206\u7ec4</b>stores</div><div><b>\u9274\u6743</b>\u533f\u540d\u53ef\u8bbf\u95ee</div></div>\n\n<h4>\u8bf7\u6c42\u4f53</h4><table><tr><th>\u5b57\u6bb5</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>caps</code></td><td><code>string</code></td><td><p>\u53ea\u4fdd\u7559 r/w/p/a \u5b57\u7b26\uff1b\u7a7a\u5219 400</p></td></tr><tr><td><code>ttlDays</code></td><td><code>integer</code></td><td><p>0 = \u6c38\u4e0d\u8fc7\u671f</p></td></tr></table>\n<h4>\u54cd\u5e94</h4><table><tr><th>\u7801 \u00b7 \u8bf4\u660e</th></tr><tr><td><span class=\"pill s2\">201</span></td><td><p>\u5df2\u7b7e\u53d1</p><details><summary>\u7ed3\u6784 <code>object</code></summary><table><tr><th>\u5b57\u6bb5</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>store</code> <span class=\"req\">required</span></td><td><code>string</code></td><td></td></tr><tr><td><code>token</code> <span class=\"req\">required</span></td><td><code>string</code></td><td><p>\u4e00\u6b21\u6027\u8fd4\u56de\uff0c\u670d\u52a1\u7aef\u4e0d\u7559\u767b\u8bb0 \u2014\u2014 \u7acb\u5373\u81ea\u884c\u4fdd\u5b58</p></td></tr><tr><td><code>caps</code> <span class=\"req\">required</span></td><td><code>string</code></td><td><p>\u5b50\u96c6\uff0c\u5982 <code>rwp</code></p></td></tr><tr><td><code>expires</code></td><td><code>integer | null</code></td><td><p>null = \u6c38\u4e0d\u8fc7\u671f</p></td></tr><tr><td><code>baseUrl</code> <span class=\"req\">required</span></td><td><code>string</code></td><td></td></tr><tr><td><code>limits</code> <span class=\"req\">required</span></td><td><code>object</code></td><td></td></tr><tr><td><code>notice</code></td><td><code>string</code></td><td></td></tr></table></details></td></tr><tr><td><span class=\"pill s4\">400</span></td><td></td></tr><tr><td><span class=\"pill s4\">403</span></td><td></td></tr><tr><td><span class=\"pill s5\">500</span></td><td><p>config.secret_missing \u2014\u2014 \u670d\u52a1\u7aef\u6ca1\u914d KV_SIGNING_SECRET</p><details><summary>\u7ed3\u6784 <code>object</code></summary><table><tr><th>\u5b57\u6bb5</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>error</code> <span class=\"req\">required</span></td><td><code>object</code></td><td></td></tr></table></details></td></tr></table>\n<h4>\u8c03\u7528\u8303\u4f8b</h4><pre><code>curl -s https://kvcache.731001.xyz/v1/stores \\\n  -H \"content-type: application/json\" \\\n  -d {\"caps\":\"rwp\",\"ttlDays\":0}</code></pre>\n</div></article>\n<article id=\"get-v1-stores-me\">\n<div class=\"ah\"><span class=\"m GET\">GET</span><span class=\"p\">/v1/stores/me</span><span class=\"s\">\u89e3\u6790\u4ee4\u724c\uff080 \u6b21 KV\uff09</span></div>\n<div class=\"ab\">\n<p>\u7528\u6765\u786e\u8ba4\u4ee4\u724c\u5f52\u5c5e\u4e0e caps\uff0c\u4e0d\u53d1\u771f\u5b9e\u6570\u636e\u8bf7\u6c42\u3002</p>\n<div class=\"kv\"><div><b>operationId</b><code>whoami</code></div><div><b>\u5206\u7ec4</b>stores</div><div><b>\u9274\u6743</b>storeToken / storeTokenOrAnon</div></div>\n<h4>\u53c2\u6570</h4><table><tr><th>\u540d\u79f0</th><th>\u4f4d\u7f6e</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>confirm</code> <span class=\"req\">required</span></td><td><span class=\"loc\">query</span></td><td><code>string</code></td><td><p>\u6e05\u7a7a\u7aef\u70b9\u7684\u5b89\u5168\u9600\uff0c\u5fc5\u987b\u7b49\u4e8e <code>yes</code>\uff0c\u5426\u5219 <code>400 request.invalid</code>\u3002</p></td></tr></table>\n\n<h4>\u54cd\u5e94</h4><table><tr><th>\u7801 \u00b7 \u8bf4\u660e</th></tr><tr><td><span class=\"pill s2\">200</span></td><td><p>\u58f0\u660e\u5185\u5bb9</p><details><summary>\u7ed3\u6784 <code>object</code></summary><table><tr><th>\u5b57\u6bb5</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>store</code> <span class=\"req\">required</span></td><td><code>string</code></td><td></td></tr><tr><td><code>caps</code> <span class=\"req\">required</span></td><td><code>string</code></td><td></td></tr><tr><td><code>expires</code></td><td><code>integer | null</code></td><td></td></tr><tr><td><code>anon</code> <span class=\"req\">required</span></td><td><code>boolean</code></td><td><p>true = \u65e0\u9274\u6743\u6a21\u5f0f\u4e0b\u7684\u533f\u540d\u79df\u6237</p></td></tr><tr><td><code>namespace</code> <span class=\"req\">required</span></td><td><code>string</code></td><td></td></tr></table></details></td></tr><tr><td><span class=\"pill s4\">401</span></td><td></td></tr></table>\n<h4>\u8c03\u7528\u8303\u4f8b</h4><pre><code>curl -s https://kvcache.731001.xyz/v1/stores/me \\\n  -H \"Authorization: Bearer $KV_TOKEN\"</code></pre>\n</div></article>\n<article id=\"delete-v1-stores-me\">\n<div class=\"ah\"><span class=\"m DELETE\">DELETE</span><span class=\"p\">/v1/stores/me</span><span class=\"s\">\u5206\u6279\u6e05\u7a7a\u672c store\uff08**\u9700\u8981 w \u6216 a**\uff09</span></div>\n<div class=\"ab\">\n<p>\u514d\u8d39\u7248\u6ca1\u6709 cron\uff0c\u5220\u9664\u5fc5\u987b\u53ef\u91cd\u5165 \u2192 \u53cd\u590d\u8c03\u76f4\u5230 <code>remaining=0</code>\u3002 \u5fc5\u987b\u540c\u65f6\u5e26 <code>?confirm=yes</code> \u4e0e\u8bf7\u6c42\u5934 <code>x-kv-i-really-mean-it: yes</code>\uff08\u7f3a\u4e00 \u2192 400\uff09\u3002 \u6bcf\u8f6e\u9884\u7b97\uff1a1 \u6b21\u7d22\u5f15\u8bfb + N \u6b21\u5220 + \u22642 \u6b21\u6536\u5c3e\uff0c<code>N = floor((budget-3)/per)</code>\uff08\u9ed8\u8ba4 8 \u2192 5 \u6761/\u8f6e\uff1b<code>full=1</code> \u2192 2 \u6761/\u8f6e\uff09\u3002 \u2605 \u53ea\u8bfb\u4ee4\u724c\uff08<code>caps=r</code>\uff09<strong>\u6e05\u4e0d\u6389</strong>\uff1a<code>403 auth.scope_denied</code>\uff0c\u4e14\u5224\u5b9a\u53d1\u751f\u5728\u4efb\u4f55 KV \u8c03\u7528\u4e4b\u524d\u3002 \u26a0\ufe0f \"\u770b\u4e0d\u89c1\"\u4e0d\u7b49\u4e8e\"\u5df2\u6e05\u7a7a\"\uff1a\u7d22\u5f15\u8de8 POP \u6709\u4f20\u64ad\u5ef6\u8fdf\uff0c\u521a\u5199\u5b8c\u5c31 purge \u53ef\u80fd <code>attempted=0 remaining=0</code> \u800c\u503c\u952e\u4ecd\u5728\uff0c \u515c\u5e95\u4e00\u5f8b\u8d70\u63a7\u5236\u9762 <code>node tools/janitor.mjs gc</code>\u3002</p>\n<div class=\"kv\"><div><b>operationId</b><code>purgeStore</code></div><div><b>\u5206\u7ec4</b>stores</div><div><b>\u9274\u6743</b>storeToken</div></div>\n<h4>\u53c2\u6570</h4><table><tr><th>\u540d\u79f0</th><th>\u4f4d\u7f6e</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>confirm</code> <span class=\"req\">required</span></td><td><span class=\"loc\">query</span></td><td><code>string</code></td><td><p>\u6e05\u7a7a\u7aef\u70b9\u7684\u5b89\u5168\u9600\uff0c\u5fc5\u987b\u7b49\u4e8e <code>yes</code>\uff0c\u5426\u5219 <code>400 request.invalid</code>\u3002</p></td></tr><tr><td><code>full</code></td><td><span class=\"loc\">query</span></td><td><code>string</code></td><td><p>1 = \u540c\u65f6\u5220 m1 \u5143\u4fe1\u606f\u952e</p></td></tr><tr><td><code>x-kv-i-really-mean-it</code> <span class=\"req\">required</span></td><td><span class=\"loc\">header</span></td><td><code>string</code></td><td><p>\u6e05\u7a7a store \u7684\u7b2c\u4e8c\u9053\u4fdd\u9669\uff0c\u5fc5\u987b\u7b49\u4e8e <code>yes</code>\uff0c\u5426\u5219 <code>400 request.invalid</code>\u3002</p></td></tr></table>\n\n<h4>\u54cd\u5e94</h4><table><tr><th>\u7801 \u00b7 \u8bf4\u660e</th></tr><tr><td><span class=\"pill s2\">200</span></td><td><p>\u672c\u8f6e\u7ed3\u679c</p><div class=\"loc\">\u54cd\u5e94\u5934\uff1a<code>X-Kv-Ops</code></div><details><summary>\u7ed3\u6784 <code>object</code></summary><table><tr><th>\u5b57\u6bb5</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>removed</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td><p>\u672c\u8f6e\u6458\u8d26\u6761\u6570\uff08\u542b\"\u503c\u672c\u5c31\u4e0d\u5b58\u5728\"\u7684\u952e\u2014\u2014\u5b98\u65b9 delete \u5bf9\u4e0d\u5b58\u5728\u7684\u952e\u8fd4\u56de false\uff09</p></td></tr><tr><td><code>remaining</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td><p>\u5269\u4f59\u8bb0\u8d26 = inIndex + inPending</p></td></tr><tr><td><code>inIndex</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td></td></tr><tr><td><code>inPending</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td></td></tr><tr><td><code>attempted</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td><p>\u672c\u8f6e\u5c1d\u8bd5\u6761\u6570\uff08=N\uff09</p></td></tr><tr><td><code>total</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td><p>\u8fdb\u5165\u672c\u8f6e\u65f6\u7684\u603b\u8bb0\u8d26\u6761\u6570</p></td></tr><tr><td><code>store</code> <span class=\"req\">required</span></td><td><code>string</code></td><td></td></tr><tr><td><code>hint</code> <span class=\"req\">required</span></td><td><code>string</code></td><td><p>\u4eba\u8bfb\u7684\u4e0b\u4e00\u6b65\uff08\"\u518d\u8c03 K \u8f6e\u53ef\u6e05\u5b8c\" / \"cleared\"\uff09</p></td></tr><tr><td><code>failed</code></td><td><code>array</code></td><td><p>\u6c38\u4e45\u6027\u5931\u8d25\uff08\u503c\u53ef\u80fd\u4ecd\u5728 namespace\uff09\u2192 \u7528 janitor \u7684 ListKvs \u515c\u5e95</p></td></tr><tr><td><code>retrying</code></td><td><code>array</code></td><td><p>\u77ac\u65f6\u5931\u8d25\uff08\u9884\u7b97\u89c1\u5e95 / \u5e73\u53f0\u9650\u9891\uff09\u2192 \u4fdd\u7559\u8bb0\u8d26\uff0c\u4e0b\u4e00\u8f6e\u7ee7\u7eed</p></td></tr><tr><td><code>teardown</code></td><td><code>object</code></td><td><p>\u4ec5 remaining=0 \u65f6\u8fd4\u56de\uff1a\u7d22\u5f15\u952e\u4e0e\u516c\u5171\u8bfb\u5f00\u5173\u662f\u5426\u5220\u6389</p></td></tr><tr><td><code>notice</code></td><td><code>string</code></td><td><p>\u672a\u5e26 <code>full=1</code> \u65f6\u63d0\u9192 <code>m1.*</code> \u5143\u4fe1\u606f\u952e\u53ef\u80fd\u6b8b\u7559</p></td></tr></table></details></td></tr><tr><td><span class=\"pill s4\">400</span></td><td></td></tr><tr><td><span class=\"pill s4\">401</span></td><td></td></tr><tr><td><span class=\"pill s4\">403</span></td><td></td></tr><tr><td><span class=\"pill s4\">429</span></td><td></td></tr></table>\n<h4>\u8c03\u7528\u8303\u4f8b</h4><pre><code>curl -s https://kvcache.731001.xyz/v1/stores/me \\\n  -H \"Authorization: Bearer $KV_TOKEN\"</code></pre>\n</div></article>\n<article id=\"post-v1-stores-me-public\">\n<div class=\"ah\"><span class=\"m POST\">POST</span><span class=\"p\">/v1/stores/me/public</span><span class=\"s\">\u5f00 / \u5173\u516c\u5171\u8bfb\uff08\u9700\u8981 p\uff09</span></div>\n<div class=\"ab\">\n<p>1 \u6b21 KV\uff08\u5199 <code>pb1.{store}</code>\uff09\u3002\u672c isolate \u7acb\u523b\u53ef\u89c1\uff0c\u5176\u4ed6 POP \u6700\u957f 300 \u79d2\u751f\u6548 \uff08\u5b9e\u6d4b\u4e0b\u7ebf\u4f20\u64ad\u53ef\u81f3 ~60s\uff0c\u4e14\u516c\u5171\u8bfb\u54cd\u5e94\u5e26 edge <code>s-maxage</code>\uff0c\u65e7\u5185\u5bb9\u53ef\u80fd\u5728\u7f13\u5b58\u91cc\u6d3b\u5f97\u66f4\u4e45\uff09\u3002</p>\n<div class=\"kv\"><div><b>operationId</b><code>setPublicRead</code></div><div><b>\u5206\u7ec4</b>stores</div><div><b>\u9274\u6743</b>storeToken</div></div>\n\n<h4>\u8bf7\u6c42\u4f53</h4><table><tr><th>\u5b57\u6bb5</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>on</code></td><td><code>boolean</code></td><td></td></tr></table>\n<h4>\u54cd\u5e94</h4><table><tr><th>\u7801 \u00b7 \u8bf4\u660e</th></tr><tr><td><span class=\"pill s2\">200</span></td><td><p>\u65b0\u72b6\u6001</p><details><summary>\u7ed3\u6784 <code>object</code></summary><table><tr><th>\u5b57\u6bb5</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>store</code> <span class=\"req\">required</span></td><td><code>string</code></td><td></td></tr><tr><td><code>publicRead</code> <span class=\"req\">required</span></td><td><code>boolean</code></td><td></td></tr><tr><td><code>url</code> <span class=\"req\">required</span></td><td><code>string</code></td><td><p><code>\u2026/v1/pub/{store}/&lt;key&gt;</code> \u6a21\u677f</p></td></tr><tr><td><code>notice</code> <span class=\"req\">required</span></td><td><code>string</code></td><td><p>\u5f00\u542f\u540c\u6837\u6709\u4f20\u64ad\u5ef6\u8fdf\uff08\u5b9e\u6d4b\u53ef\u8fbe 60s\uff09\uff0c\u522b\u5047\u5b9a\u7acb\u5373\u751f\u6548</p></td></tr></table></details></td></tr><tr><td><span class=\"pill s4\">401</span></td><td></td></tr><tr><td><span class=\"pill s4\">403</span></td><td></td></tr></table>\n<h4>\u8c03\u7528\u8303\u4f8b</h4><pre><code>curl -s https://kvcache.731001.xyz/v1/stores/me/public \\\n  -H \"Authorization: Bearer $KV_TOKEN\" \\\n  -H \"content-type: application/json\" \\\n  -d {\"on\":true}</code></pre>\n</div></article>\n<article id=\"get-v1-kv\">\n<div class=\"ah\"><span class=\"m GET\">GET</span><span class=\"p\">/v1/kv</span><span class=\"s\">\u5217\u51fa\u952e\uff081 \u6b21 KV\uff1b**\u9700\u8981 r**\uff09</span></div>\n<div class=\"ab\">\n<p>\u2605 \u5c3d\u529b\u800c\u4e3a\uff0c\u4e0d\u662f\u8d26\u672c\uff1a\u7d22\u5f15\u662f\u5355\u4e2a KV \u6587\u6863 <code>ix1.{store}</code>\uff0c\u6512\u6279\u843d\u76d8\uff08\u226516 \u6761\u6216 \u226525 \u79d2\uff09\u3002 \u540c\u4e00 isolate \u521a\u5199\u7684\u952e\u4f1a\u5185\u5b58\u5408\u5e76\u6240\u4ee5\u7acb\u523b\u53ef\u89c1\uff1b<strong>\u8de8 isolate \u7684\u540e\u5199\u4f1a\u8986\u76d6\u524d\u5199 \u2192 \u5217\u8868\u53ef\u80fd\u5c11\u62a5</strong>\u3002 \u5b9e\u6d4b\uff1a3 \u4e2a\u8bf7\u6c42\u5404\u5199 1 \u6761\u5e76 <code>sync=1</code>\uff0c40 \u79d2\u540e\u5217\u8868\u53ea\u5269\u6700\u540e\u843d\u76d8\u90a3 1 \u6761\u3002 \u771f\u503c\u6c38\u8fdc\u4ee5 <code>v1.*</code> \u4e3a\u51c6\uff1b\u9700\u8981\u7cbe\u786e\u679a\u4e3e\u8bf7\u7528\u63a7\u5236\u9762 <code>tools/janitor.mjs audit</code>\uff08OpenAPI <code>ListKvs</code>\uff09\u3002 \u7f3a <code>r</code> \u7684\u4ee4\u724c \u2192 403\uff08\u53ea\u5199\u4ee4\u724c\u4e0d\u518d\u80fd\u679a\u4e3e\u952e\u540d\uff0c\u8fd9\u662f\u8d8a\u6743\u4fee\u590d\u70b9\uff09\u3002</p>\n<div class=\"kv\"><div><b>operationId</b><code>listKeys</code></div><div><b>\u5206\u7ec4</b>objects</div><div><b>\u9274\u6743</b>storeToken / storeTokenOrAnon</div></div>\n<h4>\u53c2\u6570</h4><table><tr><th>\u540d\u79f0</th><th>\u4f4d\u7f6e</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>prefix</code></td><td><span class=\"loc\">query</span></td><td><code>string</code></td><td><p>\u5217\u8868\u524d\u7f00\u8fc7\u6ee4\uff08\u5bf9\u7d22\u5f15\u91cc\u7684\u952e\u540d\u505a <code>startsWith</code>\uff09\u3002</p></td></tr><tr><td><code>limit</code></td><td><span class=\"loc\">query</span></td><td><code>integer</code></td><td><p>\u5217\u8868\u9875\u5927\u5c0f\uff0c\u94b3\u5236\u5230 1\u2013200\uff08\u9ed8\u8ba4 100\uff09\u3002\u5217\u8868\u53ea 1 \u6b21 KV\uff08\u8bfb\u7d22\u5f15\u6587\u6863\uff09\u3002</p></td></tr><tr><td><code>cursor</code></td><td><span class=\"loc\">query</span></td><td><code>string</code></td><td><p>\u4e0a\u4e00\u9875\u8fd4\u56de\u7684 <code>cursor</code>\uff08\u5341\u8fdb\u5236\u504f\u79fb\u91cf\u5b57\u7b26\u4e32\uff09\uff1b<code>null</code> \u8868\u793a\u5df2\u5230\u672b\u9875\u3002</p></td></tr><tr><td><code>sync</code></td><td><span class=\"loc\">query</span></td><td><code>string</code></td><td><p><code>1</code> = \u7acb\u523b\u628a\u5185\u5b58\u7d22\u5f15\u843d\u76d8\uff08+2 \u6b21 KV\uff1a1 \u8bfb 1 \u5199\uff09\uff0c\u8ba9<strong>\u5176\u4ed6 isolate/POP</strong> \u4e5f\u80fd\u770b\u5230\u5217\u8868\uff1b \u4e0d\u5e26\u65f6\u6309 \u226516 \u6761\u6216 \u226525 \u79d2\u6512\u6279\u843d\u76d8\u3002</p></td></tr></table>\n\n<h4>\u54cd\u5e94</h4><table><tr><th>\u7801 \u00b7 \u8bf4\u660e</th></tr><tr><td><span class=\"pill s2\">200</span></td><td><p>\u4e00\u9875\u952e</p><div class=\"loc\">\u54cd\u5e94\u5934\uff1a<code>X-Kv-Ops</code></div><details><summary>\u7ed3\u6784 <code>object</code></summary><table><tr><th>\u5b57\u6bb5</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>store</code> <span class=\"req\">required</span></td><td><code>string</code></td><td></td></tr><tr><td><code>keys</code> <span class=\"req\">required</span></td><td><code>array</code></td><td></td></tr><tr><td><code>cursor</code> <span class=\"req\">required</span></td><td><code>string | null</code></td><td><p>null = \u5df2\u5230\u672b\u9875</p></td></tr><tr><td><code>total</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td><p>\u8fc7\u6ee4\u540e\u7684\u603b\u6570\uff08\u540c\u6837\u53d7\"\u53ef\u80fd\u5c11\u62a5\"\u5f71\u54cd\uff09</p></td></tr><tr><td><code>pendingWrites</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td><p>\u672c isolate \u5c1a\u672a\u843d\u76d8\u7684\u7d22\u5f15\u6761\u6570</p></td></tr><tr><td><code>kvOps</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td></td></tr></table></details></td></tr><tr><td><span class=\"pill s4\">400</span></td><td></td></tr><tr><td><span class=\"pill s4\">401</span></td><td></td></tr><tr><td><span class=\"pill s4\">403</span></td><td></td></tr><tr><td><span class=\"pill s4\">429</span></td><td></td></tr></table>\n<h4>\u8c03\u7528\u8303\u4f8b</h4><pre><code>curl -s https://kvcache.731001.xyz/v1/kv \\\n  -H \"Authorization: Bearer $KV_TOKEN\"</code></pre>\n</div></article>\n<article id=\"post-v1-kv-batchGet\">\n<div class=\"ah\"><span class=\"m POST\">POST</span><span class=\"p\">/v1/kv:batchGet</span><span class=\"s\">\u6279\u91cf\u8bfb\uff08\u6bcf\u6761 1 \u6b21 KV\uff1b**\u9700\u8981 r**\uff09</span></div>\n<div class=\"ab\">\n<p>\u786c\u4e0a\u9650 6 \u6761\uff0c\u4e14\u6761\u6570\u6309\u5269\u4f59\u9884\u7b97\u63a8\u5bfc\uff1a</p><ul><li>\u8d85\u8fc7 <code>/meta.limits.batchGet</code> \u2192 <strong>400 <code>request.batch_over_budget</code></strong>\uff080 \u6b21 KV\uff09</li><li>\u9884\u7b97\u53ea\u591f\u524d N \u6761 \u2192 <strong>206 + <code>truncated</code></strong>\uff08\u5fc5\u987b\u5904\u7406\uff0c\u522b\u5f53\u6210\u5168\u8bfb\u5230\u4e86\uff09</li></ul><p>\u2605 \u9700\u8981 <code>r</code>\uff1a\u4fee\u590d\u524d\u53ea\u5199\u4ee4\u724c\uff08<code>caps=w</code>\uff09\u4e5f\u80fd\u7528\u5b83\u62d6\u5e93\uff0c\u73b0\u5df2 403\u3002</p>\n<div class=\"kv\"><div><b>operationId</b><code>batchGet</code></div><div><b>\u5206\u7ec4</b>batches</div><div><b>\u9274\u6743</b>storeToken / storeTokenOrAnon</div></div>\n\n<h4>\u8bf7\u6c42\u4f53</h4><table><tr><th>\u5b57\u6bb5</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>keys</code> <span class=\"req\">required</span></td><td><code>array</code></td><td><p>batchGet \u4e0a\u9650 6\u3001batchDelete \u4e0a\u9650 7\uff1b\u8d85\u4e0a\u9650 \u2192 400 request.batch_over_budget\uff080 \u6b21 KV\uff09</p></td></tr></table>\n<h4>\u54cd\u5e94</h4><table><tr><th>\u7801 \u00b7 \u8bf4\u660e</th></tr><tr><td><span class=\"pill s2\">200</span></td><td><p>\u5168\u90e8\u5904\u7406\u5b8c</p><details><summary>\u7ed3\u6784 <code>object</code></summary><table><tr><th>\u5b57\u6bb5</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>items</code> <span class=\"req\">required</span></td><td><code>array</code></td><td></td></tr><tr><td><code>kvOps</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td></td></tr><tr><td><code>truncated</code></td><td><code>integer</code></td><td><p>\u4ec5 206\uff1a\u9884\u7b97\u53ea\u591f\u8bfb\u524d N \u6761\uff0c\u5269\u4e0b\u7684\u6761\u6570\u5728\u8fd9\u91cc\u62a5\u7ed9\u4f60\uff08\u5ba2\u6237\u7aef\u5fc5\u987b\u5904\u7406\uff09</p></td></tr><tr><td><code>hint</code></td><td><code>string</code></td><td></td></tr></table></details></td></tr><tr><td><span class=\"pill s2\">206</span></td><td><p>\u9884\u7b97\u622a\u65ad\uff0c<code>truncated</code> \u4e3a\u672a\u8bfb\u6761\u6570</p><details><summary>\u7ed3\u6784 <code>object</code></summary><table><tr><th>\u5b57\u6bb5</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>items</code> <span class=\"req\">required</span></td><td><code>array</code></td><td></td></tr><tr><td><code>kvOps</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td></td></tr><tr><td><code>truncated</code></td><td><code>integer</code></td><td><p>\u4ec5 206\uff1a\u9884\u7b97\u53ea\u591f\u8bfb\u524d N \u6761\uff0c\u5269\u4e0b\u7684\u6761\u6570\u5728\u8fd9\u91cc\u62a5\u7ed9\u4f60\uff08\u5ba2\u6237\u7aef\u5fc5\u987b\u5904\u7406\uff09</p></td></tr><tr><td><code>hint</code></td><td><code>string</code></td><td></td></tr></table></details></td></tr><tr><td><span class=\"pill s4\">400</span></td><td></td></tr><tr><td><span class=\"pill s4\">401</span></td><td></td></tr><tr><td><span class=\"pill s4\">403</span></td><td></td></tr><tr><td><span class=\"pill s4\">429</span></td><td></td></tr></table>\n<h4>\u8c03\u7528\u8303\u4f8b</h4><pre><code>curl -s https://kvcache.731001.xyz/v1/kv:batchGet \\\n  -H \"Authorization: Bearer $KV_TOKEN\" \\\n  -H \"content-type: application/json\" \\\n  -d {\"keys\":\"\u2026\"}</code></pre>\n</div></article>\n<article id=\"post-v1-kv-batchPut\">\n<div class=\"ah\"><span class=\"m POST\">POST</span><span class=\"p\">/v1/kv:batchPut</span><span class=\"s\">\u6279\u91cf\u5199\uff08**\u9700\u8981 w**\uff1b\u6761\u6570\u7531\u9884\u7b97\u63a8\u5bfc\uff09</span></div>\n<div class=\"ab\">\n<p>\u786c\u4e0a\u9650 5 \u6761\u3002\u5355\u6761\u6210\u672c\uff1a\u503c 1 \u6b21\uff1b\u5e26 <code>meta</code> \u6216\uff08\u8f6f\u8fc7\u671f\u6a21\u5f0f\u4e0b\uff09\u5e26 <code>ttl</code> \u2192 2 \u6b21\u3002 \u8fdb\u5faa\u73af\u524d\u5148\u7b97\u8d26\uff0c<strong>\u88c5\u4e0d\u4e0b\u5c31\u6574\u6279 400\uff0c\u4e00\u6761\u90fd\u4e0d\u5199</strong>\uff08\u65e7\u884c\u4e3a\u662f\u5148\u5199\u4e00\u534a\u518d\u629b 503\uff0c\u5ba2\u6237\u7aef\u62ff\u4e0d\u5230\u56de\u6267\uff09\u3002 \u4e2d\u9014\u88ab\u5e73\u53f0\u9650\u9891\u7b49\u77ac\u65f6\u9519\u8bef\u6253\u65ad \u2192 <strong>207 + \u9010\u6761 <code>ok</code>/<code>code</code></strong> + <code>written</code> \u8ba1\u6570\u3002</p>\n<div class=\"kv\"><div><b>operationId</b><code>batchPut</code></div><div><b>\u5206\u7ec4</b>batches</div><div><b>\u9274\u6743</b>storeToken</div></div>\n<h4>\u53c2\u6570</h4><table><tr><th>\u540d\u79f0</th><th>\u4f4d\u7f6e</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>sync</code></td><td><span class=\"loc\">query</span></td><td><code>string</code></td><td><p><code>1</code> = \u7acb\u523b\u628a\u5185\u5b58\u7d22\u5f15\u843d\u76d8\uff08+2 \u6b21 KV\uff1a1 \u8bfb 1 \u5199\uff09\uff0c\u8ba9<strong>\u5176\u4ed6 isolate/POP</strong> \u4e5f\u80fd\u770b\u5230\u5217\u8868\uff1b \u4e0d\u5e26\u65f6\u6309 \u226516 \u6761\u6216 \u226525 \u79d2\u6512\u6279\u843d\u76d8\u3002</p></td></tr></table>\n<h4>\u8bf7\u6c42\u4f53</h4><table><tr><th>\u5b57\u6bb5</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>items</code> <span class=\"req\">required</span></td><td><code>array</code></td><td><p>\u6761\u6570\u8d85\u8fc7 <code>/meta.limits.batchPut</code>\uff08\u6216\u5e26 meta \u65f6\u7684 batchPutWithMeta\uff09\u2192 <strong>400\uff0c\u4e00\u6761\u90fd\u4e0d\u5199</strong></p></td></tr></table>\n<h4>\u54cd\u5e94</h4><table><tr><th>\u7801 \u00b7 \u8bf4\u660e</th></tr><tr><td><span class=\"pill s2\">200</span></td><td><p>\u5168\u90e8\u5199\u5165</p><details><summary>\u7ed3\u6784 <code>object</code></summary><table><tr><th>\u5b57\u6bb5</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>items</code> <span class=\"req\">required</span></td><td><code>array</code></td><td><p>\u9010\u6761\u7ed3\u679c\u3002\u4e2d\u9014\u5931\u8d25\u65f6\u540e\u9762\u6761\u76ee\u53ef\u80fd\u7f3a\u5e2d\uff08\u89c1 stopped\uff09</p></td></tr><tr><td><code>written</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td></td></tr><tr><td><code>kvOps</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td></td></tr><tr><td><code>partial</code></td><td><code>boolean</code></td><td><p>true = \u6709\u6761\u76ee\u6ca1\u5199\u6210\u529f\uff08HTTP 207\uff09</p></td></tr><tr><td><code>stopped</code></td><td><code>boolean</code></td><td><p>true = \u9884\u7b97\u89c1\u5e95\u63d0\u524d\u7ec8\u6b62</p></td></tr><tr><td><code>error</code></td><td><code>object</code></td><td><p>\u89e6\u53d1\u4e2d\u65ad\u7684\u539f\u59cb\u9519\u8bef</p></td></tr><tr><td><code>indexFlushed</code></td><td><code>boolean | null</code></td><td><p><code>skipped(budget)</code> = \u9884\u7b97\u4e0d\u591f\u843d\u7d22\u5f15\uff0c\u952e\u503c\u5df2\u5199\u5165\u4f46\u5217\u8868\u53ef\u80fd\u770b\u4e0d\u5230</p></td></tr></table></details></td></tr><tr><td><span class=\"pill s2\">207</span></td><td><p>\u90e8\u5206\u6210\u529f\uff08\u9010\u6761\u72b6\u6001\u89c1 items[]\uff09</p><details><summary>\u7ed3\u6784 <code>object</code></summary><table><tr><th>\u5b57\u6bb5</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>items</code> <span class=\"req\">required</span></td><td><code>array</code></td><td><p>\u9010\u6761\u7ed3\u679c\u3002\u4e2d\u9014\u5931\u8d25\u65f6\u540e\u9762\u6761\u76ee\u53ef\u80fd\u7f3a\u5e2d\uff08\u89c1 stopped\uff09</p></td></tr><tr><td><code>written</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td></td></tr><tr><td><code>kvOps</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td></td></tr><tr><td><code>partial</code></td><td><code>boolean</code></td><td><p>true = \u6709\u6761\u76ee\u6ca1\u5199\u6210\u529f\uff08HTTP 207\uff09</p></td></tr><tr><td><code>stopped</code></td><td><code>boolean</code></td><td><p>true = \u9884\u7b97\u89c1\u5e95\u63d0\u524d\u7ec8\u6b62</p></td></tr><tr><td><code>error</code></td><td><code>object</code></td><td><p>\u89e6\u53d1\u4e2d\u65ad\u7684\u539f\u59cb\u9519\u8bef</p></td></tr><tr><td><code>indexFlushed</code></td><td><code>boolean | null</code></td><td><p><code>skipped(budget)</code> = \u9884\u7b97\u4e0d\u591f\u843d\u7d22\u5f15\uff0c\u952e\u503c\u5df2\u5199\u5165\u4f46\u5217\u8868\u53ef\u80fd\u770b\u4e0d\u5230</p></td></tr></table></details></td></tr><tr><td><span class=\"pill s4\">400</span></td><td></td></tr><tr><td><span class=\"pill s4\">401</span></td><td></td></tr><tr><td><span class=\"pill s4\">403</span></td><td></td></tr><tr><td><span class=\"pill s4\">413</span></td><td></td></tr><tr><td><span class=\"pill s4\">429</span></td><td></td></tr></table>\n<h4>\u8c03\u7528\u8303\u4f8b</h4><pre><code>curl -s https://kvcache.731001.xyz/v1/kv:batchPut \\\n  -H \"Authorization: Bearer $KV_TOKEN\" \\\n  -H \"content-type: application/json\" \\\n  -d {\"items\":\"\u2026\"}</code></pre>\n</div></article>\n<article id=\"post-v1-kv-batchDelete\">\n<div class=\"ah\"><span class=\"m POST\">POST</span><span class=\"p\">/v1/kv:batchDelete</span><span class=\"s\">\u6279\u91cf\u5220\uff08**\u9700\u8981 w**\uff09</span></div>\n<div class=\"ab\">\n<p>\u786c\u4e0a\u9650 7 \u6761\uff0c\u6309\u5269\u4f59\u9884\u7b97\u63a8\u5bfc\uff08\u7559 2 \u6b21\u7ed9\u7d22\u5f15\u8bfb\u5199\uff09\u3002 \u5b98\u65b9 <code>delete()</code> \u5bf9\u4e0d\u5b58\u5728\u7684\u952e\u8fd4\u56de false \u2192 \u8ba1\u5165 <code>notFound</code>\uff0c<strong>\u5e42\u7b49\uff0c\u91cd\u8dd1\u65e0\u5bb3</strong>\u3002 \u9884\u7b97\u53ea\u591f\u4e00\u90e8\u5206 \u2192 207 + <code>attempted</code>/<code>truncated</code>\u3002</p>\n<div class=\"kv\"><div><b>operationId</b><code>batchDelete</code></div><div><b>\u5206\u7ec4</b>batches</div><div><b>\u9274\u6743</b>storeToken</div></div>\n<h4>\u53c2\u6570</h4><table><tr><th>\u540d\u79f0</th><th>\u4f4d\u7f6e</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>sync</code></td><td><span class=\"loc\">query</span></td><td><code>string</code></td><td><p><code>1</code> = \u7acb\u523b\u628a\u5185\u5b58\u7d22\u5f15\u843d\u76d8\uff08+2 \u6b21 KV\uff1a1 \u8bfb 1 \u5199\uff09\uff0c\u8ba9<strong>\u5176\u4ed6 isolate/POP</strong> \u4e5f\u80fd\u770b\u5230\u5217\u8868\uff1b \u4e0d\u5e26\u65f6\u6309 \u226516 \u6761\u6216 \u226525 \u79d2\u6512\u6279\u843d\u76d8\u3002</p></td></tr></table>\n<h4>\u8bf7\u6c42\u4f53</h4><table><tr><th>\u5b57\u6bb5</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>keys</code> <span class=\"req\">required</span></td><td><code>array</code></td><td><p>batchGet \u4e0a\u9650 6\u3001batchDelete \u4e0a\u9650 7\uff1b\u8d85\u4e0a\u9650 \u2192 400 request.batch_over_budget\uff080 \u6b21 KV\uff09</p></td></tr></table>\n<h4>\u54cd\u5e94</h4><table><tr><th>\u7801 \u00b7 \u8bf4\u660e</th></tr><tr><td><span class=\"pill s2\">200</span></td><td><p>\u5168\u90e8\u5904\u7406\u5b8c</p><details><summary>\u7ed3\u6784 <code>object</code></summary><table><tr><th>\u5b57\u6bb5</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>deleted</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td><p><code>delete()</code> \u8fd4\u56de true \u7684\u6761\u6570</p></td></tr><tr><td><code>notFound</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td><p>\u8fd4\u56de false \u7684\u6761\u6570\uff08\u5b98\u65b9\u8bed\u4e49\uff1a\u4e0d\u5b58\u5728\u4e5f\u7b97\u5220\u9664\u5931\u8d25=false\uff09</p></td></tr><tr><td><code>kvOps</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td></td></tr><tr><td><code>partial</code></td><td><code>boolean</code></td><td></td></tr><tr><td><code>requested</code></td><td><code>integer</code></td><td></td></tr><tr><td><code>attempted</code></td><td><code>integer</code></td><td></td></tr><tr><td><code>truncated</code></td><td><code>integer</code></td><td><p>\u8d85\u4e0a\u9650\u88ab\u62d2\u7684\u6761\u6570\uff08400 \u573a\u666f\u5e26 keys\uff09</p></td></tr><tr><td><code>keys</code></td><td><code>array</code></td><td><p>\u4ec5 400 \u4e14\u662f\u8d85\u786c\u4e0a\u9650\u65f6\uff1a\u62d2\u7edd\u5904\u7406\u7684\u952e\u540d</p></td></tr><tr><td><code>items</code></td><td><code>array</code></td><td><p>\u4ec5 207\uff1a\u9010\u6761 ok/code</p></td></tr><tr><td><code>indexFlushed</code></td><td><code>boolean | null</code></td><td></td></tr></table></details></td></tr><tr><td><span class=\"pill s2\">207</span></td><td><p>\u90e8\u5206\u5904\u7406\uff08\u9884\u7b97\u622a\u65ad\u6216\u9010\u6761\u5931\u8d25\uff09</p><details><summary>\u7ed3\u6784 <code>object</code></summary><table><tr><th>\u5b57\u6bb5</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>deleted</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td><p><code>delete()</code> \u8fd4\u56de true \u7684\u6761\u6570</p></td></tr><tr><td><code>notFound</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td><p>\u8fd4\u56de false \u7684\u6761\u6570\uff08\u5b98\u65b9\u8bed\u4e49\uff1a\u4e0d\u5b58\u5728\u4e5f\u7b97\u5220\u9664\u5931\u8d25=false\uff09</p></td></tr><tr><td><code>kvOps</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td></td></tr><tr><td><code>partial</code></td><td><code>boolean</code></td><td></td></tr><tr><td><code>requested</code></td><td><code>integer</code></td><td></td></tr><tr><td><code>attempted</code></td><td><code>integer</code></td><td></td></tr><tr><td><code>truncated</code></td><td><code>integer</code></td><td><p>\u8d85\u4e0a\u9650\u88ab\u62d2\u7684\u6761\u6570\uff08400 \u573a\u666f\u5e26 keys\uff09</p></td></tr><tr><td><code>keys</code></td><td><code>array</code></td><td><p>\u4ec5 400 \u4e14\u662f\u8d85\u786c\u4e0a\u9650\u65f6\uff1a\u62d2\u7edd\u5904\u7406\u7684\u952e\u540d</p></td></tr><tr><td><code>items</code></td><td><code>array</code></td><td><p>\u4ec5 207\uff1a\u9010\u6761 ok/code</p></td></tr><tr><td><code>indexFlushed</code></td><td><code>boolean | null</code></td><td></td></tr></table></details></td></tr><tr><td><span class=\"pill s4\">400</span></td><td></td></tr><tr><td><span class=\"pill s4\">401</span></td><td></td></tr><tr><td><span class=\"pill s4\">403</span></td><td></td></tr><tr><td><span class=\"pill s4\">429</span></td><td></td></tr></table>\n<h4>\u8c03\u7528\u8303\u4f8b</h4><pre><code>curl -s https://kvcache.731001.xyz/v1/kv:batchDelete \\\n  -H \"Authorization: Bearer $KV_TOKEN\" \\\n  -H \"content-type: application/json\" \\\n  -d {\"keys\":\"\u2026\"}</code></pre>\n</div></article>\n<article id=\"get-v1-kv-key\">\n<div class=\"ah\"><span class=\"m GET\">GET</span><span class=\"p\">/v1/kv/{key}</span><span class=\"s\">\u8bfb\u503c\uff081 \u6b21 KV\uff1b**\u9700\u8981 r**\uff09</span></div>\n<div class=\"ab\">\n<p><strong>byte \u4fdd\u771f</strong>\uff1a\u503c\u539f\u6837\u8fd4\u56de\uff0c\u4e0d\u5957 JSON \u4fe1\u5c01\u3001\u4e0d\u505a base64\u3002 <code>Content-Type</code> \u7531 key \u6269\u5c55\u540d\u63a8\u65ad\uff08\u5b89\u5168\u767d\u540d\u5355\uff0c\u89c1 <code>/meta</code>\uff09\uff1b<code>X-KV-Meta</code> \u5199\u8fc7\u7684 <code>ct</code> \u5728 <code>?full=1</code> \u89c6\u56fe\u4e2d\u7ed9\u51fa\u3002 \u56fa\u5b9a\u8fd4\u56de <code>Cache-Control: no-store</code> + <code>Vary: Authorization</code>\uff08\u79c1\u6709\u8bfb\u7edd\u4e0d\u8fdb\u8fb9\u7f18\u7f13\u5b58\uff0c\u9632\u8de8\u79df\u6237\u4e32\u5185\u5bb9\uff09\u3002 \u26a0\ufe0f \u8f6f\u8fc7\u671f\u6a21\u5f0f\u4e0b\uff0c\u5df2\u8fc7\u671f\u7684\u952e<strong>\u8fd9\u91cc\u4ecd\u4f1a\u8fd4\u56de 200 \u548c\u65e7\u503c</strong>\uff1b\u8981\u5224\u8fc7\u671f\u7528 <code>?full=1</code>\uff08\u2192 410\uff09\u6216\u770b\u5217\u8868\u3002</p>\n<div class=\"kv\"><div><b>operationId</b><code>getObject</code></div><div><b>\u5206\u7ec4</b>objects</div><div><b>\u9274\u6743</b>storeToken / storeTokenOrAnon</div></div>\n<h4>\u53c2\u6570</h4><table><tr><th>\u540d\u79f0</th><th>\u4f4d\u7f6e</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>key</code> <span class=\"req\">required</span></td><td><span class=\"loc\">path</span></td><td><code>string</code></td><td><p>\u5bf9\u8c61\u952e\u3002URL \u91cc\u8bf7 percent-encode\uff1b\u670d\u52a1\u7aef\u53ea\u53d6 pathname\uff08<strong>query \u4e00\u5f8b\u5f53\u53c2\u6570\uff0c\u4e0d\u4f1a\u6c61\u67d3\u952e\u540d</strong>\uff09\u3002 \u2264240 \u5b57\u8282\uff08UTF-8\uff09\uff1b\u975e <code>[A-Za-z0-9_-]</code> \u7684\u952e\u8d70 base64url \u901a\u9053\u5b58\u50a8\uff0c\u8bfb\u53d6\u65f6\u539f\u540d\u8fd8\u539f\u3002 \u8d85\u8fc7 240 \u5b57\u8282 \u2192 <code>400 kv.key_too_long</code>\uff080 \u6b21 KV\uff09\u3002</p></td></tr><tr><td><code>Authorization</code></td><td><span class=\"loc\">header</span></td><td><code>string</code></td><td><p><code>Bearer kv1.&lt;kid&gt;.&lt;payload&gt;.&lt;sig&gt;</code>\uff08store \u4ee4\u724c\uff09\u6216 <code>Bearer &lt;KV_ADMIN_TOKEN&gt;</code>\uff08/debug/*\uff09\u3002 \u4e5f\u53ef\u7528 <code>X-KV-Token</code> \u4f20\u4ee4\u724c\uff08\u53d7 CORS <code>Access-Control-Allow-Headers</code> \u767d\u540d\u5355\u653e\u884c\uff09\u3002</p></td></tr><tr><td><code>If-None-Match</code></td><td><span class=\"loc\">header</span></td><td><code>string</code></td><td><p>\u4f20\u672c\u63a5\u53e3\u7ed9\u7684 <code>ETag</code> \u2192 \u547d\u4e2d\u8fd4\u56de <code>304</code>\uff08\u4ecd\u82b1 1 \u6b21 KV\uff0c\u7701\u7684\u662f\u5e26\u5bbd\uff09\u3002 \u4f20 <code>*</code>\uff08\u4ec5 PUT/POST\uff09\u2192 \"\u4ec5\u5728\u952e\u4e0d\u5b58\u5728\u65f6\u5199\"\uff0c\u5df2\u5b58\u5728\u8fd4\u56de <code>409 kv.condition_failed</code>\uff1b \u8be5\u5224\u5b9a\u6392\u5728\u4efb\u4f55 KV \u5199\u4e4b\u524d\uff0c\u65e0\u9274\u6743\u533f\u540d\u6a21\u5f0f\u4e0d\u542f\u7528\u3002</p></td></tr><tr><td><code>full</code></td><td><span class=\"loc\">query</span></td><td><code>string</code></td><td><p><code>1</code> = \u591a\u8bfb\u4e00\u6b21 <code>m1.*</code> \u4fe1\u5c01\uff0c\u8fd4\u56de JSON \u5143\u4fe1\u606f\u89c6\u56fe\uff08\u542b <code>meta</code> / <code>expires</code> / \u7f16\u7801\u540e\u7684\u503c\uff09\uff0c+1 \u6b21 KV\u3002 \u5728 <code>DELETE /v1/stores/me</code> \u4e0a\u542b\u4e49\u4e0d\u540c\uff1a\u540c\u65f6\u5220\u9664 <code>m1.*</code> \u5143\u4fe1\u606f\u952e\uff08\u6bcf\u952e 2 \u6b21\u5220\uff09\u3002</p></td></tr></table>\n\n<h4>\u54cd\u5e94</h4><table><tr><th>\u7801 \u00b7 \u8bf4\u660e</th></tr><tr><td><span class=\"pill s2\">200</span></td><td><p>\u503c\u672c\u4f53\u3002<strong>\u5e26 <code>?full=1</code> \u65f6\u540c\u6837\u662f 200\uff0c\u4f46\u6b63\u6587\u6362\u6210 JSON \u5143\u4fe1\u606f\u89c6\u56fe</strong>\uff08<code>ObjectMetaView</code>\uff0c \u503c\u4ee5 <code>Value</code> \u7ed3\u6784\u7f16\u7801\uff09\u2014\u2014 \u4e0d\u662f 206\uff0c206/207 \u53ea\u51fa\u73b0\u5728\u6279\u91cf\u7aef\u70b9\u3002</p><div class=\"loc\">\u54cd\u5e94\u5934\uff1a<code>ETag</code> <code>X-Kv-Size</code> <code>X-Kv-Expires</code> <code>X-Kv-Ops</code> <code>Cache-Control</code></div><details><summary>\u7ed3\u6784 <code>object</code></summary><table><tr><th>\u5b57\u6bb5</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>key</code> <span class=\"req\">required</span></td><td><code>string</code></td><td></td></tr><tr><td><code>size</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td></td></tr><tr><td><code>etag</code> <span class=\"req\">required</span></td><td><code>string</code></td><td></td></tr><tr><td><code>contentType</code></td><td><code>string | null</code></td><td></td></tr><tr><td><code>expires</code></td><td><code>integer | null</code></td><td><p>\u8f6f\u8fc7\u671f\u65f6\u523b\uff1b\u672a\u8fc7\u671f\u65f6\u8bfb\u5230\u5df2\u8fc7\u671f \u2192 \u8f6c <code>410 kv.expired</code></p></td></tr><tr><td><code>meta</code></td><td><code>object | null</code></td><td><p>\u5199\u5165\u65f6 <code>X-KV-Meta</code> \u7684\u539f\u6837\u5185\u5bb9\uff08\u22641KB\uff09</p></td></tr><tr><td><code>value</code> <span class=\"req\">required</span></td><td><code>object</code></td><td><p>\u53ea\u6709\u5728 JSON \u54cd\u5e94\u91cc\u56de\u4f20\u503c\u65f6\u624d\u5305\u4e00\u5c42\uff08<code>:batchGet</code>\u3001<code>?full=1</code>\uff09\u3002 \u666e\u901a <code>GET /v1/kv/{key}</code> \u76f4\u63a5\u56de\u539f\u59cb\u5b57\u8282\uff0c<strong>\u6ca1\u6709 JSON \u4fe1\u5c01</strong>\u3002</p></td></tr><tr><td><code>kvOps</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td></td></tr></table></details></td></tr><tr><td><span class=\"pill s3\">304</span></td><td><p><code>If-None-Match</code> \u547d\u4e2d ETag\uff08\u4e0d\u56de\u843d\u6570\u636e\uff0c\u4ecd\u82b1 1 \u6b21 KV\uff09</p></td></tr><tr><td><span class=\"pill s4\">401</span></td><td></td></tr><tr><td><span class=\"pill s4\">403</span></td><td></td></tr><tr><td><span class=\"pill s4\">404</span></td><td></td></tr><tr><td><span class=\"pill s4\">410</span></td><td></td></tr><tr><td><span class=\"pill s4\">429</span></td><td></td></tr></table>\n<h4>\u8c03\u7528\u8303\u4f8b</h4><pre><code>curl -s https://kvcache.731001.xyz/v1/kv/&lt;key&gt; \\\n  -H \"Authorization: Bearer $KV_TOKEN\"</code></pre>\n</div></article>\n<article id=\"put-v1-kv-key\">\n<div class=\"ah\"><span class=\"m PUT\">PUT</span><span class=\"p\">/v1/kv/{key}</span><span class=\"s\">\u5199\u503c\uff081 \u6b21 KV\uff1b**\u9700\u8981 w**\uff09</span></div>\n<div class=\"ab\">\n<p>\u539f\u59cb\u8bf7\u6c42\u4f53\u5373\u503c\uff08\u4e0d\u505a JSON \u5305\u88c5 / base64\uff09\u3002UTF-8 \u53ef\u65e0\u635f\u89e3\u7801\u5c31\u6309\u6587\u672c\u5b58\uff0c\u5426\u5219\u5b58\u539f\u59cb\u5b57\u8282 \u2014\u2014 \u7701 33% \u4f53\u79ef\u4e0e CPU\u3002</p><ul><li>\u8d85\u9650 \u2192 <code>413 kv.value_too_large</code>\uff0c<strong>\u4e0d\u4ea7\u751f\u5199\u5165</strong></li><li><code>If-None-Match: *</code> \u2192 \u5df2\u5b58\u5728\u5219 <code>409 kv.condition_failed</code>\uff08\u5c3d\u529b\u800c\u4e3a\uff0c\u8de8 isolate \u65e0\u4fdd\u8bc1\uff1b\u8be5\u5224\u5b9a\u5728\u4efb\u4f55 KV \u5199\u4e4b\u524d\uff09</li><li><code>X-KV-Meta: &lt;JSON \u22641KB&gt;</code> \u2192 \u989d\u5916 1 \u6b21\u5199\u843d <code>m1.{store}.{...}</code></li><li><code>?ttl=</code> / <code>X-KV-TTL</code> \u2192 \u8f6f\u8fc7\u671f\uff08\u989d\u5916 1 \u6b21\u5199\uff09\uff1b\u5e73\u53f0\u4e0d\u4f1a\u81ea\u52a8\u5220\u952e</li></ul>\n<div class=\"kv\"><div><b>operationId</b><code>putObject</code></div><div><b>\u5206\u7ec4</b>objects</div><div><b>\u9274\u6743</b>storeToken / storeTokenOrAnon</div></div>\n<h4>\u53c2\u6570</h4><table><tr><th>\u540d\u79f0</th><th>\u4f4d\u7f6e</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>key</code> <span class=\"req\">required</span></td><td><span class=\"loc\">path</span></td><td><code>string</code></td><td><p>\u5bf9\u8c61\u952e\u3002URL \u91cc\u8bf7 percent-encode\uff1b\u670d\u52a1\u7aef\u53ea\u53d6 pathname\uff08<strong>query \u4e00\u5f8b\u5f53\u53c2\u6570\uff0c\u4e0d\u4f1a\u6c61\u67d3\u952e\u540d</strong>\uff09\u3002 \u2264240 \u5b57\u8282\uff08UTF-8\uff09\uff1b\u975e <code>[A-Za-z0-9_-]</code> \u7684\u952e\u8d70 base64url \u901a\u9053\u5b58\u50a8\uff0c\u8bfb\u53d6\u65f6\u539f\u540d\u8fd8\u539f\u3002 \u8d85\u8fc7 240 \u5b57\u8282 \u2192 <code>400 kv.key_too_long</code>\uff080 \u6b21 KV\uff09\u3002</p></td></tr><tr><td><code>Authorization</code></td><td><span class=\"loc\">header</span></td><td><code>string</code></td><td><p><code>Bearer kv1.&lt;kid&gt;.&lt;payload&gt;.&lt;sig&gt;</code>\uff08store \u4ee4\u724c\uff09\u6216 <code>Bearer &lt;KV_ADMIN_TOKEN&gt;</code>\uff08/debug/*\uff09\u3002 \u4e5f\u53ef\u7528 <code>X-KV-Token</code> \u4f20\u4ee4\u724c\uff08\u53d7 CORS <code>Access-Control-Allow-Headers</code> \u767d\u540d\u5355\u653e\u884c\uff09\u3002</p></td></tr><tr><td><code>If-None-Match</code></td><td><span class=\"loc\">header</span></td><td><code>string</code></td><td><p>\u4f20\u672c\u63a5\u53e3\u7ed9\u7684 <code>ETag</code> \u2192 \u547d\u4e2d\u8fd4\u56de <code>304</code>\uff08\u4ecd\u82b1 1 \u6b21 KV\uff0c\u7701\u7684\u662f\u5e26\u5bbd\uff09\u3002 \u4f20 <code>*</code>\uff08\u4ec5 PUT/POST\uff09\u2192 \"\u4ec5\u5728\u952e\u4e0d\u5b58\u5728\u65f6\u5199\"\uff0c\u5df2\u5b58\u5728\u8fd4\u56de <code>409 kv.condition_failed</code>\uff1b \u8be5\u5224\u5b9a\u6392\u5728\u4efb\u4f55 KV \u5199\u4e4b\u524d\uff0c\u65e0\u9274\u6743\u533f\u540d\u6a21\u5f0f\u4e0d\u542f\u7528\u3002</p></td></tr><tr><td><code>ttl</code></td><td><span class=\"loc\">query</span></td><td><code>integer</code></td><td><p>\u8fc7\u671f\u79d2\u6570\uff0c\u4e5f\u63a5\u53d7\u8bf7\u6c42\u5934 <code>X-KV-TTL</code>\uff08\u67e5\u8be2\u53c2\u6570\u4f18\u5148\uff09\u3002\u94b3\u5236\u8303\u56f4 5\u201331536000\uff1b\u975e\u6cd5\u503c\u89c6\u4e3a\u4e0d\u8fc7\u671f\u3002 \u2605 \u5e73\u53f0\u4fa7\u4e0d\u4f1a\u81ea\u52a8\u5220\u952e\uff08\u8be6\u89c1\u6587\u6863\u5f00\u5934\u7b2c 2 \u6761\uff09\uff1a\u8fd9\u662f<strong>\u8f6f\u8fc7\u671f</strong>\uff0c\u53ea\u5728 <code>?full=1</code> \u4e0e\u5217\u8868\u89c6\u56fe\u751f\u6548\u3002</p></td></tr><tr><td><code>sync</code></td><td><span class=\"loc\">query</span></td><td><code>string</code></td><td><p><code>1</code> = \u7acb\u523b\u628a\u5185\u5b58\u7d22\u5f15\u843d\u76d8\uff08+2 \u6b21 KV\uff1a1 \u8bfb 1 \u5199\uff09\uff0c\u8ba9<strong>\u5176\u4ed6 isolate/POP</strong> \u4e5f\u80fd\u770b\u5230\u5217\u8868\uff1b \u4e0d\u5e26\u65f6\u6309 \u226516 \u6761\u6216 \u226525 \u79d2\u6512\u6279\u843d\u76d8\u3002</p></td></tr><tr><td><code>X-KV-TTL</code></td><td><span class=\"loc\">header</span></td><td><code>integer</code></td><td><p>TTL \u79d2\u6570\u7684\u53e6\u4e00\u79cd\u4f20\u6cd5\uff1b\u67e5\u8be2\u53c2\u6570 <code>?ttl=</code> \u4f18\u5148\u3002\u975e\u6cd5\u503c\u89c6\u4e3a\u4e0d\u8fc7\u671f\u3002</p></td></tr><tr><td><code>X-KV-Meta</code></td><td><span class=\"loc\">header</span></td><td><code>string</code></td><td><p>\u81ea\u5b9a\u4e49\u5143\u4fe1\u606f\uff0c\u5fc5\u987b\u662f JSON\uff08\u574f JSON \u2192 <code>400 request.meta</code>\uff09\uff0c\u5e8f\u5217\u5316\u540e \u22641KB\uff08\u8d85 \u2192 <code>413 kv.meta_too_large</code>\uff09\u3002 \u5e26\u5b83\u8be5\u6b21\u5199\u591a\u82b1 1 \u6b21 KV\uff08\u53e6\u5b58 <code>m1.*</code> \u4fe1\u5c01\uff09\uff1b\u8bfb\u53d6\u7528 <code>GET /v1/kv/{key}?full=1</code>\u3002</p></td></tr></table>\n\n<h4>\u54cd\u5e94</h4><table><tr><th>\u7801 \u00b7 \u8bf4\u660e</th></tr><tr><td><span class=\"pill s2\">201</span></td><td><p>\u5df2\u5199\u5165\uff08\u4ee5\u672c\u54cd\u5e94\u4e3a\u6743\u5a01\uff0c\u522b\u7acb\u523b\u8de8 POP \u56de\u8bfb\uff09</p><div class=\"loc\">\u54cd\u5e94\u5934\uff1a<code>ETag</code> <code>X-Kv-Ops</code></div><details><summary>\u7ed3\u6784 <code>object</code></summary><table><tr><th>\u5b57\u6bb5</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>key</code> <span class=\"req\">required</span></td><td><code>string</code></td><td></td></tr><tr><td><code>size</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td><p>\u5b58\u5165\u5b57\u8282\u6570\uff08<code>string</code> \u6309 UTF-8 \u5b57\u8282\u8ba1\uff0c\u4e0d\u662f\u5b57\u7b26\u6570\uff09</p></td></tr><tr><td><code>etag</code> <span class=\"req\">required</span></td><td><code>string</code></td><td><p>\u4e0e\u540e\u7eed <code>GET</code> \u7684 <code>ETag</code> \u5934\u4e00\u81f4\uff0c\u53ef\u76f4\u63a5\u7528\u4e8e <code>If-None-Match</code></p></td></tr><tr><td><code>ttl</code></td><td><code>integer | null</code></td><td><p>\u5b9e\u9645\u751f\u6548\u7684\u8bf7\u6c42\u79d2\u6570\uff1b\u672a\u8bbe\u7f6e\u4e3a null</p></td></tr><tr><td><code>ttlEnforced</code> <span class=\"req\">required</span></td><td><code>boolean</code></td><td><p>\u2605 \u56fa\u5b9a <code>false</code>\uff08\u771f\u673a\u5b9a\u6848\uff1a\u8fb9\u7f18\u51fd\u6570\u4fa7\u65e0\u539f\u751f TTL\uff09\u3002<code>true</code> \u53ea\u5728\u6709\u4eba\u663e\u5f0f\u8bbe <code>KV_NATIVE_TTL=true</code> \u65f6\u51fa\u73b0\uff0c\u4f46\u90a3\u53ea\u662f\"\u6309\u8bf7\u6c42\u8bed\u4e49\u4f20\u53c2\"\uff0c\u5e73\u53f0\u4ecd\u5ffd\u7565\u3002</p></td></tr><tr><td><code>expires</code></td><td><code>integer | null</code></td><td><p>\u4ec5 <code>ttlEnforced=true</code> \u624d\u6709\u503c\uff1b\u8f6f\u8fc7\u671f\u6a21\u5f0f\u6052\u4e3a null</p></td></tr><tr><td><code>softExpiresAt</code></td><td><code>integer | null</code></td><td><p>\u8f6f\u8fc7\u671f\u65f6\u523b\uff08Unix \u79d2\uff09\u3002\u4e0d\u4ee3\u8868\u952e\u88ab\u5220\u6389</p></td></tr><tr><td><code>ttlNote</code></td><td><code>string</code></td><td><p>\u5e26 ttl \u65f6\u7ed9\u51fa\"\u952e\u4e0d\u4f1a\u81ea\u52a8\u6d88\u5931\"\u7684\u63d0\u793a</p></td></tr><tr><td><code>contentType</code></td><td><code>string | null</code></td><td><p>\u7531 key \u6269\u5c55\u540d\u63a8\u65ad\uff08\u767d\u540d\u5355\uff09\uff0c\u6216 <code>X-KV-Meta</code> \u8986\u76d6\u503c</p></td></tr><tr><td><code>consistency</code></td><td><code>string</code></td><td></td></tr><tr><td><code>propagationSecondsMax</code></td><td><code>integer</code></td><td><p>\u8de8 POP \u53ef\u89c1\u7684\u6700\u5927\u5ef6\u8fdf\u4e0a\u754c\uff08\u5b98\u65b9 60s \u53e3\u5f84\u504f\u4e50\u89c2\uff0c\u5b9e\u6d4b\u6309 300s \u89c4\u5212\uff09</p></td></tr><tr><td><code>kvOps</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td><p>\u672c\u6b21\u6d88\u8017\uff1b\u4e0e\u54cd\u5e94\u5934 <code>x-kv-ops</code> \u4e00\u81f4</p></td></tr></table></details></td></tr><tr><td><span class=\"pill s4\">400</span></td><td></td></tr><tr><td><span class=\"pill s4\">401</span></td><td></td></tr><tr><td><span class=\"pill s4\">403</span></td><td></td></tr><tr><td><span class=\"pill s4\">409</span></td><td></td></tr><tr><td><span class=\"pill s4\">413</span></td><td></td></tr><tr><td><span class=\"pill s4\">429</span></td><td></td></tr><tr><td><span class=\"pill s5\">507</span></td><td><p>namespace \u5bb9\u91cf\u8017\u5c3d\uff08\u5e73\u53f0 QuotaFull\uff09</p><details><summary>\u7ed3\u6784 <code>object</code></summary><table><tr><th>\u5b57\u6bb5</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>error</code> <span class=\"req\">required</span></td><td><code>object</code></td><td></td></tr></table></details></td></tr></table>\n<h4>\u8c03\u7528\u8303\u4f8b</h4><pre><code>curl -s https://kvcache.731001.xyz/v1/kv/&lt;key&gt; \\\n  -H \"Authorization: Bearer $KV_TOKEN\" \\\n  --data-binary \"\u503c\u539f\u6587\"</code></pre>\n</div></article>\n<article id=\"post-v1-kv-key\">\n<div class=\"ah\"><span class=\"m POST\">POST</span><span class=\"p\">/v1/kv/{key}</span><span class=\"s\">\u540c PUT\uff08REST \u517c\u5bb9\u522b\u540d\uff0cAwesomeKV \u8bed\u4e49\uff09</span></div>\n<div class=\"ab\">\n<p>\u4e0e <code>PUT /v1/kv/{key}</code> \u5b8c\u5168\u7b49\u4ef7\uff0c\u4e3a\u4e86\u517c\u5bb9\u4e0a\u6e38\u5ba2\u6237\u7aef\u4e60\u60ef\u4fdd\u7559\u3002</p>\n<div class=\"kv\"><div><b>operationId</b><code>postObject</code></div><div><b>\u5206\u7ec4</b>objects</div><div><b>\u9274\u6743</b>storeToken / storeTokenOrAnon</div></div>\n<h4>\u53c2\u6570</h4><table><tr><th>\u540d\u79f0</th><th>\u4f4d\u7f6e</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>key</code> <span class=\"req\">required</span></td><td><span class=\"loc\">path</span></td><td><code>string</code></td><td><p>\u5bf9\u8c61\u952e\u3002URL \u91cc\u8bf7 percent-encode\uff1b\u670d\u52a1\u7aef\u53ea\u53d6 pathname\uff08<strong>query \u4e00\u5f8b\u5f53\u53c2\u6570\uff0c\u4e0d\u4f1a\u6c61\u67d3\u952e\u540d</strong>\uff09\u3002 \u2264240 \u5b57\u8282\uff08UTF-8\uff09\uff1b\u975e <code>[A-Za-z0-9_-]</code> \u7684\u952e\u8d70 base64url \u901a\u9053\u5b58\u50a8\uff0c\u8bfb\u53d6\u65f6\u539f\u540d\u8fd8\u539f\u3002 \u8d85\u8fc7 240 \u5b57\u8282 \u2192 <code>400 kv.key_too_long</code>\uff080 \u6b21 KV\uff09\u3002</p></td></tr><tr><td><code>Authorization</code></td><td><span class=\"loc\">header</span></td><td><code>string</code></td><td><p><code>Bearer kv1.&lt;kid&gt;.&lt;payload&gt;.&lt;sig&gt;</code>\uff08store \u4ee4\u724c\uff09\u6216 <code>Bearer &lt;KV_ADMIN_TOKEN&gt;</code>\uff08/debug/*\uff09\u3002 \u4e5f\u53ef\u7528 <code>X-KV-Token</code> \u4f20\u4ee4\u724c\uff08\u53d7 CORS <code>Access-Control-Allow-Headers</code> \u767d\u540d\u5355\u653e\u884c\uff09\u3002</p></td></tr><tr><td><code>If-None-Match</code></td><td><span class=\"loc\">header</span></td><td><code>string</code></td><td><p>\u4f20\u672c\u63a5\u53e3\u7ed9\u7684 <code>ETag</code> \u2192 \u547d\u4e2d\u8fd4\u56de <code>304</code>\uff08\u4ecd\u82b1 1 \u6b21 KV\uff0c\u7701\u7684\u662f\u5e26\u5bbd\uff09\u3002 \u4f20 <code>*</code>\uff08\u4ec5 PUT/POST\uff09\u2192 \"\u4ec5\u5728\u952e\u4e0d\u5b58\u5728\u65f6\u5199\"\uff0c\u5df2\u5b58\u5728\u8fd4\u56de <code>409 kv.condition_failed</code>\uff1b \u8be5\u5224\u5b9a\u6392\u5728\u4efb\u4f55 KV \u5199\u4e4b\u524d\uff0c\u65e0\u9274\u6743\u533f\u540d\u6a21\u5f0f\u4e0d\u542f\u7528\u3002</p></td></tr><tr><td><code>ttl</code></td><td><span class=\"loc\">query</span></td><td><code>integer</code></td><td><p>\u8fc7\u671f\u79d2\u6570\uff0c\u4e5f\u63a5\u53d7\u8bf7\u6c42\u5934 <code>X-KV-TTL</code>\uff08\u67e5\u8be2\u53c2\u6570\u4f18\u5148\uff09\u3002\u94b3\u5236\u8303\u56f4 5\u201331536000\uff1b\u975e\u6cd5\u503c\u89c6\u4e3a\u4e0d\u8fc7\u671f\u3002 \u2605 \u5e73\u53f0\u4fa7\u4e0d\u4f1a\u81ea\u52a8\u5220\u952e\uff08\u8be6\u89c1\u6587\u6863\u5f00\u5934\u7b2c 2 \u6761\uff09\uff1a\u8fd9\u662f<strong>\u8f6f\u8fc7\u671f</strong>\uff0c\u53ea\u5728 <code>?full=1</code> \u4e0e\u5217\u8868\u89c6\u56fe\u751f\u6548\u3002</p></td></tr><tr><td><code>sync</code></td><td><span class=\"loc\">query</span></td><td><code>string</code></td><td><p><code>1</code> = \u7acb\u523b\u628a\u5185\u5b58\u7d22\u5f15\u843d\u76d8\uff08+2 \u6b21 KV\uff1a1 \u8bfb 1 \u5199\uff09\uff0c\u8ba9<strong>\u5176\u4ed6 isolate/POP</strong> \u4e5f\u80fd\u770b\u5230\u5217\u8868\uff1b \u4e0d\u5e26\u65f6\u6309 \u226516 \u6761\u6216 \u226525 \u79d2\u6512\u6279\u843d\u76d8\u3002</p></td></tr></table>\n\n<h4>\u54cd\u5e94</h4><table><tr><th>\u7801 \u00b7 \u8bf4\u660e</th></tr><tr><td><span class=\"pill s2\">201</span></td><td><p>\u5df2\u5199\u5165</p><details><summary>\u7ed3\u6784 <code>object</code></summary><table><tr><th>\u5b57\u6bb5</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>key</code> <span class=\"req\">required</span></td><td><code>string</code></td><td></td></tr><tr><td><code>size</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td><p>\u5b58\u5165\u5b57\u8282\u6570\uff08<code>string</code> \u6309 UTF-8 \u5b57\u8282\u8ba1\uff0c\u4e0d\u662f\u5b57\u7b26\u6570\uff09</p></td></tr><tr><td><code>etag</code> <span class=\"req\">required</span></td><td><code>string</code></td><td><p>\u4e0e\u540e\u7eed <code>GET</code> \u7684 <code>ETag</code> \u5934\u4e00\u81f4\uff0c\u53ef\u76f4\u63a5\u7528\u4e8e <code>If-None-Match</code></p></td></tr><tr><td><code>ttl</code></td><td><code>integer | null</code></td><td><p>\u5b9e\u9645\u751f\u6548\u7684\u8bf7\u6c42\u79d2\u6570\uff1b\u672a\u8bbe\u7f6e\u4e3a null</p></td></tr><tr><td><code>ttlEnforced</code> <span class=\"req\">required</span></td><td><code>boolean</code></td><td><p>\u2605 \u56fa\u5b9a <code>false</code>\uff08\u771f\u673a\u5b9a\u6848\uff1a\u8fb9\u7f18\u51fd\u6570\u4fa7\u65e0\u539f\u751f TTL\uff09\u3002<code>true</code> \u53ea\u5728\u6709\u4eba\u663e\u5f0f\u8bbe <code>KV_NATIVE_TTL=true</code> \u65f6\u51fa\u73b0\uff0c\u4f46\u90a3\u53ea\u662f\"\u6309\u8bf7\u6c42\u8bed\u4e49\u4f20\u53c2\"\uff0c\u5e73\u53f0\u4ecd\u5ffd\u7565\u3002</p></td></tr><tr><td><code>expires</code></td><td><code>integer | null</code></td><td><p>\u4ec5 <code>ttlEnforced=true</code> \u624d\u6709\u503c\uff1b\u8f6f\u8fc7\u671f\u6a21\u5f0f\u6052\u4e3a null</p></td></tr><tr><td><code>softExpiresAt</code></td><td><code>integer | null</code></td><td><p>\u8f6f\u8fc7\u671f\u65f6\u523b\uff08Unix \u79d2\uff09\u3002\u4e0d\u4ee3\u8868\u952e\u88ab\u5220\u6389</p></td></tr><tr><td><code>ttlNote</code></td><td><code>string</code></td><td><p>\u5e26 ttl \u65f6\u7ed9\u51fa\"\u952e\u4e0d\u4f1a\u81ea\u52a8\u6d88\u5931\"\u7684\u63d0\u793a</p></td></tr><tr><td><code>contentType</code></td><td><code>string | null</code></td><td><p>\u7531 key \u6269\u5c55\u540d\u63a8\u65ad\uff08\u767d\u540d\u5355\uff09\uff0c\u6216 <code>X-KV-Meta</code> \u8986\u76d6\u503c</p></td></tr><tr><td><code>consistency</code></td><td><code>string</code></td><td></td></tr><tr><td><code>propagationSecondsMax</code></td><td><code>integer</code></td><td><p>\u8de8 POP \u53ef\u89c1\u7684\u6700\u5927\u5ef6\u8fdf\u4e0a\u754c\uff08\u5b98\u65b9 60s \u53e3\u5f84\u504f\u4e50\u89c2\uff0c\u5b9e\u6d4b\u6309 300s \u89c4\u5212\uff09</p></td></tr><tr><td><code>kvOps</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td><p>\u672c\u6b21\u6d88\u8017\uff1b\u4e0e\u54cd\u5e94\u5934 <code>x-kv-ops</code> \u4e00\u81f4</p></td></tr></table></details></td></tr><tr><td><span class=\"pill s4\">401</span></td><td></td></tr><tr><td><span class=\"pill s4\">403</span></td><td></td></tr><tr><td><span class=\"pill s4\">413</span></td><td></td></tr><tr><td><span class=\"pill s4\">429</span></td><td></td></tr></table>\n<h4>\u8c03\u7528\u8303\u4f8b</h4><pre><code>curl -s https://kvcache.731001.xyz/v1/kv/&lt;key&gt; \\\n  -H \"Authorization: Bearer $KV_TOKEN\" \\\n  --data-binary \"\u503c\u539f\u6587\"</code></pre>\n</div></article>\n<article id=\"delete-v1-kv-key\">\n<div class=\"ah\"><span class=\"m DELETE\">DELETE</span><span class=\"p\">/v1/kv/{key}</span><span class=\"s\">\u5220\u503c\uff081 \u6b21 KV\uff1b**\u9700\u8981 w**\uff09</span></div>\n<div class=\"ab\">\n<p>\u5b98\u65b9\u8bed\u4e49\uff1a\u952e\u4e0d\u5b58\u5728\u65f6 <code>delete()</code> \u4e5f resolve false \u2192 \u5e42\u7b49\uff0c\u91cd\u8dd1\u65e0\u5bb3\u3002 <code>?full=1</code> \u989d\u5916\u5220 <code>m1.*</code>\uff08+1 \u6b21\uff09\u3002\u7d22\u5f15\u8bb0\u8d26\u4f1a\u7acb\u5373\u66f4\u65b0\uff08\u6512\u6279\u843d\u76d8\uff0c\u6216 <code>?sync=1</code> \u5f3a\u5236\uff09\u3002</p>\n<div class=\"kv\"><div><b>operationId</b><code>deleteObject</code></div><div><b>\u5206\u7ec4</b>objects</div><div><b>\u9274\u6743</b>storeToken / storeTokenOrAnon</div></div>\n<h4>\u53c2\u6570</h4><table><tr><th>\u540d\u79f0</th><th>\u4f4d\u7f6e</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>key</code> <span class=\"req\">required</span></td><td><span class=\"loc\">path</span></td><td><code>string</code></td><td><p>\u5bf9\u8c61\u952e\u3002URL \u91cc\u8bf7 percent-encode\uff1b\u670d\u52a1\u7aef\u53ea\u53d6 pathname\uff08<strong>query \u4e00\u5f8b\u5f53\u53c2\u6570\uff0c\u4e0d\u4f1a\u6c61\u67d3\u952e\u540d</strong>\uff09\u3002 \u2264240 \u5b57\u8282\uff08UTF-8\uff09\uff1b\u975e <code>[A-Za-z0-9_-]</code> \u7684\u952e\u8d70 base64url \u901a\u9053\u5b58\u50a8\uff0c\u8bfb\u53d6\u65f6\u539f\u540d\u8fd8\u539f\u3002 \u8d85\u8fc7 240 \u5b57\u8282 \u2192 <code>400 kv.key_too_long</code>\uff080 \u6b21 KV\uff09\u3002</p></td></tr><tr><td><code>Authorization</code></td><td><span class=\"loc\">header</span></td><td><code>string</code></td><td><p><code>Bearer kv1.&lt;kid&gt;.&lt;payload&gt;.&lt;sig&gt;</code>\uff08store \u4ee4\u724c\uff09\u6216 <code>Bearer &lt;KV_ADMIN_TOKEN&gt;</code>\uff08/debug/*\uff09\u3002 \u4e5f\u53ef\u7528 <code>X-KV-Token</code> \u4f20\u4ee4\u724c\uff08\u53d7 CORS <code>Access-Control-Allow-Headers</code> \u767d\u540d\u5355\u653e\u884c\uff09\u3002</p></td></tr><tr><td><code>If-None-Match</code></td><td><span class=\"loc\">header</span></td><td><code>string</code></td><td><p>\u4f20\u672c\u63a5\u53e3\u7ed9\u7684 <code>ETag</code> \u2192 \u547d\u4e2d\u8fd4\u56de <code>304</code>\uff08\u4ecd\u82b1 1 \u6b21 KV\uff0c\u7701\u7684\u662f\u5e26\u5bbd\uff09\u3002 \u4f20 <code>*</code>\uff08\u4ec5 PUT/POST\uff09\u2192 \"\u4ec5\u5728\u952e\u4e0d\u5b58\u5728\u65f6\u5199\"\uff0c\u5df2\u5b58\u5728\u8fd4\u56de <code>409 kv.condition_failed</code>\uff1b \u8be5\u5224\u5b9a\u6392\u5728\u4efb\u4f55 KV \u5199\u4e4b\u524d\uff0c\u65e0\u9274\u6743\u533f\u540d\u6a21\u5f0f\u4e0d\u542f\u7528\u3002</p></td></tr><tr><td><code>full</code></td><td><span class=\"loc\">query</span></td><td><code>string</code></td><td><p><code>1</code> = \u591a\u8bfb\u4e00\u6b21 <code>m1.*</code> \u4fe1\u5c01\uff0c\u8fd4\u56de JSON \u5143\u4fe1\u606f\u89c6\u56fe\uff08\u542b <code>meta</code> / <code>expires</code> / \u7f16\u7801\u540e\u7684\u503c\uff09\uff0c+1 \u6b21 KV\u3002 \u5728 <code>DELETE /v1/stores/me</code> \u4e0a\u542b\u4e49\u4e0d\u540c\uff1a\u540c\u65f6\u5220\u9664 <code>m1.*</code> \u5143\u4fe1\u606f\u952e\uff08\u6bcf\u952e 2 \u6b21\u5220\uff09\u3002</p></td></tr><tr><td><code>sync</code></td><td><span class=\"loc\">query</span></td><td><code>string</code></td><td><p><code>1</code> = \u7acb\u523b\u628a\u5185\u5b58\u7d22\u5f15\u843d\u76d8\uff08+2 \u6b21 KV\uff1a1 \u8bfb 1 \u5199\uff09\uff0c\u8ba9<strong>\u5176\u4ed6 isolate/POP</strong> \u4e5f\u80fd\u770b\u5230\u5217\u8868\uff1b \u4e0d\u5e26\u65f6\u6309 \u226516 \u6761\u6216 \u226525 \u79d2\u6512\u6279\u843d\u76d8\u3002</p></td></tr></table>\n\n<h4>\u54cd\u5e94</h4><table><tr><th>\u7801 \u00b7 \u8bf4\u660e</th></tr><tr><td><span class=\"pill s2\">200</span></td><td><p>\u5df2\u5904\u7406</p><div class=\"loc\">\u54cd\u5e94\u5934\uff1a<code>X-Kv-Ops</code></div><details><summary>\u7ed3\u6784 <code>object</code></summary><table><tr><th>\u5b57\u6bb5</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>key</code> <span class=\"req\">required</span></td><td><code>string</code></td><td></td></tr><tr><td><code>deleted</code> <span class=\"req\">required</span></td><td><code>boolean</code></td><td><p>false = \u952e\u672c\u6765\u5c31\u4e0d\u5b58\u5728\uff08\u4e0d\u662f\u9519\u8bef\uff09</p></td></tr><tr><td><code>kvOps</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td></td></tr></table></details></td></tr><tr><td><span class=\"pill s4\">401</span></td><td></td></tr><tr><td><span class=\"pill s4\">403</span></td><td></td></tr><tr><td><span class=\"pill s4\">429</span></td><td></td></tr></table>\n<h4>\u8c03\u7528\u8303\u4f8b</h4><pre><code>curl -s https://kvcache.731001.xyz/v1/kv/&lt;key&gt; \\\n  -H \"Authorization: Bearer $KV_TOKEN\"</code></pre>\n</div></article>\n<article id=\"head-v1-kv-key\">\n<div class=\"ah\"><span class=\"m HEAD\">HEAD</span><span class=\"p\">/v1/kv/{key}</span><span class=\"s\">\u53ea HEAD\uff081 \u6b21 KV\uff1b\u9700\u8981 r\uff09</span></div>\n<div class=\"ab\">\n<p>\u9274\u6743\u4e0e\u5224\u5b9a\u8def\u5f84\u4e0e GET \u5b8c\u5168\u4e00\u81f4\uff0c\u4ee3\u4ef7\u540c\u4e3a <strong>1 \u6b21 KV</strong>\uff08\u5b9e\u73b0\u91cc\u4ecd\u628a\u503c\u8bfb\u51fa\u6765\u518d\u4e22\u5f03 body\uff0c <strong>\u4e0d\u662f range 0-0 \u8bf7\u6c42</strong>\uff0c\u6240\u4ee5\u522b\u6307\u671b HEAD \u66f4\u4fbf\u5b9c\uff1b\u7701\u7684\u662f\u4e0b\u884c\u6d41\u91cf\uff09\u3002</p>\n<div class=\"kv\"><div><b>operationId</b><code>headObject</code></div><div><b>\u5206\u7ec4</b>objects</div><div><b>\u9274\u6743</b>storeToken / storeTokenOrAnon</div></div>\n<h4>\u53c2\u6570</h4><table><tr><th>\u540d\u79f0</th><th>\u4f4d\u7f6e</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>key</code> <span class=\"req\">required</span></td><td><span class=\"loc\">path</span></td><td><code>string</code></td><td><p>\u5bf9\u8c61\u952e\u3002URL \u91cc\u8bf7 percent-encode\uff1b\u670d\u52a1\u7aef\u53ea\u53d6 pathname\uff08<strong>query \u4e00\u5f8b\u5f53\u53c2\u6570\uff0c\u4e0d\u4f1a\u6c61\u67d3\u952e\u540d</strong>\uff09\u3002 \u2264240 \u5b57\u8282\uff08UTF-8\uff09\uff1b\u975e <code>[A-Za-z0-9_-]</code> \u7684\u952e\u8d70 base64url \u901a\u9053\u5b58\u50a8\uff0c\u8bfb\u53d6\u65f6\u539f\u540d\u8fd8\u539f\u3002 \u8d85\u8fc7 240 \u5b57\u8282 \u2192 <code>400 kv.key_too_long</code>\uff080 \u6b21 KV\uff09\u3002</p></td></tr><tr><td><code>Authorization</code></td><td><span class=\"loc\">header</span></td><td><code>string</code></td><td><p><code>Bearer kv1.&lt;kid&gt;.&lt;payload&gt;.&lt;sig&gt;</code>\uff08store \u4ee4\u724c\uff09\u6216 <code>Bearer &lt;KV_ADMIN_TOKEN&gt;</code>\uff08/debug/*\uff09\u3002 \u4e5f\u53ef\u7528 <code>X-KV-Token</code> \u4f20\u4ee4\u724c\uff08\u53d7 CORS <code>Access-Control-Allow-Headers</code> \u767d\u540d\u5355\u653e\u884c\uff09\u3002</p></td></tr><tr><td><code>If-None-Match</code></td><td><span class=\"loc\">header</span></td><td><code>string</code></td><td><p>\u4f20\u672c\u63a5\u53e3\u7ed9\u7684 <code>ETag</code> \u2192 \u547d\u4e2d\u8fd4\u56de <code>304</code>\uff08\u4ecd\u82b1 1 \u6b21 KV\uff0c\u7701\u7684\u662f\u5e26\u5bbd\uff09\u3002 \u4f20 <code>*</code>\uff08\u4ec5 PUT/POST\uff09\u2192 \"\u4ec5\u5728\u952e\u4e0d\u5b58\u5728\u65f6\u5199\"\uff0c\u5df2\u5b58\u5728\u8fd4\u56de <code>409 kv.condition_failed</code>\uff1b \u8be5\u5224\u5b9a\u6392\u5728\u4efb\u4f55 KV \u5199\u4e4b\u524d\uff0c\u65e0\u9274\u6743\u533f\u540d\u6a21\u5f0f\u4e0d\u542f\u7528\u3002</p></td></tr></table>\n\n<h4>\u54cd\u5e94</h4><table><tr><th>\u7801 \u00b7 \u8bf4\u660e</th></tr><tr><td><span class=\"pill s2\">200</span></td><td><p>\u5b58\u5728</p><div class=\"loc\">\u54cd\u5e94\u5934\uff1a<code>ETag</code> <code>X-Kv-Size</code> <code>X-Kv-Ops</code></div></td></tr><tr><td><span class=\"pill s4\">401</span></td><td></td></tr><tr><td><span class=\"pill s4\">403</span></td><td></td></tr><tr><td><span class=\"pill s4\">404</span></td><td></td></tr><tr><td><span class=\"pill s4\">429</span></td><td></td></tr></table>\n<h4>\u8c03\u7528\u8303\u4f8b</h4><pre><code>curl -s https://kvcache.731001.xyz/v1/kv/&lt;key&gt; \\\n  -H \"Authorization: Bearer $KV_TOKEN\"</code></pre>\n</div></article>\n<article id=\"get-v1-pub-store-key\">\n<div class=\"ah\"><span class=\"m GET\">GET</span><span class=\"p\">/v1/pub/{store}/{key}</span><span class=\"s\">\u516c\u5171\u8bfb\uff080\u20132 \u6b21 KV\uff0c\u547d\u4e2d\u8fb9\u7f18\u7f13\u5b58\u4e3a 0\uff09</span></div>\n<div class=\"ab\">\n<p>\u4e0d\u9700\u8981\u4ee4\u724c\uff0c\u4f46\u5fc5\u987b\u5148\u7531\u5e26 <code>p</code> \u7684\u4ee4\u724c\u8c03\u7528 <code>POST /v1/stores/me/public</code> \u5f00\u542f\uff08\u5426\u5219 <code>403 store.private</code>\uff09\u3002 \u7f13\u5b58\u7b56\u7565\u5206\u4e24\u5c42\uff1a</p><ol><li>\u51fd\u6570\u5185\u7f6e Cache API\uff08<code>x-edge-cache: HIT/MISS/OFF</code>\uff09\u2014\u2014 <strong>\u4e0d\u5360\u7528\u7ad9\u70b9\u300c\u7f13\u5b58\u89c4\u5219\u300d\u6761\u6570</strong>\uff0c</li><li>\u547d\u4e2d\u65f6 <code>x-kv-ops: 0</code>\uff1b\u5b98\u65b9\u7ea6\u675f\uff1a\u7f13\u5b58\u952e\u5fc5\u987b\u662f <code>http://</code> \u5f62\u5f0f\u3001TTL \u53ea\u80fd\u9760\u54cd\u5e94 <code>max-age</code>\u3001<strong>\u4e0d\u652f\u6301\u4e3b\u52a8\u5237\u65b0</strong>\uff1b</li><li>CDN \u5c42\u7f13\u5b58\uff08\u751f\u4ea7\u54cd\u5e94\u5934 <code>cache-control: public, max-age=60, s-maxage=86400</code>\uff09\u3002</li></ol><p>\u26a0\ufe0f \u56e0\u6b64\"\u5173\u6389\u516c\u5171\u8bfb\"\u6216\"\u5220\u6389\u503c\"<strong>\u4e0d\u4f1a\u7acb\u523b\u8ba9\u5185\u5bb9\u6d88\u5931</strong>\uff1a\u5b9e\u6d4b\u4e0b\u7ebf\u4f20\u64ad\u7ea6 60s\uff0c\u800c <code>s-maxage</code> \u80fd\u8ba9\u65e7\u5185\u5bb9\u6d3b\u5230\u4e00\u5929\u3002    \u9700\u8981\u5373\u65f6\u65ad\u4f9b\u5fc5\u987b\u53e6\u5916\u8c03 PurgeCaches\u3002 \u5b89\u5168\uff1a<code>X-Content-Type-Options: nosniff</code> + CSP sandbox + \u5371\u9669\u6269\u5c55\u540d\uff08html/svg/php/exe/\u2026\uff09\u4e00\u5f8b \u964d\u7ea7\u4e3a <code>application/octet-stream</code>\uff0c\u9632\u6b62\u516c\u5171\u8bfb URL \u53d8\u6210\u540c\u57df XSS / \u9493\u9c7c\u8f7d\u4f53\u3002 \u4e0d\u8981\u6c42\u4ee4\u724c \u21d2 \u5185\u5bb9\u4e00\u5f8b\u6309\u516c\u5f00\u5904\u7406\uff0c<strong>\u4e0d\u8981\u5f80\u5f00\u4e86\u516c\u5171\u8bfb\u7684 store \u91cc\u653e\u79c1\u5bc6\u6570\u636e</strong>\u3002</p>\n<div class=\"kv\"><div><b>operationId</b><code>getPublicObject</code></div><div><b>\u5206\u7ec4</b>public</div><div><b>\u9274\u6743</b>\u533f\u540d\u53ef\u8bbf\u95ee</div></div>\n<h4>\u53c2\u6570</h4><table><tr><th>\u540d\u79f0</th><th>\u4f4d\u7f6e</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>store</code> <span class=\"req\">required</span></td><td><span class=\"loc\">path</span></td><td><code>string</code></td><td><p>store id\uff08<code>s_</code> + \u6700\u591a 8 \u4f4d\u5b89\u5168\u5b57\u7b26\uff09\uff0c\u7531 <code>POST /v1/stores</code> \u8fd4\u56de\u3002\u516c\u5171\u8bfb\u9762\u53ea\u63a5\u53d7\u6b64\u683c\u5f0f\u3002</p></td></tr><tr><td><code>key</code> <span class=\"req\">required</span></td><td><span class=\"loc\">path</span></td><td><code>string</code></td><td><p>\u5bf9\u8c61\u952e\u3002URL \u91cc\u8bf7 percent-encode\uff1b\u670d\u52a1\u7aef\u53ea\u53d6 pathname\uff08<strong>query \u4e00\u5f8b\u5f53\u53c2\u6570\uff0c\u4e0d\u4f1a\u6c61\u67d3\u952e\u540d</strong>\uff09\u3002 \u2264240 \u5b57\u8282\uff08UTF-8\uff09\uff1b\u975e <code>[A-Za-z0-9_-]</code> \u7684\u952e\u8d70 base64url \u901a\u9053\u5b58\u50a8\uff0c\u8bfb\u53d6\u65f6\u539f\u540d\u8fd8\u539f\u3002 \u8d85\u8fc7 240 \u5b57\u8282 \u2192 <code>400 kv.key_too_long</code>\uff080 \u6b21 KV\uff09\u3002</p></td></tr><tr><td><code>download</code></td><td><span class=\"loc\">query</span></td><td><code>string</code></td><td><p><code>1</code> = \u516c\u5171\u8bfb\u5f3a\u5236 <code>Content-Disposition: attachment</code>\uff08\u6587\u4ef6\u540d\u53d6 key \u7684 basename\uff09\u3002</p></td></tr><tr><td><code>full</code></td><td><span class=\"loc\">query</span></td><td><code>string</code></td><td><p><code>1</code> = \u591a\u8bfb\u4e00\u6b21 <code>m1.*</code> \u4fe1\u5c01\uff0c\u8fd4\u56de JSON \u5143\u4fe1\u606f\u89c6\u56fe\uff08\u542b <code>meta</code> / <code>expires</code> / \u7f16\u7801\u540e\u7684\u503c\uff09\uff0c+1 \u6b21 KV\u3002 \u5728 <code>DELETE /v1/stores/me</code> \u4e0a\u542b\u4e49\u4e0d\u540c\uff1a\u540c\u65f6\u5220\u9664 <code>m1.*</code> \u5143\u4fe1\u606f\u952e\uff08\u6bcf\u952e 2 \u6b21\u5220\uff09\u3002</p></td></tr></table>\n\n<h4>\u54cd\u5e94</h4><table><tr><th>\u7801 \u00b7 \u8bf4\u660e</th></tr><tr><td><span class=\"pill s2\">200</span></td><td><p>\u5185\u5bb9</p><div class=\"loc\">\u54cd\u5e94\u5934\uff1a<code>ETag</code> <code>X-Kv-Size</code> <code>X-Kv-Ops</code> <code>X-Edge-Cache</code> <code>Cache-Control</code> <code>Content-Disposition</code> <code>Content-Type</code></div><details><summary>\u7ed3\u6784 <code>object</code></summary><table><tr><th>\u5b57\u6bb5</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>key</code> <span class=\"req\">required</span></td><td><code>string</code></td><td></td></tr><tr><td><code>size</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td></td></tr><tr><td><code>etag</code> <span class=\"req\">required</span></td><td><code>string</code></td><td></td></tr><tr><td><code>contentType</code></td><td><code>string | null</code></td><td></td></tr><tr><td><code>expires</code></td><td><code>integer | null</code></td><td><p>\u8f6f\u8fc7\u671f\u65f6\u523b\uff1b\u672a\u8fc7\u671f\u65f6\u8bfb\u5230\u5df2\u8fc7\u671f \u2192 \u8f6c <code>410 kv.expired</code></p></td></tr><tr><td><code>meta</code></td><td><code>object | null</code></td><td><p>\u5199\u5165\u65f6 <code>X-KV-Meta</code> \u7684\u539f\u6837\u5185\u5bb9\uff08\u22641KB\uff09</p></td></tr><tr><td><code>value</code> <span class=\"req\">required</span></td><td><code>object</code></td><td><p>\u53ea\u6709\u5728 JSON \u54cd\u5e94\u91cc\u56de\u4f20\u503c\u65f6\u624d\u5305\u4e00\u5c42\uff08<code>:batchGet</code>\u3001<code>?full=1</code>\uff09\u3002 \u666e\u901a <code>GET /v1/kv/{key}</code> \u76f4\u63a5\u56de\u539f\u59cb\u5b57\u8282\uff0c<strong>\u6ca1\u6709 JSON \u4fe1\u5c01</strong>\u3002</p></td></tr><tr><td><code>kvOps</code> <span class=\"req\">required</span></td><td><code>integer</code></td><td></td></tr></table></details></td></tr><tr><td><span class=\"pill s3\">304</span></td><td><p>If-None-Match \u547d\u4e2d\uff08\u4ecd\u4f1a\u5148\u8bfb\u503c\u7b97 ETag\uff0c\u82b1 1\u20132 \u6b21 KV\uff09</p></td></tr><tr><td><span class=\"pill s4\">400</span></td><td><p><code>request.invalid</code> \u2014\u2014 \u8def\u5f84\u5c11\u4e00\u6bb5\uff08\u7528\u6cd5\u5fc5\u987b\u662f /v1/pub/{store}/{key}\uff09\u6216 store id \u4e0d\u5408 <code>^[A-Za-z0-9_-]{4,20}$</code></p><details><summary>\u7ed3\u6784 <code>object</code></summary><table><tr><th>\u5b57\u6bb5</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>error</code> <span class=\"req\">required</span></td><td><code>object</code></td><td></td></tr></table></details></td></tr><tr><td><span class=\"pill s4\">403</span></td><td><p><code>store.private</code> \u2014\u2014 \u8be5 store \u6ca1\u5f00\u516c\u5171\u8bfb</p><details><summary>\u7ed3\u6784 <code>object</code></summary><table><tr><th>\u5b57\u6bb5</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>error</code> <span class=\"req\">required</span></td><td><code>object</code></td><td></td></tr></table></details></td></tr><tr><td><span class=\"pill s4\">404</span></td><td></td></tr><tr><td><span class=\"pill s4\">410</span></td><td></td></tr><tr><td><span class=\"pill s4\">429</span></td><td></td></tr></table>\n<h4>\u8c03\u7528\u8303\u4f8b</h4><pre><code>curl -s https://kvcache.731001.xyz/v1/pub/&lt;store&gt;/&lt;key&gt;</code></pre>\n</div></article>\n<article id=\"get--store-key\">\n<div class=\"ah\"><span class=\"m GET\">GET</span><span class=\"p\">/{store}/{key}</span><span class=\"s\">\u516c\u5171\u8bfb\u77ed\u522b\u79f0\uff08\u7b49\u4ef7\u4e8e /v1/pub/{store}/{key}\uff09</span></div>\n<div class=\"ab\">\n<p>\u53ea\u8bfb\uff1b\u975e GET/HEAD \u4e00\u5f8b <code>403 auth.scope_denied</code> \u4e14 0 \u6b21 KV\u3002 store id \u5fc5\u987b\u5339\u914d <code>^s_[A-Za-z0-9z]{4,12}$</code> \u4e14\u4e0d\u4e0e\u4fdd\u7559\u8def\u5f84\uff08<code>v1</code>/<code>meta</code>/<code>healthz</code>/<code>debug</code>\u2026\uff09\u51b2\u7a81\u3002</p>\n<div class=\"kv\"><div><b>operationId</b><code>getPublicObjectShort</code></div><div><b>\u5206\u7ec4</b>public</div><div><b>\u9274\u6743</b>\u533f\u540d\u53ef\u8bbf\u95ee</div></div>\n<h4>\u53c2\u6570</h4><table><tr><th>\u540d\u79f0</th><th>\u4f4d\u7f6e</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>store</code> <span class=\"req\">required</span></td><td><span class=\"loc\">path</span></td><td><code>string</code></td><td><p>store id\uff08<code>s_</code> + \u6700\u591a 8 \u4f4d\u5b89\u5168\u5b57\u7b26\uff09\uff0c\u7531 <code>POST /v1/stores</code> \u8fd4\u56de\u3002\u516c\u5171\u8bfb\u9762\u53ea\u63a5\u53d7\u6b64\u683c\u5f0f\u3002</p></td></tr><tr><td><code>key</code> <span class=\"req\">required</span></td><td><span class=\"loc\">path</span></td><td><code>string</code></td><td><p>\u5bf9\u8c61\u952e\u3002URL \u91cc\u8bf7 percent-encode\uff1b\u670d\u52a1\u7aef\u53ea\u53d6 pathname\uff08<strong>query \u4e00\u5f8b\u5f53\u53c2\u6570\uff0c\u4e0d\u4f1a\u6c61\u67d3\u952e\u540d</strong>\uff09\u3002 \u2264240 \u5b57\u8282\uff08UTF-8\uff09\uff1b\u975e <code>[A-Za-z0-9_-]</code> \u7684\u952e\u8d70 base64url \u901a\u9053\u5b58\u50a8\uff0c\u8bfb\u53d6\u65f6\u539f\u540d\u8fd8\u539f\u3002 \u8d85\u8fc7 240 \u5b57\u8282 \u2192 <code>400 kv.key_too_long</code>\uff080 \u6b21 KV\uff09\u3002</p></td></tr><tr><td><code>download</code></td><td><span class=\"loc\">query</span></td><td><code>string</code></td><td></td></tr></table>\n\n<h4>\u54cd\u5e94</h4><table><tr><th>\u7801 \u00b7 \u8bf4\u660e</th></tr><tr><td><span class=\"pill s2\">200</span></td><td><p>\u5185\u5bb9</p><div class=\"loc\">\u54cd\u5e94\u5934\uff1a<code>X-Edge-Cache</code> <code>X-Kv-Ops</code></div></td></tr><tr><td><span class=\"pill s4\">403</span></td><td></td></tr><tr><td><span class=\"pill s4\">404</span></td><td></td></tr></table>\n<h4>\u8c03\u7528\u8303\u4f8b</h4><pre><code>curl -s https://kvcache.731001.xyz/&lt;store&gt;/&lt;key&gt;</code></pre>\n</div></article>\n<article id=\"get-debug-echo\">\n<div class=\"ah\"><span class=\"m GET\">GET</span><span class=\"p\">/debug/echo</span><span class=\"s\">\u56de\u663e\u8bf7\u6c42\u5934\uff08KV_ADMIN_TOKEN\uff09</span></div>\n<div class=\"ab\">\n<p>\u7528\u9014\uff1a\u786e\u8ba4\u5ba2\u6237\u7aef\u771f\u5b9e IP \u843d\u5728\u54ea\u4e2a\u5934\uff08\u51b3\u5b9a\u5e73\u53f0\u9891\u6b21\u63a7\u5236\u89c4\u5219\u7684\"\u7279\u5f81\"\u600e\u4e48\u914d\uff09\u30020 \u6b21 KV\u3002 \u26a0\ufe0f \u4f1a\u628a\u5168\u90e8\u8bf7\u6c42\u5934\u8fd4\u56de\u7ed9\u8c03\u7528\u65b9\uff0c\u53ea\u5728\u7ba1\u7406\u5458\u6392\u67e5\u65f6\u7528\uff1b\u4ee4\u724c\u9519\u8bef \u2192 403\u3002</p>\n<div class=\"kv\"><div><b>operationId</b><code>debugEcho</code></div><div><b>\u5206\u7ec4</b>admin</div><div><b>\u9274\u6743</b>adminToken</div></div>\n\n\n<h4>\u54cd\u5e94</h4><table><tr><th>\u7801 \u00b7 \u8bf4\u660e</th></tr><tr><td><span class=\"pill s2\">200</span></td><td><p>\u65b9\u6cd5 / URL / \u5168\u90e8\u8bf7\u6c42\u5934</p><details><summary>\u7ed3\u6784 <code>object</code></summary><table><tr><th>\u5b57\u6bb5</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>method</code></td><td><code>string</code></td><td></td></tr><tr><td><code>url</code></td><td><code>string</code></td><td></td></tr><tr><td><code>headers</code></td><td><code>object</code></td><td></td></tr></table></details></td></tr><tr><td><span class=\"pill s4\">401</span></td><td></td></tr><tr><td><span class=\"pill s4\">403</span></td><td></td></tr></table>\n<h4>\u8c03\u7528\u8303\u4f8b</h4><pre><code>curl -s https://kvcache.731001.xyz/debug/echo \\\n  -H \"Authorization: Bearer $KV_TOKEN\"</code></pre>\n</div></article>\n<article id=\"get-debug-kv\">\n<div class=\"ah\"><span class=\"m GET\">GET</span><span class=\"p\">/debug/kv</span><span class=\"s\">TTL / namespace \u771f\u673a\u63a2\u9488\uff08KV_ADMIN_TOKEN\uff09</span></div>\n<div class=\"ab\">\n<p>\u5199\u4fa7\u540c\u65f6\u4f20 <code>expiration_ttl</code> / <code>expirationTtl</code> / <code>expiration</code> \u4e09\u79cd\u53c2\u6570\u540d\uff08\u7b49\u54ea\u5929\u5e73\u53f0\u652f\u6301\u5c31\u96f6\u6210\u672c\u751f\u6548\uff09\u3002 <code>step=write</code> \u5199\u63a2\u9488\u952e <code>__probe__last</code>\uff08\u503c\u91cc\u5e26 <code>{at,ttl}</code>\uff09\u5e76\u7acb\u523b\u56de\u8bfb\uff1b \u7b49\u5f85 <code>ttl+5s</code> \u4e4b\u540e <code>step=read</code>\uff1a<code>exists=false</code> \u2192 \u539f\u751f TTL \u751f\u6548\uff1b<code>exists=true</code>\uff08\u4e14 <code>elapsedSeconds &gt; ttl</code>\uff09\u2192 \u4e0d\u751f\u6548\u3002 \u2605 2026-12-25 \u5b9e\u6d4b\u7ed3\u8bba\uff1a<strong>\u4e0d\u751f\u6548</strong>\uff08elapsed 18s / 78s \u4e24\u6863\u90fd\u4ecd\u5728\uff09\u2192 \u9ed8\u8ba4\u5df2\u6539\u4e3a\u8f6f\u8fc7\u671f <code>KV_NATIVE_TTL=false</code>\u3002 \u63a2\u9488\u952e\u540d\u53ea\u7528 <code>[A-Za-z0-9_]</code>\uff0c\u4e0d\u542b\u5206\u9694\u7b26 <code>.</code>\uff0c\u907f\u514d\u4e0e\u4e1a\u52a1\u952e\u7a7a\u95f4\u7ea0\u7f20\u3002</p>\n<div class=\"kv\"><div><b>operationId</b><code>debugKv</code></div><div><b>\u5206\u7ec4</b>admin</div><div><b>\u9274\u6743</b>adminToken</div></div>\n<h4>\u53c2\u6570</h4><table><tr><th>\u540d\u79f0</th><th>\u4f4d\u7f6e</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>step</code></td><td><span class=\"loc\">query</span></td><td><code>string</code></td><td></td></tr><tr><td><code>ttl</code></td><td><span class=\"loc\">query</span></td><td><code>integer</code></td><td><p>\u63a2\u9488\u952e TTL \u79d2\uff08\u9ed8\u8ba4 5\uff0c\u6700\u5c0f 1\uff09</p></td></tr></table>\n\n<h4>\u54cd\u5e94</h4><table><tr><th>\u7801 \u00b7 \u8bf4\u660e</th></tr><tr><td><span class=\"pill s2\">200</span></td><td><p>\u63a2\u6d4b\u7ed3\u679c\uff08\u542b kvOps \u4e0e\u5224\u5b9a\u6587\u6848\uff09</p><details><summary>\u7ed3\u6784 <code>object</code></summary><table><tr><th>\u5b57\u6bb5</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>probe</code></td><td><code>string</code></td><td></td></tr><tr><td><code>supported</code></td><td><code>boolean | null</code></td><td><p>false = \u5e73\u53f0\u5ffd\u7565\u4e86 expiration \u53c2\u6570\uff08\u771f\u673a\u7ed3\u8bba\uff09</p></td></tr><tr><td><code>checked</code></td><td><code>array</code></td><td></td></tr><tr><td><code>note</code></td><td><code>string</code></td><td></td></tr></table></details></td></tr><tr><td><span class=\"pill s4\">401</span></td><td></td></tr><tr><td><span class=\"pill s4\">403</span></td><td></td></tr><tr><td><span class=\"pill s5\">500</span></td><td><p>config.namespace / store.namespace_missing \u2014\u2014 namespace \u8fd8\u6ca1\u5728\u63a7\u5236\u53f0\u5efa</p><details><summary>\u7ed3\u6784 <code>object</code></summary><table><tr><th>\u5b57\u6bb5</th><th>\u7c7b\u578b</th><th>\u8bf4\u660e</th></tr><tr><td><code>error</code> <span class=\"req\">required</span></td><td><code>object</code></td><td></td></tr></table></details></td></tr></table>\n<h4>\u8c03\u7528\u8303\u4f8b</h4><pre><code>curl -s https://kvcache.731001.xyz/debug/kv \\\n  -H \"Authorization: Bearer $KV_TOKEN\"</code></pre>\n</div></article>\n</div></div></div></div>\n<footer>\u672c\u9875\u7531 openapi.yaml \u5728\u6784\u5efa\u671f\u6e32\u67d3\uff08\u6e90\u6587\u4ef6 sha256 \u524d 12 \u4f4d = 29df26c02bc5\uff09\uff0c\u968f\u51fd\u6570\u4e00\u8d77\u53d1\u5e03\uff1b\u63a5\u53e3\u53d8\u66f4\u5fc5\u987b\u5148\u6539 openapi.yaml\uff0c\u4e0d\u63a5\u53d7\u7b2c\u4e8c\u4efd\u624b\u6284\u6587\u6863\u3002</footer>\n</body></html>";

  __exp.SPEC_HASH = SPEC_HASH;
  __exp.SPEC_OPS = SPEC_OPS;
  __exp.DOCS_HOME = DOCS_HOME;
  __exp.DOCS_API = DOCS_API;
  return __exp;
};
const __cache = {};
function __req(id) { return (__cache[id] ||= __defs[id]()); }
export default __req("index.js").default;