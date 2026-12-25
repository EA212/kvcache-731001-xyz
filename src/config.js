/**
 * config.js — 运行配置（ESA「函数变量」）与 HTTP 工具
 *
 * 函数变量位置：ESA 控制台 → 应用 → 构建信息 → 函数变量；勾选「加密存储」保存为密文，
 * 代码里读到的仍是明文。变量随版本绑定：改完必须重新 commit/deploy 才生效，
 * 因此**能热改的业务开关放 KV 的 cfg.global**（由控制面用 OpenAPI PutKv 写），函数变量只放密钥。
 *
 * 变量清单（T9 复核后的结论：**只需要配 2 个**，其余留空即取代码默认值）
 *
 *   ── 必配（勾"加密存储"）────────────────────────────────────────────
 *   KV_SIGNING_SECRET    签 store 令牌的主密钥。泄露 = 任何人可伪造令牌读写整个 namespace
 *                        kid 映射：kid1=本值，kid2=KV_SIGNING_SECRET_PREV，kid3=KV_SIGNING_SECRET_2
 *   KV_ADMIN_TOKEN       管理令牌（/debug/echo、/debug/kv、janitor 动作用）
 *
 *   ── 轮换期临时（用完即删，别忘了再发布一版）─────────────────────────
 *   KV_SIGNING_SECRET_PREV  旧密钥，轮换过渡期继续接受老令牌
 *
 *   ── 可不配（有代码默认值；填了非数字/0 也回落默认）─────────────────
 *   KV_NAMESPACE         默认 "kvcache"（必须先在控制台/OpenAPI CreateKvNamespace 建好）
 *   KV_BLOCKED_STORES    默认空；逗号分隔的封禁 store id（填 "null"/"none"/空 均视为空）
 *   KV_REQUIRE_AUTH      默认 true；false = 退化为上游 AwesomeKV 的无鉴权模式（落 anonStore）
 *   KV_SELF_SERVICE      默认 true；false = 关闭自助建号
 *   KV_NATIVE_TTL        默认 true（用 expiration_ttl）；false = 软过期（多 1 次 m1 写）
 *   KV_BODY_MAX          默认 262144（256KB），硬上限 1.8MB
 *   KV_BUDGET            默认 8，见 DEFAULT_KV_BUDGET 注释
 *   KV_PUB_CACHE / KV_PUB_TTL  公共读边缘缓存开关与 TTL（默认 on / 60s，仅 /v1/pub/*）
 *   KV_ANON_STORE        默认 "s_anon00"，无鉴权模式下的 store 前缀
 */

export const NAMESPACE = "kvcache";

/**
 * T8：KV 预算的**唯一真源**（此前 config.js:55 与 store.js:15 各写一份 4，控制台再叠一层 8）
 *
 * 官方口径（计费说明 2026-11-23）：免费版**单次函数调用 KV 请求数 ≤ 10 次**，Fetch ≤ 10 次。
 * 取 8 而不是 10：索引写回（1 读 + 1 写）必须留在预算内，否则一次普通 PUT 会因收尾写不下而半途中断。
 * → 删掉函数变量 KV_BUDGET 时行为不变（这是"只留 2 个密钥变量"的前提）。
 */
export const DEFAULT_KV_BUDGET = 8;
export const KV_BUDGET_PLATFORM_MAX = 10;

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
    // ★ T7 真机定案（2026-12-25，kvcache.731001.xyz，临时 store s_Hy0KOgvA / s_LbCDUorB）：
    //   带 ttl=10 的写入，先把键确认可读（排除跨 POP 同步延迟的假阴性），26s 后 GET 仍 200。
    //   写侧当时已同时传 expiration_ttl / expirationTtl / expiration 三种拼法 → **全部被运行时忽略**。
    //   官方《KV 存储》API 页也只写 put(key, value)，TTL 仅 OpenAPI PutKv 的 ExpirationTtl 有背书。
    //   ⇒ 边缘函数侧没有 TTL 能力。默认改为 false：ttl>0 时写 m1 软过期信封（代价 +1 次写），
    //     这样 list / ?full=1 至少能识别并过滤过期项；真正删除靠 `tools/janitor.mjs expire`。
    //     把默认设回 true 之前必须先重跑 test/ttl-probe.mjs——别拿文档当证据。
    nativeTtl: bool(g("KV_NATIVE_TTL"), false),

    bodyMax: Math.min(1_800_000, Math.max(1024, num(g("KV_BODY_MAX"), 256 * 1024))),
    // ★ T8：单次调用的 KV 次数预算——唯一真源 DEFAULT_KV_BUDGET
    //   官方《计费说明》(2026-11-23)：免费版单次函数调用 KV ≤10 次；取 8 是给索引写回留余量
    //   填 0 / 负数 / 非数字 → 回落默认（"0" 不可能是本意，落到 1 会让所有写接口立刻废掉）
    //   填 >10 → clamp 到平台硬限 10
    kvBudget: (() => {
      const b = num(g("KV_BUDGET"), DEFAULT_KV_BUDGET);
      return b >= 1 ? Math.min(KV_BUDGET_PLATFORM_MAX, b) : DEFAULT_KV_BUDGET;
    })(),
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
