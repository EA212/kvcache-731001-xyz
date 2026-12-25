/**
 * tokens.js — 自签 store 令牌（T3）
 *
 * 为什么不用「token → KV 索引」：那会让每个请求多 1–2 次 KV 读（免费套餐里读也有成本、
 * 且单次调用 KV ≤10 次的预算要留给业务）。平台层已负责频控，本层只需要「可验证、可撤销、
 * 可限权」的凭证 → 用 HMAC 自签令牌，验签纯 CPU（Web Crypto，微秒级）。
 *
 *   token = kv1.<kid>.<b64url(payload)>.<b64url(HMAC-SHA256(secret, "kv1|kid|payload")[0:12])>
 *   payload = <store>|<caps>|<expEpochSec|0>
 *
 *   store  id：s_xxxxxxx（8 位安全字符，同时是物理 key 前缀 = 租户隔离边界）
 *   caps    ：r 读 / w 写 / p 允许开启公共读 / a 管理
 *   kid     ：密钥代次（1|2），配合 KV_SIGNING_SECRET_PREV 做无损轮换
 *   撤销    ：KV_BLOCKED_STORES（函数变量，逗号分隔）；或整代失效（换 secret/升 kid）
 *
 * 注意：令牌里不含限额信息，也不落任何 KV 记录 —— 这是刻意的（见 PLAN §五）。
 */
import { b64url, unb64url, utf8, fromUtf8 } from "./codec.js";

const SIG_BYTES = 12; // 截断签名 96bit，足够（伪造需 HMAC oracle）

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

/** 签发 */
export async function issue(secret, kid, caps = "rwp", ttlDays = 0) {
  if (!secret) throw new Error("KV_SIGNING_SECRET is not configured");
  const store = "s_" + b64url(globalThis.crypto?.getRandomValues
    ? (() => { const b = new Uint8Array(6); crypto.getRandomValues(b); return b; })()
    : Uint8Array.from({ length: 6 }, () => (Math.random() * 256) | 0)).replace(/[-_]/g, "z").slice(0, 8);
  const exp = ttlDays > 0 ? Math.floor(Date.now() / 1000) + ttlDays * 86400 : 0;
  const payload = b64url(utf8(`${store}|${caps}|${exp}`));
  const sig = b64url(await hmac(secret, `kv1|${kid}|${payload}`));
  return { store, caps, exp, token: `kv1.${kid}.${payload}.${sig}` };
}

/** 验签：失败一律抛错，错误码 auth.*（不查任何存储 → 0 KV 调用） */
export async function verify(secrets /* {kid:secret} */, blocked /* Set|string */, token) {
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

export const can = (caps, need) => caps.includes(need);

function mk(code, message) {
  const e = new Error(message);
  e.code = code;
  return e;
}
