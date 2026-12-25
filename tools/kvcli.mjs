/**
 * tools/kvcli.mjs — 零依赖命令行客户端（也当 SDK 样例用）
 *   export KV_BASE=https://kvcache.731001.xyz
 *   node tools/kvcli.mjs new                     # 建 store，并自动写入 KV_TOKEN
 *   node tools/kvcli.mjs set greeting "hi" --ttl 3600
 *   node tools/kvcli.mjs get greeting
 *   node tools/kvcli.mjs ls --prefix user/
 *   node tools/kvcli.mjs put ./logo.png user/logo.png
 *   node tools/kvcli.mjs pub on && node tools/kvcli.mjs url user/logo.png
 *   node tools/kvcli.mjs rm greeting
 *   node tools/kvcli.mjs purge
 *   node tools/kvcli.mjs stats                   # 读 /meta
 */
const BASE = process.env.KV_BASE || "https://kvcache.731001.xyz";
let TOKEN = process.env.KV_TOKEN || "";
const [, , cmd = "help", ...rest] = process.argv;
const flag = (n, d) => { const i = rest.indexOf(`--${n}`); return i >= 0 ? rest[i + 1] : d; };
const pos = rest.filter((x, i) => !x.startsWith("--") && rest[i - 1] !== "--ttl" && rest[i - 1] !== "--prefix");

const http = async (method, path, { body, headers = {}, raw = false } = {}) => {
  const r = await fetch(`${BASE}${path}`, {
    method,
    headers: { ...(TOKEN ? { authorization: `Bearer ${TOKEN}` } : {}), ...headers },
    body,
  });
  if (raw) return { status: r.status, buf: new Uint8Array(await r.arrayBuffer()), headers: r.headers };
  const t = await r.text();
  let j = null; try { j = JSON.parse(t); } catch {}
  return { status: r.status, text: t, json: j, headers: r.headers };
};

const die = (r) => {
  console.error(`HTTP ${r.status}`, JSON.stringify(r.json?.error || r.text, null, 2), `[kv=${r.headers.get("x-kv-ops")}]`);
  process.exit(1);
};

const esc = encodeURIComponent;

switch (cmd) {
  case "new": {
    const r = await http("POST", "/v1/stores", {
      body: JSON.stringify({ caps: flag("caps", "rwp"), ttlDays: Number(flag("days", 0)) }),
      headers: { "content-type": "application/json" },
    });
    if (r.status !== 201) die(r);
    TOKEN = r.json.token;
    console.log("store :", r.json.store);
    console.log("token :", r.json.token);
    console.log("export KV_TOKEN='%s' KV_BASE=%s", TOKEN, BASE);
    break;
  }
  case "set": {
    const [k, v] = pos;
    if (!k) die({ status: 0, json: { error: { message: "usage: set <key> <value>" } } });
    const r = await http("PUT", `/v1/kv/${esc(k)}`, {
      body: v ?? "",
      headers: { ...(flag("ttl") ? { "x-kv-ttl": flag("ttl") } : {}) },
    });
    if (r.status > 299) die(r);
    console.log(`ok ${k} size=${r.json.size} etag=${r.json.etag} expires=${r.json.expires} kv=${r.json.kvOps}`);
    break;
  }
  case "get": {
    const r = await http("GET", `/v1/kv/${esc(pos[0])}`, { raw: true });
    if (r.status === 404) die({ status: r.status, json: { error: { code: "kv.not_found" } } });
    if (r.status > 299) die({ status: r.status, json: JSON.parse(new TextDecoder().decode(r.buf) || "{}") });
    process.stdout.write(Buffer.from(r.buf).toString("utf8") + "\n");
    console.error(`[${r.headers.get("content-type")}] ${r.headers.get("x-kv-size")}B etag=${r.headers.get("etag")} kv=${r.headers.get("x-kv-ops")}`);
    break;
  }
  case "put": {                       // 上传本地文件（二进制保真）
    const fs = await import("node:fs/promises");
    const [file, key] = pos;
    const buf = await fs.readFile(file);
    const r = await http("PUT", `/v1/kv/${esc(key || file.split("/").pop())}`, { body: buf });
    if (r.status > 299) die(r);
    console.log(`ok ${r.json.key} size=${r.json.size} etag=${r.json.etag} kv=${r.json.kvOps}`);
    break;
  }
  case "ls": {
    const r = await http("GET", `/v1/kv?prefix=${encodeURIComponent(flag("prefix", ""))}&limit=${flag("limit", 50)}`);
    if (r.status > 299) die(r);
    for (const e of r.json.keys) console.log(`${String(e.size).padStart(8)}  ${new Date(e.updatedAt).toISOString()}  ${e.key}${e.expires ? `  (exp ${new Date(e.expires * 1000).toISOString()})` : ""}`);
    console.log(`共 ${r.json.total} 条${r.json.cursor ? `  next: --cursor=${r.json.cursor}` : ""}`);
    break;
  }
  case "rm": {
    const r = await http("DELETE", `/v1/kv/${esc(pos[0])}`);
    if (r.status > 299) die(r);
    console.log(`deleted=${r.json.deleted} kv=${r.json.kvOps}`);
    break;
  }
  case "pub": {
    const r = await http("POST", "/v1/stores/me/public", {
      body: JSON.stringify({ on: pos[0] !== "off" }), headers: { "content-type": "application/json" },
    });
    if (r.status > 299) die(r);
    console.log("publicRead =", r.json.publicRead);
    break;
  }
  case "url":
    console.log(`${BASE}/v1/pub/${flag("store", (TOKEN.match(/_([a-z0-9]{8,12})_/i) || [])[1] || "")}/${pos[0] || ""}`);
    break;
  case "purge": {
    let done = false;
    for (let i = 0; i < 200 && !done; i++) {
      const r = await http("DELETE", "/v1/stores/me?confirm=yes&full=1", { headers: { "x-kv-i-really-mean-it": "yes" } });
      if (r.status > 299) die(r);
      if (!r.json.remaining) { done = true; console.log("cleared"); break; }
    }
    if (!done) console.log("仍有剩余，再跑一次");
    break;
  }
  case "stats": {
    const r = await http("GET", "/meta");
    console.log(JSON.stringify(r.json, null, 2));
    break;
  }
  default:
    console.log(Object.keys({ new: 1, set: 1, get: 1, put: 1, ls: 1, rm: 1, pub: 1, url: 1, purge: 1, stats: 1 }).join(" | "));
}
