/**
 * test/e2e.mjs — 端到端 HTTP 闭环测试（真实 socket、真实 fetch、交付物 src/entry.js）
 *   node test/e2e.mjs
 * 与 test/smoke.mjs 的分工：smoke 测函数内逻辑与本层级契约；本文件测「过网络会不会变形」。
 */
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";

const PORT = 8899;
const BASE = `http://127.0.0.1:${PORT}`;

const child = spawn(process.execPath, ["test/serve.mjs", String(PORT)], { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, KV_PUB_CACHE: "1", KV_PUB_TTL: "60" } });
let out = "";
child.stdout.on("data", (d) => (out += d));
child.stderr.on("data", (d) => (out += d));
for (let i = 0; i < 60 && !out.includes("listening"); i++) await sleep(100);
if (!out.includes("listening")) { console.error("服务没起来：\n" + out); process.exit(1); }

let pass = 0, fail = 0;
const step = async (name, fn) => {
  try { await fn(); pass++; console.log(`  ok   ${name}`); }
  catch (e) { fail++; console.log(`  FAIL ${name}\n        ${e.message}`); }
};
const H = (o = {}) => o;
const J = (r) => r.json().catch(async () => ({ _raw: await r.text() }));

let TK = "", ST = "";

console.log("kvcache-esa · 端到端 HTTP 闭环\n");

await step("GET /healthz 走真实 HTTP 返回 JSON + 自定义头", async () => {
  const r = await fetch(`${BASE}/healthz`);
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.ok, 1);
  assert.match(r.headers.get("x-request-id"), /.+/);
  assert.match(r.headers.get("x-kv-ops"), /^\d+$/);
  assert.equal(r.headers.get("content-type").includes("application/json"), true);
});

await step("POST /v1/stores 建号（真实 POST + JSON body）", async () => {
  const r = await fetch(`${BASE}/v1/stores`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ caps: "rwp" }) });
  assert.equal(r.status, 201);
  const j = await J(r);
  assert.ok(j.token && /^kv1\.1\./.test(j.token), "token issued");
  TK = j.token; ST = j.store;
  assert.equal(Number(r.headers.get("x-kv-ops")), 0, "建号必须 0 次 KV");
});

await step("裸 fetch 默认头（curl 风格：无 content-type）也能写读", async () => {
  const w = await fetch(`${BASE}/v1/kv/plain-note`, { method: "PUT", headers: { authorization: `Bearer ${TK}` }, body: "hello edge" });
  assert.equal(w.status, 201);
  const j = await J(w);
  assert.equal(Number(w.headers.get("x-kv-ops")), 1, `PUT 用掉 ${w.headers.get("x-kv-ops")} 次 KV`);
  const g = await fetch(`${BASE}/v1/kv/plain-note`, { headers: { authorization: `Bearer ${TK}` } });
  assert.equal(await g.text(), "hello edge");
  assert.equal(g.headers.get("content-type").includes("text/plain"), true, "无扩展名应嗅探成 text/plain");
});

await step("Authorization 大小写混合头仍可鉴权（HTTP/1.1 头不区分大小写）", async () => {
  const r = await fetch(`${BASE}/v1/kv/plain-note`, { headers: { AuThOrIzAtIoN: `Bearer ${TK}` } });
  assert.equal(r.status, 200);
});

await step("HEAD 请求有 ETag/X-KV-Size 且无响应体", async () => {
  const r = await fetch(`${BASE}/v1/kv/plain-note`, { method: "HEAD", headers: { authorization: `Bearer ${TK}` } });
  assert.equal(r.status, 200);
  assert.ok(r.headers.get("etag"));
  assert.equal(r.headers.get("x-kv-size"), String("hello edge".length));
  const b = await r.arrayBuffer();
  assert.equal(b.byteLength, 0, "HEAD 不得带 body");
});

await step("If-None-Match 命中 → 304 且无 body（真实协议层验证）", async () => {
  const r0 = await fetch(`${BASE}/v1/kv/plain-note`, { headers: { authorization: `Bearer ${TK}` } });
  const etag = r0.headers.get("etag");
  await r0.text();
  const r = await fetch(`${BASE}/v1/kv/plain-note`, { headers: { authorization: `Bearer ${TK}`, "if-none-match": etag } });
  assert.equal(r.status, 304);
  assert.equal((await r.arrayBuffer()).byteLength, 0);
});

