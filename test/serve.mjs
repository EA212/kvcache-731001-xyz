/**
 * test/serve.mjs — 把边缘函数 handler 挂到真实 HTTP 服务器上（只测交付物 src/entry.js）
 *   node test/serve.mjs [port]
 * 目的：验证 handler 级测试覆盖不到的东西——真实 HTTP 语义
 *   （请求头大小写/聚合、HEAD、304 空响应体、query 解析、CORS 预检、二进制过网络、
 *    分块上传、超长 URL path、fetch 默认重定向等）
 */
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";

/* EdgeKV 内存桩（对齐 ESA：get 不存在 → undefined；put 成功 → undefined） */
const kv = new Map();
globalThis.EdgeKV = class {
  constructor({ namespace }) { this.ns = namespace; }
  async get(key, opt = {}) {
    if (!kv.has(key)) return undefined;
    const { value, kind } = kv.get(key);
    const bytes = kind === "text" ? new TextEncoder().encode(value) : new Uint8Array(value);
    switch ((opt && opt.type) || "stream") {
      case "text": return kind === "text" ? value : new TextDecoder().decode(bytes);
      case "json": return JSON.parse(kind === "text" ? value : new TextDecoder().decode(bytes));
      case "arrayBuffer": return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      default: return new ReadableStream({ start(c) { c.enqueue(bytes); c.close(); } });
    }
  }
  async put(key, value) {
    if (typeof value === "string") kv.set(key, { value, kind: "text" });
    else if (value instanceof ArrayBuffer) kv.set(key, { value, kind: "buf" });
    else if (ArrayBuffer.isView(value)) kv.set(key, { value: value.buffer, kind: "buf" });
    else if (value && typeof value.arrayBuffer === "function") kv.set(key, { value: await value.arrayBuffer(), kind: "buf" });
    else kv.set(key, { value: String(value), kind: "text" });
    return undefined;
  }
  async delete(key) { return kv.delete(key); }
};

/* 内置 Cache API 桩（官方：全局 cache 对象，key 必须是 http://） */
const edgeMap = new Map();
globalThis.cache = {
  async get(k) {
    const e = edgeMap.get(k);
    if (!e) return undefined;
    if (Date.now() > e.exp) { edgeMap.delete(k); return undefined; }
    return new Response(e.body.slice(), { status: 200, headers: e.headers });
  },
  async put(k, res) {
    if (!res || res.status !== 200) return;
    const buf = new Uint8Array(await res.clone().arrayBuffer());
    const m = /max-age=(\d+)/.exec(res.headers.get("cache-control") || "");
    edgeMap.set(k, { body: buf, headers: [...res.headers.entries()], exp: Date.now() + (m ? Number(m[1]) : 60) * 1000 });
  },
  async delete(k) { return edgeMap.delete(k); },
};

const target = existsSync("src/entry.js") ? "../src/entry.js" : "../src/index.js";
const { default: handler } = await import(target);

const ENV = {
  KV_NAMESPACE: process.env.KV_NAMESPACE || "kvcache",
  KV_SIGNING_SECRET: process.env.KV_SIGNING_SECRET || "local-e2e-secret",
  KV_ADMIN_TOKEN: process.env.KV_ADMIN_TOKEN || "local-admin",
  KV_BODY_MAX: process.env.KV_BODY_MAX || "262144",
  KV_BUDGET: process.env.KV_BUDGET || "8",
  KV_PUB_CACHE: process.env.KV_PUB_CACHE || "1",
  KV_PUB_TTL: process.env.KV_PUB_TTL || "60",
};

const readBody = (req) => new Promise((res, rej) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => res(Buffer.concat(chunks)));
  req.on("error", rej);
});

export const server = createServer(async (req, res) => {
  try {
    const host = req.headers.host || "127.0.0.1";
    const url = `http://${host}${req.url}`;
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (Array.isArray(v)) v.forEach((x) => headers.append(k, x));
      else if (v !== undefined) headers.set(k, String(v));
    }
    const method = req.method.toUpperCase();
    const raw = ["GET", "HEAD", "OPTIONS", "DELETE"].includes(method) ? undefined : await readBody(req);
    const request = new Request(url, { method, headers, body: raw && raw.length ? raw : (method === "PUT" || method === "POST" ? Buffer.alloc(0) : undefined) });
    const out = await handler.fetch(request, {}, ENV);
    const buf = out.body === null ? Buffer.alloc(0) : Buffer.from(await out.arrayBuffer());
    res.writeHead(out.status, Object.fromEntries(out.headers.entries()));
    res.end(method === "HEAD" ? undefined : buf);
  } catch (e) {
    res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: { code: "harness.error", message: String(e && e.message || e) } }));
  }
});

const port = Number(process.argv[2] || 8790);
server.listen(port, "127.0.0.1", () => console.log(`kvcache handler listening on http://127.0.0.1:${port} (${target})`));
