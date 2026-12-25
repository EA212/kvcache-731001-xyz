/**
 * codec.js — 物理 key 编址 + 摘要 / base64 工具（对齐阿里云 ESA EdgeKV 的 key 约束）
 *
 * 关键事实：ESA EdgeKV 的 key 只允许字母、数字、`-`、`_`，长度 ≤512 字节；
 * 上游 AwesomeKV 直接 `put(request.url)` 在 ESA 上必然失败（含 `:` `/` `?` 中文）。
 *
 * 策略（T1）：双通道，避免无谓的编码膨胀，方便在控制台 / OpenAPI ListKvs 里肉眼排障
 *   - key 本身已是安全字符集 → 直存，物理段标记 `.k.`
 *   - 否则 UTF-8 → base64url，物理段标记 `.e.`
 *   两者不可能互相冒充（字符集不同 + 段标记不同），因此无需可逆替换技巧。
 */

const B64A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const SAFE_RE = /^[A-Za-z0-9_-]{1,240}$/;
const enc = new TextEncoder();
const dec = new TextDecoder();

/** 用户可提交的 key 最长（UTF-8 字节）；base64url 后 ≤320，加前缀仍远小于 512 */
export const KEY_MAX_BYTES = 240;

export class CodecError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/* ---------------- base64 / base64url ---------------- */

export function bytesToB64(bytes) {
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

export function b64ToBytes(s) {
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

export const toB64Url = (s) => s.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const fromB64Url = (s) => s.replace(/-/g, "+").replace(/_/g, "/");
export const b64url = (bytes) => toB64Url(bytesToB64(bytes));
export const unb64url = (str) => b64ToBytes(fromB64Url(str));

/* ---------------- 摘要（Web Crypto 优先，node:crypto 兜底） ---------------- */

export async function sha256(input) {
  const data = typeof input === "string" ? enc.encode(input) : input;
  if (globalThis.crypto?.subtle) {
    return new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  }
  const { createHash } = await import("node:crypto");
  return new Uint8Array(createHash("sha256").update(data).digest());
}

export const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

/** 内容指纹，用作 ETag（读写两侧一致，无需额外存元数据 → 省 KV 调用） */
export async function etagOf(bytes) { return `"kv-${b64url((await sha256(bytes)).subarray(0, 12))}"`; }

export function randomBytes(n) {
  const b = new Uint8Array(n);
  if (globalThis.crypto?.getRandomValues) crypto.getRandomValues(b);
  else for (let i = 0; i < n; i++) b[i] = (Math.random() * 256) | 0;
  return b;
}
/** 短随机 ID（仅安全字符，可直接进物理 key） */
export const randomId = (n = 6) => b64url(randomBytes(n)).replace(/[-_]/g, "z").slice(0, Math.max(4, n));

/* ---------------- 物理 key 空间 ---------------- */

/** 用户 key → {mode:'k'|'e', tok} */
export function encodeKey(key) {
  if (typeof key !== "string" || key.length === 0) throw new CodecError("request.invalid", "empty key");
  if (SAFE_RE.test(key)) return { mode: "k", tok: key };
  const bytes = enc.encode(key);
  if (bytes.length > KEY_MAX_BYTES) throw new CodecError("kv.key_too_long", `key ${bytes.length}B > ${KEY_MAX_BYTES}B`);
  return { mode: "e", tok: b64url(bytes) };
}

/** {mode,tok} → 用户 key（索引/列表还原用） */
export function decodeKey(mode, tok) {
  if (mode === "k") return tok;
  try { return dec.decode(unb64url(tok)); } catch { return null; }
}

/** 完整物理 key（含 store 前缀）；>512 直接拒绝，避免把平台错误抛给用户 */
export function physKey(store, kind, key) {
  const { mode, tok } = typeof key === "string" ? encodeKey(key) : key;
  const k = `${kind}.${store}.${mode}.${tok}`;
  if (enc.encode(k).length > 512) throw new CodecError("kv.key_too_long", `physical key > 512 bytes`);
  return k;
}

export const K = {
  value: (store, key) => physKey(store, "v1", key),
  meta: (store, key) => physKey(store, "m1", key),   // 仅在客户端给了 X-KV-Meta / 需要 TTL 明细时使用
  index: (store) => `ix1.${store}`,                   // 单文档索引：list 只需 1 次读
  public: (store) => `pb1.${store}`,                  // 公共读开关（可被 CDN/内存缓存）
};

export const utf8 = (s) => enc.encode(s);
export const fromUtf8 = (b) => dec.decode(b);