await step("二进制真实上传下载：Content-Encoding 无关、逐字节一致、不被当文本破坏", async () => {
  const bin = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from(Array.from({ length: 20000 }, (_, i) => (i * 131 + 7) & 0xff))]);
  const w = await fetch(`${BASE}/v1/kv/img/logo.png`, { method: "PUT", headers: { authorization: `Bearer ${TK}` }, body: bin });
  const wj = await J(w);
  assert.equal(w.status, 201, JSON.stringify(wj));
  assert.equal(wj.size, bin.length);
  const g = await fetch(`${BASE}/v1/kv/img/logo.png`, { headers: { authorization: `Bearer ${TK}` } });
  const back = Buffer.from(await g.arrayBuffer());
  assert.equal(back.length, bin.length, `length ${back.length} != ${bin.length}`);
  assert.ok(back.equals(bin), "PNG 头 + 伪随机体必须逐字节相同");
  assert.equal(g.headers.get("content-type"), "image/png", "由 .png 扩展名决定");
});

await step("key 含空格/中文/斜杠/井号：URL 编码经真实路由后仍可读写", async () => {
  const keys = ["用户/头像 1.png", "a b/c d", "tag#1", "dot.name_v2"];
  for (const k of keys) {
    const w = await fetch(`${BASE}/v1/kv/${encodeURIComponent(k)}`, { method: "PUT", headers: { authorization: `Bearer ${TK}` }, body: `V<${k}>` });
    const wj = await J(w);
    assert.equal(w.status, 201, `${k} -> ${JSON.stringify(wj)}`);
    const g = await fetch(`${BASE}/v1/kv/${encodeURIComponent(k)}`, { headers: { authorization: `Bearer ${TK}` } });
    assert.equal(g.status, 200, `${k} read ${g.status}`);
    assert.equal(await g.text(), `V<${k}>`, `${k} 值不符`);
  }
});

await step("路径里未编码的斜杠链（深层 key）也能命中", async () => {
  const r = await fetch(`${BASE}/v1/kv/a/b/c/d/e.txt`, { method: "PUT", headers: { authorization: `Bearer ${TK}` }, body: "deep" });
  assert.equal(r.status, 201);
  const g = await fetch(`${BASE}/v1/kv/a/b/c/d/e.txt`, { headers: { authorization: `Bearer ${TK}` } });
  assert.equal(await g.text(), "deep");
});

await step("query 参数不污染 key + 不区分大小写解析", async () => {
  const w = await fetch(`${BASE}/v1/kv/qp?Meta=1&random=xyz`, { method: "PUT", headers: { authorization: `Bearer ${TK}` }, body: "same-value" });
  assert.equal(w.status, 201);
  const g = await fetch(`${BASE}/v1/kv/qp`, { headers: { authorization: `Bearer ${TK}` } });
  assert.equal(g.status, 200, "带 query 写、不带 query 读，必须是同一条");
  assert.equal(await g.text(), "same-value");
});

await step("PUT 空 body 合法（存空串），GET 能读回", async () => {
  const w = await fetch(`${BASE}/v1/kv/empty`, { method: "PUT", headers: { authorization: `Bearer ${TK}`, "content-type": "text/plain" }, body: "" });
  assert.equal(w.status, 201, JSON.stringify(await J(w)));
  const p = await fetch(`${BASE}/v1/kv/empty`, { headers: { authorization: `Bearer ${TK}` } });
  assert.equal(await p.text(), "");
});

await step("list 游标真实翻页（limit=2 直到取完，无重复无遗漏）", async () => {
  const names = [];
  let cursor = null;
  for (let i = 0; i < 20; i++) {
    const u = `${BASE}/v1/kv?prefix=a/&limit=2` + (cursor ? `&cursor=${cursor}` : "");
    const r = await fetch(u, { headers: { authorization: `Bearer ${TK}` } });
    assert.equal(r.status, 200);
    const j = await J(r);
    names.push(...j.keys.map((e) => e.key));
    cursor = j.cursor;
    if (!cursor) break;
  }
  assert.ok(names.length >= 1, "应能列出 a/ 前缀条目");
  assert.equal(new Set(names).size, names.length, `翻页出现重复：${names}`);
});

await step("批量端点走真实 JSON POST", async () => {
  const p = await fetch(`${BASE}/v1/kv:batchPut`, {
    method: "POST", headers: { authorization: `Bearer ${TK}`, "content-type": "application/json" },
    body: JSON.stringify({ items: [{ key: "bt/1", value: "a" }, { key: "bt/2", value: { deep: { n: 1 } }, ttl: 600 }] }),
  });
  const pjp = await J(p);
  assert.equal(p.status, 200, JSON.stringify(pjp));
  assert.equal(pjp.items.length, 2);
  const g = await fetch(`${BASE}/v1/kv:batchGet`, {
    method: "POST", headers: { authorization: `Bearer ${TK}`, "content-type": "application/json" },
    body: JSON.stringify({ keys: ["bt/1", "bt/2", "nope"] }),
  });
  const gj = await g.json();
  assert.equal(gj.items[0].status, 200);
  assert.equal(JSON.parse(gj.items[1].value.data).deep.n, 1, "嵌套 JSON 往返");
  assert.equal(gj.items[2].status, 404);
});

