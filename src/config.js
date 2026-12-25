/**
 * config.js — 运行配置（ESA「函数变量」）与 HTTP 工具
 *
 * 函数变量位置：ESA 控制台 → 应用 → 构建信息 → 函数变量；勾选「加密存储」保存为密文，
 * 代码里读到的仍是明文。变量随版本绑定：改完必须重新 commit/deploy 才生效，
 * 因此**能热改的业务开关放 KV 的 cfg.global**（由控制面用 OpenAPI PutKv 写），函数变量只放密钥。
 *
 * 需要配置的变量：
 *   KV_NAMESPACE         默认 "kvcache"（必须先在控制台/OpenAPI CreateKvNamespace 建好）
 *   KV_SIGNING_SECRET    必填，签 store 令牌（泄露=可伪造令牌）
 *   KV_SIGNING_SECRET_2  可选，轮换期同时接受旧令牌
 *   KV_ADMIN_TOKEN       可选，/debug/echo 与管理动作用
 *   KV_BLOCKED_STORES    可选，逗号分隔的封禁 store id
 *   KV_REQUIRE_AUTH      可选，默认 true；false = 退化为上游 AwesomeKV 的无鉴权模式
 *   KV_SELF_SERVICE      可选，默认 true；false = 关闭自助建号
 *   KV_NATIVE_TTL        可选，默认 true（用 expiration_ttl）；false = 走软过期（多 1 次 m1 写）
 *   KV_BODY_MAX          可选，默认 262144（256KB）
 */

export const NAMESPACE = "kvcache";

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message || code);
    this.status = status;
    this.code = code;
  }
}

export function readConfig(env = {}) {
  const g = (k) => { try { return env?.[k]; } catch { return undefined; } };
  // ★ namespace 必须已在「ESA 控制台 → 边缘计算和 AI → KV 存储」里创建好；
  //   边缘函数内不能创建存储空间，写不存在的 namespace 会在第一次 put 时失败（表现为 put 抛异常并 reject）。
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
    // 控制台很容易填成 "null" / "undefined" 字面量，这里一律当空处理
    blockedStores: (() => {
      const v = String(g("KV_BLOCKED_STORES") ?? "").trim();
      return ["", "null", "undefined", "none"].includes(v.toLowerCase()) ? "" : v;
    })(),
    requireAuth: bool(g("KV_REQUIRE_AUTH"), true),
    selfService: bool(g("KV_SELF_SERVICE"), true),
    nativeTtl: bool(g("KV_NATIVE_TTL"), true),
    bodyMax: Math.min(1_800_000, Math.max(1024, num(g("KV_BODY_MAX"), 256 * 1024))),
    // 官方两处口径不同：计费页「免费版 KV 请求数 ≤10 次」；函数和Pages 使用限制「子请求数量 4 个」。
    // 取保守值，可用函数变量 KV_BUDGET 调整（1–10）。
    kvBudget: Math.min(10, Math.max(1, num(g("KV_BUDGET"), 4))),
    // 边缘缓存（内置 Cache API）：只作用于 /v1/pub/*，0 条站点规则即可，见 store.js 注释
    pubCache: bool(g("KV_PUB_CACHE"), true),
    pubCacheTtl: Math.min(86400, Math.max(10, num(g("KV_PUB_TTL"), 60))),
    anonStore: String(g("KV_ANON_STORE") || "s_anon00"),
  };
}

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,HEAD,PUT,POST,DELETE,OPTIONS",
  "Access-Control-Allow-Headers": "Authorization,Content-Type,X-KV-TTL,X-KV-Meta,If-None-Match,X-KV-Token",
  "Access-Control-Expose-Headers": "ETag,X-KV-Size,X-KV-Expires,X-KV-Ops,X-Request-Id,X-KVCache-Ms,Retry-After",
};

/** 错误码白名单：未列出的 code 一律以 500 返回，避免把内部异常文案漏给用户 */
const SAFE_MESSAGE = /^[\x20-\x7e\s]{0,240}$/;

export function json(obj, status = 200, headers = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...CORS, ...headers },
  });
}

export function errorResponse(e, requestId) {
  const status = Number(e?.status) || 500;
  const code = e?.code || "internal.error";
  const raw = String(e?.message || "internal error");
  // 平台侧频控（TooManyRequests / TooQuickRequests）已在 store.mapPlatformError 归一，这里只透传
  const platform = code.startsWith("rate.platform");
  // ★ T5：预算类错误（platform.kv_budget）是**我们自己判定**的，不是上游异常 → 保留原文 + 429/Retry-After，
  //   绝不能压成 503 "upstream storage error"：客户端会误以为云存储挂了而无限重试。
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