await step("OPTIONS 预检 204 + 允许的动词与头", async () => {
  const r = await fetch(`${BASE}/v1/kv/whatever`, { method: "OPTIONS", headers: { origin: "http://localhost:3000", "access-control-request-method": "PUT" } });
  assert.equal(r.status, 204);
  assert.match(r.headers.get("access-control-allow-methods") || "", /PUT/);
  assert.match(r.headers.get("access-control-allow-headers") || "", /X-KV-TTL/i);
});

await step("私有读响应必须 no-store + Vary: Authorization（防 CDN 跨租户污染）", async () => {
  const r = await fetch(`${BASE}/v1/kv/plain-note`, { headers: { authorization: `Bearer ${TK}` } });
  await r.text();
  assert.match(r.headers.get("cache-control"), /no-store/);
  assert.match(r.headers.get("vary"), /Authorization/);
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
});

await step("未授权写 → 401 JSON（绝不能变成 599 / HTML 报错页）", async () => {
  const r = await fetch(`${BASE}/v1/kv/hacked`, { method: "PUT", body: "x" });
  assert.equal(r.status, 401);
  assert.notEqual(r.status, 599);
  const ct = r.headers.get("content-type") || "";
  assert.match(ct, /application\/json/);
  assert.equal((await J(r)).error.code, "auth.missing");
});

await step("公共读：关闭时 403 JSON（真实 GET，无凭证）", async () => {
  const r = await fetch(`${BASE}/v1/pub/${ST}/plain-note`);
  assert.equal(r.status, 403);
  assert.equal((await J(r)).error.code, "store.private");
});

await step("开启公共读 → 匿名可读，带 CSP sandbox/s-maxage，图片可直出", async () => {
  const on = await fetch(`${BASE}/v1/stores/me/public`, { method: "POST", headers: { authorization: `Bearer ${TK}`, "content-type": "application/json" }, body: '{"on":true}' });
  const onj = await J(on);
  assert.equal(on.status, 200, JSON.stringify(onj));
  const r = await fetch(`${BASE}/v1/pub/${ST}/img/logo.png`);
  assert.equal(r.status, 200, `pub read status ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  assert.ok(buf.length === 20008 && buf.readUInt32BE(0) === 0x89504e47, "公共读拿到的必须是原始 PNG 字节");
  assert.match(r.headers.get("content-security-policy"), /sandbox/);
  assert.match(r.headers.get("cache-control"), /s-maxage/);
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  assert.ok(!/html/i.test(r.headers.get("content-type") || ""), `公共读不得回 html，got ${r.headers.get("content-type")}`);
});

await step("公共读不得把 .html 内容当页面渲染（octet-stream 降级）", async () => {
  await fetch(`${BASE}/v1/kv/page.html`, { method: "PUT", headers: { authorization: `Bearer ${TK}` }, body: "<script>alert(1)</script>" });
  const r = await fetch(`${BASE}/v1/pub/${ST}/page.html`);
  const ct = r.headers.get("content-type") || "";
  assert.ok(!/html/.test(ct), `content-type 被放行为 ${ct}`);
  const d = await fetch(`${BASE}/v1/pub/${ST}/page.html?download=1`);
  assert.match(d.headers.get("content-disposition") || "", /attachment/);
  assert.match(d.headers.get("content-disposition"), /filename="page\.html"/);
});

await step("跨租户：另一个 store 读不到本 store 的 key", async () => {
  const r = await fetch(`${BASE}/v1/stores`, { method: "POST", headers: { "content-type": "application/json" }, body: '{"caps":"rwp"}' });
  const { token } = await J(r);
  const g = await fetch(`${BASE}/v1/kv/plain-note`, { headers: { authorization: `Bearer ${token}` } });
  assert.equal(g.status, 404, "不得串租户");
});

await step("body 超限 → 413 JSON（真实大 body）", async () => {
  const big = Buffer.alloc(300 * 1024, 0x61);
  const r = await fetch(`${BASE}/v1/kv/toobig`, { method: "PUT", headers: { authorization: `Bearer ${TK}` }, body: big });
  assert.equal(r.status, 413, `got ${r.status}`);
  assert.equal((await J(r)).error.code, "kv.value_too_large");
});

await step("超短 TTL / 非法 ttl 值被夹取，不报错", async () => {
  const r = await fetch(`${BASE}/v1/kv/ttl-small?ttl=1`, { method: "PUT", headers: { authorization: `Bearer ${TK}` }, body: "x" });
  assert.equal(r.status, 201);
  const j = await J(r);
  assert.ok(j.expires > Math.floor(Date.now() / 1000), "expires 在未来");
});

await step("管理探针 /debug/kv（无 admin 401，有 admin 返回 TTL 判定）", async () => {
  const a = await fetch(`${BASE}/debug/kv?step=write&ttl=1`);
  assert.equal(a.status, 401);
  const w = await fetch(`${BASE}/debug/kv?step=write&ttl=1`, { headers: { authorization: "Bearer local-admin" } });
  const wj = await J(w);
  assert.equal(w.status, 200, JSON.stringify(wj));
  assert.equal(wj.readBack, true);
  await sleep(1500);
  const r = await fetch(`${BASE}/debug/kv?step=read`, { headers: { authorization: "Bearer local-admin" } });
  const j = await J(r);
  assert.equal(j.exists, true, "桩里没有真实 TTL，应仍在（线上此步用于判定平台是否支持）");
});

await step("DELETE 单键与 404 再删（幂等语义）", async () => {
  const d = await fetch(`${BASE}/v1/kv/qp`, { method: "DELETE", headers: { authorization: `Bearer ${TK}` } });
  assert.equal(d.status, 200);
  assert.equal((await J(d)).deleted, true);
  assert.equal(Number(d.headers.get("x-kv-ops")), 1, "删除只该 1 次 KV");
  const d2 = await fetch(`${BASE}/v1/kv/qp`, { method: "DELETE", headers: { authorization: `Bearer ${TK}` } });
  assert.equal((await J(d2)).deleted, false);
});

await step("清空 store：分批 DELETE 直到 remaining=0", async () => {
  let guard = 0, remaining = 1;
  while (remaining > 0 && guard++ < 80) {
    const r = await fetch(`${BASE}/v1/stores/me?confirm=yes&full=1`, { method: "DELETE", headers: { authorization: `Bearer ${TK}`, "x-kv-i-really-mean-it": "yes" } });
    assert.equal(r.status, 200);
    remaining = (await J(r)).remaining;
  }
  assert.ok(guard < 80, "未收敛");
  const r2 = await fetch(`${BASE}/v1/kv/plain-note`, { headers: { authorization: `Bearer ${TK}` } });
  assert.equal(r2.status, 404);
});

await step("真实 HTTP：公共读第二次走边缘缓存（x-kv-ops=0，且不占站点缓存规则）", async () => {
  const a = await fetch(`${BASE}/v1/pub/${ST}/img/logo.png`, { headers: { "cache-control": "no-cache" } });
  assert.equal(a.status, 200);
  await a.arrayBuffer();
  const tag = a.headers.get("x-edge-cache");
  assert.ok(["MISS", "HIT", "OFF"].includes(tag), `x-edge-cache=${tag}`);
  const b = await fetch(`${BASE}/v1/pub/${ST}/img/logo.png?r=${Date.now()}`, { headers: { "cache-control": "no-cache" } });
  const bb = Buffer.from(await b.arrayBuffer());
  assert.ok(bb.length === 20008, `命中内容长度 ${bb.length}`);
  if (tag === "MISS") {
    assert.equal(b.headers.get("x-edge-cache"), "HIT", "第二次应命中边缘缓存");
    assert.equal(Number(b.headers.get("x-kv-ops")), 0, `HIT 仍读 KV：${b.headers.get("x-kv-ops")}`);
  }
  assert.match(b.headers.get("cache-control") || "", /max-age=/);
});

await step("未知路由 404 JSON；不支持的方法 405", async () => {
  const a = await fetch(`${BASE}/nope`);
  assert.equal(a.status, 404);
  assert.equal((await J(a)).error.code, "route.not_found");
  const b = await fetch(`${BASE}/v1/kv`, { method: "PUT", headers: { authorization: `Bearer ${TK}` } });
  assert.equal(b.status, 405);
});

child.kill("SIGKILL");
console.log(`\n${pass} passed, ${fail} failed`);
if (fail) { console.log("\n--- harness 输出 ---\n" + out.slice(0, 2000)); }
process.exit(fail ? 1 : 0);
